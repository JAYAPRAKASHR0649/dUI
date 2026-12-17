import { useSyncExternalStore } from "react";

/**
 * Live "thinking steps" for the Reasoning panel, built from what the agent is
 * actually doing during a run (run start, tool calls, the reply starting).
 * Labels are plain words only: never tool, API or system names.
 */
export type LiveStep = { label: string; done: boolean };

type State = { current: LiveStep[] | null; byMessage: ReadonlyMap<string, LiveStep[]> };

let state: State = { current: null, byMessage: new Map() };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: Partial<State>) => { state = { ...state, ...next }; emit(); };

function friendly(text: string): string {
    const t = text.toLowerCase();
    if (/diagnos|symptom/.test(t)) return "Working out possible diagnoses";
    if (/follow.?up/.test(t)) return "Preparing follow-up questions";
    if (/hypothes|disease|condition/.test(t)) return "Looking into the condition";
    if (/file|attach|upload|report|scan|image/.test(t)) return "Reviewing the attached file";
    if (/patient|visit|regimen|medication|hiv|surgery|history|detail|profile|record|search/.test(t)) return "Checking the patient's records";
    if (/medical|question|drug|dose/.test(t)) return "Looking up medical information";
    if (/a2ui|format|view|ui\b|component/.test(t)) return "Preparing your view";
    return "Gathering the information";
}

let runMessageIds: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

function push(label: string) {
    const cur = state.current ?? [];
    if (cur.some((s) => s.label === label)) return;
    set({ current: [...cur.map((s) => ({ ...s, done: true })), { label, done: false }] });
}

export const liveSteps = {
    start(userText: string, hasAttachment: boolean) {
        runMessageIds = [];
        clearTimeout(timer);
        set({ current: [{ label: "Understanding your request", done: false }] });
        const guess = hasAttachment ? "Reviewing the attached file" : friendly(userText);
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
        if (done.length) for (const id of runMessageIds) byMessage.set(id, done);
        set({ current: null, byMessage });
    },
};

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Steps for one reply: the running list while live, the saved list after. */
export function useLiveSteps(messageId: string, live: boolean): LiveStep[] | undefined {
    const s = useSyncExternalStore(subscribe, () => state);
    if (live && s.current) return s.current;
    return messageId ? s.byMessage.get(messageId) : undefined;
}
