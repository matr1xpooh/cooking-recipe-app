<script lang="ts">
	import { page } from '$app/state';
	import { getLocale, locales } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import { LANGUAGE_NAMES } from '#lib/recipes/languages.js';
	import { switchLocale } from '#lib/locale-change.svelte.js';

	const current = getLocale();

	/** Switches the site language in place. The link still works without JavaScript. */
	function choose(event: MouseEvent, code: string) {
		event.preventDefault();
		switchLocale(code);
	}
</script>

<nav class="language-links" aria-label={m.site_language_label()}>
	{#each locales as code (code)}
		{#if code === current}
			<span class="lang" aria-current="true" title={LANGUAGE_NAMES[code]}>{code.toUpperCase()}</span
			>
		{:else}
			<!-- The language is chosen by a cookie on the same page, so the link keeps the current path.
				page.url already includes any base path, so the path needs no resolve(). -->
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				class="lang"
				href={`${page.url.pathname}${page.url.search}`}
				hreflang={code}
				title={LANGUAGE_NAMES[code]}
				onclick={(event) => choose(event, code)}>{code.toUpperCase()}</a
			>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
	{/each}
</nav>
