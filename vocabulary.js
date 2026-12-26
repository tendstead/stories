export const fields = ["genre", "tags", "kinks", "warnings"];

function identity(label) {
  return label
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_‐‑–-]+/gu, " ");
}

// Keep the first spelling, preferring the library over new input.
export function terms(items, known = []) {
  const preferred = new Map(known.map((label) => [identity(label), label]));
  const result = new Map();
  for (const item of items) {
    for (const raw of item.split(",")) {
      const label = raw.trim().replace(/\s+/gu, " ");
      const key = identity(label);
      if (label && !result.has(key))
        result.set(key, preferred.get(key) ?? label);
    }
  }
  return [...result.values()];
}

export function vocabulary(stories, lang, current) {
  return Object.fromEntries(
    fields.map((key) => [
      key,
      terms([
        ...stories.map((s) => s.versions[lang].meta?.[key] ?? ""),
        current[key] ?? "",
      ]),
    ]),
  );
}
