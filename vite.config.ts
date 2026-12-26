import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  base: "./",
  server: {
    host: true,
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 3200,
    rollupOptions: {
      // `lab.html` is the creature lab: the cat on its own, with every
      // simulation layer inspectable. It ships beside the game so a production
      // preview can be reviewed without a second toolchain.
      input: {
        game: resolve(root, "index.html"),
        lab: resolve(root, "lab.html"),
        beasts: resolve(root, "beasts.html"),
      },
    },
  },
});
