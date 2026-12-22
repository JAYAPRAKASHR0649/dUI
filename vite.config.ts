import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";

function inlineCssIntoJs(): Plugin {
  return {
    name: "inline-css-into-js",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const cssKeys = Object.keys(bundle).filter((key) => key.endsWith(".css"));
      let css = "";
      for (const key of cssKeys) {
        const asset = bundle[key];
        if (asset.type === "asset") css += String(asset.source);
        delete bundle[key];
      }
      if (!css) return;
      const injector =
        "(function(){if(typeof document==='undefined'||document.getElementById('copilotkit-embed-styles'))return;" +
        "var s=document.createElement('style');s.id='copilotkit-embed-styles';s.textContent=" +
        JSON.stringify(css) +
        ";document.head.appendChild(s);})();\n";
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === "chunk" && chunk.isEntry) chunk.code = injector + chunk.code;
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), inlineCssIntoJs()],

  resolve: {
    // Keep the diagram library out of the bundle (see src/stubs/mermaid.ts).
    // Keep the code highlighter to a few languages (see src/stubs/shiki.ts).
    alias: [
      { find: /^mermaid$/, replacement: fileURLToPath(new URL("./src/stubs/mermaid.ts", import.meta.url)) },
      { find: /^shiki$/, replacement: fileURLToPath(new URL("./src/stubs/shiki.ts", import.meta.url)) },
    ],
  },

  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },

  build: {
    lib: {
      entry: "src/copilot-embed.tsx",
      name: "CopilotKitEmbed",
      formats: ["iife"],
      fileName: () => "copilotkit.js",
      cssFileName: "copilotkit",
    },

    cssCodeSplit: false,
    minify: true,
    sourcemap: false,
    emptyOutDir: true,
  },
});
