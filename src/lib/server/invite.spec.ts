import { describe, expect, it } from 'vitest';
import { hashInviteToken, inviteUrl, isAdminEmail, newInviteToken } from './invite';

describe('newInviteToken', () => {
	it('makes a long random token that is safe in a URL path', () => {
		const token = newInviteToken();
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(newInviteToken()).not.toBe(token);
	});
});

describe('hashInviteToken', () => {
	it('gives the same hash for the same token, and never the token itself', () => {
		const token = 'example-token';
		const hash = hashInviteToken(token);
		expect(hash).toMatch(/^[0-9a-f]{64}$/);
		expect(hash).toBe(hashInviteToken(token));
		expect(hash).not.toContain(token);
		expect(hashInviteToken('other-token')).not.toBe(hash);
	});
});

describe('inviteUrl', () => {
	it('builds the join address from the origin, without a double slash', () => {
		expect(inviteUrl('https://d123.cloudfront.net', 'abc')).toBe(
			'https://d123.cloudfront.net/join/abc'
		);
		expect(inviteUrl('https://d123.cloudfront.net/', 'abc')).toBe(
			'https://d123.cloudfront.net/join/abc'
		);
	});
});

describe('isAdminEmail', () => {
	it('matches an admin from the comma-separated list, ignoring case and spaces', () => {
		const list = 'Owner@Example.com, second@example.com ';
		expect(isAdminEmail('owner@example.com', list)).toBe(true);
		expect(isAdminEmail('SECOND@example.com', list)).toBe(true);
	});

	it('refuses everyone else, and refuses when no list is set', () => {
		expect(isAdminEmail('friend@example.com', 'owner@example.com')).toBe(false);
		expect(isAdminEmail('owner@example.com', '')).toBe(false);
		expect(isAdminEmail(undefined, 'owner@example.com')).toBe(false);
	});
});
