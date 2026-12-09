import type { LayoutServerLoad } from './$types';
import { authDisabled } from '#lib/server/auth-config.js';
import { canInvite } from '#lib/server/invite.js';

/**
 * Whether the header shows a sign-out button, and whether the pages show editing controls:
 * both only when the user is signed in (or sign-in is switched off for local development).
 * The layout depends on 'app:session', so the client can ask the server again (see
 * +layout.svelte) instead of keeping the sign-in state of an earlier page load.
 */
export const load: LayoutServerLoad = ({ locals, depends }) => {
	depends('app:session');
	const signedIn = authDisabled() || locals.user !== null;
	return {
		showSignOut: !authDisabled() && locals.user !== null,
		signedIn,
		// Whether the menu offers "Invite a friend" (the admin, or everyone with auth off).
		isAdmin: canInvite(locals.user)
	};
};
