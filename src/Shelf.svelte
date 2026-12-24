<script>
  import { AppShell } from "@tendstead/ui";
  import { onMount } from "svelte";
  let rows = $state([]),
    saved = $state(false),
    query = $state(""),
    message = $state("Loading…");
  const destinations = ["Stories", "Bookmarks"].map((label) => ({
    label,
    id: label,
    href: "/" + label.toLowerCase(),
  }));
  onMount(async () => {
    try {
      const r = await fetch("/catalog");
      if (!r.ok) throw Error();
      rows = await r.json();
      message = "";
    } catch {
      message = "Unable to load stories. Reload to try again.";
    }
  });
</script>

<div data-theme="dark">
  <AppShell
    brand="Tendstead"
    appLabel="Stories"
    pageTitle={saved ? "Bookmarks" : "Stories"}
    pathname={saved ? "/bookmarks" : "/stories"}
    {destinations}
    mobilePrimaryIds={["Stories", "Bookmarks"]}
    onNavigate={(e, d) => {
      e.preventDefault();
      saved = d.id === "Bookmarks";
    }}
  >
    <section>
      <h1>{saved ? "Saved on this browser" : "Reading room"}</h1>
      <input
        type="search"
        aria-label="Find a story"
        placeholder="Find a story…"
        bind:value={query}
      />
      {#each rows.filter((s) => (!saved || localStorage[s.id]) && s.title
            .toLowerCase()
            .includes(query.toLowerCase())) as s}
        <a href={"/" + s.id + "/index.html"}>
          <strong>{s.title}</strong><small>
            {s.langs.join(" · ").toUpperCase()}　 ↑ {s.up}　↓ {s.down}
            {localStorage[s.id] ? "　★" : ""}
          </small>
        </a>
      {:else}<p>
          {message ||
            (query
              ? "No matches"
              : saved
                ? "Open a story and tap Bookmark to save it here."
                : "No published stories yet.")}
        </p>{/each}
    </section>
  </AppShell>
</div>

<style>
  section {
    max-width: 780px;
    margin: auto;
    padding: 16px 0 90px;
  }
  h1,
  strong {
    font:
      bold clamp(1.6rem, 4vw, 2.4rem) Georgia,
      serif;
    color: #ffab32;
  }
  a,
  input {
    box-sizing: border-box;
    display: block;
    width: 100%;
    margin: 16px 0;
    background: #181a1b;
    color: #eee;
    border: 1px solid #554535;
    border-radius: 16px;
    padding: 20px;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  a:hover {
    border-color: #ffab32;
  }
  strong {
    font-size: 1.55rem;
  }
  small {
    display: block;
    margin-top: 12px;
  }
  input {
    font: inherit;
  }
</style>
