import { describe, expect, it } from 'vitest';
import { convertWeights } from './units';

describe('convertWeights to ounces', () => {
	it('converts grams and kilograms to ounces', () => {
		expect(convertWeights('500 g carne picada', 'oz')).toBe('17.6 oz carne picada');
		expect(convertWeights('1.5 kg de pollo', 'oz')).toBe('52.9 oz de pollo');
	});

	it('converts both ends of a range', () => {
		expect(convertWeights('300-400 g harina', 'oz')).toBe('10.6-14.1 oz harina');
	});

	it('leaves volumes, counts and lines without a weight as written', () => {
		expect(convertWeights('2 tbsp. Cooking oil', 'oz')).toBe('2 tbsp. Cooking oil');
		expect(convertWeights('2 huevos', 'oz')).toBe('2 huevos');
		expect(convertWeights('Sal', 'oz')).toBe('Sal');
	});

	it('converts pounds to ounces', () => {
		expect(convertWeights('1 lb pork', 'oz')).toBe('16 oz pork');
	});

	it('does not change ounces that are already ounces', () => {
		expect(convertWeights('8 oz beef', 'oz')).toBe('8 oz beef');
	});
});

describe('convertWeights to grams', () => {
	it('converts ounces and pounds to grams, rounded to 5 g from 100 g up', () => {
		expect(convertWeights('8 oz beef flank steak', 'g')).toBe('225 g beef flank steak');
		expect(convertWeights('1 lb pork', 'g')).toBe('455 g pork');
	});

	it('does not change grams that are already grams', () => {
		expect(convertWeights('250 g harina', 'g')).toBe('250 g harina');
	});

	it('keeps the text after the unit', () => {
		expect(convertWeights('4 oz. (115 g) cheese', 'g')).toBe('115 g (115 g) cheese');
	});
});

describe('convertWeights for volumes', () => {
	it('converts millilitres and litres to fluid ounces', () => {
		expect(convertWeights('250 ml leche', 'oz')).toBe('8.5 fl oz leche');
		expect(convertWeights('1 l de caldo', 'oz')).toBe('33.8 fl oz de caldo');
	});

	it('takes volumes as water in grams', () => {
		expect(convertWeights('250 ml leche', 'g')).toBe('250 g leche');
		expect(convertWeights('1 l de agua', 'g')).toBe('1000 g de agua');
	});

	it('leaves tablespoons and cups as written', () => {
		expect(convertWeights('1 cup milk', 'oz')).toBe('1 cup milk');
	});
});

describe('convertWeights with written weights', () => {
	it('returns the line unchanged', () => {
		expect(convertWeights('500 g carne', 'written')).toBe('500 g carne');
	});
});
