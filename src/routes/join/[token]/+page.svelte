<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const messages: Record<string, () => string> = {
		missing: () => m.join_error_missing(),
		mismatch: () => m.join_error_mismatch(),
		weak: () => m.join_error_weak(),
		invalid: () => m.join_error_invalid(),
		limit: () => m.join_error_limit(),
		exists: () => m.join_error_exists(),
		failed: () => m.join_error_failed(),
		signin: () => m.join_error_signin()
	};
	const errorText = $derived(form?.error ? messages[form.error]?.() : null);
	// A link that is used, expired or was refused on submit shows the end-of-link message.
	const invalid = $derived(!data.open || form?.error === 'invalid');
	const email = $derived(form && 'email' in form ? String(form.email ?? '') : '');
</script>

<svelte:head>
	<title>{m.join_title()}</title>
</svelte:head>

<main class="join">
	<h1>{m.join_title()}</h1>

	{#if invalid}
		<h2>{m.join_invalid_title()}</h2>
		<p class="join-hint">{m.join_invalid_text()}</p>
	{:else}
		<p class="join-hint">{m.join_intro()}</p>

		{#if errorText}
			<p class="join-error" role="alert">{errorText}</p>
		{/if}

		<form class="join-form" method="POST">
			<div class="join-field">
				<label for="join-email">{m.join_email()}</label>
				<input
					id="join-email"
					name="email"
					type="email"
					value={email}
					autocomplete="username"
					autocapitalize="none"
					spellcheck="false"
					required
				/>
			</div>
			<div class="join-field">
				<label for="join-password">{m.join_password()}</label>
				<input
					id="join-password"
					name="password"
					type="password"
					autocomplete="new-password"
					minlength="8"
					required
				/>
			</div>
			<div class="join-field">
				<label for="join-again">{m.join_again()}</label>
				<input
					id="join-again"
					name="again"
					type="password"
					autocomplete="new-password"
					minlength="8"
					required
				/>
			</div>
			<button class="join-submit" type="submit">{m.join_submit()}</button>
		</form>
	{/if}
</main>

<style>
	.join {
		max-width: 26rem;
		margin: 2rem auto;
		padding: 0 1rem;
	}

	.join-form {
		display: grid;
		gap: 1rem;
	}

	.join-field {
		display: grid;
		gap: 0.35rem;
		align-items: stretch;
		justify-content: stretch;
	}

	.join-field label {
		font-weight: 600;
	}

	.join-field input {
		width: 100%;
		box-sizing: border-box;
		min-height: 44px;
	}

	.join-submit {
		min-height: 48px;
		background: var(--accent);
		color: var(--accent-text);
		border-color: var(--accent);
		font-weight: 600;
	}

	.join-error {
		color: var(--danger);
		font-weight: 600;
	}

	.join-hint {
		color: var(--muted);
	}
</style>
