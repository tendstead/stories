<script>
  let { v, editor, change, disabled } = $props();
  let dialog = $state(),
    mode = $state(""),
    quote = $state(""),
    start = 0,
    request = $state(""),
    answer = $state(""),
    error = $state(""),
    waiting = $state(false);
  function begin(kind) {
    start = editor.selectionStart;
    quote = v.body.slice(start, editor.selectionEnd);
    mode = kind;
    request = answer = error = "";
    dialog.showModal();
  }
  async function generate() {
    waiting = true;
    error = "";
    try {
      const r = await fetch("/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selection: quote, prompt: request }),
      });
      if (!r.ok)
        throw Error(
          r.status === 503
            ? "Local AI is disabled on this server."
            : r.status === 429
              ? "Another request is running."
              : "Check the model connection and selection length.",
        );
      answer = await r.json();
    } catch (e) {
      error = e.message;
    } finally {
      waiting = false;
    }
  }
  function apply() {
    if (v.body.slice(start, start + quote.length) !== quote) {
      error = "Selection changed. Select the passage again.";
      return;
    }
    if (mode === "Comment") {
      v.comments ??= [];
      v.comments.push({ start, quote, text: request });
    } else
      v.body =
        v.body.slice(0, start) + answer + v.body.slice(start + quote.length);
    change();
    dialog.close();
  }
  function locate(note) {
    if (v.body.startsWith(note.quote, note.start)) return note.start;
    const at = v.body.indexOf(note.quote);
    return at === v.body.lastIndexOf(note.quote) ? at : -1;
  }
</script>

<div>
  <button {disabled} onclick={() => begin("Comment")}>Comment</button>
  <button {disabled} onclick={() => begin("Local AI")}>Local AI</button>
  {#if v.comments?.length}
    <details>
      <summary>Private comments ({v.comments.length})</summary>
      {#each v.comments as note, i}
        {@const pos = locate(note)}
        <section>
          <button
            disabled={disabled || pos < 0}
            onclick={() => {
              editor.focus();
              editor.setSelectionRange(pos, pos + note.quote.length);
            }}
          >
            {pos < 0 ? "Passage changed · " : ""}{note.quote.slice(0, 90)}
          </button>
          <input
            aria-label="Private comment"
            {disabled}
            bind:value={note.text}
            oninput={change}
          />
          <button
            {disabled}
            onclick={() => {
              v.comments.splice(i, 1);
              change();
            }}
          >
            Resolve
          </button>
        </section>
      {/each}
    </details>
  {/if}
</div>
<dialog
  bind:this={dialog}
  oncancel={(e) => {
    if (waiting) e.preventDefault();
  }}
>
  <h2>{mode}</h2>
  {#if !quote.trim()}<p>Select a passage in the story first.</p>
  {:else}
    <blockquote>{quote}</blockquote>
    {#if mode === "Local AI"}<p>
        Only this passage and instruction go to the configured model. Review the
        result before replacing.
      </p>{/if}
    <input
      aria-label={mode === "Comment" ? "New comment" : "Instruction"}
      placeholder={mode === "Comment"
        ? "Private note…"
        : "How should this change?"}
      bind:value={request}
      disabled={waiting}
      oninput={() => (answer = "")}
      maxlength="16000"
    />
    {#if error}<p role="alert">{error}</p>{/if}
    {#if mode === "Comment"}
      <button disabled={!request.trim()} onclick={apply}>Add comment</button>
    {:else}
      <button
        disabled={waiting || !request.trim() || quote.length > 16000}
        onclick={generate}
      >
        {waiting ? "Working…" : "Send selection"}
      </button>
      {#if quote.length > 16000}<p>Select at most 16,000 characters.</p>{/if}
      {#if answer !== ""}<textarea
          aria-label="Suggestion"
          rows="8"
          bind:value={answer}></textarea>
        <button disabled={waiting || !answer.trim()} onclick={apply}>
          Replace selection
        </button>{/if}
    {/if}
  {/if}
  <button disabled={waiting} onclick={() => dialog.close()}>Cancel</button>
</dialog>

<style>
  div {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    min-width: 0;
  }
  dialog,
  button,
  input,
  textarea {
    font: inherit;
    background: var(--ts-surface);
    color: var(--ts-text);
    border: 1px solid var(--ts-border);
    border-radius: 12px;
    padding: 10px 14px;
  }
  dialog {
    width: min(90vw, 520px);
    padding: 24px;
  }
  dialog::backdrop {
    background: #13111680;
  }
  blockquote {
    max-height: 24vh;
    overflow: auto;
    overflow-wrap: anywhere;
    margin: 12px 0;
    padding-left: 14px;
    border-left: 3px solid #ff9800;
  }
  input,
  textarea {
    display: block;
    width: 100%;
    margin: 12px 0;
    box-sizing: border-box;
  }
  section {
    padding: 10px;
    overflow-wrap: anywhere;
  }
  button,
  summary {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.55;
  }
</style>
