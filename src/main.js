import Shelf from "./Shelf.svelte";
import { mount } from "svelte";
import "@tendstead/ui/theme.css";
import App from "./App.svelte";
mount(document.body.dataset.reader ? Shelf : App, {
  target: document.querySelector("#app"),
});
import { style } from "../reader.js";
const stylesheet = document.createElement("style");
stylesheet.textContent = style;
document.head.append(stylesheet);
