// Attachment analysis channel. The agent starts the analysis; the result comes
// back over a WebSocket tied to the same ProviderUUID.
import { APP_CONFIG } from "./config.ts";

/** ProviderUUID of the attachment turn being sent; read by the message filter. */
export const dxgptSession = { uuid: "" };

export type DxgptEvent =
    | { kind: "progress"; label: string; description?: string }
    | { kind: "ready"; label: string; description?: string }
    | { kind: "error"; message: string }
    | { kind: "result"; result: unknown }
    | { kind: "other" };

export interface DxgptHandlers {
    onProgress: (label: string) => void;
    /** Clinical description DxGPT extracted from the attachment, sent before the result. */
    onDescription: (description: string) => void;
    onResult: (result: unknown) => void;
    onError: (message: string) => void;
}

export interface DxgptConnection {
    close: () => void;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FRAME_CHARS = 2_000_000;
const MAX_DESCRIPTION_CHARS = 5_000;

function isHttpsUrl(value: string): boolean {
    try {
        return new URL(value).protocol === "https:";
    } catch {
        return false;
    }
}

function isAllowedSocketHost(host: string): boolean {
    const allowed = APP_CONFIG.dxgpt.socketHosts.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
    return allowed.includes(host.toLowerCase());
}

function parseJSON(value: unknown): unknown {
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

function asObject(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Reads one socket frame. Accepts the hub envelope ({type:"message",data}) or a bare event. */
export function parseDxgptEvent(raw: unknown): DxgptEvent {
    let message = asObject(parseJSON(raw));
    if (message.type === "message" && message.data !== undefined) message = asObject(parseJSON(message.data));
    const type = String(message.type ?? "").toLowerCase();
    const status = String(message.status ?? "").toLowerCase();
    const data = asObject(parseJSON(message.data));
    const rawDescription = data.description ?? message.description;
    const description = typeof rawDescription === "string" && rawDescription.trim() ? rawDescription.trim().slice(0, MAX_DESCRIPTION_CHARS) : undefined;
    const withDescription = <T extends object>(event: T): T => (description ? { ...event, description } : event);
    if (type === "progress") {
        const pct = message.percentage;
        return withDescription({ kind: "progress" as const, label: typeof pct === "number" ? `Analysing attachment... ${pct}%` : "Analysing attachment..." });
    }
    if (type === "error" || status === "error" || status === "failed") {
        return { kind: "error", message: "The attachment analysis failed. Please try again." };
    }
    if (type === "result" || type === "success" || status === "success") {
        if (type === "result" && status && status !== "success") {
            return { kind: "error", message: "The attachment analysis could not be completed." };
        }
        const result = message.data ?? message.result ?? message.response ?? message.answer;
        if (result == null || result === "") {
            return { kind: "error", message: "The analysis finished, but no result came back." };
        }
        return { kind: "result", result: parseJSON(result) };
    }
    if ((type === "preprocessing" && status === "ready") || type === "ready" || status === "ready") {
        return withDescription({ kind: "ready" as const, label: "Reviewing the medical information..." });
    }
    return { kind: "other" };
}

interface NegotiateResponse {
    IsSuccess?: boolean;
    WsUrl?: string;
    AccessToken?: string;
}

interface TokenResponse {
    AccessToken?: string;
    ExpiryOn?: string;
}

let cachedToken: { value: string; expiresAt: number } | null = null;
let pendingToken: Promise<string> | null = null;

/** API token for the negotiate call; reused until a minute before it expires. */
async function getApiToken(forceNew = false): Promise<string> {
    const { clientId, clientSecret } = APP_CONFIG.dxgpt;
    if (!clientId || !clientSecret) return "";
    if (!forceNew && cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) return cachedToken.value;
    if (!pendingToken) pendingToken = requestApiToken().finally(() => { pendingToken = null; });
    return pendingToken;
}

async function requestApiToken(): Promise<string> {
    const { tokenUrl, clientId, clientSecret, connectTimeoutMs } = APP_CONFIG.dxgpt;
    if (!isHttpsUrl(tokenUrl)) throw new Error("Authentication failed");
    const response = await fetch(tokenUrl, {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json", client_id: clientId, client_secret: clientSecret },
        body: "{}",
        signal: AbortSignal.timeout(connectTimeoutMs),
    });
    if (!response.ok) throw new Error("Authentication failed: " + response.status);
    const token = (await response.json()) as TokenResponse;
    if (typeof token.AccessToken !== "string" || !token.AccessToken.trim()) throw new Error("Authentication failed");
    const expiresAt = Date.parse(token.ExpiryOn ?? "");
    cachedToken = { value: token.AccessToken, expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 10 * 60_000 };
    return token.AccessToken;
}

async function negotiate(providerUUID: string, forceNewToken: boolean): Promise<Response> {
    const { negotiateUrl, connectTimeoutMs } = APP_CONFIG.dxgpt;
    if (!isHttpsUrl(negotiateUrl)) throw new Error("Negotiation failed");
    const token = await getApiToken(forceNewToken);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.authorization = token;
    return fetch(negotiateUrl, {
        method: "POST",
        credentials: "omit",
        headers,
        body: JSON.stringify({ ProviderUUID: providerUUID }),
        signal: AbortSignal.timeout(connectTimeoutMs),
    });
}

/** Negotiates and opens the socket. Resolves once connected; events then go to the handlers. */
export async function openDxgptSocket(providerUUID: string, handlers: DxgptHandlers): Promise<DxgptConnection> {
    const { connectTimeoutMs, resultTimeoutMs } = APP_CONFIG.dxgpt;
    if (!UUID_PATTERN.test(providerUUID)) throw new Error("Invalid session");
    let response = await negotiate(providerUUID, false);
    if ((response.status === 400 || response.status === 401 || response.status === 403) && cachedToken) {
        cachedToken = null;
        response = await negotiate(providerUUID, true);
    }
    if (!response.ok) throw new Error("Negotiation failed: " + response.status);
    const negotiated = (await response.json()) as NegotiateResponse;
    if (!negotiated.IsSuccess || !negotiated.WsUrl) throw new Error("Negotiation failed");
    const url = new URL(negotiated.WsUrl);
    if (url.protocol !== "wss:") throw new Error("Insecure socket URL");
    if (!isAllowedSocketHost(url.hostname)) throw new Error("Untrusted socket host");
    if (negotiated.AccessToken && !url.searchParams.has("access_token")) url.searchParams.set("access_token", negotiated.AccessToken);

    const socket = new WebSocket(url.toString());
    let done = false;
    let resultTimer: number | undefined;
    const finish = () => {
        done = true;
        window.clearTimeout(resultTimer);
        socket.onmessage = socket.onerror = socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close(1000);
    };

    await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => { socket.close(); reject(new Error("Socket connection timed out")); }, connectTimeoutMs);
        socket.onopen = () => { window.clearTimeout(timer); resolve(); };
        socket.onerror = () => { window.clearTimeout(timer); reject(new Error("Socket connection failed")); };
        socket.onclose = () => { window.clearTimeout(timer); reject(new Error("Socket closed before connecting")); };
    });

    socket.onmessage = async (event: MessageEvent) => {
        if (done) return;
        if (event.data instanceof Blob && event.data.size > MAX_FRAME_CHARS) return;
        const data = event.data instanceof Blob ? await event.data.text() : event.data;
        if (done || (typeof data === "string" && data.length > MAX_FRAME_CHARS)) return;
        const parsed = parseDxgptEvent(data);
        if (parsed.kind === "progress" || parsed.kind === "ready") {
            if (parsed.description) handlers.onDescription(parsed.description);
            handlers.onProgress(parsed.label);
        }
        else if (parsed.kind === "error") { finish(); handlers.onError(parsed.message); }
        else if (parsed.kind === "result") { finish(); handlers.onResult(parsed.result); }
    };
    socket.onerror = () => { if (!done) { finish(); handlers.onError("The attachment analysis connection failed."); } };
    socket.onclose = () => { if (!done) { finish(); handlers.onError("The connection closed before the result arrived."); } };
    resultTimer = window.setTimeout(() => {
        if (!done) { finish(); handlers.onError("The attachment analysis timed out. Please try again."); }
    }, resultTimeoutMs);

    return { close: finish };
}
