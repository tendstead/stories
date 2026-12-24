import { svelte } from "@sveltejs/vite-plugin-svelte";
export default {
  plugins: [svelte()],
  resolve: {
    dedupe: ["svelte"],
  },
};
