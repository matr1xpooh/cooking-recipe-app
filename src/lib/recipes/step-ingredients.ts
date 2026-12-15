import { headingText, isHeading, isNote } from './ingredient-lines.js';

/**
 * An ingredient used in a step: its position in the ingredient list, and whether the step says
 * "the rest of" it. The position lets the caller show the line in any language.
 */
export interface StepIngredient {
	index: number;
	remaining: boolean;
}

/**
 * The ingredient's name: the words before the first amount. "Творог 12 % 750 г" gives "Творог",
 * "Яйца 4 шт." gives "Яйца".
 */
export function ingredientName(line: string): string {
	const words = line.trim().split(/\s+/);
	// Lines written "2 eggs" or "1¼ cups – 300 ml cream" start with the amount: skip it.
	let i = 0;
	while (i < words.length && isAmountWord(words[i] ?? '')) i++;
	const name: string[] = [];
	for (; i < words.length; i++) {
		const word = words[i] ?? '';
		// A digit or a note in brackets ends the name: "Salt (for Broccoli)" is "Salt".
		if (/\d/.test(word) || word.startsWith('(')) break;
		name.push(word);
		if (word.endsWith(',')) break;
	}
	return name.join(' ');
}

const UNIT = /^(tsp|tbsp|cups?|g|kg|ml|l|lb|lbs|oz|pcs?|pieces?|cloves?|cans?|sticks?)\.?$/i;

/** An amount or a unit at the start of an ingredient line, such as "2", "1¼", "–", "tbsp". */
function isAmountWord(word: string): boolean {
	return (
		/\d/.test(word) ||
		/^[–—-]$/.test(word) ||
		/^[½¼¾⅓⅔⅛]$/.test(word) ||
		UNIT.test(word) ||
		FILLER.test(word)
	);
}

/** Words before the name that do not say what it is: "Optionally, 4 strips of bacon". */
const FILLER = /^(optionally,?|about|some|of|a|an|strips?|slices?)$/i;

function normalize(text: string): string {
	return text.toLowerCase().replace(/ё/g, 'е');
}

/** The words of a text, without punctuation or digits. */
function words(text: string): string[] {
	return normalize(text)
		.split(/[^\p{L}]+/u)
		.filter((w) => w.length > 0);
}

/** The words and numbers of a step, with punctuation removed. */
function tokens(text: string): string[] {
	return normalize(text)
		.split(/[\s,.;:!?()«»"“”]+/u)
		.filter((t) => t.length > 0);
}

/**
 * Words that say how an ingredient is prepared, not what it is. They are left out of the name, so
 * "grated Gruyère" is matched by "Gruyère", not by a step's "grate".
 */
const PREPARATION = new Set([
	'grated',
	'chopped',
	'sliced',
	'diced',
	'minced',
	'beaten',
	'melted',
	'fresh',
	'freshly',
	'cracked',
	'halved',
	'pitted',
	'wilted',
	'coarsely',
	'finely',
	'large',
	'small',
	'thickened',
	'heavy',
	'dried',
	'extra',
	'plus',
	'taste',
	'topping',
	'rinsed',
	'drained',
	'crumbled',
	'натертый',
	'нарезанный',
	'рубленый',
	'измельченный',
	'свежий'
]);

/**
 * Parts of a name that are looked for in a step. Only the first four letters of each word are
 * kept, so endings and related forms match: "масло" and "масла", "желток" and "желтки".
 * Words of three letters or fewer are kept whole. Short words such as "и" are skipped.
 */
function stems(name: string): string[] {
	return words(name)
		.filter((w) => w.length >= 3 && !PREPARATION.has(w))
		.map((w) => (w.length >= 4 ? w.slice(0, 4) : w));
}

/**
 * Phrases that mean "the rest of it". Each language is checked, because the steps are matched in
 * the language the recipe was written in, which is not always the interface language.
 */
const REMAINING: RegExp[] = [
	/\bremaining\b|\bthe rest\b|\brest of\b/i,
	/\brestante|\bel resto\b|\bsobrante|\blo que queda\b/i,
	/\brestant\b|\bel resta\b|\bla resta\b/i,
	/остав(ш|лось|ше)|остат(ок|ки|ков)/i
];

/** True when a step refers to what is left of an ingredient from an earlier step. */
export function mentionsRemaining(step: string): boolean {
	return REMAINING.some((pattern) => pattern.test(step));
}

/** Indexes of the tokens that name one of the stems. */
function nameHits(toks: string[], parts: string[]): number[] {
	const hits: number[] = [];
	toks.forEach((token, i) => {
		const letters = token.replace(/[^\p{L}]/gu, '');
		if (parts.some((stem) => letters.startsWith(stem))) hits.push(i);
	});
	return hits;
}

/**
 * Indexes of the tokens that are one of the stems, or that are a stem with a short ending ("stock" for
 * "stoc"). Used where a match must be strong: "stocking" does not claim "salt" for the chicken stock.
 */
function closeHits(toks: string[], parts: string[]): number[] {
	return toks.flatMap((token, i) => {
		const letters = token.replace(/[^\p{L}]/gu, '');
		const close = parts.some(
			(stem) => letters.startsWith(stem) && letters.length - stem.length <= 2
		);
		return close ? [i] : [];
	});
}

/** True when a number is written next to the ingredient, such as "200 г сахара" or "2 eggplants". */
function amountNear(toks: string[], index: number): boolean {
	for (let i = Math.max(0, index - 3); i <= Math.min(toks.length - 1, index + 3); i++) {
		if (i !== index && /\d/.test(toks[i] ?? '')) return true;
	}
	return false;
}

/** Words that link a heading to a step but do not say what the section is: "For the Stir-fry". */
const SECTION_STOP_WORDS = new Set([
	'for',
	'the',
	'a',
	'an',
	'of',
	'with',
	'and',
	'to',
	'in',
	'on',
	'by',
	'or'
]);

/** The stems of a heading's words, without the stop words. */
function headingStems(heading: string): string[] {
	return words(heading)
		.filter((w) => w.length >= 3 && !SECTION_STOP_WORDS.has(w))
		.map((w) => (w.length >= 4 ? w.slice(0, 4) : w));
}

/**
 * The heading whose words the step names most, such as "Beef Marinade" for "Combine beef ...
 * marinate". Null when the step names none of them.
 */
function sectionOf(toks: string[], headings: string[]): string | null {
	let best: string | null = null;
	let bestScore = 0;
	for (const heading of headings) {
		const score = headingStems(heading).filter((stem) => nameHits(toks, [stem]).length > 0).length;
		if (score > bestScore) {
			best = heading;
			bestScore = score;
		}
	}
	return best;
}

/**
 * The stems each ingredient name is matched by, keyed by the normalized name. A word shared with
 * another name ("sauce" in "oyster sauce" and "light soy sauce") does not identify the ingredient,
 * so the name's other words are used. When every word is shared, all of them are used.
 */
/** The stems that identify an ingredient, and the ones it shares with other ingredient names. */
interface NameParts {
	distinctive: string[];
	shared: string[];
}

function matchParts(names: string[]): Map<string, NameParts> {
	const stemsOf = new Map<string, string[]>();
	for (const name of names) {
		const key = normalize(name);
		if (!stemsOf.has(key)) stemsOf.set(key, stems(name));
	}
	const namesWith = new Map<string, number>();
	for (const list of stemsOf.values()) {
		for (const stem of new Set(list)) namesWith.set(stem, (namesWith.get(stem) ?? 0) + 1);
	}
	const result = new Map<string, NameParts>();
	for (const [key, list] of stemsOf) {
		result.set(key, {
			distinctive: list.filter((stem) => namesWith.get(stem) === 1),
			shared: list.filter((stem) => (namesWith.get(stem) ?? 0) > 1)
		});
	}
	return result;
}

/**
 * The ingredients each step uses, in list order, as positions in the ingredient list. Headings and
 * notes are skipped.
 *
 * A name is matched by its distinctive words (see matchParts). When the same name sits under two
 * headings (soy sauce for the marinade and for the stir-fry), a portion under a heading is used only
 * by a step whose section is that heading: the one whose words the step names most, such as
 * "marinate" for "Beef Marinade".
 *
 * An ingredient is shown at the first step that names it. A later step names it again as the same
 * item, so it is not shown again. It is shown again only when the step says "remaining" or gives a
 * new amount next to the name. The same name under the same heading counts as one ingredient.
 */
export function ingredientsPerStep(steps: string[], ingredientLines: string[]): StepIngredient[][] {
	// Each ingredient line with the heading it sits under, if any.
	const entries: { index: number; heading: string | null; line: string }[] = [];
	let heading: string | null = null;
	ingredientLines.forEach((line, index) => {
		if (isHeading(line)) {
			heading = normalize(headingText(line));
			return;
		}
		if (isNote(line)) return;
		entries.push({ index, heading, line });
	});

	// A name under more than one heading is ambiguous (soy sauce for the marinade and the stir-fry),
	// so there the step's section decides which portion it uses.
	const headingsOf = new Map<string, Set<string | null>>();
	for (const entry of entries) {
		const name = normalize(ingredientName(entry.line));
		const set = headingsOf.get(name) ?? new Set<string | null>();
		set.add(entry.heading);
		headingsOf.set(name, set);
	}
	const headings = [
		...new Set(entries.map((e) => e.heading).filter((h): h is string => h !== null))
	];
	const partsOf = matchParts(entries.map((e) => ingredientName(e.line)));

	const seen = new Set<string>();
	return steps.map((step) => {
		const toks = tokens(step);
		const remaining = mentionsRemaining(step);
		const section = sectionOf(toks, headings);
		// Shared words of the names this step names distinctively. A shared word such as "sauce"
		// then does not link another ingredient with that word, such as oyster sauce.
		const claimed = new Set<string>();
		for (const entry of entries) {
			const parts = partsOf.get(normalize(ingredientName(entry.line)));
			if (parts && closeHits(toks, parts.distinctive).length > 0) {
				for (const stem of parts.shared) claimed.add(stem);
			}
		}
		const used: StepIngredient[] = [];
		for (const entry of entries) {
			const name = normalize(ingredientName(entry.line));
			const parts = partsOf.get(name);
			if (!parts) continue;
			const ambiguous = (headingsOf.get(name)?.size ?? 0) > 1;
			if (ambiguous && entry.heading !== null && section !== entry.heading) continue;
			const distinctiveHits = nameHits(toks, parts.distinctive);
			const sharedHits = nameHits(toks, parts.shared);
			if (distinctiveHits.length === 0) {
				if (sharedHits.length === 0) continue;
				// A shared word that another ingredient claims still links this one when a number is written
				// next to it: "200 г сахара" is plain sugar.
				const amountGiven = sharedHits.some((i) => amountNear(toks, i));
				if (parts.shared.some((stem) => claimed.has(stem)) && !amountGiven) continue;
			}
			const hits = distinctiveHits.length > 0 ? distinctiveHits : sharedHits;
			if (hits.length === 0) continue;
			const key = `${entry.heading ?? ''}|${normalize(ingredientName(entry.line))}`;
			if (!seen.has(key)) {
				seen.add(key);
				used.push({ index: entry.index, remaining });
			} else if (remaining) {
				used.push({ index: entry.index, remaining: true });
			} else if (hits.some((i) => amountNear(toks, i))) {
				used.push({ index: entry.index, remaining: false });
			}
		}
		return used;
	});
}
