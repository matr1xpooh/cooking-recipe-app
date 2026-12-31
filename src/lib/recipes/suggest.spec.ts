import { describe, expect, it } from 'vitest';
import type { Recipe } from './recipe';
import { isSeason, pickSuggestion, seasonsFor } from './suggest';

function recipe(id: string, extra: Partial<Recipe> = {}): Recipe {
	return {
		id,
		title: id,
		sourceUrl: null,
		sourceStart: null,
		ingredients: [],
		steps: [],
		notes: '',
		images: [],
		source: 'typed',
		tags: [],
		createdAt: '2026-01-01T00:00:00.000Z',
		archived: false,
		season: 'any',
		cookedAt: null,
		notNowAt: null,
		...extra
	};
}

/** A mid-month date in the given month (1 to 12), at noon local time. */
function inMonth(month: number): Date {
	return new Date(2026, month - 1, 15, 12, 0, 0);
}

describe('seasonsFor', () => {
	it('suggests cold-weather and any recipes from November to March', () => {
		for (const month of [11, 12, 1, 2, 3]) {
			expect(seasonsFor(month)).toEqual(['cold', 'any']);
		}
	});

	it('suggests warm-weather and any recipes from June to September', () => {
		for (const month of [6, 7, 8, 9]) {
			expect(seasonsFor(month)).toEqual(['warm', 'any']);
		}
	});

	it('allows every season in April, May and October', () => {
		for (const month of [4, 5, 10]) {
			expect(seasonsFor(month)).toEqual(['cold', 'warm', 'any']);
		}
	});
});

describe('isSeason', () => {
	it('accepts the three seasons and rejects anything else', () => {
		expect(isSeason('cold')).toBe(true);
		expect(isSeason('warm')).toBe(true);
		expect(isSeason('any')).toBe(true);
		expect(isSeason('summer')).toBe(false);
		expect(isSeason(undefined)).toBe(false);
	});
});

describe('pickSuggestion', () => {
	it('returns null for an empty library', () => {
		expect(pickSuggestion([], inMonth(1))).toBeNull();
	});

	it('suggests a recipe that was never cooked before one that was', () => {
		const cooked = recipe('cooked', { cookedAt: '2026-01-05T10:00:00.000Z' });
		const fresh = recipe('fresh');
		expect(pickSuggestion([cooked, fresh], inMonth(4))?.id).toBe('fresh');
	});

	it('suggests the least recently cooked recipe among those cooked', () => {
		const recent = recipe('recent', { cookedAt: '2026-03-01T10:00:00.000Z' });
		const old = recipe('old', { cookedAt: '2025-12-01T10:00:00.000Z' });
		expect(pickSuggestion([recent, old], inMonth(4))?.id).toBe('old');
	});

	it('moves a recipe put off with "Not now" to the back of the rotation', () => {
		const put = recipe('put', { notNowAt: '2026-03-20T10:00:00.000Z' });
		const other = recipe('other', { cookedAt: '2026-02-01T10:00:00.000Z' });
		expect(pickSuggestion([put, other], inMonth(4))?.id).toBe('other');
	});

	it('brings back a put-off recipe once the other one is put off more recently', () => {
		const first = recipe('first');
		const second = recipe('second');
		const afterFirstNotNow = [{ ...first, notNowAt: '2026-04-10T10:00:00.000Z' }, second];
		expect(pickSuggestion(afterFirstNotNow, inMonth(4))?.id).toBe('second');
		const afterSecondNotNow = [
			{ ...first, notNowAt: '2026-04-10T10:00:00.000Z' },
			{ ...second, notNowAt: '2026-04-11T10:00:00.000Z' }
		];
		expect(pickSuggestion(afterSecondNotNow, inMonth(4))?.id).toBe('first');
	});

	it('uses whichever of cooked or "Not now" is later', () => {
		const both = recipe('both', {
			cookedAt: '2026-01-01T10:00:00.000Z',
			notNowAt: '2026-03-01T10:00:00.000Z'
		});
		const other = recipe('other', { cookedAt: '2026-02-01T10:00:00.000Z' });
		expect(pickSuggestion([both, other], inMonth(4))?.id).toBe('other');
	});

	it('suggests a cold-weather recipe in a cold month and skips warm-weather ones', () => {
		const warm = recipe('warm', { season: 'warm' });
		const cold = recipe('cold', { season: 'cold' });
		expect(pickSuggestion([warm, cold], inMonth(1))?.id).toBe('cold');
	});

	it('suggests a warm-weather recipe in a warm month and skips cold-weather ones', () => {
		const warm = recipe('warm', { season: 'warm' });
		const cold = recipe('cold', { season: 'cold' });
		expect(pickSuggestion([warm, cold], inMonth(7))?.id).toBe('warm');
	});

	it('treats a recipe with no season as any', () => {
		const old = { ...recipe('old') };
		delete (old as Partial<Recipe>).season;
		const warm = recipe('warm', { season: 'warm' });
		expect(pickSuggestion([warm, old], inMonth(1))?.id).toBe('old');
	});

	it('falls back to any recipes, then the least recently touched, when no season matches', () => {
		const cold = recipe('cold', { season: 'cold', cookedAt: '2026-01-01T10:00:00.000Z' });
		const warm = recipe('warm', { season: 'warm', cookedAt: '2025-06-01T10:00:00.000Z' });
		// Warm month: the cold recipe matches nothing, so the warm one is the least recently touched.
		expect(pickSuggestion([cold, warm], inMonth(7))?.id).toBe('warm');
	});

	it('never suggests an archived recipe', () => {
		const archived = recipe('archived', { archived: true });
		const shown = recipe('shown', { cookedAt: '2026-01-01T10:00:00.000Z' });
		expect(pickSuggestion([archived, shown], inMonth(4))?.id).toBe('shown');
	});

	it('drops a recipe out of the next suggestion once it is cooked', () => {
		const before = [recipe('a'), recipe('b')];
		const first = pickSuggestion(before, inMonth(4));
		const after = before.map((r) =>
			r.id === first?.id ? { ...r, cookedAt: '2026-04-15T12:00:00.000Z' } : r
		);
		expect(pickSuggestion(after, inMonth(4))?.id).not.toBe(first?.id);
	});

	it('is the same for the same recipes and date', () => {
		const recipes = [recipe('b'), recipe('a')];
		expect(pickSuggestion(recipes, inMonth(4))?.id).toBe(pickSuggestion(recipes, inMonth(4))?.id);
	});
});
