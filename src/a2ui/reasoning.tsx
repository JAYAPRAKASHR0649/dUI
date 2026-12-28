import { useEffect, useRef, useState } from "react";
import type { Reasoning } from "./envelope";
import { useLiveSteps } from "./liveSteps";
export { splitReasoning, splitReasoningFinal, type Reasoning } from "./envelope";

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * "Reasoning" panel. With `animate`, the text types out; `live` means more text
 * may still stream in. `onDone` fires once the full text has been typed and the
 * stream has ended, so the answer can be revealed after it.
 */
export function ReasoningPanel({ reasoning, thinking, animate, live, onDone, messageId = "" }: {
    reasoning?: Reasoning; thinking?: boolean; animate?: boolean; live?: boolean; onDone?: () => void; messageId?: string;
}) {
    const run = useLiveSteps(messageId, Boolean(live || thinking));
    const progress = run.steps;
    const [open, setOpen] = useState(true);
    const touched = useRef(false);
    const main = reasoning?.text ?? "";
    const why = reasoning?.justification ?? "";
    // Reasoning and justification shown as one combined paragraph.
    const full = why ? `${main.trim()} ${why.trim()}`.trim() : main;
    const instant = !animate || reduceMotion() || (!live && !thinking);
    const [shown, setShown] = useState(instant ? full.length : 0);
    const done = useRef(false);
    const visible = instant ? full.length : Math.min(shown, full.length);
    const typing = !instant && visible < full.length;

    useEffect(() => {
        if (instant || shown >= full.length) return;
        const step = Math.max(2, Math.ceil(full.length / 50));
        const t = setTimeout(() => setShown((n) => n + step), 10);
        return () => clearTimeout(t);
    }, [instant, shown, full.length]);

    useEffect(() => {
        if (done.current || live || thinking || typing) return;
        done.current = true;
        onDone?.();
    }, [live, thinking, typing, onDone]);

    const busy = thinking || live || typing;

    // Live timer while thinking.
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!busy || !run.startedAt) return;
        const t = setInterval(() => setNow(Date.now()), 500);
        return () => clearInterval(t);
    }, [busy, run.startedAt]);
    const secs = (ms: number) => Math.max(1, Math.round(ms / 1000));
    const label = busy
        ? <>Thinking{run.startedAt ? <span className="la-reason-time">{secs(now - run.startedAt)}s</span> : null}<span className="la-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></>
        : run.durationMs ? <>Thought for {secs(run.durationMs)}s</> : "Agent reasoning";

    // Once a freshly typed answer is in, fold the panel away (unless the user toggled it).
    const wasBusy = useRef(busy);
    useEffect(() => {
        if (wasBusy.current && !busy && animate && !touched.current) {
            const t = setTimeout(() => setOpen(false), 1400);
            wasBusy.current = busy;
            return () => clearTimeout(t);
        }
        wasBusy.current = busy;
    }, [busy, animate]);
    const toggle = () => { touched.current = true; setOpen((o) => !o); };

    if (!busy) {
        return null;
    }

    return (
        <div className={`la-reason${open ? " la-reason-open" : ""}${busy ? " la-reason-busy" : ""}`} aria-live="polite">
            {busy ? <span className="la-reason-bar" aria-hidden="true" /> : null}
            <button type="button" className="la-reason-head" aria-expanded={open} onClick={toggle} title={open ? "Hide reasoning" : "Show reasoning"}>
                <span className="la-reason-pill">Reasoning</span>
                <span className="la-reason-label">
                    {label}
                    {!open && reasoning?.title ? <span className="la-reason-peek"> · {reasoning.title}</span> : null}
                </span>
                <svg className={`la-chev${open ? " la-open" : ""}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9" />
                </svg>
            </button>
            {(reasoning || thinking || progress) ? (
                <div className={`la-reason-fold${open ? " la-fold-open" : ""}`} inert={!open}><div className="la-reason-fold-inner">
                <div className="la-reason-body">
                    {progress?.length ? (
                        <ul className="la-steps la-steps-live">
                            {progress.map((s) => (
                                <li key={s.label} className={s.done ? "la-step-done" : "la-step-active"}>
                                    <span className="la-step-icon" aria-hidden="true">{s.done ? "\u2713" : ""}</span>
                                    {s.label}{s.done ? null : <span className="la-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>}
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    {reasoning?.title ? <div className="la-reason-title">{reasoning.title}</div> : null}
                    {thinking && !full && progress?.length ? null : thinking && !full ? (
                        <div className="la-reason-wait"><span className="la-sk la-sk-thin" /><span className="la-sk la-sk-thin" /></div>
                    ) : (
                        <div className="la-reason-part">
                            <p>{full.slice(0, visible)}{busy ? <span className="la-caret" aria-hidden="true" /> : null}</p>
                        </div>
                    )}
                </div>
                </div></div>
            ) : null}
        </div>
    );
}

/** "Thought for 13s" shown under a finished reply. */
export function ReplyTiming({ messageId }: { messageId: string }) {
    const run = useLiveSteps(messageId, false);
    if (!run.durationMs) return null;
    return <div className="la-reason-done">Thought for {Math.max(1, Math.round(run.durationMs / 1000))}s</div>;
}
