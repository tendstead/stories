<script>
  let { known, v, lang, change, busy } = $props();
  let loading = $state(false),
    result = $state({}),
    error = $state(""),
    source = $state("");
  const labels = {
    title: "Title",
    summary: "Synopsis",
    genre: "Genre",
    tags: "Tags",
    kinks: "Kinks",
    warnings: "Content warnings",
    spice: "Spice",
    kink: "Kink rating",
  };
  async function generate() {
    source = v.body;
    loading = true;
    error = "";
    result = {};
    try {
      const r = await fetch("/details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: source, lang, known }),
      });
      if (!r.ok)
        throw Error(
          r.status === 503
            ? "Configure local AI first."
            : r.status === 429
              ? "Local AI is busy. Try again shortly."
              : "No usable suggestions. Check the model and its context limit, then retry.",
        );
      result = await r.json();
    } catch (e) {
      error = e.message;
    } finally {
      loading = false;
    }
  }
  function existing(k) {
    return k === "title" ? v.title : v.meta[k];
  }
  function accept(k) {
    if (k === "title") v.title = result[k];
    else v.meta[k] = result[k];
    delete result[k];
    change();
  }
  let missing = $derived(
    Object.keys(result).filter(
      (k) => existing(k) == null || existing(k) === "",
    ),
  );
</script>

<section>
  <button disabled={busy || loading || !v.body.trim()} onclick={generate}>
    {loading ? "Generating…" : "Suggest title and details"}
  </button>
  <p>
    The current {lang === "de" ? "German" : "English"} story text goes to local AI,
    along with existing genres, tags, kinks and warnings in this language. Review
    suggestions before applying.
  </p>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if Object.keys(result).length}
    {#if source !== v.body}<p>Story changed. Generate fresh suggestions.</p>
    {:else}
      {#each Object.entries(result) as [key, item]}
        <div>
          <span>
            <strong>{labels[key]}</strong>
            {item}{typeof item === "number" ? " / 5" : ""}
          </span>
          <button disabled={busy} onclick={() => accept(key)}>
            {missing.includes(key) ? "Use" : "Replace"}
            {labels[key]}
          </button>
        </div>
      {/each}
      <button
        disabled={busy || !missing.length}
        onclick={() => missing.slice().forEach(accept)}
      >
        Fill empty fields
      </button>
    {/if}
    <button onclick={() => (result = {})}>Dismiss</button>
  {/if}
</section>

<style>
  section {
    margin-top: 16px;
    font-size: 0.93rem;
  }
  p {
    color: var(--ts-muted);
  }
  div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 0;
    border-top: 1px solid var(--ts-border);
    overflow-wrap: anywhere;
  }
  strong {
    display: block;
    color: var(--ts-primary);
  }
  button {
    flex: none;
    padding: 9px 12px;
    border: 1px solid var(--ts-border);
    border-radius: 12px;
    background: var(--ts-surface-subtle);
    color: var(--ts-primary);
    cursor: pointer;
    font: inherit;
  }
  button:disabled {
    opacity: 0.55;
  }
</style>
