import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleFormat } from "./src/format.js";

test("inline formatting merges overlaps, toggles subsets and keeps other styles", () => {
  for (const marker of ["**", "*", "++", "==", "::"]) {
    const wrap = (s) => marker + s + marker;
    const mixed = "this " + wrap("is") + " bold";
    const full = wrap("this is bold");
    assert.equal(toggleFormat(mixed, 0, mixed.length, marker).body, full);
    assert.equal(
      toggleFormat(full, 0, full.length, marker).body,
      "this is bold",
    );
    const start = marker.length + 5;
    assert.equal(
      toggleFormat(full, start, start + 2, marker).body,
      wrap("this") + " is " + wrap("bold"),
    );
    assert.equal(toggleFormat(full, start, start, marker).body, "this is bold");
    assert.equal(
      toggleFormat(full + " now", start, full.length + 4, marker).body,
      wrap("this is bold now"),
    );
  }
  for (const [marker, expected] of [
    ["**", "*text*"],
    ["*", "**text**"],
  ])
    assert.equal(toggleFormat("***text***", 3, 7, marker).body, expected);
  assert.equal(
    toggleFormat("**this **is** bold**", 0, 20, "**").body,
    "this is bold",
  );
  assert.equal(
    toggleFormat("a *word* here", 0, 13, "**").body,
    "**a *word* here**",
  );
});

test("multiline toggles preserve headings, blank lines and optional block markers", () => {
  const text = "## One\n\n:::kink Silk\nTwo\n:::\nThree";
  const result = toggleFormat(text, 0, text.length, "**");
  assert.equal(
    result.body,
    "## **One**\n\n:::kink Silk\n**Two**\n:::\n**Three**",
  );
  assert.equal(
    toggleFormat(result.body, result.start, result.end, "**").body,
    text,
  );
});
