// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- SST generates this file; its template uses this form.
/// <reference path="./.sst/platform/config.d.ts" />

/**
 * The AWS deployment for 1-10 known users. Nothing here is deployed by the assistant:
 * the owner runs `sst deploy --stage production` (see README "Deploying").
 *
 * Needed in the environment at deploy time:
 *   BUDGET_EMAIL   where the monthly cost alarm is sent (production only)
 *   APP_ORIGIN     the site's address, e.g. https://d123.cloudfront.net, once known
 *                  (see "Two-step first deploy" below)
 *   COGNITO_DOMAIN_PREFIX  optional; the sign-in domain prefix, default recipes-<stage>
 *   ADMIN_EMAILS   the owner's sign-in email(s), comma-separated; only they can make invitation links (/invite)
 * And one SST secret, set once per stage: `npx sst secret set SessionSecret <32+ chars>`
 */

export default $config({
	app(input) {
		const production = input?.stage === 'production';
		return {
			name: 'recipes',
			home: 'aws',
			removal: production ? 'retain' : 'remove',
			protect: production,
			providers: { aws: { region: 'eu-west-1' } }
		};
	},
	async run() {
		// Imported here: sst.config.ts may not have top-level imports.
		const { tableLayout } = await import('./infra/table');
		const region = 'eu-west-1';
		const production = $app.stage === 'production';
		// Without this list no one could make invitation links, and a deploy would quietly remove that right.
		if (production && !process.env.ADMIN_EMAILS) {
			throw new Error('ADMIN_EMAILS must be set to deploy production');
		}

		// Two-step first deploy. The Cognito client must list the site's own callback
		// address, but that address only exists after the site is created, which needs the
		// client's id. So the first deploy uses a placeholder; after it prints the site
		// URL, set APP_ORIGIN to that URL and deploy again.
		const origin = (process.env.APP_ORIGIN ?? 'https://example.invalid').replace(/\/$/, '');

		// Storage: one table for recipes, translations, cached machine translations and user
		// settings (see src/lib/server/aws-store.ts for the key layout), and a private bucket
		// for the original photos.
		// Production keeps the table if someone tries to delete it.
		const table = new sst.aws.Dynamo('Table', {
			...tableLayout,
			deletionProtection: production,
			ttl: 'expireAt' // usage counts expire after about 13 months (usage.ts)
		});
		const bucket = new sst.aws.Bucket('Images');

		// Sign-in. Nobody signs up on their own: the owner makes accounts (scripts/invite-user.ts), or
		// friends create theirs from an invitation link the owner sends (/invite, /join/<token>).
		const users = new sst.aws.CognitoUserPool('Users', {
			usernames: ['email'],
			// The invitation email is written in the language the admin picks (the user's locale).
			triggers: {
				customMessage: {
					handler: 'src/lib/server/invite-message.handler',
					environment: { APP_ORIGIN: origin }
				}
			},
			transform: {
				userPool: (args) => {
					args.adminCreateUserConfig = { allowAdminCreateUserOnly: true };
				}
			}
		});
		const client = users.addClient('Web', {
			callbackUrls: [`${origin}/auth/callback`],
			transform: {
				client: (args) => {
					// No implicit flow, no client secret.
					args.allowedOauthFlows = ['code'];
					args.generateSecret = false;
					// The app's own sign-in form sends the email and password to Cognito's sign-in API.
					args.explicitAuthFlows = ['ALLOW_USER_PASSWORD_AUTH', 'ALLOW_REFRESH_TOKEN_AUTH'];
					// The lifetimes the pool already has: one hour for access and ID tokens, 30 days to refresh.
					args.accessTokenValidity = 60;
					args.idTokenValidity = 60;
					args.refreshTokenValidity = 30;
					args.tokenValidityUnits = {
						accessToken: 'minutes',
						idToken: 'minutes',
						refreshToken: 'days'
					};
					args.logoutUrls = [`${origin}/signin`];
				}
			}
		});
		// The hosted sign-in domain: https://<prefix>.auth.<region>.amazoncognito.com
		const prefix = process.env.COGNITO_DOMAIN_PREFIX ?? `recipes-${$app.stage}`;
		new aws.cognito.UserPoolDomain('SignInDomain', {
			domain: prefix,
			userPoolId: users.id
		});

		// Session cookies are signed with this. Set it with `npx sst secret set SessionSecret`.
		const sessionSecret = new sst.Secret('SessionSecret');
		// YouTube Data API key, for reading video descriptions. Set with `npx sst secret set YouTubeApiKey <key>`.
		const youtubeApiKey = new sst.Secret('YouTubeApiKey');

		const accountId = aws.getCallerIdentityOutput().accountId;

		const site = new sst.aws.SvelteKit('Site', {
			// The table is not linked: linking grants every DynamoDB action. The app is given only the four it uses.
			link: [bucket, users],
			// The build is only vite build. The quality gates (lint, types, unit and e2e tests) run in
			// CI before the deploy job, so the deploy does not repeat them.
			buildCommand: production ? undefined : 'npx vite build',
			// Node.js 24 is the current long-term support release; the README asks for Node 24 or newer.
			server: { runtime: 'nodejs24.x' },
			// Textract reads recipe photos; Translate translates recipe text. Both only take
			// "*" as the resource, so this is the narrowest grant they allow.
			permissions: [
				{
					actions: [
						'dynamodb:GetItem',
						'dynamodb:PutItem',
						'dynamodb:DeleteItem',
						'dynamodb:UpdateItem',
						'dynamodb:Query'
					],
					resources: [table.arn, $interpolate`${table.arn}/index/*`]
				},
				{ actions: ['textract:DetectDocumentText'], resources: ['*'] },
				// Translate detects each text's language with Comprehend when the source is "auto".
				{ actions: ['translate:TranslateText'], resources: ['*'] },
				{ actions: ['comprehend:DetectDominantLanguage'], resources: ['*'] },
				// Creates a friend's account from an invitation link, with the password they chose. Only this
				// pool; the invitation mail is suppressed, so Cognito sends no email.
				{
					actions: [
						'cognito-idp:AdminCreateUser',
						'cognito-idp:AdminSetUserPassword',
						'cognito-idp:AdminDeleteUser'
					],
					resources: [$interpolate`arn:aws:cognito-idp:${region}:${accountId}:userpool/${users.id}`]
				}
			],
			environment: {
				TABLE_NAME: table.name,
				BUCKET_NAME: bucket.name,
				USER_POOL_ID: users.id,
				ADMIN_EMAILS: process.env.ADMIN_EMAILS ?? '',
				COGNITO_ISSUER: $interpolate`https://cognito-idp.${region}.amazonaws.com/${users.id}`,
				COGNITO_DOMAIN: `https://${prefix}.auth.${region}.amazoncognito.com`,
				COGNITO_CLIENT_ID: client.id,
				SESSION_SECRET: sessionSecret.value,
				YOUTUBE_API_KEY: youtubeApiKey.value,
				// Throwaway stages (the e2e run) do not translate: no AWS Translate spend, as on local runs.
				...(production ? {} : { TRANSLATE: 'off' })
			}
			// To serve the site from your own domain later, add:
			// domain: { name: 'recipes.example.com', dns: sst.aws.dns() }
			// and set APP_ORIGIN to https://recipes.example.com before the next deploy.
		});

		// The cost alarm. An alarm only: it emails at 80% of the budget spent and when the
		// forecast passes 100%. It does not stop spending. Production only, because the
		// budget covers the whole account, not one stage.
		if (production) {
			const email = process.env.BUDGET_EMAIL;
			if (!email) throw new Error('BUDGET_EMAIL must be set to deploy production');
			const monthly = new aws.budgets.Budget('MonthlyCost', {
				name: 'recipes-monthly',
				budgetType: 'COST',
				limitAmount: '10',
				limitUnit: 'USD',
				timeUnit: 'MONTHLY',
				notifications: [
					{
						comparisonOperator: 'GREATER_THAN',
						threshold: 80,
						thresholdType: 'PERCENTAGE',
						notificationType: 'ACTUAL',
						subscriberEmailAddresses: [email]
					},
					{
						comparisonOperator: 'GREATER_THAN',
						threshold: 100,
						thresholdType: 'PERCENTAGE',
						notificationType: 'FORECASTED',
						subscriberEmailAddresses: [email]
					}
				]
			});

			// The hard stop. At 80% of the budget (actual spend), AWS Budgets attaches a
			// deny-everything policy to the app's server role: the site can no longer reach
			// its table, photos, Translate or Textract. Budgets updates spend only a few
			// times a day, so the stop can come hours after the spending.
			const serverRole = site.nodes.server.nodes.role;
			const stopPolicy = new aws.iam.Policy('StopAppPolicy', {
				policy: JSON.stringify({
					Version: '2012-10-17',
					Statement: [{ Effect: 'Deny', Action: '*', Resource: '*' }]
				})
			});
			// The role AWS Budgets assumes to attach that policy, and nothing more.
			const actionRole = new aws.iam.Role('BudgetActionRole', {
				assumeRolePolicy: $jsonStringify({
					Version: '2012-10-17',
					Statement: [
						{
							Effect: 'Allow',
							Principal: { Service: 'budgets.amazonaws.com' },
							Action: 'sts:AssumeRole',
							Condition: { StringEquals: { 'aws:SourceAccount': accountId } }
						}
					]
				})
			});
			new aws.iam.RolePolicy('BudgetActionRolePolicy', {
				role: actionRole.name,
				policy: $jsonStringify({
					Version: '2012-10-17',
					Statement: [
						{
							Effect: 'Allow',
							Action: ['iam:AttachRolePolicy', 'iam:DetachRolePolicy'],
							Resource: serverRole.arn
						}
					]
				})
			});
			new aws.budgets.BudgetAction('StopAppAt80Percent', {
				accountId,
				budgetName: monthly.name,
				actionType: 'APPLY_IAM_POLICY',
				approvalModel: 'AUTOMATIC',
				notificationType: 'ACTUAL',
				executionRoleArn: actionRole.arn,
				actionThreshold: { actionThresholdType: 'PERCENTAGE', actionThresholdValue: 80 },
				definition: {
					iamActionDefinition: { policyArn: stopPolicy.arn, roles: [serverRole.name] }
				},
				subscribers: [{ address: email, subscriptionType: 'EMAIL' }]
			});
		}

		return {
			url: site.url,
			userPoolId: users.id,
			tableName: table.name,
			bucketName: bucket.name
		};
	}
});
