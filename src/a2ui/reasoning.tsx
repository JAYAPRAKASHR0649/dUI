import { useEffect, useRef, useState } from "react";
import type { Reasoning } from "./envelope";
export { splitReasoning, type Reasoning } from "./envelope";

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * "Reasoning" panel. With `animate`, the text types out; `live` means more text
 * may still stream in. `onDone` fires once the full text has been typed and the
 * stream has ended, so the answer can be revealed after it.
 */
export function ReasoningPanel({ reasoning, thinking, animate, live, onDone }: {
    reasoning?: Reasoning; thinking?: boolean; animate?: boolean; live?: boolean; onDone?: () => void;
}) {
    const [open, setOpen] = useState(true);
    const main = reasoning?.text ?? "";
    const why = reasoning?.justification ?? "";
    // Reasoning and justification shown as one combined paragraph.
    const full = why ? `${main.trim()} ${why.trim()}`.trim() : main;
    const instant = !animate || reduceMotion();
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
    return (
        <div className={`la-reason${open ? " la-reason-open" : ""}${busy ? " la-reason-busy" : ""}`} aria-live="polite">
            <button type="button" className="la-reason-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                <span className="la-reason-pill">Reasoning</span>
                <span className="la-reason-label">
                    {busy ? <>Thinking<span className="la-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></> : "Agent reasoning"}
                </span>
                <svg className={`la-chev${open ? " la-open" : ""}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9" />
                </svg>
            </button>
            {open && (reasoning || thinking) ? (
                <div className="la-reason-body">
                    {reasoning?.title ? <div className="la-reason-title">{reasoning.title}</div> : null}
                    {thinking && !full ? (
                        <div className="la-reason-wait"><span className="la-sk la-sk-thin" /><span className="la-sk la-sk-thin" /></div>
                    ) : (
                        <div className="la-reason-part">
                            <p>{full.slice(0, visible)}{busy ? <span className="la-caret" aria-hidden="true" /> : null}</p>
                        </div>
                    )}
                </div>
            ) : null}
        </div>
    );
}
