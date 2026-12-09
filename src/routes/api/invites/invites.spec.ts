import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';

const mocks = vi.hoisted(() => ({ createInvite: vi.fn() }));

vi.mock('#lib/server/store.js', () => ({ getStore: () => ({ createInvite: mocks.createInvite }) }));

import { POST } from './+server';

const ADMIN = 'owner@example.test';

function call(user: { sub: string; email?: string } | null, body: unknown = { label: ' Ana ' }) {
	const request = new Request('https://app.test/api/invites', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	return POST({
		request,
		locals: { user },
		url: new URL('https://app.test/api/invites')
	} as never);
}

beforeEach(() => {
	vi.clearAllMocks();
	process.env.ADMIN_EMAILS = ADMIN;
	mocks.createInvite.mockResolvedValue(undefined);
});

afterEach(() => {
	delete process.env.ADMIN_EMAILS;
});

describe('POST /api/invites', () => {
	it('refuses a signed-in friend who is not an admin, and makes no link', async () => {
		const response = await call({ sub: 'friend', email: 'friend@example.test' });
		expect(response.status).toBe(403);
		expect(mocks.createInvite).not.toHaveBeenCalled();
	});

	it('refuses when nobody is signed in', async () => {
		const response = await call(null);
		expect(response.status).toBe(403);
		expect(mocks.createInvite).not.toHaveBeenCalled();
	});

	it('makes a link for the admin, and stores only the hash of its token', async () => {
		const response = await call({ sub: 'owner', email: ADMIN });
		expect(response.status).toBe(201);

		const body = (await response.json()) as { url: string; expiresAt: string };
		const token = body.url.replace('https://app.test/join/', '');
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

		const [hash, label, expireAt] = mocks.createInvite.mock.calls[0];
		expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
		expect(hash).not.toContain(token);
		expect(label).toBe('Ana');
		expect(expireAt).toBeGreaterThan(Date.now() / 1000);
		expect(new Date(body.expiresAt).getTime()).toBe(expireAt * 1000);
	});
});
