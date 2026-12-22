export type TransportMode = "cloud";

import { APP_CONFIG } from "./config.ts";

// All CopilotKit / agent settings come from .env through src/config.ts.
export const COPILOTKIT_CONFIG = APP_CONFIG.copilotkit;

const missingEnv = [
    ["VITE_COPILOTKIT_AGENT_ID", COPILOTKIT_CONFIG.agentId],
    ["VITE_COPILOTKIT_PUBLIC_API_KEY", COPILOTKIT_CONFIG.publicApiKey],
    ["VITE_COPILOTKIT_CLOUD_URL", COPILOTKIT_CONFIG.cloudUrl],
].filter(([, value]) => !value).map(([name]) => name);

export interface TransportConfigInput {
    transport?: string;
    publicApiKey?: string;
    agentId?: string;
    cloudUrl?: string;
}

export interface ResolvedTransportConfig {
    transport: TransportMode;
    agentId: string;
    publicApiKey: string;
    cloudUrl: string;
    error: string | null;
}

export interface ClassifiedTransportError {
    code: string;
    userMessage: string;
    isAbort: boolean;
}

function isValidCloudEndpointUrl(value: string): boolean {
    try {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:") return false;
        if (parsed.hostname.endsWith(".outsystems.app")) return false;
        return value === COPILOTKIT_CONFIG.cloudUrl;
    } catch {
        return false;
    }
}

export function resolveTransportConfig(
    input: TransportConfigInput
): ResolvedTransportConfig {
    const publicApiKey = COPILOTKIT_CONFIG.publicApiKey;
    const requestedAgentId =
        input.agentId !== undefined ? input.agentId.trim() : undefined;
    const agentId = COPILOTKIT_CONFIG.agentId;
    const cloudUrl = COPILOTKIT_CONFIG.cloudUrl;

    let error: string | null = null;
    if (missingEnv.length) {
        error = `Missing configuration in .env: ${missingEnv.join(", ")}.`;
    } else if (input.transport && input.transport !== "cloud") {
        error =
            "Direct agent transport is disabled. Only CopilotKit Cloud transport is permitted.";
    } else if (requestedAgentId !== undefined && requestedAgentId === "") {
        error = "Agent ID is missing. Provide a valid agentId.";
    } else if (requestedAgentId && requestedAgentId !== agentId) {
        error =
            `Only the configured CopilotKit Cloud agent '${agentId}' is permitted.`;
    } else if (
        input.publicApiKey !== undefined &&
        !input.publicApiKey.trim()
    ) {
        error = "CopilotKit Cloud public API key is missing.";
    } else if (
        input.publicApiKey !== undefined &&
        input.publicApiKey.trim() !== publicApiKey
    ) {
        error = "Only the configured CopilotKit Cloud public API key is permitted.";
    } else if (!isValidCloudEndpointUrl(cloudUrl)) {
        error =
            "Invalid CopilotKit Cloud endpoint URL configured.";
    } else if (
        input.cloudUrl !== undefined &&
        !isValidCloudEndpointUrl(input.cloudUrl.trim())
    ) {
        error =
            "Only the configured CopilotKit Cloud endpoint URL is permitted.";
    }

    return {
        transport: "cloud",
        agentId,
        publicApiKey,
        cloudUrl,
        error,
    };
}

function extractHttpStatus(error: unknown): number | null {
    if (error && typeof error === "object") {
        const record = error as Record<string, unknown>;
        for (const key of ["status", "statusCode", "runtimeStatus"]) {
            const val = record[key];
            if (typeof val === "number" && val >= 400 && val < 600) {
                return val;
            }
        }
    }
    const message = error instanceof Error ? error.message : String(error ?? "");
    const match = message.match(/\b(400|401|403|408|429|500|502|503|504)\b/);
    return match ? Number(match[1]) : null;
}

function isAbortLikeError(error: unknown): boolean {
    return (
        ((typeof DOMException !== "undefined" && error instanceof DOMException) ||
            error instanceof Error) &&
        error.name === "AbortError"
    );
}

export function classifyTransportError(
    error: unknown
): ClassifiedTransportError {
    if (isAbortLikeError(error)) {
        return {
            code: "ABORTED",
            userMessage: "Request was cancelled.",
            isAbort: true,
        };
    }

    const status = extractHttpStatus(error);
    if (status === 400) {
        return {
            code: "HTTP_400",
            userMessage:
                "The request to CopilotKit Cloud was rejected (HTTP 400).",
            isAbort: false,
        };
    }
    if (status === 401 || status === 403) {
        return {
            code: `HTTP_${status}`,
            userMessage: `Authentication with CopilotKit Cloud failed (HTTP ${status}). Verify your publicApiKey.`,
            isAbort: false,
        };
    }
    if (status === 408) {
        return {
            code: "TIMEOUT",
            userMessage:
                "The request to CopilotKit Cloud timed out. Please try again.",
            isAbort: false,
        };
    }
    if (status === 429) {
        return {
            code: "HTTP_429",
            userMessage:
                "Too many requests to CopilotKit Cloud (HTTP 429). Please wait a moment and try again.",
            isAbort: false,
        };
    }
    if (status !== null && status >= 500) {
        return {
            code: `HTTP_${status}`,
            userMessage: `CopilotKit Cloud encountered a server error (HTTP ${status}). Please try again.`,
            isAbort: false,
        };
    }

    const message = (
        error instanceof Error ? error.message : String(error ?? "")
    ).toLowerCase();

    if (message.includes("timeout") || message.includes("timed out")) {
        return {
            code: "TIMEOUT",
            userMessage:
                "The request to CopilotKit Cloud timed out. Please try again.",
            isAbort: false,
        };
    }

    if (
        (error instanceof TypeError && message.includes("fetch")) ||
        message.includes("failed to fetch") ||
        message.includes("networkerror") ||
        message.includes("network error") ||
        message.includes("load failed")
    ) {
        return {
            code: "NETWORK_ERROR",
            userMessage:
                "Unable to reach CopilotKit Cloud. Check your network connection or CSP configuration.",
            isAbort: false,
        };
    }

    if (
        message.includes("stream") ||
        message.includes("sse") ||
        message.includes("unexpected end") ||
        message.includes("incomplete")
    ) {
        return {
            code: "STREAM_INTERRUPTED",
            userMessage:
                "The CopilotKit Cloud streaming response was interrupted before completion. Please try again.",
            isAbort: false,
        };
    }

    if (
        message.includes("ag-ui") ||
        message.includes("json") ||
        message.includes("schema") ||
        message.includes("parse")
    ) {
        return {
            code: "INVALID_AGUI_RESPONSE",
            userMessage:
                "Received an invalid AG-UI response from CopilotKit Cloud.",
            isAbort: false,
        };
    }

    return {
        code: "TRANSPORT_ERROR",
        userMessage: "Unable to complete the request to CopilotKit Cloud.",
        isAbort: false,
    };
}

/**
 * Produces a bounded, credential-redacted diagnostic string safe for browser console logging.
 */
export function sanitizeDiagnosticMessage(error: unknown, maxLength = 160): string {
    const raw = error instanceof Error ? error.message : String(error ?? "");
    const scrubbed = raw
        .replace(/ck_pub_[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
        .replace(/sk_[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
        .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
        .replace(/\s+/g, " ")
        .trim();

    if (!scrubbed) return "Unknown error";
    return scrubbed.length > maxLength ? `${scrubbed.slice(0, maxLength)}...` : scrubbed;
}
