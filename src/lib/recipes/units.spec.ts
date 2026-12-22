import { describe, expect, it } from 'vitest';
import { convertUnits, DEFAULT_UNIT_SYSTEM } from './units';

describe('convertUnits in the metric system (the default)', () => {
	it('is the default', () => {
		expect(DEFAULT_UNIT_SYSTEM).toBe('metric');
	});

	it('converts ounces to grams, rounded to 5 g from 100 g up', () => {
		expect(convertUnits('8 oz beef flank steak', 'metric')).toBe('225 g beef flank steak');
		expect(convertUnits('4 oz. (115 g) cheese', 'metric')).toBe('115 g (115 g) cheese');
	});

	it('converts pounds to grams, and to kilograms from 1 kg', () => {
		expect(convertUnits('1 lb pork', 'metric')).toBe('455 g pork');
		expect(convertUnits('3 lb pork', 'metric')).toBe('1.36 kg pork');
	});

	it('converts fluid ounces and US volumes to millilitres', () => {
		expect(convertUnits('8 fl oz milk', 'metric')).toBe('235 ml milk');
		expect(convertUnits('2 tbsp. Cooking oil', 'metric')).toBe('30 ml Cooking oil');
		expect(convertUnits('1 tsp salt', 'metric')).toBe('5 ml salt');
		expect(convertUnits('1 cup milk', 'metric')).toBe('240 ml milk');
	});

	it('converts inches to centimetres and feet to metres', () => {
		expect(convertUnits('2 inch ginger', 'metric')).toBe('5.1 cm ginger');
		expect(convertUnits('10 feet of rope', 'metric')).toBe('3.05 m of rope');
	});

	it('leaves metric units and counts as written', () => {
		expect(convertUnits('250 g harina', 'metric')).toBe('250 g harina');
		expect(convertUnits('1 l de agua', 'metric')).toBe('1 l de agua');
		expect(convertUnits('2 huevos', 'metric')).toBe('2 huevos');
		expect(convertUnits('Sal', 'metric')).toBe('Sal');
	});
});

describe('convertUnits in the US system', () => {
	it('converts grams and kilograms to ounces', () => {
		expect(convertUnits('500 g carne picada', 'us')).toBe('17.6 oz carne picada');
		expect(convertUnits('1.5 kg de pollo', 'us')).toBe('52.9 oz de pollo');
	});

	it('converts both ends of a range', () => {
		expect(convertUnits('300-400 g harina', 'us')).toBe('10.6-14.1 oz harina');
	});

	it('converts millilitres and litres to fluid ounces', () => {
		expect(convertUnits('250 ml leche', 'us')).toBe('8.5 fl oz leche');
		expect(convertUnits('1 l de caldo', 'us')).toBe('33.8 fl oz de caldo');
	});

	it('converts centimetres to inches, to the nearest quarter', () => {
		expect(convertUnits('2 cm ginger', 'us')).toBe('0.75 in ginger');
	});

	it('leaves US units and counts as written', () => {
		expect(convertUnits('8 oz beef', 'us')).toBe('8 oz beef');
		expect(convertUnits('2 tbsp. Cooking oil', 'us')).toBe('2 tbsp. Cooking oil');
		expect(convertUnits('1 cup milk', 'us')).toBe('1 cup milk');
		expect(convertUnits('2 huevos', 'us')).toBe('2 huevos');
	});

	it('still converts pounds to grams or kilograms', () => {
		expect(convertUnits('1 lb pork', 'us')).toBe('455 g pork');
	});
});

describe('convertUnits as written', () => {
	it('returns the line unchanged', () => {
		expect(convertUnits('500 g carne', 'written')).toBe('500 g carne');
		expect(convertUnits('8 oz beef', 'written')).toBe('8 oz beef');
	});
});
