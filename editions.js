export const languages = ["de", "en"];

export function complete(versions, lang) {
  return Boolean(versions[lang]?.title.trim() && versions[lang]?.body.trim());
}

// Only return the selected fields, even if the draft contains extra metadata.
export function snapshot(versions, selected) {
  if (
    !Array.isArray(selected) ||
    !selected.length ||
    new Set(selected).size !== selected.length ||
    !selected.every(
      (lang) => languages.includes(lang) && complete(versions, lang),
    )
  ) {
    throw Error("Choose complete translations");
  }
  return Object.fromEntries(
    languages.map((lang) => {
      const { title, body } = versions[lang];
      return [
        lang,
        selected.includes(lang)
          ? { title, body, ...publicMeta(versions[lang].meta) }
          : { title: "", body: "" },
      ];
    }),
  );
}

export function publicMeta(meta) {
  if (!meta) return {};
  const result = {};
  for (const key of [
    "genre",
    "author",
    "tags",
    "kinks",
    "warnings",
    "summary",
    "spice",
    "kink",
  ]) {
    const value = meta[key];
    if (value == null || value === "") continue;
    if (["spice", "kink"].includes(key)) {
      if (!/^[0-5]$/.test(String(value))) throw Error("Invalid rating");
      result[key] = Number(value);
    } else {
      if (typeof value !== "string" || value.length > 5000)
        throw Error("Invalid field");
      result[key] = value;
    }
  }
  return { meta: result };
}

// Keep the delimiters out of Markdown and translation requests.
export function passages(body) {
  const parts = [];
  let label = "",
    start = 0;
  for (const match of body.matchAll(/^:::([ \t]*kink\b[^\n]*)?[ \t]*\r?$/gm)) {
    const text = body.slice(start, match.index);
    if (match[1]) {
      if (label) throw Error("Kink blocks cannot overlap.");
      label = match[1].trim().slice(4).trim();
      if (!label || label.length > 120 || label.includes(","))
        throw Error("Give each kink block one label of up to 120 characters.");
      if (text) parts.push({ text });
    } else {
      if (!label || !text.trim())
        throw Error("Check the opening marker and text of each kink block.");
      parts.push({ label, text });
      label = "";
    }
    start = match.index + match[0].length;
  }
  if (label) throw Error("Close the kink block with ::: on its own line.");
  if (start < body.length) parts.push({ text: body.slice(start) });
  return parts;
}
export function validateBlocks(v) {
  const labels = passages(v.body)
    .map((p) => p.label)
    .filter(Boolean);
  if (!labels.length) return v.meta;
  const items = (v.meta?.kinks || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const kinks = [
    ...new Map([...items, ...labels].map((x) => [x.toLowerCase(), x])).values(),
  ].join(", ");
  if (kinks.length > 5000) throw Error("Shorten the list of kinks.");
  return { ...v.meta, kinks };
}
