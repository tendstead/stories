<script>
  let { label, value = $bindable(), options, busy, change } = $props();
  const id = $props.id();
  let entry = $state("");
  const unique = (items) => [
    ...new Map(
      items
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => [t.toLowerCase(), t]),
    ).values(),
  ];
  let chips = $derived(unique((value ?? "").split(",")));
  function update(items) {
    value = items.join(", ");
    change();
  }
  function commit() {
    if (!entry.trim()) return;
    const next = unique([...chips, ...entry.split(",")]);
    if (next.join(", ").length > 5000) return;
    update(next);
    entry = "";
  }
</script>

<div>
  <label for={id}>{label}</label>
  <div class="field">
    {#each chips as chip}
      <button
        disabled={busy}
        aria-label={"Remove " + chip}
        onclick={() => update(chips.filter((t) => t !== chip))}
      >
        {chip} ×
      </button>
    {/each}
    <input
      {id}
      disabled={busy}
      list={id + "-list"}
      bind:value={entry}
      placeholder="Add or choose…"
      maxlength="5000"
      onblur={commit}
      onkeydown={(e) => {
        if (!e.isComposing && ["Enter", ","].includes(e.key)) {
          e.preventDefault();
          commit();
        }
      }}
    />
    <datalist id={id + "-list"}>
      {#each unique(options).filter((t) => !chips.includes(t)) as item}<option
          value={item}
        ></option>{/each}
    </datalist>
  </div>
  {#if entry.length + (value?.length ?? 0) > 5000}<small>
      Shorten the list to 5000 characters.
    </small>{/if}
</div>

<style>
  .field {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    border: 1px solid var(--ts-border);
    border-radius: 12px;
    padding: 8px;
    margin-top: 5px;
  }
  button,
  input {
    font: inherit;
    color: inherit;
    background: transparent;
    padding: 5px;
    border: 0;
    min-width: 0;
  }
  input {
    flex: 1 1 9rem;
  }
  button {
    color: var(--ts-primary);
    background: var(--ts-surface-subtle);
    border-radius: 16px;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
</style>
