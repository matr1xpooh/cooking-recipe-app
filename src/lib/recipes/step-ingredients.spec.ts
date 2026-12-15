import { describe, expect, it } from 'vitest';
import { ingredientName, ingredientsPerStep, mentionsRemaining } from './step-ingredients';

/** The ingredients of one step, when it is the only step. */
function forStep(step: string, ingredients: string[]) {
	return ingredientsPerStep([step], ingredients)[0];
}

describe('ingredientName', () => {
	it('keeps the words before the first amount', () => {
		expect(ingredientName('Творог 12 % 750 г')).toBe('Творог');
		expect(ingredientName('Яйца 4 шт.')).toBe('Яйца');
		expect(ingredientName('Сливочное масло 50 г')).toBe('Сливочное масло');
		expect(ingredientName('Salt to taste')).toBe('Salt to taste');
	});
});

describe('ingredientsPerStep', () => {
	const list = [
		'Сливочное масло 50 г',
		'Творог 12 % 750 г',
		'Сахар 200 г',
		'Ванильный сахар 10 г',
		'Лимон 1 шт.'
	];

	it('finds the ingredients named in a Russian step, in list order', () => {
		const step = 'Добавить в творожную массу ванильный сахар, 200 г сахара, и тщательно замешать.';
		expect(forStep(step, list)).toEqual([
			{ index: 1, remaining: false },
			{ index: 2, remaining: false },
			{ index: 3, remaining: false }
		]);
	});

	it('matches word endings, so "масло" and "масла" both count', () => {
		expect(forStep('Масло растопить в сотейнике.', list)).toEqual([{ index: 0, remaining: false }]);
	});

	it('matches an ingredient written in the recipe language, such as "чили"', () => {
		expect(forStep('Мелко нарезаем чили и добавляем в соус', ['Чили перец по вкусу'])).toEqual([
			{ index: 0, remaining: false }
		]);
	});

	it('returns nothing when no ingredient is named', () => {
		expect(forStep('Отправить в духовку на час.', list)).toEqual([]);
	});

	it('marks an ingredient as remaining when the step says so', () => {
		expect(forStep('Используем оставшееся масло для крошки.', list)).toEqual([
			{ index: 0, remaining: true }
		]);
	});

	it('marks remaining in English and does not mark a normal step', () => {
		const english = ['Butter 50 g', 'Flour 60 g'];
		expect(forStep('Use the remaining butter.', english)).toEqual([{ index: 0, remaining: true }]);
		expect(forStep('Melt the butter.', english)).toEqual([{ index: 0, remaining: false }]);
	});

	it('matches related forms, such as "желток" and "желтки"', () => {
		expect(forStep('отделаем желтки от белков', ['Желток яйца - 2 шт'])).toEqual([
			{ index: 0, remaining: false }
		]);
	});

	it('shows an ingredient listed twice once, at its first step', () => {
		const lines = ['Горчица - 1 ч.л', 'Горчица - 1 ч.л'];
		expect(forStep('добавляем горчицу и перемешиваем', lines)).toEqual([
			{ index: 0, remaining: false }
		]);
	});

	it('matches an optional ingredient written with filler words before the amount', () => {
		const lines = ['Optionally, 4 strips of bacon cut in 2 cm squares and fried to crispness.'];
		const perStep = ingredientsPerStep(['Stir in the bacon if using.'], lines);
		expect(perStep[0]).toEqual([{ index: 0, remaining: false }]);
	});

	it('does not match a preparation word such as "grated" to a step verb', () => {
		const lines = ['1 cup – 120g grated Gruyère or Fontina'];
		const perStep = ingredientsPerStep(
			['Grate the potatoes and set aside.', 'Stir in the Gruyère.'],
			lines
		);
		expect(perStep[0]).toEqual([]);
		expect(perStep[1]).toEqual([{ index: 0, remaining: false }]);
	});

	it('matches an ingredient written with its amount first', () => {
		const lines = ['6 large eggs', '2 tbsp melted butter', '1¼ cups – 300ml thickened cream'];
		const perStep = ingredientsPerStep(
			['Whisk the eggs.', 'Add the melted butter.', 'Stir in the thickened cream.'],
			lines
		);
		expect(perStep[0]).toEqual([{ index: 0, remaining: false }]);
		expect(perStep[1]).toEqual([{ index: 1, remaining: false }]);
		expect(perStep[2]).toEqual([{ index: 2, remaining: false }]);
	});

	it('uses an ingredient under a heading in any step that names it', () => {
		const lines = ['Соль 5 г', '# Вторая заправка', 'Горчица - 1 ч.л'];
		const perStep = ingredientsPerStep(
			['Добавляем горчицу и перемешиваем', 'Вторая заправка: добавляем горчицу'],
			lines
		);
		expect(perStep[0]).toEqual([{ index: 2, remaining: false }]);
		expect(perStep[1]).toEqual([]);
	});

	it('uses a name under two headings only in a step that mentions its heading', () => {
		const lines = ['# Первая', 'Горчица - 1 ч.л', '# Вторая', 'Горчица - 1 ч.л'];
		const perStep = ingredientsPerStep(
			['Первая: добавляем горчицу', 'Вторая: добавляем горчицу'],
			lines
		);
		expect(perStep[0]).toEqual([{ index: 1, remaining: false }]);
		expect(perStep[1]).toEqual([{ index: 3, remaining: false }]);
	});

	it('keeps the same name under two headings as two ingredients', () => {
		const lines = ['Горчица - 1 ч.л', '# Вторая заправка', 'Горчица - 1 ч.л'];
		const perStep = ingredientsPerStep(
			['Добавляем горчицу', 'Вторая заправка: добавляем горчицу'],
			lines
		);
		expect(perStep[0]).toEqual([{ index: 0, remaining: false }]);
		expect(perStep[1]).toEqual([{ index: 2, remaining: false }]);
	});

	it('skips headings and notes in the ingredient list', () => {
		const withHeading = ['# Sauce', '> a note', 'Butter 50 g'];
		expect(forStep('Sauce: melt the butter.', withHeading)).toEqual([
			{ index: 2, remaining: false }
		]);
	});

	it('does not show an ingredient again when a later step names it as the same item', () => {
		const lines = ['Eggplant - 2 pieces', 'Salt 5 g'];
		const perStep = ingredientsPerStep(
			['Slice the eggplant into rounds.', 'Fry the eggplants in two batches until golden.'],
			lines
		);
		expect(perStep[0]).toEqual([{ index: 0, remaining: false }]);
		expect(perStep[1]).toEqual([]);
	});

	it('shows an ingredient again when a later step gives a new amount', () => {
		const perStep = ingredientsPerStep(
			['Slice the eggplant.', 'Add 2 eggplants more to the pan.'],
			['Eggplant - 2 pieces']
		);
		expect(perStep[1]).toEqual([{ index: 0, remaining: false }]);
	});

	it('shows an ingredient again when a later step says "remaining"', () => {
		const perStep = ingredientsPerStep(
			['Melt 50 g of butter.', 'Brush the tin with the remaining butter.'],
			['Butter 50 g']
		);
		expect(perStep[0]).toEqual([{ index: 0, remaining: false }]);
		expect(perStep[1]).toEqual([{ index: 0, remaining: true }]);
	});
});

describe('mentionsRemaining', () => {
	it('recognises the phrase in each supported language', () => {
		expect(mentionsRemaining('use the remaining butter')).toBe(true);
		expect(mentionsRemaining('usa la mantequilla restante')).toBe(true);
		expect(mentionsRemaining('fes servir la mantega restant')).toBe(true);
		expect(mentionsRemaining('используем оставшееся масло')).toBe(true);
		expect(mentionsRemaining('Оставить мариноваться 10 минут.')).toBe(false);
		expect(mentionsRemaining('Оставляем баклажаны на 20 минут.')).toBe(false);
		expect(mentionsRemaining('melt the butter')).toBe(false);
	});
});

describe('ingredientsPerStep: shared words and sections', () => {
	// Beef and broccoli: soy sauce is listed twice, once per section, and oyster sauce shares "sauce".
	const beefAndBroccoli = [
		'10 oz. Beef flank steak',
		'# Beef Marinade',
		'1 tbsp. Light soy sauce',
		'1 tbsp. Shaoxing wine',
		'# For the Stir-fry',
		'2 tbsp. Cooking oil',
		'1 tbsp. Oyster sauce',
		'1/2 tbsp. Light soy sauce',
		'1 tsp. Sesame oil'
	];
	const steps = [
		'Combine beef, light soy sauce and Shaoxing wine in a bowl. Marinate for 20-30 minutes.',
		'Heat the cooking oil in a wok. Stir fry the beef, then add oyster sauce, light soy sauce and sesame oil.'
	];

	it('gives each step the soy sauce portion of its section', () => {
		const perStep = ingredientsPerStep(steps, beefAndBroccoli);
		expect(perStep[0]).toEqual([
			{ index: 0, remaining: false },
			{ index: 2, remaining: false },
			{ index: 3, remaining: false }
		]);
		expect(perStep[1]).toEqual([
			{ index: 5, remaining: false },
			{ index: 6, remaining: false },
			{ index: 7, remaining: false },
			{ index: 8, remaining: false }
		]);
	});

	it('does not match oyster sauce from the word "sauce" in soy sauce', () => {
		const perStep = ingredientsPerStep(['Add the light soy sauce.'], beefAndBroccoli);
		expect(perStep[0].map((u) => u.index)).not.toContain(6);
	});

	it('does not let "stocking" claim "stock", which would block the salt in the same step', () => {
		const lines = ['1/4 tsp. Salt', '2 tbsp. Chicken stock', '1 tbsp. Salted chicken stock'];
		const perStep = ingredientsPerStep(['Add a pinch of salt to the stocking pot.'], lines);
		expect(perStep[0].map((u) => u.index)).toContain(0);
	});

	it('does not take a heading word such as "for" from an unrelated step', () => {
		const lines = ['1 tsp. Salt', '# For the Stir-fry', '1 tbsp. Oil'];
		const perStep = ingredientsPerStep(['Marinate for 20 minutes, then add the salt.'], lines);
		expect(perStep[0]).toEqual([{ index: 0, remaining: false }]);
	});
});
