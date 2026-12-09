import type { Cookies } from '@sveltejs/kit';
import { cognitoConfig, SESSION_COOKIE, SESSION_MAX_AGE_MS, sessionSecret } from './auth-config';
import { verifyIdToken } from './cognito';
import { signingKeys } from './signing-keys';
import { signValue } from './session';
import { recordUsage } from './usage';

/** Options for the app's own cookies. Secure is set on HTTPS only. */
export function cookieOptions(url: URL, maxAgeMs: number) {
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax' as const,
		secure: url.protocol === 'https:',
		maxAge: maxAgeMs / 1000
	};
}

/** Checks the ID token and starts the session. Throws when the token is not valid. */
export async function startSession(cookies: Cookies, url: URL, idToken: string): Promise<void> {
	const user = verifyIdToken(idToken, cognitoConfig(), await signingKeys());
	cookies.set(
		SESSION_COOKIE,
		signValue({ ...user }, sessionSecret(), SESSION_MAX_AGE_MS),
		cookieOptions(url, SESSION_MAX_AGE_MS)
	);
	await recordUsage('signin');
}
