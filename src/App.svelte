<script>
  import { toggleFormat } from "./format.js";
  import Chips from "./Chips.svelte";
  import { vocabulary } from "../vocabulary.js";
  import Suggestions from "./Suggestions.svelte";
  import LibraryIcon from "./LibraryIcon.svelte";
  import EditionsIcon from "./EditionsIcon.svelte";
  import { AppShell } from "@tendstead/ui";
  import ReaderPassword from "./ReaderPassword.svelte";
  import Stats from "./Stats.svelte";
  import Notes from "./Notes.svelte";
  import { prose, details } from "../reader.js";
  import { validateBlocks, languages, complete } from "../editions.js";
  import { onMount, tick } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  const mobile = new MediaQuery("(max-width: 767px)");
  let picker = $state(),
    editor = $state(),
    selected = $state([]);
  function chooseLanguages() {
    selected = [lang];
    picker.showModal();
  }
  const formats = [
    { label: "Chapter", marker: "## ", key: "Shift+K" },
    { label: "Bold", marker: "**", key: "B", tag: "b" },
    { label: "Italic", marker: "*", key: "I", tag: "i" },
    { label: "Underline", marker: "++", key: "U", tag: "u" },
    { label: "Highlight", marker: "==", key: "Shift+H" },
    { label: "Spicy accent", marker: "::", key: "Shift+E" },
    { label: "Kink block", marker: ":::kink", key: "Shift+J" },
  ];
  let blockDialog = $state(),
    blockLabel = $state(""),
    blockError = $state(""),
    startBlock = 0,
    endBlock = 0;
  function chooseBlock() {
    startBlock = editor.selectionStart;
    endBlock = editor.selectionEnd;
    blockLabel = blockError = "";
    blockDialog.showModal();
  }
  async function insertBlock() {
    const v = story.versions[lang];
    const before = v.body.slice(0, startBlock),
      after = v.body.slice(endBlock);
    const content = v.body.slice(startBlock, endBlock) || "text";
    const prefix =
      before +
      (before && !before.endsWith("\n") ? "\n" : "") +
      ":::kink " +
      blockLabel.trim() +
      "\n";
    const body =
      prefix +
      content +
      "\n:::" +
      (after && !after.startsWith("\n") ? "\n" : "") +
      after;
    try {
      validateBlocks({ ...v, body });
    } catch (e) {
      blockError = e.message;
      return;
    }
    v.body = body;
    change();
    blockDialog.close();
    await tick();
    editor.focus();
    editor.setSelectionRange(prefix.length, prefix.length + content.length);
  }
  function shortcut(event) {
    if (
      busy ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey === event.metaKey
    )
      return;
    const key = (event.shiftKey ? "Shift+" : "") + event.key.toUpperCase();
    const command = formats.find((item) => item.key === key);
    if (!command) return;
    event.preventDefault();
    if (!event.repeat) format(command.marker);
  }
  async function format(marker) {
    const v = story.versions[lang];
    const result = toggleFormat(
      v.body,
      editor.selectionStart,
      editor.selectionEnd,
      marker,
    );
    if (!result) return chooseBlock();
    if (result.body !== v.body) {
      v.body = result.body;
      change();
    }
    await tick();
    editor.focus();
    editor.setSelectionRange(result.start, result.end);
  }
  let stories = $state([]),
    story = $state(null),
    lang = $state("de"),
    page = $state("Library");
  let history = $state([]),
    query = $state(""),
    status = $state(""),
    busy = $state(false);
  let dirty = $state(false),
    dark = $state(false),
    timer,
    pending;
  const destinations = ["Library", "Editions"].map((label) => ({
    label,
    icon: label === "Library" ? LibraryIcon : EditionsIcon,
    id: label,
    href: "/" + label.toLowerCase(),
  }));
  const title = (s) =>
    s.versions[lang].title ||
    s.versions.de.title ||
    s.versions.en.title ||
    "Untitled";
  const words = (t) => t.trim().split(/\s+/).filter(Boolean).length;
  const date = (t) => new Date(t).toLocaleString();
  const blank = () => ({
    id: crypto.randomUUID(),
    rev: 0,
    versions: { en: { title: "", body: "" }, de: { title: "", body: "" } },
  });
  async function api(path = "/api", data) {
    const r = await fetch(
      path,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    if (r.status === 423)
      throw Error(
        "Finish any active transfer and withdraw the edition from its destination before removing it.",
      );
    if (r.status === 502)
      throw Error(
        "Transfer not confirmed. Reopen this edition to retry or withdraw it.",
      );
    if (r.status === 409 && (path === "/publish" || path === "/unpublish"))
      throw Error(
        "Edition changed. Reopen it from Editions before continuing.",
      );
    if (!r.ok)
      throw Error(
        r.status === 409
          ? "Changed elsewhere. Save as a copy to keep your edits."
          : "Request failed. Retry before leaving.",
      );
    return r.json();
  }
  function change() {
    dirty = true;
    status = "Unsaved";
    clearTimeout(timer);
    timer = setTimeout(() => save().catch(() => {}), 800);
  }
  async function save() {
    clearTimeout(timer);
    if (pending) await pending;
    if (!dirty) return;
    dirty = false;
    status = "Saving…";
    pending = api("/api", story)
      .then((rev) => {
        story.rev = rev;
        status = dirty ? "Unsaved" : "Saved";
      })
      .catch((e) => {
        dirty = true;
        status = e.message;
        throw e;
      })
      .finally(() => (pending = null));
    await pending;
  }
  async function action(fn) {
    if (busy) return;
    busy = true;
    try {
      await save();
      await fn();
    } catch (e) {
      status = e.message;
    } finally {
      busy = false;
    }
  }
  function library(label = "Library") {
    return action(async () => {
      stories = await api(label === "Library" ? "/api" : "/editions");
      story = null;
      page = label;
      status = "";
    });
  }
  onMount(() => {
    library();
  });
  function init(versions) {
    for (const l of languages) versions[l].meta ??= {};
    return versions;
  }
  function open(s) {
    story = $state.snapshot(s);
    init(story.versions);
    lang =
      languages.find((l) => s.versions[l].title || s.versions[l].body) ?? "de";
    page = "Write";
    status = s.rev ? "Saved" : "New draft";
  }
  let publishDialog = $state(),
    removing = $state(false);
  function transfer() {
    publishDialog.close();
    action(async () => {
      const { id, rev, hash, target, sent } = story;
      status = "Transferring…";
      const result = await api(removing ? "/unpublish" : "/publish", {
        id,
        rev,
        hash,
        target,
        sent,
      });
      story.sent = result.sent;
      story.translation = result.translation;
      status =
        target === "local"
          ? removing
            ? "Test copy removed"
            : "Local test verified"
          : removing
            ? "Removed from reader"
            : "Reader updated";
    });
  }
  function edition(withdraw = false) {
    action(async () => {
      if (!withdraw)
        for (const l of selected) validateBlocks(story.versions[l]);
      await api(withdraw ? "/withdraw" : "/edition", {
        id: story.id,
        rev: story.rev,
        selected,
      });
      story.edition = withdraw ? null : story.rev;
      status = withdraw ? "Edition removed" : "Edition saved locally";
    });
  }
  function publicationStatus(edition) {
    if (edition.target === "off") return ["neutral", "Publishing disabled"];
    const local = edition.target === "local";
    if (edition.sent === "unconfirmed")
      return [
        "attention",
        local ? "Test transfer unconfirmed" : "Publication unconfirmed",
      ];
    if (!edition.sent)
      return ["neutral", local ? "No test copy" : "Not published"];
    if (edition.sent !== edition.hash)
      return [
        "attention",
        local ? "Older test copy" : "Earlier edition published",
      ];
    return local ? ["neutral", "Test copy only"] : ["live", "Published"];
  }
  function exportText() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [story.versions[lang].title + "\n\n" + story.versions[lang].body],
        { type: "text/plain" },
      ),
    );
    a.download = "story-" + lang + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
</script>

<svelte:window
  onbeforeunload={(e) => {
    if (dirty || status === "Saving…") {
      e.preventDefault();
      e.returnValue = true;
    }
  }}
/>
{#snippet publicationBadge(edition)}
  {@const [tone, label] = publicationStatus(edition)}
  <span class="publication {tone}">{label}</span>
{/snippet}

<div data-theme={dark ? "dark" : "light"}>
  <AppShell
    brand="Stories"
    appLabel="tendstead"
    pageTitle={mobile.current ? "Stories" : page}
    pathname={page === "Editions" ? "/editions" : "/library"}
    {destinations}
    mobilePrimaryIds={["Library", "Editions"]}
    onNavigate={(e, d) => {
      e.preventDefault();
      library(d.label);
    }}
    primaryAction={{
      id: "new",
      label: "New story",
      onclick: () => action(() => open(blank())),
    }}
  >
    {#snippet pageActions()}
      <button
        type="button"
        class="icon-button"
        aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
        onclick={() => (dark = !dark)}
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          {#if dark}
            <circle cx="12" cy="12" r="4" />
            <path
              d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"
            />
          {:else}
            <path d="M20.7 13.5A9 9 0 0 1 10.5 3.3a9 9 0 1 0 10.2 10.2Z" />
          {/if}
        </svg>
      </button>
    {/snippet}
    <section>
      <div class="tools">
        {#each languages.filter((l) => page !== "Read" || complete(story.versions, l)) as l}
          <button aria-pressed={lang === l} onclick={() => (lang = l)}>
            {l.toUpperCase()}
          </button>
        {/each}
        <small role="status">{status}</small>
        {#if dirty}<button onclick={() => action(() => {})}>Retry save</button>
          {#if status.includes("elsewhere")}<button
              onclick={() => {
                story.id = crypto.randomUUID();
                story.rev = 0;
                story.edition = null;
                change();
              }}
            >
              Save as copy
            </button>{/if}
        {/if}
      </div>
      {#if mobile.current}<strong>{page}</strong>{/if}
      {#if !story}
        <ReaderPassword {api} />
        <p>
          {page === "Library"
            ? "Private drafts and translations"
            : "Open an edition to publish or withdraw it. Draft edits stay private."}
        </p>
        <input
          type="search"
          placeholder="Search stories"
          aria-label="Search stories"
          bind:value={query}
        />
        {#each stories.filter((s) => (page === "Library" || s.edition) && Object.values(s.versions).some( (v) => (v.title + " " + v.body)
                  .toLowerCase()
                  .includes(query.toLowerCase()) )) as s}
          <button
            class="row"
            onclick={() =>
              action(async () => {
                if (page === "Library") open(s);
                else {
                  open(s);
                  page = "Read";
                }
              })}
          >
            <strong>{title(s)}</strong>
            {#if page === "Editions"}{@render publicationBadge(s)}{/if}
            <small>
              {date(s.saved)} · {s.edition ? "Edition " + s.edition : "Draft"}
            </small>
          </button>
        {:else}<h2>
            {query
              ? "No matches"
              : page === "Library"
                ? "Start your first story"
                : "No editions yet"}
          </h2>
          <p>
            {query
              ? "Try another title or phrase."
              : page === "Library"
                ? "Choose New story to start writing."
                : "Save an edition from the editor to see it here."}
          </p>{/each}
      {:else}
        {@const v = story.versions[lang]}
        <div class="tools">
          {#if page === "Write"}
            <button onclick={() => action(() => (page = "Preview"))}>
              Preview
            </button>
            <button
              onclick={() =>
                action(async () => {
                  history = await api("/api/" + story.id);
                  page = "History";
                })}
            >
              History
            </button>
            <button
              disabled={!v.title.trim() || !v.body.trim() || busy}
              onclick={chooseLanguages}
            >
              {story.edition ? "Update edition" : "Save edition"}
            </button>
            {#if story.edition}<button onclick={() => edition(true)}>
                Remove edition
              </button>{/if}
          {:else}
            <button
              onclick={() =>
                page === "Read" ? library("Editions") : (page = "Write")}
            >
              Back
            </button>
            {#if page !== "History"}<button onclick={() => window.print()}>
                Print / PDF
              </button>{/if}
          {/if}
          {#if page === "Read"}<a href={"/edition/" + story.id} download>
              Download HTML
            </a>{/if}
          <button onclick={exportText}>Export text</button>
          <small>{words(v.body)} words</small>
        </div>
        {#if page === "Read"}
          {@const local = story.target === "local"}
          {@const langs = languages
            .filter((l) => complete(story.versions, l))
            .join(" · ")
            .toUpperCase()}
          {#key story.id + story.sent}
            {@render publicationBadge(story)}
            <Stats {story} {api} />
          {/key}
          <aside class="publish">
            <strong>
              {local
                ? "Local publishing test"
                : story.target === "off"
                  ? "Publishing disabled"
                  : "Reader"}
            </strong>
            <p>
              Revision {story.rev} · {langs}
            </p>
            {#if local}<p>
                Writes a private test copy on this computer. No upload or shared
                link.
              </p>
            {:else if story.target !== "off"}<p>{story.target}</p>{/if}
            {#if story.target !== "off"}
              <div class="tools">
                <button
                  class="send"
                  disabled={busy}
                  onclick={() => {
                    removing = false;
                    publishDialog.showModal();
                  }}
                >
                  {local ? "Test publish" : "Publish to reader"}
                </button>
                {#if story.sent}
                  <button
                    disabled={busy}
                    onclick={() => {
                      removing = true;
                      publishDialog.showModal();
                    }}
                  >
                    {local ? "Remove test copy" : "Withdraw from reader"}
                  </button>
                  {#if !local}<a
                      href={story.target + "/" + story.id + "/index.html"}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open reader
                    </a>{/if}
                {/if}
              </div>
            {/if}
            <dialog bind:this={publishDialog} aria-label="Confirm transfer">
              <h2>
                {removing
                  ? "Withdraw edition?"
                  : local
                    ? "Test this edition?"
                    : "Publish this edition?"}
              </h2>
              <p>{title(story)} · {langs} · Revision {story.rev}</p>
              <p>{local ? "Local test folder only." : story.target}</p>
              {#if !removing && story.autoTranslate && languages.some((l) => !complete(story.versions, l))}
                <p>
                  The local model will translate this edition into the missing
                  language and publish the labeled translation automatically.
                  Only selected text and public details are sent.
                </p>
              {/if}
              <p>
                {removing
                  ? "The destination copy will be removed. Your draft and edition stay here."
                  : local
                    ? "This replaces any existing test copy."
                    : "All readers with access to this site can read the selected translations. This replaces any previous version."}
              </p>
              <div class="tools">
                <button onclick={() => publishDialog.close()}>
                  Cancel
                </button><button class="confirm" onclick={transfer}>
                  {removing ? "Confirm withdrawal" : "Confirm transfer"}
                </button>
              </div>
            </dialog>
          </aside>
        {/if}
        {#if page === "Write"}
          <dialog bind:this={picker} aria-label="Edition languages">
            <h2>Include in this edition</h2>
            <p>
              Select the human versions to include. With local AI configured, a
              missing language will be translated automatically for readers.
              Unchecked drafts stay private.
            </p>
            {#each languages as code}
              <label>
                <input
                  type="checkbox"
                  value={code}
                  bind:group={selected}
                  disabled={!complete(story.versions, code)}
                />
                {code === "en" ? "English" : "German"} · {story.versions[code]
                  .title || "Untitled"}
                {complete(story.versions, code) ? "" : " (incomplete)"}
              </label>
            {/each}
            <div class="tools">
              <button onclick={() => picker.close()}>Cancel</button>
              <button
                class="confirm"
                disabled={!selected.length || busy}
                onclick={() => {
                  picker.close();
                  edition();
                }}
              >
                Confirm edition
              </button>
            </div>
          </dialog>
          <input
            class="title"
            placeholder="Title"
            aria-label="Title"
            disabled={busy}
            bind:value={v.title}
            oninput={change}
          />
          <details class="metadata">
            <summary>Story details · tags, kinks, warnings and ratings</summary>
            {#key story.id + lang}
              {@const known = vocabulary(stories, lang, v.meta)}
              <Suggestions {known} {v} {lang} {change} {busy} />
              <div class="grid">
                {#each ["author", "summary"] as key}
                  <label>
                    {key === "author" ? "Author" : "Synopsis"}
                    <input
                      disabled={busy}
                      maxlength="5000"
                      bind:value={v.meta[key]}
                      oninput={change}
                    />
                  </label>
                {/each}
                {#each Object.entries( { genre: "Genre", tags: "Tags", kinks: "Kinks", warnings: "Content warnings" } ) as [key, label]}
                  <Chips
                    {label}
                    {busy}
                    {change}
                    bind:value={v.meta[key]}
                    options={known[key]}
                  />
                {/each}
                {#each ["spice", "kink"] as key}
                  <label>
                    {key === "spice" ? "🔥 Spice" : "💎 Kink"}
                    <select
                      disabled={busy}
                      bind:value={v.meta[key]}
                      onchange={change}
                    >
                      <option value="">Unrated</option>
                      {#each [0, 1, 2, 3, 4, 5] as n}<option value={n}>
                          {n} / 5
                        </option>{/each}
                    </select>
                  </label>
                {/each}
              </div>
            {/key}
          </details>
          <dialog bind:this={blockDialog} aria-label="Kink block">
            <form
              onsubmit={(e) => {
                e.preventDefault();
                insertBlock();
              }}
            >
              <h2>Kink block</h2>
              <p>
                Readers see this label in the overview and can open the passage
                or skip it. The text is still in the page source.
              </p>
              <label for="block-label">Kink label</label>
              <input
                id="block-label"
                list="block-options"
                bind:value={blockLabel}
                maxlength="120"
                required
                class="block-label"
                placeholder="Choose or enter a label"
              />
              <datalist id="block-options">
                {#each (v.meta.kinks ?? "")
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean) as option}<option value={option}
                  ></option>{/each}
              </datalist>
              {#if blockError}<p role="alert">{blockError}</p>{/if}
              <div class="tools">
                <button type="button" onclick={() => blockDialog.close()}>
                  Cancel
                </button><button
                  type="submit"
                  class="confirm"
                  disabled={!blockLabel.trim()}
                >
                  Mark passage
                </button>
              </div>
            </form>
          </dialog>
          <div class="tools formats">
            {#each formats as command}
              <button
                disabled={busy}
                title={command.label +
                  " (Ctrl+" +
                  command.key +
                  " / ⌘+" +
                  command.key +
                  ")"}
                aria-keyshortcuts={"Control+" +
                  command.key +
                  " Meta+" +
                  command.key}
                onclick={() => format(command.marker)}
              >
                <svelte:element this={command.tag ?? "span"}>
                  {command.label}
                </svelte:element>
              </button>
            {/each}
            <Notes {v} {editor} {change} disabled={busy} />
            <small>
              {Math.max(1, Math.ceil(words(v.body) / 220))} min read
            </small>
          </div>
          <textarea
            bind:this={editor}
            onkeydown={shortcut}
            aria-label="Story"
            {lang}
            disabled={busy}
            placeholder="Start writing…"
            bind:value={v.body}
            oninput={change}></textarea>
        {:else if page === "History"}
          {#each history as r}
            <details>
              <summary>Revision {r.rev} · {date(r.saved)} · {title(r)}</summary>
              <article>{r.versions[lang].body}</article>
              <button
                onclick={() => {
                  story.versions = init($state.snapshot(r.versions));
                  page = "Write";
                  change();
                }}
              >
                Restore both languages as new revision
              </button>
            </details>
          {:else}<p>No saved revisions</p>{/each}
        {:else}
          <article class="reading" {lang}>
            {@html details(v)}
            <div class="prose">
              {@html prose(v.body || "No text in this language yet.", lang)}
            </div>
          </article>
        {/if}
      {/if}
    </section>
  </AppShell>
</div>

<style>
  .icon-button {
    display: grid;
    place-items: center;
    width: 43px;
    height: 43px;
    padding: 0;
    border-radius: 8px;
    color: var(--ts-muted);
    cursor: pointer;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 14px;
    margin: 14px 0;
  }
  .grid select {
    background: var(--ts-surface);
    color: inherit;
    padding: 10px;
    border-radius: 12px;
    border: 1px solid var(--ts-border);
    margin-left: 10px;
  }
  .metadata summary {
    color: var(--ts-primary);
  }
  article.reading {
    white-space: normal;
  }
  .publish {
    padding: 18px;
    border: 1px solid var(--ts-border);
    border-radius: 16px;
    overflow-wrap: anywhere;
    background: var(--ts-surface-subtle);
  }
  .publish p {
    margin: 6px 0;
    font-size: 0.95rem;
  }
  .publish .tools {
    margin: 14px 0 0;
  }
  .publish .send {
    background: var(--ts-primary);
    color: var(--ts-on-primary);
  }
  @media print {
    .publish {
      display: none;
    }
  }
  dialog {
    width: min(440px, 92vw);
    border: 1px solid var(--ts-border);
    border-radius: 18px;
    padding: 24px;
    color: var(--ts-text);
    background: var(--ts-surface);
    overflow-wrap: anywhere;
  }
  dialog::backdrop {
    background: #19171d80;
  }
  dialog label {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
  }
  dialog input {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    accent-color: var(--ts-primary);
  }
  dialog .block-label {
    width: 100%;
    height: auto;
    padding: 12px;
    box-sizing: border-box;
  }
  dialog .tools {
    justify-content: end;
    margin: 20px 0 0;
  }
  dialog .confirm {
    background: var(--ts-primary);
    color: var(--ts-on-primary);
  }
  .formats {
    margin: 14px 0;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--ts-border);
  }
  .prose :global(h2) {
    font-size: 1.35em;
    line-height: 1.25;
    margin: 1.5em 0 0;
    break-after: avoid;
  }

  section {
    max-width: 820px;
    margin: auto;
    padding: 8px 0 64px;
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  button,
  input,
  textarea {
    font: inherit;
    color: inherit;
    background: var(--ts-surface);
    border: 1px solid var(--ts-border);
    border-radius: 12px;
    padding: 10px 15px;
  }
  button:hover,
  button[aria-pressed="true"] {
    background: var(--ts-selection);
    color: var(--ts-on-selection);
  }
  button:disabled {
    opacity: 0.55;
  }
  input,
  textarea,
  .row {
    width: 100%;
    display: block;
  }
  .row {
    text-align: left;
    margin: 12px 0;
    padding: 20px;
    overflow-wrap: anywhere;
  }
  .publication {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--ts-surface-subtle);
    color: var(--ts-text);
    font: 600 0.875rem/1.4 system-ui;
  }
  .publication::before {
    content: "";
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
  .publication.live {
    background: #d7f6e5;
    color: #145534;
  }
  .publication.attention {
    background: #ffedc5;
    color: #724300;
  }
  .row .publication {
    margin: 8px 10px 0 0;
  }
  .row strong {
    display: block;
    font:
      bold 1.4rem Georgia,
      serif;
  }
  small,
  p {
    color: var(--ts-muted);
  }
  .title,
  textarea,
  article {
    font:
      1.28rem/1.8 Georgia,
      serif;
    border: 0;
    padding: 8px;
    overflow-wrap: anywhere;
  }
  .title {
    font:
      bold clamp(2rem, 5vw, 3rem)/1.2 Georgia,
      serif;
  }
  article {
    white-space: pre-wrap;
    max-width: 65ch;
    margin: auto;
  }
  textarea {
    min-height: 55dvh;
    resize: vertical;
  }
  details {
    padding: 16px;
    border-bottom: 1px solid var(--ts-border);
  }
  summary {
    cursor: pointer;
  }
  @media print {
    :global(body *) {
      visibility: hidden;
    }
    article,
    article :global(*) {
      visibility: visible;
      color: black;
    }
    article {
      position: absolute;
      inset: 0;
      background: white;
      font-size: 12pt;
    }
  }
</style>
