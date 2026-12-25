<script>
  import { onMount } from "svelte";
  let { story, api } = $props();
  let views = $state(null),
    message = $state(""),
    waiting = $state(false);
  const date = (ms) =>
    new Date(ms).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  let job = $derived(story.translation);
  let serial = 0;
  async function refresh() {
    const ticket = ++serial;
    try {
      const result = await api("/stats/" + story.id);
      if (ticket !== serial) return;
      views = result.views;
      if (result.translation?.hash === story.translation?.hash)
        story.translation = result.translation;
      message = "";
    } catch {
      message = "Unable to update statistics.";
    }
  }
  async function retry() {
    waiting = true;
    try {
      await api("/retry", { id: story.id, rev: story.rev, hash: job.hash });
      await refresh();
    } catch {
      message = "Unable to retry. Refresh the edition.";
    } finally {
      waiting = false;
    }
  }
  onMount(() => {
    refresh();
    const timer = setInterval(() => {
      if (!document.hidden && job && job.state !== "ready") refresh();
    }, 5000);
    return () => clearInterval(timer);
  });
</script>

<section>
  {#if job}
    <p>
      Published story · AI {job.lang.toUpperCase()} · {job.state === "ready"
        ? "Ready"
        : job.state === "translating"
          ? "Translating…"
          : job.due > Date.now()
            ? "Retry at " + date(job.due)
            : "Queued"}
    </p>
    {#if job.state === "pending" && job.due > Date.now()}<button
        disabled={waiting || !story.autoTranslate}
        onclick={retry}
      >
        Retry translation now
      </button>{/if}
  {:else if !story.autoTranslate}<p>Automatic translation is off.</p>{/if}
  <details
    ontoggle={(e) => {
      if (e.currentTarget.open) refresh();
    }}
  >
    <summary>
      {views === null
        ? "View history unavailable"
        : views.reduce((sum, row) => sum + row.count, 0) + " views"} · Editor only
    </summary>
    <p>Story opens per hour in your local time, including reloads.</p>
    <button onclick={refresh}>Refresh counts</button>
    {#if views?.length}<div>
        <table>
          <thead><tr><th>Hour starting</th><th>Views</th></tr></thead>
          <tbody>
            {#each views as row}<tr>
                <td>{date(row.hour)}</td><td>{row.count}</td>
              </tr>{/each}
          </tbody>
        </table>
      </div>{/if}
  </details>
  {#if message}<p role="status">{message}</p>{/if}
</section>

<style>
  section {
    border: 1px solid var(--ts-border);
    border-radius: 16px;
    padding: 16px;
    margin-bottom: 12px;
  }
  p {
    margin: 0 0 10px;
  }
  summary,
  button {
    cursor: pointer;
  }
  button {
    padding: 8px 12px;
    color: inherit;
    background: var(--ts-surface);
    border: 1px solid var(--ts-border);
    border-radius: 10px;
    margin-bottom: 8px;
  }
  div {
    max-height: 16rem;
    overflow: auto;
  }
  table {
    width: 100%;
    text-align: left;
  }
  th,
  td {
    padding: 6px;
    border-bottom: 1px solid var(--ts-border);
  }
  @media print {
    section {
      display: none;
    }
  }
</style>
