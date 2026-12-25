import Shelf from "./Shelf.svelte";
import { mount } from "svelte";
import "@tendstead/ui/theme.css";
import App from "./App.svelte";
mount(document.body.dataset.reader ? Shelf : App, {
  target: document.querySelector("#app"),
});
import { style } from "../reader.js";
const stylesheet = document.createElement("style");
stylesheet.textContent =
  style +
  `
.ts-brand-mark{font-size:0;background:center/contain no-repeat url("/book.svg");border:0}
.ts-page-heading .ts-eyebrow{display:none}
@media(max-width:767px){
.ts-page-heading{display:flex;flex-direction:column-reverse}
.ts-page-heading{padding-left:50px;background:left center/40px 40px no-repeat url("/book.svg")}
.ts-page-heading .ts-eyebrow{display:block;margin:0;font-size:13px;text-transform:none;letter-spacing:normal}
.ts-page-heading h1{font-size:20px}
}`;
document.head.append(stylesheet);
