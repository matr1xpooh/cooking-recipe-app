import { isHeading, isNote } from './ingredient-lines';
import { findAmounts, readAmount, RANGE_SEPARATOR } from './scale';

/**
 * Showing an ingredient's quantities in the metric system (kg, g, l, ml, m, cm) or the US customary
 * system (oz, fl oz, inches), or as written. Only units of the other system change: a metric
 * recipe read in US units turns "500 g" into "17.6 oz", and a US recipe read in metric turns
 * "8 oz" into "225 g". Pounds always become kilograms or grams.
 *
 * Mass and volume convert exactly. Volumes count as water when a weight is needed, so
 * "250 ml" of milk is 250 g, which is close for liquids but not for flour or sugar; the
 * module never converts dry ingredients from volume to weight. Counts ("2 eggs") and
 * lines without a quantity are left as written, and so are teaspoons, tablespoons and cups in the
 * US system, which are US units.
 */

/** Which system to show: metric (the default), US customary, or the quantities as written. */
export type UnitSystem = 'metric' | 'us' | 'written';

export const DEFAULT_UNIT_SYSTEM: UnitSystem = 'metric';

type Dimension = 'mass' | 'volume' | 'length';

/** A unit word and what it is measured in. The base is grams, millilitres or centimetres. */
interface Unit {
	dimension: Dimension;
	base: number;
	origin: 'metric' | 'us';
	/** Pounds: always written in kilograms or grams, whichever system is shown. */
	alwaysMetric?: boolean;
}

const GRAMS_PER_OUNCE = 28.3495;
const ML_PER_FL_OUNCE = 29.5735;
const CM_PER_INCH = 2.54;

const metric = (dimension: Dimension, base: number): Unit => ({
	dimension,
	base,
	origin: 'metric'
});
const us = (dimension: Dimension, base: number): Unit => ({ dimension, base, origin: 'us' });

/** Unit words, lowercase, without dots. */
const UNITS: Record<string, Unit> = {
	g: metric('mass', 1),
	gr: metric('mass', 1),
	gram: metric('mass', 1),
	grams: metric('mass', 1),
	gramo: metric('mass', 1),
	gramos: metric('mass', 1),
	г: metric('mass', 1),
	гр: metric('mass', 1),
	грамм: metric('mass', 1),
	грамма: metric('mass', 1),
	граммов: metric('mass', 1),
	kg: metric('mass', 1000),
	kilo: metric('mass', 1000),
	kilos: metric('mass', 1000),
	kilogram: metric('mass', 1000),
	kilograms: metric('mass', 1000),
	кг: metric('mass', 1000),
	килограмм: metric('mass', 1000),
	килограмма: metric('mass', 1000),
	ml: metric('volume', 1),
	мл: metric('volume', 1),
	mililitro: metric('volume', 1),
	mililitros: metric('volume', 1),
	миллилитр: metric('volume', 1),
	миллилитра: metric('volume', 1),
	миллилитров: metric('volume', 1),
	l: metric('volume', 1000),
	л: metric('volume', 1000),
	litre: metric('volume', 1000),
	litres: metric('volume', 1000),
	liter: metric('volume', 1000),
	liters: metric('volume', 1000),
	litro: metric('volume', 1000),
	litros: metric('volume', 1000),
	литр: metric('volume', 1000),
	литра: metric('volume', 1000),
	литров: metric('volume', 1000),
	mm: metric('length', 0.1),
	cm: metric('length', 1),
	m: metric('length', 100),
	metre: metric('length', 100),
	metres: metric('length', 100),
	meter: metric('length', 100),
	meters: metric('length', 100),
	oz: us('mass', GRAMS_PER_OUNCE),
	ounce: us('mass', GRAMS_PER_OUNCE),
	ounces: us('mass', GRAMS_PER_OUNCE),
	lb: { dimension: 'mass', base: 453.592, origin: 'us', alwaysMetric: true },
	lbs: { dimension: 'mass', base: 453.592, origin: 'us', alwaysMetric: true },
	pound: { dimension: 'mass', base: 453.592, origin: 'us', alwaysMetric: true },
	pounds: { dimension: 'mass', base: 453.592, origin: 'us', alwaysMetric: true },
	'fl oz': us('volume', ML_PER_FL_OUNCE),
	tsp: us('volume', 5),
	teaspoon: us('volume', 5),
	teaspoons: us('volume', 5),
	tbsp: us('volume', 15),
	tablespoon: us('volume', 15),
	tablespoons: us('volume', 15),
	cup: us('volume', 240),
	cups: us('volume', 240),
	inch: us('length', CM_PER_INCH),
	inches: us('length', CM_PER_INCH),
	ft: us('length', 30.48),
	foot: us('length', 30.48),
	feet: us('length', 30.48)
};

/** A unit word right after an amount, with an optional dot: "g", "oz.", "fl oz", "l". */
const UNIT_AFTER = /^\s*((?:fl\.?\s+)?[\p{L}]+)\.?(?![\p{L}])/u;

/** The unit's key in UNITS: lowercase, no dots, single spaces. */
function unitKey(word: string): string {
	return word.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
}

/** Grams, or millilitres: whole, and nearest 5 from 100 up, as a cook would measure them. */
function roundMetricSmall(value: number): string {
	return String(value >= 100 ? Math.round(value / 5) * 5 : Math.round(value));
}

function oneDecimal(value: number): string {
	return String(Math.round(value * 10) / 10);
}

function twoDecimals(value: number): string {
	return String(Math.round(value * 100) / 100);
}

/** How the converted numbers are written: the suffix, and a formatter for each base value. */
interface Output {
	suffix: string;
	format: (base: number) => string;
}

/** Metric output, chosen by the first number of a range: 1 kg or more is kilograms, and so on. */
function metricOutput(dimension: Dimension, firstBase: number): Output {
	switch (dimension) {
		case 'mass':
			return firstBase >= 1000
				? { suffix: ' kg', format: (b) => twoDecimals(b / 1000) }
				: { suffix: ' g', format: roundMetricSmall };
		case 'volume':
			return firstBase >= 1000
				? { suffix: ' l', format: (b) => twoDecimals(b / 1000) }
				: { suffix: ' ml', format: roundMetricSmall };
		case 'length':
			return firstBase >= 100
				? { suffix: ' m', format: (b) => twoDecimals(b / 100) }
				: {
						suffix: ' cm',
						format: (b) => (b >= 10 ? String(Math.round(b)) : oneDecimal(b))
					};
	}
}

/** US output: ounces, fluid ounces, and inches to the nearest quarter. */
function usOutput(dimension: Dimension): Output {
	switch (dimension) {
		case 'mass':
			return { suffix: ' oz', format: (b) => oneDecimal(b / GRAMS_PER_OUNCE) };
		case 'volume':
			return { suffix: ' fl oz', format: (b) => oneDecimal(b / ML_PER_FL_OUNCE) };
		case 'length':
			return { suffix: ' in', format: (b) => String(Math.round((b / CM_PER_INCH) * 4) / 4) };
	}
}

/**
 * The line with its quantities in the chosen system. Other amounts are not changed, and a unit
 * already in the chosen system stays as it is.
 */
export function convertUnits(line: string, system: UnitSystem): string {
	if (system === 'written' || isHeading(line) || isNote(line)) return line;
	let out = '';
	let last = 0;
	for (const found of findAmounts(line)) {
		const after = line.slice(found.end).match(UNIT_AFTER);
		const unit = UNITS[unitKey(after?.[1] ?? '')];
		if (!unit) continue;

		// Pounds always go metric. Otherwise a unit converts only when it is in the other system.
		const toMetric = system === 'metric' || unit.alwaysMetric === true;
		if ((unit.origin === 'us') !== toMetric) continue;

		// A range ("500-600 g") converts both of its ends, in the unit the first number calls for.
		const parts = found.text.split(RANGE_SEPARATOR);
		const first = readAmount(parts[0] ?? '');
		if (!first) continue;
		const output = toMetric
			? metricOutput(unit.dimension, first.value * unit.base)
			: usOutput(unit.dimension);
		const converted = parts
			.map((part) => {
				const amount = readAmount(part);
				return amount ? output.format(amount.value * unit.base) : part;
			})
			.join('');
		out += line.slice(last, found.start) + converted + output.suffix;
		last = found.end + (after?.[0].length ?? 0);
	}
	return out + line.slice(last);
}
