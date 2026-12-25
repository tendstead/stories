if (document.getElementById("filters")) catalog();
else {
  const id = location.pathname.split("/")[1];
  if (document.currentScript?.hasAttribute("data-pi")) {
    fetch("./view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      keepalive: true,
    }).catch(() => {});
  }
  const nav = document.querySelector("nav");
  function button(label, fn) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    nav.append(b);
    return b;
  }
  const up = button("↑ Upvote", () => vote(1)),
    down = button("↓ Downvote", () => vote(-1));
  const status = document.createElement("small");
  status.role = "status";
  nav.append(status);
  function update() {
    up.ariaPressed = String(localStorage["score" + id] === "1");
    down.ariaPressed = String(localStorage["score" + id] === "-1");
  }
  async function vote(score) {
    up.disabled = down.disabled = true;
    try {
      const token = (localStorage["vote" + id] ??= crypto.randomUUID());
      if (Number(localStorage["score" + id]) === score) score = 0;
      const r = await fetch("./vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, score }),
      });
      if (!r.ok) throw Error();
      localStorage["score" + id] = score;
      update();
      status.textContent = score ? "Vote saved" : "Vote removed";
    } catch {
      status.textContent = "Vote unavailable";
    } finally {
      up.disabled = down.disabled = false;
    }
  }
  update();
}

// Shared by the static Pi index and the standalone shelf.
function catalog() {
  const panel = document.getElementById("filters");
  const search = document.querySelector('input[type="search"]');
  const cards = Array.from(
    document.querySelectorAll("a[data-story]"),
    (link) => {
      let meta = {};
      try {
        meta =
          JSON.parse(decodeURIComponent(link.dataset.story || "%7B%7D")) ?? {};
      } catch {}
      const add = (label, value) => {
        if (!value) return;
        const line = document.createElement("small");
        line.style.cssText =
          "display:block;margin-top:8px;font: .9rem/1.5 system-ui;color:#e3d6c6";
        line.textContent = label + value;
        link.append(line);
      };
      add(
        "",
        [
          meta.genre,
          meta.spice != null ? "🔥 " + meta.spice + "/5" : "",
          meta.kink != null ? "💎 " + meta.kink + "/5" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      );
      add("Tags · ", meta.tags);
      add("Kinks · ", meta.kinks);
      add("Content warnings · ", meta.warnings);
      return { link, meta };
    },
  );
  if (!cards.length) return;
  const list = (meta, key) =>
    String(meta[key] ?? "")
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  const filters = [];
  panel.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin:12px 0";
  const status = document.createElement("small");
  status.role = "status";
  function apply() {
    let count = 0;
    for (const { link, meta } of cards) {
      link.hidden =
        !link.textContent
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()) ||
        filters.some(
          ({ select, key, exclude }) =>
            select.value && list(meta, key).includes(select.value) === exclude,
        );
      if (!link.hidden) count++;
    }
    status.textContent = count ? "" : "No matches";
  }
  for (const [label, key, exclude = false] of [
    ["Genre", "genre"],
    ["Tags", "tags"],
    ["Kinks", "kinks"],
    ["Exclude kink", "kinks", true],
    ["Spice", "spice"],
    ["Kink rating", "kink"],
  ]) {
    const values = [
      ...new Set(cards.flatMap(({ meta }) => list(meta, key))),
    ].sort();
    if (!values.length) continue;
    const select = document.createElement("select");
    select.setAttribute("aria-label", label);
    select.style.cssText =
      "background:#181a1b;color:#ffbf65;border:1px solid #84562e;border-radius:12px;padding:10px;max-width:100%;font: .92rem system-ui";
    select.add(new Option(label, ""));
    for (const value of values)
      select.add(new Option(label + " · " + value, value));
    select.onchange = apply;
    panel.append(select);
    filters.push({ select, key, exclude });
  }
  search.oninput = apply;
  const reset = document.createElement("button");
  reset.textContent = "Clear filters";
  reset.style.cssText =
    "background:transparent;color:inherit;border:0;cursor:pointer";
  reset.onclick = () => {
    search.value = "";
    for (const { select } of filters) select.value = "";
    apply();
  };
  panel.append(reset, status);
  apply();
}
