import { describe, expect, it } from 'vitest';
import { extractRecipe, parseDescription } from './import';

/** A page whose schema.org data holds a short list, with the full recipe in the description. */
function page(schema: Record<string, unknown>): string {
	const json = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Recipe', ...schema });
	return `<html><head><script type="application/ld+json">${json}</script></head><body></body></html>`;
}

const description = [
	'Una sopa tradicional, con mucha historia.',
	'',
	'Ingredientes para hacer sopa',
	'2 puerros',
	'1 diente de ajo',
	'Sal',
	'',
	'Cómo hacer sopa',
	'',
	'1.- Para elaborar el caldo, asamos los huesos.',
	'',
	'Elaboración del caldo de pollo',
	'',
	'2.- Coloamos el caldo y reservamos.'
].join('\n');

describe('extractRecipe with a description', () => {
	it('uses the description when the schema lists fewer ingredients and no steps', () => {
		const recipe = extractRecipe(
			page({
				name: 'Sopa',
				recipeIngredient: ['Sal'],
				recipeInstructions: [{ '@type': 'HowToStep', text: '' }],
				description
			})
		);
		expect(recipe?.ingredients).toEqual(['2 puerros', '1 diente de ajo', 'Sal']);
		expect(recipe?.steps).toEqual([
			'Para elaborar el caldo, asamos los huesos.',
			'# Elaboración del caldo de pollo',
			'Coloamos el caldo y reservamos.'
		]);
	});

	it('keeps the schema lists when they are already complete', () => {
		const recipe = extractRecipe(
			page({
				name: 'Sopa',
				recipeIngredient: ['2 puerros', '1 diente de ajo', 'Sal', 'Aceite'],
				recipeInstructions: [{ '@type': 'HowToStep', text: 'Cocer.' }],
				description
			})
		);
		expect(recipe?.ingredients).toEqual(['2 puerros', '1 diente de ajo', 'Sal', 'Aceite']);
		expect(recipe?.steps).toEqual(['Cocer.']);
	});
});

describe('parseDescription in Spanish', () => {
	it('recognizes "Cómo hacer" as the steps heading and drops the numbers "1.-" and "2.-"', () => {
		const parsed = parseDescription(description);
		expect(parsed?.steps[0]).toBe('Para elaborar el caldo, asamos los huesos.');
		expect(parsed?.steps.at(-1)).toBe('Coloamos el caldo y reservamos.');
	});

	it('keeps a number that is part of a quantity', () => {
		const parsed = parseDescription('Ingredientes\n1.5 kg de pollo\n\nPreparación\n1. Cocer.');
		expect(parsed?.ingredients).toEqual(['1.5 kg de pollo']);
		expect(parsed?.steps).toEqual(['Cocer.']);
	});
});
