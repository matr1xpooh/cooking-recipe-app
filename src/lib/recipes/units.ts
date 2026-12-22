import { isHeading, isNote } from './ingredient-lines';
import { findAmounts, readAmount, RANGE_SEPARATOR } from './scale';

/**
 * Showing an ingredient's quantities in grams or ounces. Weights convert exactly: "500 g" becomes
 * "17.6 oz", and "8 oz" becomes "227 g". Volumes (ml, l) convert too: in ounces they become fluid
 * ounces ("250 ml" is "8.5 fl oz"), and in grams they are taken as water, 1 ml = 1 g, which is close
 * for milk, stock and oil but not for flour or sugar. Tablespoons, cups, counts and lines without a
 * quantity are left as written.
 */

/** Which unit to show: as written, grams, or ounces. */
export type WeightView = 'written' | 'g' | 'oz';

const GRAMS_PER_OUNCE = 28.3495;
const ML_PER_FL_OUNCE = 29.5735;

type Unit = { kind: 'weight'; grams: number; metric: boolean } | { kind: 'volume'; ml: number };

const METRIC_WEIGHT = { kind: 'weight', metric: true } as const;
const IMPERIAL_WEIGHT = { kind: 'weight', metric: false } as const;
const VOLUME_ML = (ml: number): Unit => ({ kind: 'volume', ml });

/** Units by the word written after the amount. Lowercase. */
const UNITS: Record<string, Unit> = {
	g: { ...METRIC_WEIGHT, grams: 1 },
	gr: { ...METRIC_WEIGHT, grams: 1 },
	gram: { ...METRIC_WEIGHT, grams: 1 },
	grams: { ...METRIC_WEIGHT, grams: 1 },
	gramo: { ...METRIC_WEIGHT, grams: 1 },
	gramos: { ...METRIC_WEIGHT, grams: 1 },
	г: { ...METRIC_WEIGHT, grams: 1 },
	гр: { ...METRIC_WEIGHT, grams: 1 },
	грамм: { ...METRIC_WEIGHT, grams: 1 },
	грамма: { ...METRIC_WEIGHT, grams: 1 },
	граммов: { ...METRIC_WEIGHT, grams: 1 },
	kg: { ...METRIC_WEIGHT, grams: 1000 },
	kilo: { ...METRIC_WEIGHT, grams: 1000 },
	kilos: { ...METRIC_WEIGHT, grams: 1000 },
	kilogram: { ...METRIC_WEIGHT, grams: 1000 },
	kilograms: { ...METRIC_WEIGHT, grams: 1000 },
	кг: { ...METRIC_WEIGHT, grams: 1000 },
	килограмм: { ...METRIC_WEIGHT, grams: 1000 },
	килограмма: { ...METRIC_WEIGHT, grams: 1000 },
	oz: { ...IMPERIAL_WEIGHT, grams: GRAMS_PER_OUNCE },
	ounce: { ...IMPERIAL_WEIGHT, grams: GRAMS_PER_OUNCE },
	ounces: { ...IMPERIAL_WEIGHT, grams: GRAMS_PER_OUNCE },
	lb: { ...IMPERIAL_WEIGHT, grams: 453.592 },
	lbs: { ...IMPERIAL_WEIGHT, grams: 453.592 },
	pound: { ...IMPERIAL_WEIGHT, grams: 453.592 },
	pounds: { ...IMPERIAL_WEIGHT, grams: 453.592 },
	ml: VOLUME_ML(1),
	мл: VOLUME_ML(1),
	mililitro: VOLUME_ML(1),
	mililitros: VOLUME_ML(1),
	миллилитр: VOLUME_ML(1),
	миллилитра: VOLUME_ML(1),
	миллилитров: VOLUME_ML(1),
	l: VOLUME_ML(1000),
	л: VOLUME_ML(1000),
	litre: VOLUME_ML(1000),
	litres: VOLUME_ML(1000),
	liter: VOLUME_ML(1000),
	liters: VOLUME_ML(1000),
	litro: VOLUME_ML(1000),
	litros: VOLUME_ML(1000),
	литр: VOLUME_ML(1000),
	литра: VOLUME_ML(1000),
	литров: VOLUME_ML(1000)
};

/** A unit word right after an amount, with an optional dot: "g", "oz.", "l". */
const UNIT_AFTER = /^\s*([\p{L}]+)\.?(?![\p{L}])/u;

function formatOunces(ounces: number): string {
	return String(Math.round(ounces * 10) / 10);
}

function formatGrams(grams: number): string {
	// Whole grams, and nearest 5 g from 100 g up, as a cook would weigh them.
	const value = grams >= 100 ? Math.round(grams / 5) * 5 : Math.round(grams);
	return String(value);
}

/** The line with its quantities written in the chosen unit. Other amounts are not changed. */
export function convertWeights(line: string, view: WeightView): string {
	if (view === 'written' || isHeading(line) || isNote(line)) return line;
	let out = '';
	let last = 0;
	for (const found of findAmounts(line)) {
		const after = line.slice(found.end).match(UNIT_AFTER);
		const unit = UNITS[after?.[1]?.toLowerCase() ?? ''];
		if (!unit) continue;
		// A weight already in the chosen unit stays as it is: grams for "g", ounces for "oz". Pounds
		// are converted to ounces, so every weight reads in one unit.
		const alreadyChosen =
			unit.kind === 'weight' && (view === 'g' ? unit.metric : unit.grams === GRAMS_PER_OUNCE);
		if (alreadyChosen) continue;

		// A range ("500-600 g") converts both of its ends.
		const converted = found.text
			.split(RANGE_SEPARATOR)
			.map((part) => {
				const amount = readAmount(part);
				if (!amount) return part;
				if (unit.kind === 'weight') {
					const grams = amount.value * unit.grams;
					return view === 'oz' ? formatOunces(grams / GRAMS_PER_OUNCE) : formatGrams(grams);
				}
				const ml = amount.value * unit.ml;
				return view === 'oz' ? formatOunces(ml / ML_PER_FL_OUNCE) : formatGrams(ml);
			})
			.join('');
		const suffix = view === 'g' ? ' g' : unit.kind === 'volume' ? ' fl oz' : ' oz';
		out += line.slice(last, found.start) + converted + suffix;
		last = found.end + (after?.[0].length ?? 0);
	}
	return out + line.slice(last);
}
