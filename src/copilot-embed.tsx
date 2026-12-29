import { createRoot, type Root } from "react-dom/client";
import App, { type AppProps } from "./App";
import {
    DEFAULT_CLINICAL_CONTEXT,
    type ClinicalApplicationContext,
} from "./ClinicalContext.types";
import ContractValidation from "./components/ContractValidation";
import { APP_CONFIG } from "./config";

export type MountOptions = Omit<AppProps, "patientHealthId">;

const DEFAULT_CONTAINER_ID = APP_CONFIG.ui.containerId;
interface MountedRoot {
    container: HTMLElement;
    root: Root;
}

interface AppRoot extends MountedRoot {
    options: MountOptions;
    patientHealthId: string;
}

let currentHealthId = "";

const roots = new Map<string, AppRoot>();
const validationRoots = new Map<string, MountedRoot>();

function resolveTargetContainer(containerId: string): HTMLElement | null {
    const byId = document.getElementById(containerId);
    if (byId) return byId;

    if (containerId === DEFAULT_CONTAINER_ID) {
        return document.querySelector<HTMLElement>(
            '[data-block="AIFlow.PatientCareAgent"] .ca-panel > [id$="-body"]'
        );
    }

    return null;
}

// Mount CopilotKit into an OutSystems container

export function mount(
    containerId: string = DEFAULT_CONTAINER_ID,
    patientHealthId: string = "",
    options: MountOptions = {}
) {
    const targetId = containerId?.trim() || DEFAULT_CONTAINER_ID;
    const container = resolveTargetContainer(targetId);

    if (!container) {
        console.error(
            "CopilotKit container not found:",
            targetId
        );

        return;
    }

    const normalizedPatientHealthId =
        (patientHealthId ?? "").toString().trim() || currentHealthId;
    currentHealthId = normalizedPatientHealthId;
    const rootKey = container.id || targetId;
    const element = renderApp(container, normalizedPatientHealthId, options);

    const existingRoot = roots.get(rootKey);

    if (existingRoot) {
        if (existingRoot.container === container && container.isConnected) {
            existingRoot.options = options;
            existingRoot.patientHealthId = normalizedPatientHealthId;
            existingRoot.root.render(element);
            return;
        }

        existingRoot.root.unmount();
        roots.delete(rootKey);
    }

    const root = createRoot(container);

    roots.set(rootKey, {
        container,
        root,
        options,
        patientHealthId: normalizedPatientHealthId,
    });

    root.render(element);
}

function renderApp(
    container: HTMLElement,
    patientHealthId: string,
    options: MountOptions
) {
    const resolvedMode = options.mode ?? "embedded";
    const resolvedHideHeader =
        options.hideHeader ?? Boolean(container.closest(".ca-panel"));

    return (
        <App
            key={`${patientHealthId}:${resolvedMode}:${options.transport ?? ""}:${options.agentId ?? ""}:${options.cloudUrl ?? ""}`}
            patientHealthId={patientHealthId}
            mode={resolvedMode}
            transport={options.transport}
            publicApiKey={options.publicApiKey}
            agentId={options.agentId}
            cloudUrl={options.cloudUrl}
            agentHeaders={options.agentHeaders}
            hideHeader={resolvedHideHeader}
            title={options.title}
            subtitle={options.subtitle}
            welcomeTitle={options.welcomeTitle}
            welcomeSubtitle={options.welcomeSubtitle}
            userId={options.userId}
        />
    );
}

export function setHealthId(
    healthId: unknown,
    containerId?: string
): void {
    const normalized =
        healthId === null || healthId === undefined
            ? ""
            : String(healthId).trim();

    const current = window.LuveloClinicalContext;
    if (current) {
        // Another patient's data must never travel with the new ID.
        const changed = (current.patientHealthId ?? "") !== normalized;
        setContext({ ...current, patientHealthId: normalized, data: changed ? {} : current.data }, containerId);
    } else {
        applyHealthId(normalized, containerId);
    }
}

/** Re-renders each mounted chat whose patient changed; a new patient starts a fresh chat. */
function applyHealthId(normalized: string, containerId?: string): void {
    currentHealthId = normalized;
    const targetKey = containerId?.trim();
    for (const [key, entry] of roots) {
        if (targetKey && key !== targetKey) continue;
        if (!entry.container.isConnected) continue;
        if (entry.patientHealthId === normalized) continue;
        entry.patientHealthId = normalized;
        entry.root.render(
            renderApp(entry.container, normalized, entry.options)
        );
    }
}

export function getHealthId(): string {
    return currentHealthId;
}

export function mountValidation(containerId: string) {
    const targetId = containerId?.trim();
    if (!targetId) {
        console.error("[SD1-SDM1 validation] A container ID is required.");
        return;
    }

    const container = document.getElementById(targetId);
    if (!container) {
        console.error("[SD1-SDM1 validation] Container not found:", targetId);
        return;
    }

    const existingRoot = validationRoots.get(targetId);
    if (existingRoot) {
        if (existingRoot.container === container && container.isConnected) {
            existingRoot.root.render(<ContractValidation />);
            return;
        }
        existingRoot.root.unmount();
        validationRoots.delete(targetId);
    }

    const root = createRoot(container);
    validationRoots.set(targetId, { container, root });
    root.render(<ContractValidation />);
}

export function unmountValidation(containerId: string) {
    const targetId = containerId?.trim();
    if (!targetId) return;
    const mountedRoot = validationRoots.get(targetId);
    if (!mountedRoot) return;
    mountedRoot.root.unmount();
    validationRoots.delete(targetId);
}

// Push or update OutSystems clinical context into the mounted widget

/** Parses a value O11 may send serialized (JSONSerialize output); leaves non-JSON text as is. */
function parseSerialized(value: unknown): unknown {
    if (typeof value !== "string") return value;
    const text = value.trim();
    if (!/^[[{]/.test(text)) return value;
    try {
        return JSON.parse(text);
    } catch {
        console.warn("[Luvelo] Ignored context value that is not valid JSON.");
        return undefined;
    }
}

/** Accepts the data object, or a serialized string of it, and parses any serialized member values. */
function normalizeContextData(data: unknown): Record<string, unknown> {
    const parsed = parseSerialized(data);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        const next = parseSerialized(value);
        if (next !== undefined) out[key] = next;
    }
    return out;
}

// Push or update OutSystems clinical context into the mounted widget.
// Call it from the screen's OnAfterFetch (after the Health ID is fetched); the whole
// context, its data, or each data member may be passed serialized (JSONSerialize).
export function setContext(
    context:
        | string
        | (Partial<ClinicalApplicationContext> & { data?: Record<string, unknown> | string }),
    containerId?: string
) {
    const input = (parseSerialized(context) ?? {}) as Partial<ClinicalApplicationContext> & {
        data?: unknown;
    };
    // A Health ID that is given, even blank, replaces the old one, so a screen
    // without a patient never inherits the last patient.
    const given = Object.prototype.hasOwnProperty.call(input, "patientHealthId");
    const healthId = given
        ? (input.patientHealthId ?? "").toString().trim()
        : currentHealthId;
    const nextContext: ClinicalApplicationContext = {
        ...DEFAULT_CLINICAL_CONTEXT,
        ...input,
        patientHealthId: healthId,
        data: normalizeContextData(input.data),
    };

    window.LuveloClinicalContext = nextContext;
    applyHealthId(healthId, containerId);
    window.dispatchEvent(
        new CustomEvent("luvelo:context-updated", {
            detail: nextContext,
        })
    );
}


// Unmount CopilotKit

export function unmount(containerId: string = DEFAULT_CONTAINER_ID) {

    const targetId = containerId?.trim() || DEFAULT_CONTAINER_ID;
    const container = resolveTargetContainer(targetId);
    const rootKey = container?.id || targetId;
    const mountedRoot = roots.get(rootKey) ?? roots.get(targetId);

    if (mountedRoot) {
        mountedRoot.root.unmount();
        for (const [key, value] of roots) {
            if (value === mountedRoot) {
                roots.delete(key);
            }
        }
    }
    // Leaving the screen: the next screen must not inherit this patient.
    if (roots.size === 0) currentHealthId = "";
}