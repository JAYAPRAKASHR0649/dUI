// Diagrams are not part of this chat. The chat's markdown renderer loads the
// mermaid library on demand, which added ~13 MB to copilotkit.js. This stub
// replaces it at build time (see vite.config.ts): a ```mermaid block in a
// reply fails to render as a diagram and is shown as plain code instead.
const mermaid = {
    initialize() {},
    async parse() {
        throw new Error("Diagrams are not supported in this chat.");
    },
    async render(): Promise<{ svg: string }> {
        throw new Error("Diagrams are not supported in this chat.");
    },
};

export default mermaid;
