import { createHash, randomBytes } from 'node:crypto';
import { authDisabled } from './auth-config';

/**
 * Invitation links. The admin creates one link per friend; the link carries a random token. The
 * server keeps only a hash of the token, so a leaked table does not reveal working links.
 */

/** An invitation link is good for a week. */
export const INVITE_TTL_SECONDS = 7 * 24 * 60 * 60;

/** A new random token, safe in a URL path. */
export function newInviteToken(): string {
	return randomBytes(32).toString('base64url');
}

/** The stored form of a token: its SHA-256 hash, in hex. */
export function hashInviteToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

/** The link a friend opens. `origin` is the address the admin is using, e.g. https://d123.cloudfront.net. */
export function inviteUrl(origin: string, token: string): string {
	return `${origin.replace(/\/$/, '')}/join/${token}`;
}

/** True when the email is on the ADMIN_EMAILS list (comma-separated, case ignored). */
export function isAdminEmail(email: string | undefined, list = process.env.ADMIN_EMAILS): boolean {
	if (!email || !list) return false;
	const admins = list
		.split(',')
		.map((item) => item.trim().toLowerCase())
		.filter(Boolean);
	return admins.includes(email.trim().toLowerCase());
}

/** Whether the signed-in user may create invitation links. With auth off (local development) everyone may. */
export function canInvite(user: { email?: string } | null): boolean {
	return authDisabled() || isAdminEmail(user?.email);
}
