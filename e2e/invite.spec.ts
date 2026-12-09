import { devices, expect, test } from '@playwright/test';

/** Makes a link on the admin page and returns it, as the admin would copy it. */
async function makeLink(page: import('@playwright/test').Page, name: string): Promise<string> {
	await page.goto('/invite');
	// Wait for the page's script, or the fill and tap can land before the form is live.
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Name (only you see this)', { exact: true }).fill(name);
	await page.getByRole('button', { name: 'Make link', exact: true }).tap();
	return page.getByLabel('Link', { exact: true }).inputValue();
}

// Runs locally too: sign-in is off there, so the admin page is open.
test('the admin makes a link, and it opens the registration form', async ({ page }) => {
	const link = await makeLink(page, 'Friend');
	expect(link).toMatch(/\/join\/[A-Za-z0-9_-]{43}$/);

	await page.goto(link);
	await expect(page.getByRole('heading', { level: 1, name: 'Join Recipes' })).toBeVisible();
	await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
});

test('a link that is not one of ours says it is no longer valid', async ({ page }) => {
	await page.goto('/join/not-a-real-link');
	await expect(
		page.getByRole('heading', { name: 'This link is no longer valid', exact: true })
	).toBeVisible();
});

// Deployed only: Cognito is not emulated locally, so the account is made on the e2e stage. The admin
// test user is in that stage's ADMIN_EMAILS (scripts/e2e-deployed.ts), so it can make the link.
test.describe('registration from a link', () => {
	test.skip(
		!process.env.E2E_BASE_URL,
		'Needs the deployed e2e stage: Cognito is not emulated locally'
	);

	test('a friend registers from the link, is signed in, and the link then stops working', async ({
		page,
		browser
	}) => {
		const link = await makeLink(page, 'E2E friend');

		const friend = await browser.newContext({ ...devices['Pixel 7'] });
		const friendPage = await friend.newPage();
		const email = `friend-${Date.now()}@example.test`;
		const password = 'Friend-pass-1';

		await friendPage.goto(link);
		await friendPage.waitForLoadState('networkidle');
		await friendPage.getByLabel('Email', { exact: true }).fill(email);
		await friendPage.getByLabel('Password (at least 8 characters)', { exact: true }).fill(password);
		await friendPage.getByLabel('Password again', { exact: true }).fill(password);
		await friendPage.getByRole('button', { name: 'Create account', exact: true }).tap();

		await friendPage.waitForURL((url) => !url.pathname.startsWith('/join'));
		await friendPage.goto('/recipes');
		await expect(friendPage).toHaveURL(/\/recipes$/);

		await friendPage.goto(link);
		await expect(
			friendPage.getByRole('heading', { name: 'This link is no longer valid', exact: true })
		).toBeVisible();
		await friend.close();
	});
});
