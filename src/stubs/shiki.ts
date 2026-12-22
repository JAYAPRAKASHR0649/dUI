// Code highlighting for chat replies with a small set of languages.
// The full highlighter bundles ~300 language grammars (several MB) into
// copilotkit.js. This module replaces "shiki" at build time (see
// vite.config.ts); code in any other language is shown as plain text.
import { createdBundledHighlighter } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

export const bundledLanguages = {
    javascript: () => import("shiki/langs/javascript.mjs"),
    js: () => import("shiki/langs/javascript.mjs"),
    typescript: () => import("shiki/langs/typescript.mjs"),
    ts: () => import("shiki/langs/typescript.mjs"),
    jsx: () => import("shiki/langs/jsx.mjs"),
    tsx: () => import("shiki/langs/tsx.mjs"),
    json: () => import("shiki/langs/json.mjs"),
    html: () => import("shiki/langs/html.mjs"),
    xml: () => import("shiki/langs/xml.mjs"),
    css: () => import("shiki/langs/css.mjs"),
    bash: () => import("shiki/langs/bash.mjs"),
    sh: () => import("shiki/langs/bash.mjs"),
    shell: () => import("shiki/langs/bash.mjs"),
    python: () => import("shiki/langs/python.mjs"),
    py: () => import("shiki/langs/python.mjs"),
    sql: () => import("shiki/langs/sql.mjs"),
    csharp: () => import("shiki/langs/csharp.mjs"),
    yaml: () => import("shiki/langs/yaml.mjs"),
    markdown: () => import("shiki/langs/markdown.mjs"),
};

export const bundledThemes = {
    "github-light": () => import("shiki/themes/github-light.mjs"),
    "github-dark": () => import("shiki/themes/github-dark.mjs"),
};

export const createHighlighter = createdBundledHighlighter({
    langs: bundledLanguages,
    themes: bundledThemes,
    engine: () => createJavaScriptRegexEngine(),
});
