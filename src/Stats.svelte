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
  let votes = $state(null),
    loading = $state(false),
    syncedAt = $state(null),
    stale = $state(false),
    feedbackError = $state("");
  async function readCounts() {
    if (!story.pi) return refresh();
    if (loading) return;
    loading = true;
    try {
      const result = await api("/feedback/" + story.id);
      if (!result) {
        feedbackError = story.sent
          ? "Waiting for the first Gutenberg sync."
          : "No published view history.";
        return;
      }
      syncedAt = result.syncedAt;
      stale = result.stale;
      views = result.views;
      votes = { up: result.up, down: result.down };
      feedbackError = "";
    } catch {
      feedbackError = "Unable to read saved counts.";
    } finally {
      loading = false;
    }
  }
  let serial = 0;
  async function refresh() {
    const ticket = ++serial;
    try {
      const result = await api("/stats/" + story.id);
      if (ticket !== serial) return;
      if (!story.pi) views = result.views;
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
    if (story.pi) readCounts();
    const counts = setInterval(() => {
      if (story.pi && !document.hidden) readCounts();
    }, 60000);
    const timer = setInterval(() => {
      if (!document.hidden && job && job.state !== "ready") refresh();
    }, 5000);
    return () => {
      clearInterval(timer);
      clearInterval(counts);
    };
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
  {#if votes}<p>↑ {votes.up} upvotes · ↓ {votes.down} downvotes</p>{/if}
  {#if syncedAt}<p>
      Synced {date(syncedAt)}{story.sent
        ? stale
          ? " · Refresh delayed. Showing saved counts."
          : " · Updates every 5 minutes"
        : " · Archived"}
    </p>{/if}
  {#if feedbackError}<p role="status">{feedbackError}</p>{/if}
  <details
    ontoggle={(e) => {
      if (e.currentTarget.open) readCounts();
    }}
  >
    <summary>
      {views === null
        ? loading
          ? "Loading views…"
          : story.pi
            ? "View history"
            : "View history unavailable"
        : views.reduce((sum, row) => sum + row.count, 0) + " views"} · Editor only
    </summary>
    <p>Story opens per minute in your local time, including reloads.</p>
    {#if !story.pi}<button disabled={loading} onclick={readCounts}>
        Refresh counts
      </button>{/if}
    {#if views?.length}<div>
        <table>
          <thead><tr><th>Opened</th><th>Views</th></tr></thead>
          <tbody>
            {#each views as row}<tr>
                <td>
                  {row.viewedAt == null
                    ? "Hour starting " + date(row.hour)
                    : date(row.viewedAt)}
                </td><td>{row.count}</td>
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
