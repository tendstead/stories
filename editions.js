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
