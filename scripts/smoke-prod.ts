/**
 * Read-only smoke checks against the live site, run after each production deploy. They sign in
 * as nobody, create nothing and write nothing, so they are safe against production data.
 *
 *   APP_ORIGIN=https://<site> npx tsx scripts/smoke-prod.ts
 *
 * Exits 1 if any check fails, and prints each result.
 */

const origin = (process.env.APP_ORIGIN ?? '').replace(/\/$/, '');
if (!origin.startsWith('https://')) throw new Error('APP_ORIGIN must be the https site address');

interface Check {
	name: string;
	run: () => Promise<string | undefined>; // returns a failure message, or undefined on pass
}

/** GET without following redirects, so the status and Location are what the site really sends. */
async function get(path: string): Promise<Response> {
	return fetch(origin + path, { redirect: 'manual', headers: { accept: '*/*' } });
}

function expectStatus(response: Response, status: number): string | undefined {
	return response.status === status ? undefined : `expected HTTP ${status}, got ${response.status}`;
}

const checks: Check[] = [
	{
		name: 'sign-in page loads',
		run: async () => {
			const response = await get('/signin');
			const failure = expectStatus(response, 200);
			if (failure) return failure;
			const html = await response.text();
			if (!/<form[\s>]/i.test(html)) return 'no form on the sign-in page';
			if (!/type="password"/i.test(html)) return 'no password field on the sign-in page';
		}
	},
	{
		name: 'sign-in page has no placeholder address',
		// A deploy without APP_ORIGIN leaves this placeholder in the Cognito settings and the
		// invitation links, so catch it on the page the signed-out user sees.
		run: async () => {
			const html = await (await get('/signin')).text();
			if (html.includes('example.invalid')) return 'the page refers to example.invalid';
		}
	},
	{
		name: 'recipe pages send signed-out visitors to sign-in',
		run: async () => {
			const response = await get('/recipes');
			const failure = expectStatus(response, 303);
			if (failure) return failure;
			const location = response.headers.get('location') ?? '';
			if (!location.includes('/signin')) return `redirects to ${location || '(nothing)'}`;
		}
	},
	{
		name: 'API answers 401 to signed-out requests',
		run: async () => {
			const response = await get('/api/recipes');
			return expectStatus(response, 401);
		}
	},
	{
		name: 'web app manifest is served',
		run: async () => {
			const response = await get('/manifest.webmanifest');
			const failure = expectStatus(response, 200);
			if (failure) return failure;
			try {
				const manifest = (await response.json()) as { name?: string };
				if (!manifest.name) return 'manifest has no name';
			} catch {
				return 'manifest is not JSON';
			}
		}
	},
	{
		name: 'service worker is served',
		run: async () => expectStatus(await get('/service-worker.js'), 200)
	}
];

let failures = 0;
for (const check of checks) {
	let failure: string | undefined;
	try {
		failure = await check.run();
	} catch (error) {
		failure = error instanceof Error ? error.message : String(error);
	}
	if (failure) failures++;
	console.log(`${failure ? 'FAIL' : 'ok  '}  ${check.name}${failure ? `: ${failure}` : ''}`);
}

console.log(
	`\n${checks.length - failures} of ${checks.length} smoke checks passed against ${origin}`
);
process.exit(failures === 0 ? 0 : 1);
