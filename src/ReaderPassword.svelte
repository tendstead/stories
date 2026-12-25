<script>
  import { onMount } from "svelte";
  import { generatePhrase, validPhrase } from "../passphrase.js";
  let visible = $state(false);
  let { api } = $props();
  let enabled = $state(false),
    dialog = $state(),
    password = $state(""),
    repeat = $state(""),
    busy = $state(false),
    error = $state(""),
    notice = $state("");
  onMount(() => {
    api("/reader-settings")
      .then((r) => (enabled = r.pi))
      .catch(() => {});
  });
  function clear() {
    visible = false;
    password = repeat = error = "";
  }
  async function update() {
    if (busy || password !== repeat || !validPhrase(password)) return;
    busy = true;
    error = "";
    try {
      await api("/reader-password", { password });
      dialog.close();
      notice = "Gutenberg reader password updated.";
    } catch {
      error = "Update not confirmed. Check the reader login before retrying.";
    } finally {
      busy = false;
      password = repeat = "";
    }
  }
</script>

{#if enabled}
  <button
    onclick={() => {
      notice = "";
      dialog.showModal();
    }}
  >
    Reader password
  </button>
  {#if notice}<p role="status">{notice}</p>{/if}
  <dialog
    bind:this={dialog}
    onclose={clear}
    oncancel={(e) => {
      if (busy) e.preventDefault();
    }}
    aria-label="Reader password"
  >
    <h2>Gutenberg reader password</h2>
    <p>
      Changes access for everyone using the shared <b>reader</b> login, across all
      published stories. Your editor login stays the same. Save the new password in
      your password manager first.
    </p>
    <p>
      Use 12–128 characters. Spaces, umlauts and Unicode are welcome. Spaces at
      either end count.
    </p>
    <button
      type="button"
      disabled={busy}
      onclick={() => {
        password = repeat = generatePhrase();
        visible = true;
        error = "";
      }}
    >
      Generate passphrase
    </button>
    <button type="button" disabled={busy} onclick={() => (visible = !visible)}>
      {visible ? "Hide password" : "Show password"}
    </button>
    <form
      onsubmit={(e) => {
        e.preventDefault();
        update();
      }}
    >
      <label>
        New reader password<input
          type={visible ? "text" : "password"}
          spellcheck="false"
          autocapitalize="off"
          autocomplete="new-password"
          bind:value={password}
          disabled={busy}
          required
        />
      </label>
      <label>
        Confirm reader password<input
          type={visible ? "text" : "password"}
          spellcheck="false"
          autocapitalize="off"
          autocomplete="new-password"
          bind:value={repeat}
          disabled={busy}
          required
        />
      </label>
      <small>{Array.from(password).length} / 128 characters</small>
      {#if password && !validPhrase(password)}<p>
          Use 12–128 characters, up to 511 UTF-8 bytes. Include at least one
          non-space character and avoid control characters.
        </p>{/if}
      {#if error}<p role="alert">{error}</p>{/if}
      {#if repeat && repeat !== password}<p>Passwords do not match.</p>{/if}
      <button type="button" disabled={busy} onclick={() => dialog.close()}>
        Cancel
      </button>
      <button
        type="submit"
        disabled={busy || password !== repeat || !validPhrase(password)}
      >
        {busy ? "Updating…" : "Update reader password"}
      </button>
    </form>
  </dialog>
{/if}

<style>
  dialog,
  button,
  input {
    color: var(--ts-text);
    background: var(--ts-surface);
    border: 1px solid var(--ts-border);
    border-radius: 12px;
    padding: 10px 14px;
    font: inherit;
  }
  dialog {
    box-sizing: border-box;
    max-width: min(94vw, 480px);
    padding: 24px;
  }
  dialog::backdrop {
    background: #15121b99;
  }
  input {
    display: block;
    width: 100%;
    margin: 6px 0 16px;
    box-sizing: border-box;
  }
  button {
    margin-bottom: 8px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
  }
  button[type="submit"] {
    background: var(--ts-primary);
    color: var(--ts-on-primary);
  }
</style>
