import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getStore } from '#lib/server/store.js';
import {
	canInvite,
	hashInviteToken,
	INVITE_TTL_SECONDS,
	inviteUrl,
	newInviteToken
} from '#lib/server/invite.js';

/**
 * POST /api/invites  body: { label? } -> 201 { url, expiresAt }
 * Makes one invitation link for one friend. The link works once and expires after a week. Only
 * the admin (ADMIN_EMAILS) may make one. The label is for the admin's own reference.
 */
export const POST: RequestHandler = async ({ request, locals, url }) => {
	if (!canInvite(locals.user)) return json({ error: 'forbidden' }, { status: 403 });
	const body = await request.json().catch(() => null);
	const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 80) : '';

	const token = newInviteToken();
	const expireAt = Math.floor(Date.now() / 1000) + INVITE_TTL_SECONDS;
	await getStore().createInvite(hashInviteToken(token), label, expireAt);
	return json(
		{ url: inviteUrl(url.origin, token), expiresAt: new Date(expireAt * 1000).toISOString() },
		{ status: 201 }
	);
};
