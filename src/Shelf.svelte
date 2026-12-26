<script>
  import LibraryIcon from "./LibraryIcon.svelte";
  import { AppShell } from "@tendstead/ui";
  import { onMount, tick } from "svelte";
  let rows = $state([]),
    message = $state("Loading…");
  onMount(async () => {
    try {
      const r = await fetch("/catalog");
      if (!r.ok) throw Error();
      rows = await r.json();
      message = "";
      await tick();
      const script = document.createElement("script");
      script.src = "/actions.js";
      document.head.append(script);
    } catch {
      message = "Unable to load stories. Reload to try again.";
    }
  });
</script>

<div data-theme="dark">
  <AppShell
    brand="Stories"
    appLabel="tendstead"
    pageTitle="Stories"
    pathname="/"
    destinations={[
      { label: "Stories", icon: LibraryIcon, id: "Stories", href: "/" },
    ]}
    mobilePrimaryIds={["Stories"]}
  >
    <section>
      <h1>Reading room</h1>
      <input
        type="search"
        aria-label="Find a story"
        placeholder="Find a story…"
      />
      <div id="filters"></div>
      {#each rows as s}
        <a data-story={s.info} href={"/" + s.id + "/index.html"}>
          <strong>{s.title}</strong><small>
            {s.langs.join(" · ").toUpperCase()}　 ↑ {s.up}　↓ {s.down}
          </small>
        </a>
      {:else}<p>
          {message || "No published stories yet."}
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
  a:global([hidden]) {
    display: none;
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
