import { test } from "node:test";
import assert from "node:assert/strict";
import { vocabulary, terms } from "./vocabulary.js";

test("reuse established wording within a language and category", () => {
  const stories = [
    {
      versions: {
        en: { meta: { tags: "Slow Burn, Rain", warnings: "Heights" } },
        de: { meta: { tags: "Regen" } },
      },
    },
    { versions: { en: { meta: { tags: "slow-burn, RAIN" } }, de: {} } },
  ];
  const known = vocabulary(stories, "en", { tags: "Night" });
  assert.deepEqual(known.tags, ["Slow Burn", "Rain", "Night"]);
  assert.deepEqual(
    terms(["slow_burn", "SLOW  BURN", "rain", "Sea"], known.tags),
    ["Slow Burn", "Rain", "Sea"],
  );
  assert.deepEqual(vocabulary(stories, "de", {}).tags, ["Regen"]);
  assert.deepEqual(known.warnings, ["Heights"]);
});
