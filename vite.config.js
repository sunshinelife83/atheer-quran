import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

const BUILD_VERSION = Date.now().toString(36);

export default defineConfig({
  plugins: [cloudflare()],
  define: {
    __BUILD_VERSION__: JSON.stringify(BUILD_VERSION)
  },
  server: {
    open: true,
    port: 5173
  },
  build: {
    target: "es2018",
    sourcemap: false
  }
});
