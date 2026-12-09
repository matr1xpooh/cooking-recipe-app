import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The join action's order of steps: the form is checked before the link is used, the link is used
 * before the account is made, and the link is given back when the account is not made.
 */
const mocks = vi.hoisted(() => ({
	store: { isInviteOpen: vi.fn(), claimInvite: vi.fn(), releaseInvite: vi.fn() },
	createFriendAccount: vi.fn(),
	signInWithPassword: vi.fn(),
	startSession: vi.fn()
}));

vi.mock('#lib/server/store.js', () => ({ getStore: () => mocks.store }));
vi.mock('#lib/server/cognito-admin.js', () => ({ createFriendAccount: mocks.createFriendAccount }));
vi.mock('#lib/server/cognito-password.js', () => ({
	signInWithPassword: mocks.signInWithPassword
}));
vi.mock('#lib/server/start-session.js', () => ({ startSession: mocks.startSession }));
vi.mock('#lib/server/auth-config.js', () => ({
	cognitoConfig: () => ({ issuer: 'https://cognito-idp.test', clientId: 'client', domain: 'd' }),
	userPoolId: () => 'pool-1'
}));
vi.mock('#lib/server/rate-limit.js', () => ({ LIMITS: { join: {} }, takeToken: () => true }));

import { actions } from './+page.server';

const GOOD = {
	email: 'friend@example.test',
	password: 'correct-horse-1',
	again: 'correct-horse-1'
};

/** Posts the join form for a link, the way the browser does. */
function submit(fields: Record<string, string>) {
	const request = new Request('https://app.test/join/tok', {
		method: 'POST',
		body: new URLSearchParams(fields)
	});
	return actions.default({
		params: { token: 'tok' },
		request,
		cookies: { set: vi.fn(), get: vi.fn(), delete: vi.fn() },
		url: new URL('https://app.test/join/tok')
	} as never);
}

/** The result of a failed action: its status and data. */
function failure(result: unknown) {
	return result as { status: number; data: Record<string, unknown> };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.store.claimInvite.mockResolvedValue(true);
	mocks.store.releaseInvite.mockResolvedValue(undefined);
	mocks.createFriendAccount.mockResolvedValue('created');
	mocks.signInWithPassword.mockResolvedValue({ kind: 'tokens', idToken: 'id-token' });
	mocks.startSession.mockResolvedValue(undefined);
});

describe('join form', () => {
	it('refuses mismatched passwords before the link is used', async () => {
		const result = failure(await submit({ ...GOOD, again: 'something-else' }));
		expect(result.status).toBe(400);
		expect(result.data.error).toBe('mismatch');
		expect(mocks.store.claimInvite).not.toHaveBeenCalled();
	});

	it('refuses a short password before the link is used', async () => {
		const result = failure(await submit({ email: GOOD.email, password: 'short', again: 'short' }));
		expect(result.status).toBe(400);
		expect(result.data.error).toBe('weak');
		expect(mocks.store.claimInvite).not.toHaveBeenCalled();
	});

	it('refuses a link that was already used, with 410', async () => {
		mocks.store.claimInvite.mockResolvedValue(false);
		const result = failure(await submit(GOOD));
		expect(result.status).toBe(410);
		expect(result.data.error).toBe('invalid');
		expect(mocks.createFriendAccount).not.toHaveBeenCalled();
	});

	it('gives the link back when the email already has an account', async () => {
		mocks.createFriendAccount.mockResolvedValue('exists');
		const result = failure(await submit(GOOD));
		expect(result.status).toBe(400);
		expect(result.data.error).toBe('exists');
		expect(mocks.store.releaseInvite).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f]{64}$/));
	});

	it('gives the link back, and answers 502, when Cognito fails', async () => {
		mocks.createFriendAccount.mockResolvedValue('failed');
		const result = failure(await submit(GOOD));
		expect(result.status).toBe(502);
		expect(mocks.store.releaseInvite).toHaveBeenCalledTimes(1);
	});

	it('signs the friend in with the new password and sends them home', async () => {
		await expect(submit(GOOD)).rejects.toMatchObject({ status: 303, location: '/' });
		expect(mocks.createFriendAccount).toHaveBeenCalledWith('pool-1', GOOD.email, GOOD.password);
		expect(mocks.startSession).toHaveBeenCalledWith(expect.anything(), expect.any(URL), 'id-token');
		expect(mocks.store.releaseInvite).not.toHaveBeenCalled();
	});

	it('keeps the link used when the account exists but the sign-in fails, and says so', async () => {
		mocks.signInWithPassword.mockResolvedValue({ kind: 'failed' });
		const result = failure(await submit(GOOD));
		expect(result.status).toBe(502);
		expect(result.data.error).toBe('signin');
		expect(mocks.store.releaseInvite).not.toHaveBeenCalled();
	});
});
