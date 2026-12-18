/** Error keys returned by the import endpoint. Mapped to messages in the UI. */
export type ImportErrorKey =
	| 'url_invalid'
	| 'url_not_allowed'
	| 'page_unreachable'
	| 'page_blocked'
	| 'page_too_large'
	| 'no_recipe_found'
	| 'description_not_parsed';

export interface ImportedRecipe {
	title: string;
	ingredients: string[];
	steps: string[];
	/** The recipe's picture, as written on the page (may be relative). */
	image?: string;
}

type Obj = Record<string, unknown>;

const LD_JSON_SCRIPT = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

function isObj(value: unknown): value is Obj {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecipeNode(node: Obj): boolean {
	const type = node['@type'];
	return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'));
}

/** Finds the first schema.org Recipe node, looking through arrays and @graph. */
function findRecipe(data: unknown): Obj | null {
	if (Array.isArray(data)) {
		for (const item of data) {
			const found = findRecipe(item);
			if (found) return found;
		}
		return null;
	}
	if (!isObj(data)) return null;
	if (isRecipeNode(data)) return data;
	if ('@graph' in data) return findRecipe(data['@graph']);
	return null;
}

function stringList(value: unknown): string[] {
	const items = Array.isArray(value) ? value : [value];
	return items
		.filter((item): item is string => typeof item === 'string')
		.map(cleanText)
		.filter((text) => text.length > 0);
}

/** Flattens recipeInstructions: plain strings, HowToStep, and HowToSection (with nested steps). */
function instructions(value: unknown): string[] {
	if (typeof value === 'string') {
		return value
			.split('\n')
			.map(cleanText)
			.filter((text) => text.length > 0);
	}
	if (Array.isArray(value)) return value.flatMap(instructions);
	if (!isObj(value)) return [];
	if (Array.isArray(value.itemListElement)) return instructions(value.itemListElement);
	const text = typeof value.text === 'string' ? value.text : value.name;
	return typeof text === 'string' && cleanText(text) ? [cleanText(text)] : [];
}

/** A picture URL from schema.org: a string, an object with url, or a list of either. */
function imageUrlOf(value: unknown): string | undefined {
	const list = Array.isArray(value) ? value : [value];
	for (const item of list) {
		if (typeof item === 'string' && item.trim().length > 0) return item.trim();
		if (isObj(item) && typeof item.url === 'string' && item.url.trim().length > 0) {
			return item.url.trim();
		}
	}
	return undefined;
}

/** The page's og:image, when it has one. Either attribute order is accepted. */
export function pageImage(html: string): string | undefined {
	const first = html.match(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
	const second = html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
	return (first?.[1] ?? second?.[1])?.trim() || undefined;
}

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

/**
 * Turns HTML character references (&#39;, &#x27;, &amp;) into the characters they stand for.
 * Pages escape apostrophes and quotes in their recipe text; the app shows plain text.
 */
export function decodeEntities(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
		if (body[0] === '#') {
			const code =
				body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : Number(body.slice(1));
			return Number.isInteger(code) && code > 0 && code <= 0x10ffff
				? String.fromCodePoint(code)
				: whole;
		}
		return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
	});
}

/** Removes HTML tags, decodes character references and collapses whitespace. */
function cleanText(text: string): string {
	return decodeEntities(text.replace(/<[^>]*>/g, ' '))
		.replace(/\s+/g, ' ')
		.trim();
}

/**
 * Extracts a recipe from a page's schema.org JSON-LD data.
 * Returns null when the page has no usable recipe.
 */
/**
 * Removes /* *\/ and // comments that are outside strings. Some sites write them inside their
 * JSON-LD, which makes it invalid JSON, so the recipe would be skipped.
 */
export function stripJsonComments(text: string): string {
	let out = '';
	let inString = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (inString) {
			out += c;
			if (c === '\\') out += text[++i] ?? '';
			else if (c === '"') inString = false;
			continue;
		}
		if (c === '"') {
			inString = true;
			out += c;
		} else if (c === '/' && text[i + 1] === '*') {
			const end = text.indexOf('*/', i + 2);
			if (end === -1) break;
			i = end + 1;
		} else if (c === '/' && text[i + 1] === '/') {
			const end = text.indexOf('\n', i);
			if (end === -1) break;
			i = end - 1;
		} else {
			out += c;
		}
	}
	return out;
}

export function extractRecipe(html: string): ImportedRecipe | null {
	for (const match of html.matchAll(LD_JSON_SCRIPT)) {
		let data: unknown;
		try {
			// Raw tabs and newlines inside JSON strings are invalid JSON, and many sites emit them.
			// Comments are removed first, while line breaks still end a // comment.
			const text = stripJsonComments(match[1]);
			data = JSON.parse(Array.from(text, (c) => (c.charCodeAt(0) < 32 ? ' ' : c)).join(''));
		} catch {
			continue;
		}
		const node = findRecipe(data);
		if (!node) continue;

		const recipe: ImportedRecipe = {
			title: typeof node.name === 'string' ? cleanText(node.name) : '',
			// Some sites write the list as "ingredients" rather than the standard "recipeIngredient".
			ingredients: stringList(node.recipeIngredient ?? node.ingredients),
			steps: instructions(node.recipeInstructions)
		};
		const image = imageUrlOf(node.image);
		if (image) recipe.image = image;
		recipe.ingredients = sectionedIngredients(html, recipe.ingredients);
		// Some sites give a short schema list (or none) and write the full recipe in the description.
		// The description is used when it has at least as many ingredients and steps, and more of one.
		const described =
			typeof node.description === 'string' ? parseDescription(node.description) : null;
		if (
			described &&
			described.ingredients.length >= recipe.ingredients.length &&
			described.steps.length >= recipe.steps.length &&
			(described.ingredients.length > recipe.ingredients.length ||
				described.steps.length > recipe.steps.length)
		) {
			recipe.ingredients = described.ingredients;
			recipe.steps = described.steps.map(asStepHeading);
		}
		if (recipe.steps.length === 0) recipe.steps = stepsFromPage(html);
		if (recipe.ingredients.length > 0 || recipe.steps.length > 0) return recipe;
	}
	return null;
}

/**
 * A short line without end punctuation is a section title in a description ("Elaboración del caldo de
 * pollo"), not a step: steps end in a full stop. It becomes a step heading ("# ").
 */
function asStepHeading(line: string): string {
	return line.length <= 60 && !/[.!?…:;,]$/.test(line) ? `# ${line}` : line;
}

const STEP_LIST = /<ul[^>]*class="[^"]*step[^"]*"[^>]*>([\s\S]*?)<\/ul>/i;

/**
 * Steps from the page's own step list, for pages whose schema.org data has no steps. Each item's
 * "Step 1" label is removed.
 */
export function stepsFromPage(html: string): string[] {
	const list = html.match(STEP_LIST)?.[1];
	if (!list) return [];
	return list
		.split(/<li[\s>]/i)
		.slice(1)
		.map((item) => cleanText(item.split(/<\/li>/i)[0] ?? '').replace(/^Step\s*\d+\s*/i, ''))
		.filter((text) => text.length > 0);
}

const INGREDIENT_LIST = /<ul[^>]*class="[^"]*ingredient[^"]*"[^>]*>([\s\S]*?)<\/ul>/i;
const SECTION_TITLE = /<h[3-6][\s>]/i;

/**
 * Some pages group the ingredients under section names (for example "Potato base" and
 * "Filling"). Schema.org data drops the names, so they are read from the page's own ingredient
 * list and written as headings ("# Potato base"). The headings are used only when the page's
 * list matches the schema.org list exactly; otherwise the list is kept flat.
 */
export function sectionedIngredients(html: string, flat: string[]): string[] {
	const list = html.match(INGREDIENT_LIST)?.[1];
	if (!list) return flat;
	const entries = list
		.split(/<li[\s>]/i)
		.slice(1)
		.map((item) => {
			const body = item.split(/<\/li>/i)[0] ?? '';
			return { heading: SECTION_TITLE.test(body), text: cleanText(body) };
		})
		.filter((entry) => entry.text.length > 0);
	// The schema.org list keeps the section names as entries, so the whole list must match.
	const expected = flat.map(cleanText);
	if (
		entries.length !== expected.length ||
		entries.some((entry, i) => entry.text !== expected[i])
	) {
		return flat;
	}
	if (!entries.some((entry) => entry.heading)) return flat;
	return entries.map((entry) => (entry.heading ? `# ${entry.text}` : entry.text));
}

/** The page's og:title or <title>, used as a fallback title. YouTube's " - YouTube" suffix is dropped. */
export function pageTitle(html: string): string {
	const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i);
	const title = og?.[1] ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '';
	return cleanText(title).replace(/\s+-\s+YouTube$/, '');
}

export function isYouTubeUrl(url: URL): boolean {
	const host = url.hostname.toLowerCase();
	return host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');
}

/**
 * The video description from a YouTube watch page. The page embeds it as a
 * JSON string under "shortDescription".
 */
export function extractYouTubeDescription(html: string): string | null {
	const match = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
	if (!match) return null;
	try {
		return JSON.parse(`"${match[1]}"`) as string;
	} catch {
		return null;
	}
}

// Section headings in the languages the app supports. The lookahead, not \b,
// ends a heading because \b doesn't treat Cyrillic letters as word characters.
const INGREDIENTS_HEADING =
	/^(ingredients?|ingredientes?|ingredients|ингредиенты|ингредиент)(?=[\s:.!(]|$)/i;
const STEPS_HEADING =
	/^(steps?|method|instructions|directions|preparation|how to make|cooking|pasos|preparaci[oó]n|instrucciones|passos|preparaci[oó]|elaboraci[oó]n|elaboraci[oó]|procediment|instruccions|c[oó]mo hacer|приготовление|шаги|пошагово|способ приготовления|рецепт)(?=[\s:.!(]|$)/i;
const CLOSING_LINE =
	/^(приятного аппетита|enjoy|buen provecho|bon profit|bon appetit|bon appétit|bon apetit)/i;
// Credits that follow a recipe in many descriptions: links, music and artist lines.
const CREDIT_LINE = /https?:\/\/|^(song|artist|music)\b|^#|thanks for watching/i;
const TOTAL_LINE = /^(итого|итог|total)(?=[\s:.!(]|$)/i;

/** Drops price notes such as "(30 р.)" or "(«Ашан», 1 кг = 53 р.)" from an ingredient line. */
function stripPrices(line: string): string {
	return line.replace(/\s*\([^()]*\d[^()]*(?:р\.|₽|€|\$|£|=)[^()]*\)/g, '').trim();
}

function cleanDescriptionLine(line: string): string {
	// "1. Mix", "2) Bake", "1.- Para elaborar" and "3 - Serve" lose their numbers; "1.5 kg" keeps its number.
	return line.replace(/^\d+[.)](?:-|\s)\s*|^\d+\s+[-–]\s+/, '').trim();
}

/**
 * Splits a free-text video description into ingredients and steps using section
 * headings. Returns null when no heading is found. Subheadings ("Соус:") and totals
 * are dropped. Descriptions without clear headings won't parse.
 */
export function parseDescription(text: string): { ingredients: string[]; steps: string[] } | null {
	const lines = text.split(/\r?\n/).map((line) => line.trim());

	const ingredientsAt = lines.findIndex((line) => INGREDIENTS_HEADING.test(line));
	const stepsAt = lines.findIndex((line, i) => i > ingredientsAt && STEPS_HEADING.test(line));
	if (ingredientsAt < 0 && stepsAt < 0) return null;

	const ingredientLines =
		ingredientsAt < 0 ? [] : lines.slice(ingredientsAt + 1, stepsAt < 0 ? undefined : stepsAt);

	let stepLines: string[] = [];
	if (stepsAt >= 0) {
		const rest = lines.slice(stepsAt + 1);
		const closing = rest.findIndex((line) => CLOSING_LINE.test(line));
		stepLines = closing < 0 ? rest : rest.slice(0, closing);
	}

	const clean = (items: string[], transform: (s: string) => string) =>
		items
			.filter((line) => !CREDIT_LINE.test(line))
			.map((line) => transform(cleanDescriptionLine(line)))
			.filter((line) => line.length > 0 && !line.endsWith(':') && !TOTAL_LINE.test(line));

	const ingredients = clean(ingredientLines, stripPrices);
	const steps = clean(stepLines, (line) => line);
	if (ingredients.length === 0 && steps.length === 0) return null;
	return { ingredients, steps };
}

/**
 * A line that starts with a tip label ("Tip:", "Chef's tip -", "Совет от шефа:", "Consejo:" and so
 * on). Such a line is a note on the step above it, not a step of its own.
 */
const TIP_LABEL =
	/^(chef['’]?s?\s+tips?|pro\s+tips?|tips?|совет(?:ы)?(?:\s+от\s+шефа)?|consejos?|trucos?|consells?)\s*[:\-–—]/i;

/**
 * Marks tip lines as notes ("> " in front) so they show under the step above. A tip on the first
 * line, or straight after a heading, has no step above it and is left as it is.
 */
export function markTips(lines: string[]): string[] {
	return lines.map((line, i) => {
		const trimmed = line.trim();
		if (i === 0 || isHeadingLine(lines[i - 1]) || !TIP_LABEL.test(trimmed)) return line;
		return `> ${trimmed}`;
	});
}

function isHeadingLine(line: string): boolean {
	return line.trim().startsWith('# ');
}
