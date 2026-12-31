<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { addToShoppingList } from '#lib/recipes/shopping-store.js';
	import { longPress } from '#lib/long-press.js';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { recipeStore } from '#lib/recipes/store.svelte.js';
	import { isLanguage, type Language } from '#lib/recipes/languages.js';
	import { translateTitles } from '#lib/recipes/translate-client.js';
	import { editedFits } from '#lib/recipes/display.js';
	import { fetchOverride } from '#lib/recipes/recipe-api.js';
	import { translationCache } from '#lib/recipes/translation-cache.js';
	import { TagNames } from '#lib/recipes/tag-names.svelte.js';
	import { matchesName } from '#lib/recipes/recipe.js';
	import { pickSuggestion } from '#lib/recipes/suggest.js';
	import { TAGS, type Recipe, type Tag } from '#lib/recipes/recipe.js';
	import { loadImage } from '#lib/recipes/image-store.js';
	import { SvelteSet } from 'svelte/reactivity';
	import AppMenu from '#lib/AppMenu.svelte';

	/** Set once the user has selected a recipe by holding it; the hint is then not shown. */
	const HINT_KEY = 'recipe-select-hint';

	onMount(() => {
		try {
			hintSeen = localStorage.getItem(HINT_KEY) === '1';
		} catch {
			hintSeen = false;
		}
		void recipeStore.load().finally(() => (loaded = true));
	});

	/** Each card shows the recipe's first photo. Loaded once per recipe, released when the page closes. */
	let thumbs = $state<Record<string, string>>({});
	const thumbRequested = new SvelteSet<string>();
	const thumbUrls: string[] = [];

	$effect(() => {
		for (const recipe of visible) {
			const first = recipe.images[0];
			if (!first || thumbRequested.has(recipe.id)) continue;
			thumbRequested.add(recipe.id);
			loadImage(recipe.id, first)
				.then((blob) => {
					if (!blob) return;
					const url = URL.createObjectURL(blob);
					thumbUrls.push(url);
					thumbs = { ...thumbs, [recipe.id]: url };
				})
				.catch(() => {});
		}
	});

	onDestroy(() => thumbUrls.forEach((url) => URL.revokeObjectURL(url)));

	// The site language is set by a page reload, so it is read once per page view.
	const locale = getLocale();
	let titles = $state<Record<string, string>>({});

	/**
	 * The title each recipe shows in the list: the user's corrected translation when it fits the
	 * recipe (the same one the recipe page shows), else the machine translation in one batch.
	 * Titles that fail show the original.
	 */
	async function listTitles(list: Recipe[], lang: Language): Promise<Record<string, string>> {
		const [machine, overrides] = await Promise.all([
			translateTitles(list, lang, translationCache),
			Promise.all(list.map((r) => fetchOverride(r.id, lang).catch(() => null)))
		]);
		const map = { ...machine };
		list.forEach((recipe, i) => {
			const override = overrides[i] ?? null;
			if (override && editedFits(recipe, override)) map[recipe.id] = override.fields.title;
		});
		return map;
	}

	$effect(() => {
		const list = recipeStore.recipes;
		if (list.length === 0 || !isLanguage(locale)) return;
		listTitles(list, locale).then((map) => {
			titles = map;
		});
	});

	const tagNames = new TagNames();

	$effect(() => {
		tagNames.ensure(recipeStore.recipes.flatMap((r) => r.tags));
	});

	let view = $state<'recipes' | 'archive'>('recipes');
	/** Tags to filter by. A recipe must have all of them to be listed. */
	const filters = new SvelteSet<Tag>();
	/** Checkboxes only appear in selection mode. */
	let selecting = $state(false);
	const selected = new SvelteSet<string>();
	let busy = $state(false);
	let actionError = $state<string | null>(null);
	let hintSeen = $state(true);
	let loaded = $state(false);

	/** This week's suggestion from the library (issue #36). Null while loading or when the library is empty. */
	const suggestion = $derived(pickSuggestion(recipeStore.recipes, new Date()));

	/** The suggestion's last cooking: its date, or "not cooked yet". */
	function cookedLabel(recipe: Recipe): string {
		return recipe.cookedAt
			? m.recipe_cooked_on({ date: new Date(recipe.cookedAt).toLocaleDateString(getLocale()) })
			: m.recipe_never_cooked();
	}

	/** Puts the suggestion off: it goes to the back of the rotation. */
	function suggestionNotNow(recipe: Recipe) {
		return run(() => recipeStore.update({ ...recipe, notNowAt: new Date().toISOString() }));
	}

	/** Records that the suggestion was cooked, so it drops out of the next suggestion. */
	function suggestionCooked(recipe: Recipe) {
		return run(() => recipeStore.update({ ...recipe, cookedAt: new Date().toISOString() }));
	}

	const inView = $derived(recipeStore.recipes.filter((r) => r.archived === (view === 'archive')));

	/** Tags used in the current view, with how many recipes in it have each. */
	const counts = $derived(
		[...new Set(inView.flatMap((r) => r.tags))]
			.sort((a, b) => {
				const rank = (t: string) => (TAGS as readonly string[]).indexOf(t);
				const ra = rank(a);
				const rb = rank(b);
				if (ra >= 0 || rb >= 0) return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
				return a.localeCompare(b);
			})
			.map((tag) => ({ tag, count: inView.filter((r) => r.tags.includes(tag)).length }))
	);

	let query = $state('');
	/** The tag filters are folded away until the user opens them. */
	let filtersOpen = $state(false);

	/** Recipes matching the view, the selected tags and the name search. */
	const visible = $derived(
		inView.filter(
			(r) =>
				[...filters].every((tag) => r.tags.includes(tag)) &&
				matchesName([r.title, titles[r.id] ?? ''], query)
		)
	);

	function setView(next: 'recipes' | 'archive') {
		view = next;
		filters.clear();
		selecting = false;
		selected.clear();
		actionError = null;
	}

	function toggleFilter(tag: Tag) {
		if (filters.has(tag)) filters.delete(tag);
		else filters.add(tag);
	}

	/** Selection starts with a press and hold on a recipe; that recipe is the first one selected. */
	function startSelecting(id: string) {
		if (selecting) return;
		selecting = true;
		selected.add(id);
		hintSeen = true;
		try {
			localStorage.setItem(HINT_KEY, '1');
		} catch {
			// Storage blocked: the hint may show again next time.
		}
	}

	function stopSelecting() {
		selecting = false;
		selected.clear();
	}

	const allVisibleSelected = $derived(
		visible.length > 0 && visible.every((r) => selected.has(r.id))
	);

	function toggleAllVisible() {
		if (allVisibleSelected) deselectAll();
		else selectAllVisible();
	}

	/** Escape leaves selection mode. */
	function onKey(event: KeyboardEvent) {
		if (event.key === 'Escape' && selecting) stopSelecting();
	}

	function toggle(id: string) {
		if (selected.has(id)) selected.delete(id);
		else selected.add(id);
	}

	function selectAllVisible() {
		selected.clear();
		for (const r of visible) selected.add(r.id);
	}

	function deselectAll() {
		selected.clear();
	}

	async function run(action: () => Promise<void>) {
		busy = true;
		actionError = null;
		try {
			await action();
			selected.clear();
		} catch {
			actionError = m.error_save_failed();
		} finally {
			busy = false;
		}
	}

	const ids = () => [...selected];

	/** Opens the shopping list for the selected recipes. */
	function shopSelected() {
		addToShoppingList(ids());
		goto(resolve('/shopping'));
	}

	function archiveSelected() {
		return run(() => recipeStore.setArchived(ids(), true));
	}

	function restoreSelected() {
		return run(() => recipeStore.setArchived(ids(), false));
	}

	function deleteSelected() {
		const n = selected.size;
		if (!window.confirm(m.delete_confirm({ n }))) return;
		return run(() => recipeStore.remove(ids()));
	}
</script>

<svelte:head>
	<title>{m.recipes_title()}</title>
</svelte:head>

<svelte:window onkeydown={onKey} />

{#snippet rowTitle(recipe: { id: string; title: string })}
	{#if thumbs[recipe.id]}
		<img class="thumb" src={thumbs[recipe.id]} alt="" />
	{/if}
	<strong>{titles[recipe.id] ?? recipe.title}</strong>
{/snippet}

<main>
	<header class="list-header">
		<h1>{m.recipes_title()}</h1>
		{#if page.data.signedIn}
			<a class="add-button" href={resolve('/recipes/new')} aria-label={m.recipes_add()}
				>{m.add_recipe_short()}</a
			>
		{/if}
		<AppMenu showSignOut={page.data.showSignOut} showInvite={page.data.isAdmin}>
			{#if page.data.signedIn}
				<a class="menu-link" href={resolve('/tags')} aria-label={m.manage_tags()}
					>{m.tags_short()}</a
				>
			{/if}
		</AppMenu>
	</header>

	{#if recipeStore.loadError}
		<p role="alert">{m.error_load_failed()}</p>
	{/if}

	{#if page.data.signedIn && view === 'recipes' && loaded}
		<section class="suggestion" aria-labelledby="suggestion-heading">
			<h2 id="suggestion-heading">{m.suggestion_heading()}</h2>
			{#if suggestion}
				<p>
					<a href={resolve('/recipes/[id]', { id: suggestion.id })}>{suggestion.title}</a>
					<span class="meta">{cookedLabel(suggestion)}</span>
				</p>
				<p class="suggestion-actions">
					<button
						type="button"
						class="action-button secondary"
						disabled={busy}
						onclick={() => suggestionNotNow(suggestion)}>{m.suggestion_not_now()}</button
					>
					<button
						type="button"
						class="action-button"
						disabled={busy}
						onclick={() => suggestionCooked(suggestion)}>{m.suggestion_cooked()}</button
					>
				</p>
			{:else}
				<p>{m.suggestion_empty()}</p>
			{/if}
		</section>
	{/if}

	{#if page.data.signedIn}
		<div class="tabs" role="tablist" aria-label={m.recipes_title()}>
			<button
				type="button"
				role="tab"
				class="tab"
				class:active={view === 'recipes'}
				aria-selected={view === 'recipes'}
				onclick={() => setView('recipes')}>{m.view_active()}</button
			>
			<button
				type="button"
				role="tab"
				class="tab"
				class:active={view === 'archive'}
				aria-selected={view === 'archive'}
				onclick={() => setView('archive')}>{m.archive_view()}</button
			>
		</div>
	{/if}

	<div class="search-row">
		<div class="search">
			<input
				type="search"
				bind:value={query}
				placeholder={m.search_placeholder()}
				aria-label={m.search_placeholder()}
			/>
		</div>
		{#if counts.length > 0}
			<button
				type="button"
				class="chip"
				aria-expanded={filtersOpen}
				aria-controls="tag-filters"
				onclick={() => (filtersOpen = !filtersOpen)}
				>{m.filters_toggle()}{filters.size > 0 ? ` (${filters.size})` : ''}
				{filtersOpen ? '▴' : '▾'}</button
			>
		{/if}
	</div>

	{#if filtersOpen && counts.length > 0}
		<div id="tag-filters" class="chips" role="group" aria-label={m.recipe_field_tags()}>
			<button
				type="button"
				class="chip"
				class:active={filters.size === 0}
				aria-pressed={filters.size === 0}
				onclick={() => filters.clear()}>{m.category_all()} ({inView.length})</button
			>
			{#each counts as { tag, count } (tag)}
				<button
					type="button"
					class="chip"
					class:active={filters.has(tag)}
					aria-pressed={filters.has(tag)}
					onclick={() => toggleFilter(tag)}>{tagNames.label(tag)} ({count})</button
				>
			{/each}
		</div>
	{/if}

	{#if view === 'archive'}
		<p class="meta">{m.archive_note()}</p>
	{/if}

	<!-- The action bar is only here while recipes are being selected -->
	{#if selecting && page.data.signedIn}
		<div class="bulk-bar">
			<span role="status">{m.selected_count({ n: selected.size })}</span>
			<button
				type="button"
				class="link-button"
				disabled={visible.length === 0}
				onclick={toggleAllVisible}>{allVisibleSelected ? m.deselect_all() : m.select_all()}</button
			>
			{#if view === 'recipes'}
				<button type="button" class="chip" disabled={selected.size === 0} onclick={shopSelected}
					>{m.shopping_action()}</button
				>
				<button
					type="button"
					class="chip"
					disabled={busy || selected.size === 0}
					onclick={archiveSelected}>{m.archive_action()}</button
				>
			{:else}
				<button
					type="button"
					class="chip"
					disabled={busy || selected.size === 0}
					onclick={restoreSelected}>{m.restore_action()}</button
				>
				<button
					type="button"
					class="chip danger"
					disabled={busy || selected.size === 0}
					onclick={deleteSelected}>{m.delete_action()}</button
				>
			{/if}
			<button type="button" class="link-button" onclick={stopSelecting}>{m.select_done()}</button>
		</div>
	{/if}
	{#if actionError}
		<p role="alert">{actionError}</p>
	{/if}

	{#if visible.length === 0}
		<p>
			{#if query.trim().length > 0}
				{m.search_none({ query })}
			{:else if filters.size > 0}
				{m.tags_none()}
			{:else}
				{view === 'archive' ? m.archive_empty() : m.recipes_empty()}
			{/if}
		</p>
	{:else}
		<ul>
			{#each visible as recipe (recipe.id)}
				{#if selecting}
					<!-- While selecting the whole row is one checkbox label: no link can open by accident -->
					<li class="recipe-row selecting">
						<label class="card-link pick">
							<input
								type="checkbox"
								class="select"
								checked={selected.has(recipe.id)}
								onchange={() => toggle(recipe.id)}
							/>
							{@render rowTitle(recipe)}
						</label>
						<span class="meta">{recipe.tags.map((t) => tagNames.label(t)).join(', ')}</span>
					</li>
				{:else}
					<li
						class="recipe-row"
						use:longPress={{
							enabled: page.data.signedIn,
							onPress: () => startSelecting(recipe.id)
						}}
					>
						<a
							class="card-link"
							href={resolve('/recipes/[id]', { id: recipe.id })}
							onkeydown={(event) => {
								// Space selects, as holding does with a finger or mouse
								if (event.key === ' ' && page.data.signedIn) {
									event.preventDefault();
									startSelecting(recipe.id);
								}
							}}
						>
							{@render rowTitle(recipe)}
						</a>
						<span class="meta">{recipe.tags.map((t) => tagNames.label(t)).join(', ')}</span>
					</li>
				{/if}
			{/each}
		</ul>
		{#if !hintSeen && page.data.signedIn && !selecting}
			<p class="meta select-hint">{m.select_hint()}</p>
		{/if}
	{/if}
</main>
