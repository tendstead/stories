import { languages, publicMeta, passages, validateBlocks } from "./editions.js";
import MarkdownIt from "markdown-it";
const md = new MarkdownIt("zero", { html: false, breaks: true }).enable([
  "heading",
  "emphasis",
  "list",
  "blockquote",
  "escape",
  "newline",
]);
const escape = md.utils.escapeHtml;
const marks = { "++": "u", "==": "mark", "::": "strong" };
// Process text tokens only. Neither HTML nor links are enabled.
md.renderer.rules.text = (tokens, i) =>
  escape(tokens[i].content).replace(
    /(\+\+|==|::)([^\n]+?)\1/g,
    (_, key, text) => {
      const tag = marks[key];
      return (
        "<" +
        tag +
        (key === "::" ? ' class="heat"' : "") +
        ">" +
        text +
        "</" +
        tag +
        ">"
      );
    },
  );
export function prose(text, lang = "en") {
  try {
    return passages(text)
      .map(({ label, text }) =>
        label
          ? `<details class="optional"><summary>💎 ${escape(label)} <span>${lang === "de" ? "Optionale Passage" : "Optional passage"}</span></summary>${md.render(text)}</details>`
          : md.render(text),
      )
      .join("");
  } catch (e) {
    return "<p>" + escape(e.message) + "</p>";
  }
}
function displayMeta(v) {
  try {
    return validateBlocks(v);
  } catch {
    return v.meta;
  }
}
export function details(v) {
  const { author, genre, summary, tags, kinks, warnings, spice, kink } =
    displayMeta(v) ?? {};
  const rating = (name, n, icon) =>
    n == null || n === ""
      ? ""
      : "<span>" +
        name +
        ' <b aria-label="' +
        Number(n) +
        ' of 5">' +
        icon.repeat(+n) +
        "<small>" +
        icon.repeat(5 - n) +
        "</small></b></span>";
  return (
    "<h1>" +
    escape(v.title) +
    '</h1><div class="story-meta"><div class="facts">' +
    [author, genre].filter(Boolean).map(escape).join(" · ") +
    '</div><div class="ratings">' +
    rating("Spice", spice, "🔥") +
    rating("Kink", kink, "💎") +
    '</div></div><div class="story-lists">' +
    [
      ["Tags", tags],
      ["Kinks", kinks],
      ["Content warnings", warnings],
    ]
      .map(([label, list]) =>
        list
          ? '<div class="story-group"><small>' +
            label +
            "</small> " +
            list
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
              .map((t) => '<span class="tag">' + escape(t) + "</span>")
              .join("") +
            "</div>"
          : "",
      )
      .join("") +
    "</div>" +
    (summary
      ? "<details><summary>Synopsis</summary>" + escape(summary) + "</details>"
      : "")
  );
}
export const style = `
.reading{background:#181a1b;color:#f5eee6;overflow-wrap:anywhere;padding:clamp(16px,3vw,32px);font:clamp(1.12rem,2vw,1.3rem)/1.8 Georgia,serif;border-radius:20px;white-space:normal}
.reading :is(h1,h2,h3,h4,h5,h6,summary){color:#ffab32;line-height:1.2;break-after:avoid}
.reading h1{font-size:clamp(2rem,5vw,3rem);margin:0 0 .25em}
.reading .heat{color:#ffaf95;border-bottom:2px solid #d76351}
.reading mark{color:#fff3ce;background:#714317}
.reading :is(.facts,.ratings,.tag,details){font:500 .92rem/1.65 system-ui;color:#e3d6c6}
.reading :is(.story-meta,.ratings,.story-lists,.story-group){display:flex;align-items:center;flex-wrap:wrap;gap:6px 18px;min-width:0}
.reading :is(.facts,.ratings,.story-lists):empty{display:none}
.reading .story-lists{margin-top:8px}
.reading .story-group{gap:5px}
.reading .story-group small{font:500 .85rem/1.4 system-ui;color:#d5c6b8;margin-right:2px}
.reading .ratings b{white-space:nowrap}
.ratings small{opacity:.3;font-size:inherit}
.reading .tag{display:inline-block;border:1px solid #84562e;border-radius:20px;padding:1px 9px;font-size:.86rem}
.reading details{padding:16px 0;border-block:1px solid #554535;margin:1em 0;white-space:pre-wrap}
.reading summary{cursor:pointer}
.reading details.optional{font:inherit;color:inherit;white-space:normal;border:1px solid #84562e;border-radius:12px;padding:12px 16px}
.reading .optional summary{font:600 .98rem/1.6 system-ui;color:#ffbf65}
.optional summary span{color:#e3d6c6;font-weight:400;font-size:.86rem;margin-left:8px}
.reading .optional p:last-child{margin-bottom:0}
@media print{.reading,.reading *{background:white!important;color:black!important}nav{display:none!important}}
`;
export function render({ versions, machine }) {
  const available = languages.filter(
    (l) => versions[l].title.trim() && versions[l].body.trim(),
  );
  if (!available.length) throw Error("Incomplete edition");
  if (machine)
    available.sort((a, b) => Number(a === machine) - Number(b === machine));
  const first = available[0];
  const german = machine === "de";
  const label = german ? "KI-Übersetzung" : "AI translation";
  const notice = machine
    ? `<aside class="reading" id="translation"><h2>${label}</h2><p>${german ? "Diese automatische Übersetzung kann Fehler enthalten." : "This automatic translation may contain inaccuracies."}</p><a href="#${machine}">${german ? "Übersetzung lesen" : "Read translation"}</a> · <a href="#${first}">${german ? "Original behalten" : "Keep original"}</a></aside>`
    : "";
  return `<!doctype html><html lang="${first}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="story-details" content="${encodeURIComponent(JSON.stringify(publicMeta(displayMeta(versions[first])).meta ?? {}))}">
<title>${escape(versions[first].title)}</title>
<style>${style}
body{margin:auto;max-width:820px;background:#111314;color:#eee;font:1rem system-ui}
nav{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 16px}
a{color:#ffbf65}nav a[href="/"]{margin-right:auto}button{background:#292c30;color:inherit;padding:10px;border:1px solid #54483e;border-radius:12px;cursor:pointer}button[aria-pressed=true]{background:#874a12}
#translation{display:none}#translation:target{display:block}
article{display:none}article:target,body:not(:has(article:target)) article:first-of-type{display:block}
</style>
<nav>${languages
    .filter((l) => available.includes(l))
    .map(
      (l) =>
        `<a href="#${machine === l ? "translation" : l}">${l.toUpperCase()}${machine === l ? (german ? " · KI" : " · AI") : ""}</a>`,
    )
    .join("")}</nav>
${notice}
${available
  .map(
    (l) =>
      `<article class="reading" id="${l}" lang="${l}">${machine === l ? `<span class="tag">${label}</span>` : ""}${details(versions[l])}<div class="prose">${prose(versions[l].body, l)}</div></article>`,
  )
  .join("")}
</html>`;
}
