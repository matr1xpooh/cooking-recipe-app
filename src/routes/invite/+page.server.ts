import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { canInvite } from '#lib/server/invite.js';

/** The page where the admin makes a link for a friend. Other signed-in users get a 403. */
export const load: PageServerLoad = ({ locals }) => {
	if (!canInvite(locals.user)) error(403, 'Not allowed');
	return {};
};
