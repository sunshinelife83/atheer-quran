import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [cloudflare()],
  server: {
    open: true,
    port: 5173
  },
  build: {
    target: "es2018",
    sourcemap: false
  }
});
