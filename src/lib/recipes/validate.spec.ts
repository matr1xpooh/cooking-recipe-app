import { describe, it, expect } from 'vitest';
import { decodeRecipeText, isRecipe, normalizeRecipe } from './validate';

const recipe = {
	id: '1',
	title: 'Soup',
	sourceUrl: null,
	sourceStart: null,
	ingredients: ['water'],
	steps: ['Boil'],
	createdAt: '2026-11-07T10:00:00.000Z',
	archived: false
};

describe('isRecipe', () => {
	it('accepts a recipe, with or without the newer optional fields', () => {
		expect(isRecipe(recipe)).toBe(true);
		expect(isRecipe({ ...recipe, notes: 'x', images: ['legacy'], source: 'web' })).toBe(true);
	});

	it('rejects malformed values', () => {
		expect(isRecipe({ ...recipe, id: 5 })).toBe(false);
		expect(isRecipe({ ...recipe, source: 'elsewhere' })).toBe(false);
		expect(isRecipe(null)).toBe(false);
	});
});

describe('normalizeRecipe tags', () => {
	it('keeps tags when they are present', () => {
		expect(normalizeRecipe({ ...recipe, tags: ['fish', 'soup'] } as never).tags).toEqual([
			'fish',
			'soup'
		]);
	});
});

describe('decodeRecipeText', () => {
	it('stores apostrophes and ampersands as characters in every text field', () => {
		const recipe = normalizeRecipe({
			id: 'abc',
			title: 'Cook&#39;s &amp; friends',
			sourceUrl: null,
			sourceStart: null,
			ingredients: ['Don&#39;t skip the salt'],
			steps: ['If you don&#x27;t have a burner&#8230;'],
			notes: 'Bob&apos;s tip',
			images: [],
			source: 'typed',
			tags: [],
			createdAt: '2026-11-13T00:00:00.000Z',
			archived: false
		});
		const decoded = decodeRecipeText(recipe);
		expect(decoded.title).toBe("Cook's & friends");
		expect(decoded.ingredients).toEqual(["Don't skip the salt"]);
		expect(decoded.steps).toEqual(["If you don't have a burner\u2026"]);
		expect(decoded.notes).toBe("Bob's tip");
	});

	it('leaves text without character references unchanged', () => {
		const recipe = normalizeRecipe({
			id: 'abc',
			title: 'Plain title',
			sourceUrl: null,
			sourceStart: null,
			ingredients: ['1 egg'],
			steps: ['Beat it'],
			notes: '',
			images: [],
			source: 'typed',
			tags: [],
			createdAt: '2026-11-13T00:00:00.000Z',
			archived: false
		});
		expect(decodeRecipeText(recipe)).toEqual(recipe);
	});
});

describe('translation lines keep their place', () => {
	it('replaces one stored line and keeps its heading and note markers', async () => {
		const { replaceLine, displayText } = await import('./translation-fields');
		const fields = {
			title: 'T',
			ingredients: ['# Sauce', '2 eggs', '> - whisked', '1 cup flour'],
			steps: ['Mix', '> keep cool'],
			notes: 'n'
		};
		const edited = replaceLine(fields, 'ingredients', 0, 'Dressing');
		expect(edited.ingredients).toEqual(['# Dressing', '2 eggs', '> - whisked', '1 cup flour']);
		expect(replaceLine(fields, 'ingredients', 2, 'beaten')).toEqual({
			...fields,
			ingredients: ['# Sauce', '2 eggs', '> - beaten', '1 cup flour']
		});
		expect(replaceLine(fields, 'steps', 1, 'chill well').steps).toEqual(['Mix', '> chill well']);
		expect(displayText('# Sauce')).toBe('Sauce');
		expect(displayText('> keep cool')).toBe('keep cool');
	});

	it('writing back what is shown changes nothing', async () => {
		const { replaceLine, displayText } = await import('./translation-fields');
		const fields = {
			title: 'T',
			ingredients: ['# Sauce', '2 eggs', '> - whisked'],
			steps: ['Mix', '> keep cool'],
			notes: 'n'
		};
		let out = fields;
		fields.ingredients.forEach((line, i) => {
			out = replaceLine(out, 'ingredients', i, displayText(line));
		});
		fields.steps.forEach((line, i) => {
			out = replaceLine(out, 'steps', i, displayText(line));
		});
		expect(out).toEqual(fields);
	});
});

describe('normalizeRecipe rotation fields', () => {
	it('gives an older recipe the season any and no cooked or not-now dates', () => {
		const normalized = normalizeRecipe({ ...recipe } as never);
		expect(normalized.season).toBe('any');
		expect(normalized.cookedAt).toBeNull();
		expect(normalized.notNowAt).toBeNull();
	});

	it('keeps a valid season and dates', () => {
		const normalized = normalizeRecipe({
			...recipe,
			season: 'warm',
			cookedAt: '2026-06-01T10:00:00.000Z',
			notNowAt: '2026-06-08T10:00:00.000Z'
		} as never);
		expect(normalized.season).toBe('warm');
		expect(normalized.cookedAt).toBe('2026-06-01T10:00:00.000Z');
		expect(normalized.notNowAt).toBe('2026-06-08T10:00:00.000Z');
	});

	it('drops an unknown season and a date that is not a time', () => {
		const normalized = normalizeRecipe({
			...recipe,
			season: 'summer',
			cookedAt: 'yesterday'
		} as never);
		expect(normalized.season).toBe('any');
		expect(normalized.cookedAt).toBeNull();
	});
});
