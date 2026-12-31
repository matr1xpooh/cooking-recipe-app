import type { Recipe } from './recipe';

/**
 * The weekly suggestion from the library (phase 1). Season comes from the calendar month in the
 * Northern Hemisphere: cold months (November to March) suggest cold-weather and "any" recipes, warm
 * months (June to September) suggest warm-weather and "any" recipes, and spring and autumn allow all
 * three. A recipe marked "any" is always allowed.
 *
 * Among the allowed recipes, the one cooked (or put off with "Not now") longest ago comes first, and a
 * recipe never cooked comes before all of them. When nothing allowed is left, the least recently
 * touched of the rest is suggested.
 */

export type Season = 'cold' | 'warm' | 'any';

export const SEASONS: readonly Season[] = ['cold', 'warm', 'any'];

export function isSeason(value: unknown): value is Season {
	return typeof value === 'string' && (SEASONS as readonly string[]).includes(value);
}

/** The seasons suggested in a month, 1 to 12. */
export function seasonsFor(month: number): Season[] {
	if (month === 11 || month === 12 || month <= 3) return ['cold', 'any'];
	if (month >= 6 && month <= 9) return ['warm', 'any'];
	return ['cold', 'warm', 'any'];
}

/** When the recipe was last touched by the rotation: cooked, or put off. Null when neither. */
function lastTouch(recipe: Recipe): number | null {
	const times = [recipe.cookedAt, recipe.notNowAt]
		.filter((t): t is string => typeof t === 'string')
		.map((t) => Date.parse(t))
		.filter((t) => !Number.isNaN(t));
	return times.length === 0 ? null : Math.max(...times);
}

/**
 * The recipe to suggest now, or null when the library is empty. Recipes marked archived are not
 * suggested.
 */
export function pickSuggestion(recipes: Recipe[], now: Date): Recipe | null {
	const allowed = seasonsFor(now.getMonth() + 1);
	const candidates = recipes.filter((r) => !r.archived);
	if (candidates.length === 0) return null;

	const ranked = [...candidates].sort((a, b) => {
		// Seasonal recipes come first, then the rest.
		const tierA = allowed.includes(a.season ?? 'any') ? 0 : 1;
		const tierB = allowed.includes(b.season ?? 'any') ? 0 : 1;
		if (tierA !== tierB) return tierA - tierB;
		// Never touched first, then the least recently touched.
		const touchA = lastTouch(a);
		const touchB = lastTouch(b);
		if (touchA === null && touchB !== null) return -1;
		if (touchB === null && touchA !== null) return 1;
		if (touchA !== null && touchB !== null && touchA !== touchB) return touchA - touchB;
		return a.id.localeCompare(b.id);
	});
	return ranked[0] ?? null;
}
