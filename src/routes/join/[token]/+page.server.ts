import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { cognitoConfig, userPoolId } from '#lib/server/auth-config.js';
import { createFriendAccount } from '#lib/server/cognito-admin.js';
import { signInWithPassword } from '#lib/server/cognito-password.js';
import { hashInviteToken } from '#lib/server/invite.js';
import { LIMITS, takeToken } from '#lib/server/rate-limit.js';
import { getStore } from '#lib/server/store.js';
import { startSession } from '#lib/server/start-session.js';

const MIN_PASSWORD_LENGTH = 8;
const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Whether the link can still be used. The form is shown only for an open link. */
export const load: PageServerLoad = async ({ params }) => {
	const open = await getStore().isInviteOpen(hashInviteToken(params.token), nowSeconds());
	return { open };
};

export const actions: Actions = {
	/**
	 * The friend's email and chosen password. The link is claimed before the account is made, so
	 * two submits of one link cannot make two accounts. If the account is not made, the link is
	 * released again so the friend can retry.
	 */
	default: async ({ params, request, cookies, url }) => {
		const hash = hashInviteToken(params.token);
		if (!takeToken(`join:${hash}`, LIMITS.join)) return fail(429, { error: 'limit' });

		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('password') ?? '');
		const again = String(form.get('again') ?? '');
		if (!email || !password) return fail(400, { error: 'missing', email });
		if (password !== again) return fail(400, { error: 'mismatch', email });
		if (password.length < MIN_PASSWORD_LENGTH) return fail(400, { error: 'weak', email });

		const store = getStore();
		if (!(await store.claimInvite(hash, nowSeconds()))) {
			return fail(410, { error: 'invalid', email });
		}

		const result = await createFriendAccount(userPoolId(), email, password);
		if (result !== 'created') {
			await store.releaseInvite(hash);
			return fail(result === 'failed' ? 502 : 400, { error: result, email });
		}

		// The account exists now, so the friend is signed in with the password they just chose.
		// If that fails, the account is still there: the message says to use the sign-in page.
		const accountMadeNotSignedIn = () => fail(502, { error: 'signin', email });
		let signedIn;
		try {
			signedIn = await signInWithPassword(cognitoConfig(), email, password);
		} catch {
			return accountMadeNotSignedIn();
		}
		if (signedIn.kind !== 'tokens') return accountMadeNotSignedIn();
		try {
			await startSession(cookies, url, signedIn.idToken);
		} catch {
			return accountMadeNotSignedIn();
		}
		redirect(303, '/');
	}
};
