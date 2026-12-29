import { useEffect, useState } from "react";
/** Icon tiles: small cards with a coloured icon square, a title and a subtitle (e.g. "Bed Time · 09:00 - 6:00 A.M."). */

type IconDef = { color: string; d: string[]; words: string[] };

// Stroke icons on a 24x24 grid (line style, 2px), each with a default tile colour and the words that pick it.
const ICONS: Record<string, IconDef> = {
    bed: { color: "#2F80FF", words: ["bed", "sleep", "night", "rest", "nap"], d: ["M2 4v16", "M2 8h18a2 2 0 0 1 2 2v10", "M2 17h20", "M6 8v9"] },
    activity: { color: "#FF2D3B", words: ["yoga", "exercise", "workout", "activity", "fitness", "pulse", "ecg", "cardio"], d: ["M22 12h-4l-3 9L9 3l-3 9H2"] },
    heart: { color: "#EF3B5C", words: ["heart", "bp", "blood pressure", "vital"], d: ["M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"] },
    pill: { color: "#8B5CF6", words: ["pill", "medic", "drug", "tablet", "dose", "prescription", "capsule"], d: ["m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z", "m8.5 8.5 7 7"] },
    calendar: { color: "#F59E0B", words: ["appointment", "visit", "schedule", "calendar", "date", "booking"], d: ["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"] },
    clock: { color: "#0EA5E9", words: ["time", "reminder", "duration", "hour", "wait"], d: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 6v6l4 2"] },
    stethoscope: { color: "#14B8A6", words: ["doctor", "physician", "consult", "checkup", "check-up", "clinic", "diagnos"], d: ["M11 2v2", "M5 2v2", "M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1", "M8 15a6 6 0 0 0 12 0v-3", "M20 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"] },
    droplet: { color: "#06B6D4", words: ["water", "hydrat", "blood", "sugar", "glucose", "fluid"], d: ["M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7Z"] },
    food: { color: "#F97316", words: ["meal", "food", "diet", "breakfast", "lunch", "dinner", "nutrition", "eat"], d: ["M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2", "M7 2v20", "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"] },
    walk: { color: "#22C55E", words: ["walk", "steps", "run", "jog", "move"], d: ["M13 4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z", "m7 21 3-7", "m16 21-2-4-3-3 1-6", "m6 12 2-3 4-1 3 3 3 1"] },
    thermometer: { color: "#EF4444", words: ["temp", "fever", "thermo"], d: ["M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"] },
    syringe: { color: "#6366F1", words: ["vaccin", "inject", "shot", "immuni", "syringe", "insulin"], d: ["m18 2 4 4", "m17 7 3-3", "M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5", "m9 11 4 4", "m5 19-3 3", "m14 4 6 6"] },
    flask: { color: "#A855F7", words: ["lab", "test", "result", "report", "sample"], d: ["M9 3h6", "M10 3v7.4L4.6 19a2 2 0 0 0 1.7 3h11.4a2 2 0 0 0 1.7-3L14 10.4V3", "M7 16h10"] },
    weight: { color: "#64748B", words: ["weight", "bmi", "scale"], d: ["M12 5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M6.5 8h11l2.5 13H4Z"] },
    moon: { color: "#4F46E5", words: ["moon", "evening", "bedtime"], d: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"] },
    sun: { color: "#FBBF24", words: ["morning", "sun", "day"], d: ["M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M12 2v2", "M12 20v2", "m4.9 4.9 1.4 1.4", "m17.7 17.7 1.4 1.4", "M2 12h2", "M20 12h2", "m6.3 17.7-1.4 1.4", "m19.1 4.9-1.4 1.4"] },
    user: { color: "#0A5EA8", words: ["patient", "profile", "user", "person", "member"], d: ["M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"] },
    phone: { color: "#10B981", words: ["call", "phone", "contact"], d: ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"] },
    bell: { color: "#F59E0B", words: ["alert", "notif", "remind"], d: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"] },
    file: { color: "#3B82F6", words: ["document", "file", "record", "history", "note"], d: ["M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z", "M14 2v5h6", "M8 13h8", "M8 17h5"] },
    hospital: { color: "#DC2626", words: ["hospital", "admission", "ward", "emergency"], d: ["M3 21h18", "M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16", "M12 7v6", "M9 10h6"] },
    mail: { color: "#0EA5E9", words: ["email", "mail", "message"], d: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z", "m22 6-10 7L2 6"] },
    location: { color: "#E11D48", words: ["address", "location", "city", "branch", "place"], d: ["M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z", "M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"] },
    money: { color: "#059669", words: ["amount", "bill", "payment", "price", "cost", "income", "fee", "invoice", "balance", "salary"], d: ["M2 6h20v12H2z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M6 12h.01", "M18 12h.01"] },
    shield: { color: "#2563EB", words: ["insurance", "policy", "claim", "coverage", "secur"], d: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"] },
    id: { color: "#475569", words: ["id", "mrn", "number", "code", "gender", "age", "dob", "birth"], d: ["M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z", "M9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", "M5.5 16a3.5 3.5 0 0 1 7 0", "M15 9h4", "M15 13h3"] },
    alert: { color: "#DC2626", words: ["allerg", "warning", "risk", "critical", "danger"], d: ["m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z", "M12 9v4", "M12 17h.01"] },
    box: { color: "#7C3AED", words: ["order", "item", "product", "package", "stock", "inventory"], d: ["M12 2 3 7v10l9 5 9-5V7z", "m3 7 9 5 9-5", "M12 12v10"] },
    check: { color: "#16A34A", words: ["done", "complete", "goal", "success"], d: ["M22 11.1V12a10 10 0 1 1-5.9-9.1", "m9 11 3 3L22 4"] },
};

export const ICON_NAMES = Object.keys(ICONS);

/** Icon chip for any component: named icon, else one picked from the text, else the fallback (none when fallback is ""). */
export function IconChip({ icon, text, color, fallback = "", size = 30, className = "" }: {
    icon?: string; text?: string; color?: string; fallback?: string; size?: number; className?: string;
}) {
    const key = (icon || "").toLowerCase().trim();
    const hay = `${key} ${(text || "").toLowerCase()}`;
    const def = ICONS[key] ?? Object.values(ICONS).find((i) => i.words.some((w) => new RegExp(`\\b${w}`).test(hay))) ?? (fallback ? ICONS[fallback] : undefined);
    if (!def) return null;
    void color; // inline icons always use the brand red on a light red tint
    return (
        <span className={`la-ichip ${className}`} aria-hidden="true" style={{ width: size, height: size }}>
            <svg width={Math.round(size * 0.55)} height={Math.round(size * 0.55)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                {def.d.map((d, k) => <path key={k} d={d} />)}
            </svg>
        </span>
    );
}

function pickIcon(name?: string, title?: string, fallback = "check"): IconDef {
    const key = (name || "").toLowerCase().trim();
    if (ICONS[key]) return ICONS[key];
    const hay = `${key} ${(title || "").toLowerCase()}`;
    return Object.values(ICONS).find((i) => i.words.some((w) => hay.includes(w))) ?? ICONS[fallback] ?? ICONS.check;
}

export function Icon({ name, title, size = 22 }: { name?: string; title?: string; size?: number }) {
    const def = pickIcon(name, title);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {def.d.map((d, i) => <path key={i} d={d} />)}
        </svg>
    );
}

export type Tile = { title?: string; subtitle?: string; icon?: string; color?: string };

export function IconTiles({ title, items }: { title?: string; items: Tile[] }) {
    return (
        <div className="la-tiles-wrap">
            {title ? <div className="la-title la-tiles-title">{title}</div> : null}
            <div className="la-tiles">
                {items.map((t, i) => {
                    const def = pickIcon(t.icon, t.title);
                    return (
                        <div key={i} className="la-tile" style={{ ["--i" as string]: i }} tabIndex={0} title={[t.title, t.subtitle].filter(Boolean).join(" · ")}>
                            <span className="la-tile-icon" style={{ background: t.color || def.color }}>
                                <Icon name={t.icon} title={t.title} />
                            </span>
                            <div className="la-tile-title">{t.title}</div>
                            {t.subtitle ? <div className="la-tile-sub">{t.subtitle}</div> : null}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export type CheckItem = { label?: string; checked?: boolean | string; note?: string; icon?: string; color?: string };

/** A state the agent did not give is shown as unknown, not as unticked. */
const isUnknown = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());
const isOn = (v: unknown) => v === true || (typeof v === "string" && /^(true|yes|y|1|done|checked|completed)$/i.test(v.trim()));

/** Read-only checklist: shows the agent's checked/unchecked state; the user cannot change it. */
export function Checklist({ title, items }: { title?: string; items: CheckItem[] }) {
    const done = items.filter((i) => isOn(i.checked)).length;
    return (
        <div className="la-card la-check">
            {title || items.length ? (
                <div className="la-check-head">
                    {title ? <div className="la-title">{title}</div> : <span />}
                    <span className="la-check-count">{done}/{items.length}</span>
                </div>
            ) : null}
            <ul className="la-check-list" role="list">
                {items.map((it, i) => {
                    const on = isOn(it.checked);
                                    const unknown = isUnknown(it.checked);
                    return (
                        <li key={i} className={`la-check-item${on ? " la-on" : ""}${unknown ? " la-unknown" : ""}`} style={{ ["--i" as string]: i }}>
                            <span className="la-check-box" role="checkbox" aria-checked={unknown ? "mixed" : on} aria-readonly="true" aria-disabled="true" aria-label={unknown ? `${it.label ?? ""} (not recorded)` : it.label} title={unknown ? "Not recorded" : undefined}>
                                {unknown ? <span aria-hidden="true">?</span> : on ? (
                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7" /></svg>
                                ) : null}
                            </span>
                            {(() => {
                                const def = pickIcon(it.icon, it.label, "file");
                                return (
                                    <span className="la-check-icon" aria-hidden="true">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                                            {def.d.map((d, k) => <path key={k} d={d} />)}
                                        </svg>
                                    </span>
                                );
                            })()}
                            <span className="la-check-text">
                                <span className="la-check-label">{it.label}</span>
                                {it.note ? <span className="la-check-note">{it.note}</span> : null}
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export type StatItem = { value?: string | number; label?: string; icon?: string; color?: string };
const STAT_COLORS = ["#4A7DFF", "#3CC6D6", "#3D4652", "#DC2626", "#8B5CF6", "#F59E0B", "#10B981", "#EC4899"];

/** True when the value is an amount worth animating ("1165 +", "$2,400", "98%", "19").
 *  Phone numbers, IDs, dates and text ("26876540000", "XBWDVB", "2007-01-17") are shown as-is. */
function isQuantity(text: string, num: string): boolean {
    const t = text.trim();
    if (/[A-Za-z]{3,}/.test(t.replace(/\b(yrs?|years?|days?|kg|cm|mg|ml|bpm|mmHg)\b/gi, ""))) return false;
    if (/\d[-/:]\d/.test(t)) return false;                  // dates, times, ranges, phone formats
    const digits = num.replace(/[^\d]/g, "");
    if (!num.includes(",") && digits.length >= 7) return false; // long digit runs are identifiers (phones, IDs)
    if (/^0\d/.test(digits)) return false;                      // leading zero = code, not amount
    return true;
}

/** Counts a number up from 0 once; keeps any text around it (e.g. "1165 +", "$2,400", "98%"). */
function CountUp({ value }: { value: string | number }) {
    const text = String(value ?? "");
    const m = text.match(/-?[\d,]*\.?\d+/);
    const target = m ? Number(m[0].replace(/,/g, "")) : NaN;
    const [n, setN] = useState(Number.isFinite(target) ? 0 : target);
    useEffect(() => {
        if (!Number.isFinite(target)) return;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setN(target); return; }
        let raf = 0; const t0 = performance.now(), dur = 900;
        const tick = (t: number) => {
            const p = Math.min(1, (t - t0) / dur);
            setN(target * (1 - Math.pow(1 - p, 3)));
            if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [target]);
    if (!m || !Number.isFinite(target) || !isQuantity(text, m[0])) return <>{text}</>;
    const dec = (m[0].split(".")[1] || "").length;
    const shown = n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: m[0].includes(",") });
    return <>{text.slice(0, m.index)}{shown}{text.slice((m.index ?? 0) + m[0].length)}</>;
}

/** Solid coloured stat cards: big number, label and a large icon (e.g. "1165 + / Active Patients"). */
export function StatCards({ title, items }: { title?: string; items: StatItem[] }) {
    return (
        <div className="la-stats-wrap">
            {title ? <div className="la-title la-tiles-title">{title}</div> : null}
            <div className="la-stats">
                {items.map((it, i) => {
                    const key = (it.icon || "").toLowerCase().trim();
                    const hay = `${key} ${(it.label || "").toLowerCase()}`;
                    const def = ICONS[key] ?? Object.values(ICONS).find((d) => d.words.some((w) => hay.includes(w))) ?? ICONS.activity;
                    const bg = it.color || STAT_COLORS[i % STAT_COLORS.length];
                    return (
                        <div key={i} className="la-stat" tabIndex={0} style={{ background: bg, ["--i" as string]: i }}
                            title={`${it.value ?? ""} ${it.label ?? ""}`.trim()}>
                            <div className="la-stat-text">
                                <div className={`la-stat-value${String(it.value ?? "").length > 8 ? " la-stat-value-long" : ""}`}><CountUp value={it.value ?? ""} /></div>
                                {it.label ? <div className="la-stat-label">{it.label}</div> : null}
                            </div>
                            <span className="la-stat-icon" aria-hidden="true">
                                <svg width="44" height="44" viewBox="0 0 24 24" fill="rgba(255,255,255,.28)" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                                    {def.d.map((d, k) => <path key={k} d={d} />)}
                                </svg>
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export type TrendItem = {
    label?: string; value?: string | number; change?: number | string; period?: string;
    data?: number[]; icon?: string; status?: string; goodWhen?: string;
};
const TREND = { good: "#10B981", warn: "#F59E0B", bad: "#EF4444" } as const;

function trendStatus(it: TrendItem): keyof typeof TREND {
    const st = String(it.status ?? "").toLowerCase();
    if (/^(good|green|success|ok|normal|up)$/.test(st)) return "good";
    if (/^(warn|warning|yellow|amber|caution|moderate)$/.test(st)) return "warn";
    if (/^(bad|red|danger|critical|error|high|down)$/.test(st)) return "bad";
    const ch = Number(String(it.change ?? "").replace(/[%+\s]/g, ""));
    if (!Number.isFinite(ch) || Math.abs(ch) < 2) return "warn";
    const upIsGood = String(it.goodWhen ?? "up").toLowerCase() !== "down";
    return (ch > 0) === upIsGood ? "good" : "bad";
}

/** Smooth line through the points (Catmull-Rom to cubic Bezier). */
function smoothPath(pts: [number, number][]) {
    if (pts.length < 2) return "";
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i - 1] ?? pts[i], [x1, y1] = pts[i], [x2, y2] = pts[i + 1], [x3, y3] = pts[i + 2] ?? pts[i + 1];
        d += ` C${x1 + (x2 - x0) / 6},${y1 + (y2 - y0) / 6} ${x2 - (x3 - x1) / 6},${y2 - (y3 - y1) / 6} ${x2},${y2}`;
    }
    return d;
}

function TrendCard({ it, i }: { it: TrendItem; i: number }) {
    const [hover, setHover] = useState<number | null>(null);
    const status = trendStatus(it);
    const color = TREND[status];
    const data = (Array.isArray(it.data) ? it.data : []).map(Number).filter(Number.isFinite);
    const W = 320, H = 70, P = 6;
    const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
    const pts = data.map((v, k) => [P + (k * (W - 2 * P)) / Math.max(1, data.length - 1), H - P - ((v - min) / span) * (H - 2 * P)] as [number, number]);
    const ch = String(it.change ?? "").trim();
    const chNum = Number(ch.replace(/[%+\s]/g, ""));
    const up = Number.isFinite(chNum) ? chNum >= 0 : true;
    return (
        <div className={`la-trend la-trend-${status}`} tabIndex={0} style={{ ["--c" as string]: color, ["--i" as string]: i }}>
            <IconChip icon={it.icon} text={it.label} color={color} fallback="activity" size={40} />
            <div className="la-trend-label">{it.label}</div>
            <div className="la-trend-row">
                <span className="la-trend-value"><CountUp value={it.value ?? ""} /></span>
                {ch ? (
                    <span className="la-trend-badge">
                        <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true"><path d={up ? "M5 1 9 8H1Z" : "M5 9 1 2h8Z"} fill="currentColor" /></svg>
                        {/%$/.test(ch) ? ch.replace(/^[+-]/, "") : `${Math.abs(chNum)}%`}
                    </span>
                ) : null}
            </div>
            {it.period ? <div className="la-trend-period">{it.period}</div> : null}
            {pts.length > 1 ? (
                <div className="la-trend-chart">
                    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${it.label} trend: ${data.join(", ")}`}
                        onMouseLeave={() => setHover(null)}
                        onMouseMove={(e) => {
                            const r = e.currentTarget.getBoundingClientRect();
                            const x = ((e.clientX - r.left) / r.width) * W;
                            setHover(Math.max(0, Math.min(data.length - 1, Math.round(((x - P) / (W - 2 * P)) * (data.length - 1)))));
                        }}>
                        <path d={smoothPath(pts)} pathLength={1} className="la-trend-line" />
                        {hover !== null ? <circle cx={pts[hover][0]} cy={pts[hover][1]} r={5} className="la-trend-dot" /> : null}
                    </svg>
                    {hover !== null ? (
                        <span className="la-trend-tip" style={{ left: `${(pts[hover][0] / W) * 100}%`, top: `${(pts[hover][1] / H) * 100}%` }}>
                            {data[hover].toLocaleString()}
                        </span>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

/** One or more KPI cards with a change badge and a smooth sparkline coloured green / yellow / red by the result. */
export function TrendCards({ title, items }: { title?: string; items: TrendItem[] }) {
    return (
        <div className="la-stats-wrap">
            {title ? <div className="la-title la-tiles-title">{title}</div> : null}
            <div className={`la-trends${items.length === 1 ? " la-trends-one" : ""}`}>
                {items.map((it, i) => <TrendCard key={i} it={it} i={i} />)}
            </div>
        </div>
    );
}
