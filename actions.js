const id = location.pathname.split("/")[1];
const nav = document.querySelector("nav");
function button(label, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  nav.append(b);
  return b;
}
const bookmark = button("Bookmark", () => {
  if (localStorage[id]) localStorage.removeItem(id);
  else localStorage[id] = "saved";
  update();
});
const up = button("↑ Upvote", () => vote(1)),
  down = button("↓ Downvote", () => vote(-1));
const status = document.createElement("small");
status.role = "status";
nav.append(status);
function update() {
  bookmark.ariaPressed = String(!!localStorage[id]);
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
