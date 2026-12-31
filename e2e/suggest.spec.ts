import { test, expect } from '@playwright/test';
import { addRecipe, moreItem } from './helpers';

/** The weekly suggestion card on the recipe list. */
function suggestion(page: import('@playwright/test').Page) {
	return page.getByRole('region', { name: 'Suggested this week', exact: true });
}

test('marking the suggestion cooked moves it on, and the choice survives a reload', async ({
	page
}) => {
	await addRecipe(page, 'Suggest soup');
	await addRecipe(page, 'Suggest stew');

	await page.goto('/recipes');
	await page.waitForLoadState('networkidle');
	const first = (await suggestion(page).getByRole('link').textContent()) ?? '';
	expect(first).not.toBe('');

	await suggestion(page).getByRole('button', { name: 'Mark cooked', exact: true }).tap();
	await expect(suggestion(page).getByRole('link')).not.toHaveText(first);
	const second = (await suggestion(page).getByRole('link').textContent()) ?? '';

	await page.reload();
	await page.waitForLoadState('networkidle');
	await expect(suggestion(page).getByRole('link')).toHaveText(second);
});

test('Not now moves the suggestion to another recipe', async ({ page }) => {
	await addRecipe(page, 'Skip soup');
	await addRecipe(page, 'Skip stew');

	await page.goto('/recipes');
	await page.waitForLoadState('networkidle');
	const first = (await suggestion(page).getByRole('link').textContent()) ?? '';

	await suggestion(page).getByRole('button', { name: 'Not now', exact: true }).tap();
	await expect(suggestion(page).getByRole('link')).not.toHaveText(first);
});

test('a recipe marked cooked on its page shows the date', async ({ page }) => {
	await addRecipe(page, 'Cooked soup');

	await page.getByRole('button', { name: 'Mark cooked', exact: true }).tap();
	await expect(page.getByText(/Cooked on|Cocinada el|Cuinada el|Приготовлено/)).toBeVisible();
});

test('a season chosen in edit mode is saved and still there after a reload', async ({ page }) => {
	await addRecipe(page, 'Season soup');

	await moreItem(page, 'Edit recipe');
	await page.getByLabel('Season', { exact: false }).selectOption('warm');
	await page.getByRole('button', { name: 'Done', exact: true }).tap();

	await page.reload();
	await page.waitForLoadState('networkidle');
	await moreItem(page, 'Edit recipe');
	await expect(page.getByLabel('Season', { exact: false })).toHaveValue('warm');
});
