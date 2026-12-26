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

function addWarnings(link, warnings, index) {
  const tags = String(warnings ?? "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  if (!tags.length) return;
  const entry = document.createElement("div");
  entry.style.cssText = "position:relative;margin:16px 0";
  link.replaceWith(entry);
  entry.append(link);
  link.style.margin = "0";
  link.style.paddingRight = "56px";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.setAttribute(
    "aria-label",
    "Content warnings for " + link.querySelector("strong").textContent,
  );
  toggle.style.cssText =
    "position:absolute;right:6px;top:6px;width:44px;height:44px;background:transparent;color:#ffbf65;border:0;cursor:pointer;display:grid;place-items:center";
  toggle.innerHTML =
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 21h20L12 3ZM12 9v5M12 17v.2"/></svg>';
  const details = document.createElement("div");
  details.id = "warnings-" + index;
  details.style.cssText =
    "position:relative;display:flex;flex-wrap:wrap;gap:6px;padding:8px 0;color:#ffcb86;font: .9rem/1.5 system-ui";
  for (const tag of tags) {
    const chip = document.createElement("span");
    chip.style.cssText =
      "background:#30261c;border:1px solid #735432;border-radius:12px;padding:3px 10px;overflow-wrap:anywhere;max-width:100%;box-sizing:border-box";
    chip.textContent = tag;
    details.append(chip);
  }
  toggle.setAttribute("aria-controls", details.id);
  entry.append(toggle, details);
  function show(open) {
    details.style.display = open ? "flex" : "none";
    toggle.setAttribute("aria-expanded", String(open));
  }
  show(false);
  let pinned = false;
  toggle.onpointerenter = (e) => {
    if (e.pointerType === "mouse") show(true);
  };
  entry.onpointerleave = () => {
    if (!pinned) show(false);
  };
  toggle.onclick = () => {
    pinned = !pinned;
    show(pinned);
  };
  function close() {
    pinned = false;
    show(false);
  }
  toggle.onkeydown = (e) => {
    if (e.key === "Escape") close();
  };
  toggle.onblur = close;
  return entry;
}

// Shared by the static Pi index and the standalone shelf.
function catalog() {
  const panel = document.getElementById("filters");
  const search = document.querySelector('input[type="search"]');
  const cards = Array.from(
    document.querySelectorAll("a[data-story]"),
    (link, index) => {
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
      const entry = addWarnings(link, meta.warnings, index) ?? link;
      return { link, entry, meta };
    },
  );
  if (!cards.length) return;
  const list = (meta, key) =>
    String(meta[key] ?? "")
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  const filters = [];
  const controls = [];
  const style = document.createElement("style");
  style.textContent = `
    #filters {display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;margin:12px 0}
    #filters details,#filters select {background:#181a1b;color:#ffbf65;border:1px solid #84562e;border-radius:12px;max-width:100%;font:.92rem system-ui;box-sizing:border-box}
    #filters summary,#filters select {cursor:pointer;padding:11px}
    #filters details[open] {flex-basis:100%}
    #filters .options,#filters .chosen {display:flex;gap:6px;flex-wrap:wrap}
    #filters .options {padding:0 10px 10px}
    #filters .chosen:not(:empty) {flex-basis:100%}
    #filters button {font:inherit;background:transparent;color:inherit;border:none;cursor:pointer;padding:10px}
    #filters .options button,#filters .chosen button {border:1px solid #65513b;border-radius:20px;padding:8px 12px;color:#ffe4bf;overflow-wrap:anywhere;max-width:100%;font:.92rem system-ui}
    #filters button[aria-pressed=true],#filters .chosen button {background:#ffbf65;color:#241807}
    #filters button:hover {border-color:#ffbf65}
    #filters small {align-self:center}
  `;
  document.head.append(style);
  const chosen = document.createElement("div");
  chosen.className = "chosen";
  const status = document.createElement("small");
  status.role = "status";
  function apply() {
    let count = 0;
    for (const { link, entry, meta } of cards) {
      entry.hidden =
        !link.textContent
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()) ||
        filters.some((matches) => !matches(meta));
      if (!entry.hidden) count++;
    }
    status.textContent = count ? "" : "No matches";
  }
  for (const [label, key, exclude = false] of [
    ["Genre", "genre"],
    ["Tags", "tags"],
    ["Kinks", "kinks"],
    ["Exclude kink", "kinks", true],
  ]) {
    const values = new Map();
    for (const { meta } of cards) {
      for (const raw of String(meta[key] ?? "").split(",")) {
        const value = raw.trim();
        if (value) values.set(value.toLowerCase(), value);
      }
    }
    if (!values.size) continue;
    const group = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = label;
    const options = document.createElement("div");
    options.className = "options";
    options.role = "group";
    options.setAttribute("aria-label", label);
    group.append(summary, options);
    panel.append(group);
    const selected = new Set();
    filters.push((meta) => {
      if (!selected.size) return true;
      const terms = list(meta, key);
      const any = terms.some((term) => selected.has(term));
      if (exclude) return !any;
      return key === "genre"
        ? any
        : [...selected].every((term) => terms.includes(term));
    });
    controls.push(() => {
      group.open = false;
    });
    for (const [keyName, name] of [...values].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const option = document.createElement("button");
      option.textContent = name;
      option.setAttribute("aria-pressed", "false");
      const chip = document.createElement("button");
      chip.textContent = (exclude ? "− " : "") + name + " ×";
      chip.setAttribute("aria-label", "Remove " + label + " filter: " + name);
      function set(active) {
        option.setAttribute("aria-pressed", String(active));
        if (active) {
          selected.add(keyName);
          chosen.append(chip);
        } else {
          selected.delete(keyName);
          chip.remove();
        }
      }
      option.onclick = () => {
        set(!selected.has(keyName));
        apply();
      };
      chip.onclick = () => {
        set(false);
        apply();
        summary.focus();
      };
      controls.push(() => set(false));
      options.append(option);
    }
  }
  for (const [label, key] of [
    ["Spice", "spice"],
    ["Kink rating", "kink"],
  ]) {
    const select = document.createElement("select");
    select.setAttribute("aria-label", label);
    select.add(new Option(label, ""));
    for (let i = 0; i < 5; i++)
      select.add(new Option(label + " > " + i, String(i)));
    select.onchange = apply;
    panel.append(select);
    filters.push(
      (meta) => select.value === "" || Number(meta[key]) > Number(select.value),
    );
    controls.push(() => {
      select.value = "";
    });
  }
  search.oninput = apply;
  const reset = document.createElement("button");
  reset.textContent = "Clear filters";
  reset.style.cssText =
    "background:transparent;color:inherit;border:0;cursor:pointer";
  reset.onclick = () => {
    search.value = "";
    for (const clear of controls) clear();
    apply();
  };
  panel.append(reset, status, chosen);
  apply();
}
