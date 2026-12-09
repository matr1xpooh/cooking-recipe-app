/**
 * Creates a friend's account from an invitation link. Unlike scripts/invite-user.ts, nothing is
 * emailed: the friend chose the password on the join page, and the link is sent by the admin.
 * Needs cognito-idp:AdminCreateUser, AdminSetUserPassword and AdminDeleteUser (sst.config.ts).
 */

import {
	AdminCreateUserCommand,
	AdminDeleteUserCommand,
	AdminSetUserPasswordCommand,
	CognitoIdentityProviderClient
} from '@aws-sdk/client-cognito-identity-provider';

export type AccountResult = 'created' | 'exists' | 'weak' | 'failed';

let client: CognitoIdentityProviderClient | undefined;

function errorName(error: unknown): string {
	return (error as { name?: string })?.name ?? '';
}

/**
 * Creates the account with the given email and password. The password is set as permanent, so
 * the friend signs in with it and is not asked to change it. On failure nothing is left behind:
 * a half-made account is deleted, so the same link can be tried again.
 */
export async function createFriendAccount(
	poolId: string,
	email: string,
	password: string
): Promise<AccountResult> {
	client ??= new CognitoIdentityProviderClient({});
	try {
		await client.send(
			new AdminCreateUserCommand({
				UserPoolId: poolId,
				Username: email,
				MessageAction: 'SUPPRESS',
				UserAttributes: [
					{ Name: 'email', Value: email },
					{ Name: 'email_verified', Value: 'true' }
				]
			})
		);
	} catch (error) {
		return errorName(error) === 'UsernameExistsException' ? 'exists' : 'failed';
	}

	try {
		await client.send(
			new AdminSetUserPasswordCommand({
				UserPoolId: poolId,
				Username: email,
				Password: password,
				Permanent: true
			})
		);
	} catch (error) {
		await client
			.send(new AdminDeleteUserCommand({ UserPoolId: poolId, Username: email }))
			.catch(() => undefined);
		return errorName(error) === 'InvalidPasswordException' ? 'weak' : 'failed';
	}
	return 'created';
}
