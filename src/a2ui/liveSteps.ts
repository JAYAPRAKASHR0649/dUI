import { useSyncExternalStore } from "react";

/**
 * Live "thinking steps" for the Reasoning panel, built from what the agent is
 * actually doing during a run (run start, tool calls, the reply starting).
 * Labels are general (not tied to any one app or domain) and never name
 * tools, APIs or systems.
 */
export type LiveStep = { label: string; done: boolean };

type Saved = { steps: LiveStep[]; durationMs: number };
type State = { current: LiveStep[] | null; startedAt: number; byMessage: ReadonlyMap<string, Saved> };

let state: State = { current: null, startedAt: 0, byMessage: new Map() };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: Partial<State>) => { state = { ...state, ...next }; emit(); };

/** General, app-neutral label for any lookup the agent runs. */
function friendly(_name: string): string {
    return "Fetching the data";
}

let runMessageIds: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

function push(label: string) {
    const cur = state.current ?? [];
    if (cur.some((s) => s.label === label)) return;
    set({ current: [...cur.map((s) => ({ ...s, done: true })), { label, done: false }] });
}

export const liveSteps = {
    start(_userText: string, hasAttachment: boolean) {
        runMessageIds = [];
        clearTimeout(timer);
        set({ current: [{ label: "Understanding your request", done: false }], startedAt: Date.now() });
        const guess = hasAttachment ? "Reading the attached file" : "Gathering the information";
        // If no tool event arrives quickly, show the most likely next step.
        timer = setTimeout(() => { if (state.current && state.current.length === 1) push(guess); }, 700);
    },
    tool(name: string) { clearTimeout(timer); push(friendly(name)); },
    replyStarted(messageId: string) {
        clearTimeout(timer);
        if (messageId && !runMessageIds.includes(messageId)) runMessageIds.push(messageId);
        push("Writing the answer");
    },
    finish() {
        clearTimeout(timer);
        const done = (state.current ?? []).map((s) => ({ ...s, done: true }));
        const byMessage = new Map(state.byMessage);
        const durationMs = state.startedAt ? Date.now() - state.startedAt : 0;
        if (done.length) for (const id of runMessageIds) byMessage.set(id, { steps: done, durationMs });
        set({ current: null, byMessage });
    },
};

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export type LiveRun = { steps?: LiveStep[]; startedAt?: number; durationMs?: number };

/** Steps and timing for one reply: the running list while live, the saved list after. */
export function useLiveSteps(messageId: string, live: boolean): LiveRun {
    const s = useSyncExternalStore(subscribe, () => state);
    if (live && s.current) return { steps: s.current, startedAt: s.startedAt };
    const saved = messageId ? s.byMessage.get(messageId) : undefined;
    return saved ? { steps: saved.steps, durationMs: saved.durationMs } : {};
}
