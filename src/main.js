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
    .ts-shell .ts-menu-trigger {
      display: none;
    }
    .ts-shell .ts-mobile-bar .ts-nav-link,
    .ts-shell .ts-mobile-bar .ts-action {
      justify-content: center;
      position: relative;
    }
    .ts-mobile-bar .ts-nav-label,
    .ts-mobile-bar .ts-action span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .ts-mobile-bar .ts-action::before {
      content: "";
      width: 20px;
      height: 20px;
      background:
        linear-gradient(currentColor, currentColor) center / 2px 100% no-repeat,
        linear-gradient(currentColor, currentColor) center / 100% 2px no-repeat;
    }

.ts-page-heading{display:flex;flex-direction:column-reverse}
.ts-page-heading{padding-left:50px;background:left center/40px 40px no-repeat url("/book.svg")}
.ts-page-heading .ts-eyebrow{display:block;margin:0;font-size:13px;text-transform:none;letter-spacing:normal}
.ts-page-heading h1{font-size:20px}
}`;
document.head.append(stylesheet);
