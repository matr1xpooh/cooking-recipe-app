import { describe, it, expect } from 'vitest';
import { legacyRecipe } from './legacy-local';
import type { Recipe } from './recipe';

const recipe: Recipe = {
	id: 'r1',
	title: 'Soup',
	sourceUrl: null,
	sourceStart: null,
	ingredients: ['water'],
	steps: ['Boil'],
	notes: '',
	images: [],
	source: 'typed',
	tags: [],
	createdAt: '2026-11-07T10:00:00.000Z',
	archived: false
};

describe('legacyRecipe', () => {
	it('turns the old single-screenshot flag into the image legacy', () => {
		expect(legacyRecipe({ ...recipe, hasImage: true }).images).toEqual(['legacy']);
	});

	it('keeps an images list as it is', () => {
		expect(legacyRecipe({ ...recipe, images: ['a1'] }).images).toEqual(['a1']);
	});

	it('gives no image when there is neither a flag nor an images list', () => {
		expect(legacyRecipe({ ...recipe, hasImage: false }).images).toEqual([]);
		expect(legacyRecipe(recipe).images).toEqual([]);
	});
});
