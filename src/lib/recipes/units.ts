import { isHeading, isNote } from './ingredient-lines';
import { findAmounts, readAmount, RANGE_SEPARATOR } from './scale';

/**
 * Showing an ingredient's weight in grams or in ounces. Only weights change: "500 g" becomes
 * "17.6 oz", and "8 oz" becomes "227 g". Volumes ("2 tbsp"), counts ("2 eggs") and lines
 * without a weight are left as written, because their weight depends on the food.
 */

/** Which weight to show: as written, grams, or ounces. */
export type WeightView = 'written' | 'g' | 'oz';

const GRAMS_PER_OUNCE = 28.3495;

/** Weight units and how many grams one of them is. */
const WEIGHT_UNITS: Record<string, number> = {
	g: 1,
	gr: 1,
	gram: 1,
	grams: 1,
	gramo: 1,
	gramos: 1,
	г: 1,
	гр: 1,
	грамм: 1,
	грамма: 1,
	граммов: 1,
	kg: 1000,
	kilo: 1000,
	kilos: 1000,
	kilogram: 1000,
	kilograms: 1000,
	кг: 1000,
	килограмм: 1000,
	килограмма: 1000,
	oz: GRAMS_PER_OUNCE,
	ounce: GRAMS_PER_OUNCE,
	ounces: GRAMS_PER_OUNCE,
	lb: 453.592,
	lbs: 453.592,
	pound: 453.592,
	pounds: 453.592
};

/** Whether a weight unit is in grams (the metric family) or in ounces and pounds (the imperial one). */
const METRIC_UNITS = new Set([
	'g',
	'gr',
	'gram',
	'grams',
	'gramo',
	'gramos',
	'г',
	'гр',
	'грамм',
	'грамма',
	'граммов',
	'kg',
	'kilo',
	'kilos',
	'kilogram',
	'kilograms',
	'кг',
	'килограмм',
	'килограмма'
]);

/** A weight unit right after an amount, with an optional dot: "g", "oz.", "kg". */
const UNIT_AFTER = /^\s*([\p{L}]+)\.?(?![\p{L}])/u;

function formatOunces(ounces: number): string {
	const rounded = Math.round(ounces * 10) / 10;
	return String(rounded);
}

function formatGrams(grams: number): string {
	// Whole grams, and nearest 5 g from 100 g up, as a cook would weigh them.
	const value = grams >= 100 ? Math.round(grams / 5) * 5 : Math.round(grams);
	return String(value);
}

/** The line with its weights written in the chosen unit. Other amounts are not changed. */
export function convertWeights(line: string, view: WeightView): string {
	if (view === 'written' || isHeading(line) || isNote(line)) return line;
	let out = '';
	let last = 0;
	for (const found of findAmounts(line)) {
		const after = line.slice(found.end).match(UNIT_AFTER);
		const unit = after?.[1]?.toLowerCase() ?? '';
		const unitGrams = WEIGHT_UNITS[unit];
		if (unitGrams === undefined) continue;
		const isMetric = METRIC_UNITS.has(unit);
		// Already in the chosen unit: nothing to convert.
		if ((view === 'g') === isMetric) continue;

		// A range ("500-600 g") converts both of its ends.
		const converted = found.text
			.split(RANGE_SEPARATOR)
			.map((part) => {
				const amount = readAmount(part);
				if (!amount) return part;
				const grams = amount.value * unitGrams;
				return view === 'oz' ? formatOunces(grams / GRAMS_PER_OUNCE) : formatGrams(grams);
			})
			.join('');
		const unitEnd = found.end + (after?.[0].length ?? 0);
		out += line.slice(last, found.start) + converted + (view === 'oz' ? ' oz' : ' g');
		last = unitEnd;
	}
	return out + line.slice(last);
}
