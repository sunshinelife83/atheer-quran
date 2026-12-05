import { readFileSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

const BUILD_VERSION = Date.now().toString(36);

function inlineShellBootAssets() {
  const targets = [
    {
      pattern: '<script src="/theme.js"></script>',
      file: "public/theme.js",
      wrap: (code) => `<script>${code.replace(/<\/script/gi, "<\\/script")}</script>`
    },
    {
      pattern: '<link rel="stylesheet" href="/tokens.css" />',
      file: "public/tokens.css",
      wrap: (code) => `<style>${code.replace(/<\/style/gi, "<\\/style")}</style>`
    }
  ];

  return {
    name: "inline-shell-boot-assets",
    transformIndexHtml(html) {
      let output = html;
      for (const { pattern, file, wrap } of targets) {
        const source = readFileSync(new URL(file, import.meta.url), "utf8").trim();
        output = output.replace(pattern, () => wrap(source));
      }
      return output;
    }
  };
}

export default defineConfig({
  plugins: [inlineShellBootAssets(), cloudflare()],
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
