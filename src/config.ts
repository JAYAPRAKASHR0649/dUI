// Single source for every front-end setting. Values come from .env (VITE_*),
// baked into copilotkit.js by Vite at build time; Node tests load the same file via --env-file.
const env: Record<string, string | undefined> =
    (import.meta as { env?: Record<string, string | undefined> }).env ??
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ??
    {};

const text = (name: string, fallback = "") => env[name]?.trim() || fallback;
const num = (name: string, fallback: number) => {
    const value = Number(env[name]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const APP_CONFIG = {
    copilotkit: {
        cloudUrl: text("VITE_COPILOTKIT_CLOUD_URL"),
        agentId: text("VITE_COPILOTKIT_AGENT_ID"),
        publicApiKey: text("VITE_COPILOTKIT_PUBLIC_API_KEY"),
    },
    attachments: {
        accept: text("VITE_ATTACHMENT_ACCEPT", ".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.txt"),
        maxSizeBytes: num("VITE_ATTACHMENT_MAX_SIZE_MB", 20) * 1024 * 1024,
        maxConcurrentUploads: num("VITE_ATTACHMENT_MAX_CONCURRENT", 1),
    },
    speech: {
        transcriptionUrl: text("VITE_SPEECH_TRANSCRIBE_URL"),
        // Sent as client_id / client_secret headers; the DxGPT client is used when these are not set.
        clientId: text("VITE_SPEECH_CLIENT_ID", text("VITE_DXGPT_CLIENT_ID")),
        clientSecret: text("VITE_SPEECH_CLIENT_SECRET", text("VITE_DXGPT_CLIENT_SECRET")),
        timeoutMs: num("VITE_SPEECH_TIMEOUT_SECONDS", 60) * 1000,
    },
    dxgpt: {
        negotiateUrl: text("VITE_DXGPT_NEGOTIATE_URL"),
        tokenUrl: text("VITE_DXGPT_TOKEN_URL"),
        clientId: text("VITE_DXGPT_CLIENT_ID"),
        clientSecret: text("VITE_DXGPT_CLIENT_SECRET"),
        connectTimeoutMs: num("VITE_DXGPT_CONNECT_TIMEOUT_SECONDS", 30) * 1000,
        resultTimeoutMs: num("VITE_DXGPT_RESULT_TIMEOUT_SECONDS", 300) * 1000,
    },
    chatHistory: {
        apiKey: text("VITE_CHAT_HISTORY_API_KEY"),
    },
    ui: {
        pageSize: num("VITE_TABLE_PAGE_SIZE", 10),
        containerId: text("VITE_EMBED_CONTAINER_ID", "b1-body"),
    },
} as const;
