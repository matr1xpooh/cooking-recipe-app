<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * The admin makes one link for one friend, then sends it from the phone's share sheet (WhatsApp,
	 * Messages, Mail) or copies it. The link works once and expires after a week.
	 */
	let label = $state('');
	let url = $state<string | null>(null);
	let busy = $state(false);
	let failed = $state(false);
	let status = $state<'' | 'copied' | 'sent'>('');

	async function create(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		failed = false;
		status = '';
		try {
			const response = await fetch('/api/invites', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ label })
			});
			if (!response.ok) throw new Error(`status ${response.status}`);
			const body = (await response.json()) as { url: string };
			url = body.url;
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}

	async function copy() {
		if (!url) return;
		try {
			await navigator.clipboard.writeText(url);
			status = 'copied';
		} catch {
			failed = true;
		}
	}

	async function send() {
		if (!url) return;
		const text = m.invite_share_text({ url });
		if (navigator.share) {
			try {
				await navigator.share({ text });
				status = 'sent';
				return;
			} catch (error) {
				// The person closed the share sheet: nothing to do. Any other failure falls back to copying.
				if (error instanceof DOMException && error.name === 'AbortError') return;
			}
		}
		await copy();
	}

	function another() {
		label = '';
		url = null;
		status = '';
		failed = false;
	}
</script>

<svelte:head>
	<title>{m.invite_title()}</title>
</svelte:head>

<main class="invite">
	<h1>{m.invite_title()}</h1>
	<p class="invite-hint">{m.invite_intro()}</p>

	{#if url}
		<div class="invite-result">
			<label for="invite-url">{m.invite_link()}</label>
			<input
				id="invite-url"
				class="invite-url"
				readonly
				value={url}
				onfocus={(e) => e.currentTarget.select()}
			/>
			<div class="invite-actions">
				<button type="button" class="invite-primary" onclick={send}>{m.invite_send()}</button>
				<button type="button" onclick={copy}>{m.invite_copy()}</button>
			</div>
			{#if status === 'copied'}<p class="invite-status" role="status">{m.invite_copied()}</p>{/if}
			{#if status === 'sent'}<p class="invite-status" role="status">{m.invite_sent()}</p>{/if}
			<button type="button" class="invite-another" onclick={another}>{m.invite_another()}</button>
		</div>
	{:else}
		<form class="invite-form" onsubmit={create}>
			<div class="invite-field">
				<label for="invite-label">{m.invite_label()}</label>
				<input id="invite-label" bind:value={label} maxlength="80" autocomplete="off" />
			</div>
			<button class="invite-primary" type="submit" disabled={busy}>{m.invite_create()}</button>
		</form>
	{/if}

	{#if failed}
		<p class="invite-error" role="alert">{m.invite_failed()}</p>
	{/if}
</main>

<style>
	.invite {
		max-width: 26rem;
		margin: 2rem auto;
		padding: 0 1rem;
		display: grid;
		gap: 1rem;
	}

	.invite-form,
	.invite-result,
	.invite-field {
		display: grid;
		gap: 0.5rem;
	}

	.invite-field label,
	.invite-result label {
		font-weight: 600;
	}

	.invite-field input,
	.invite-url {
		width: 100%;
		box-sizing: border-box;
		min-height: 44px;
	}

	.invite-url {
		font-size: 0.9rem;
	}

	.invite-actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
	}

	.invite-actions button,
	.invite-primary,
	.invite-another {
		min-height: 48px;
	}

	.invite-primary {
		background: var(--accent);
		color: var(--accent-text);
		border-color: var(--accent);
		font-weight: 600;
	}

	.invite-hint,
	.invite-status {
		color: var(--muted);
	}

	.invite-error {
		color: var(--danger);
		font-weight: 600;
	}

	.invite-another {
		justify-self: start;
	}
</style>
