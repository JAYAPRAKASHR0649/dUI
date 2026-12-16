import { useMemo, useState } from "react";
import { usePager } from "./pager";
import { TagPill, type Tag } from "./lists";

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export function ProgressBars({ title, items }: {
    title?: string;
    items: Array<{ label?: string; value: number; max?: number; status?: string }>;
}) {
    return (
        <div className="la-card">
            {title ? <div className="la-title">{title}</div> : null}
            <div className="la-pbars">
                {items.map((it, i) => {
                    const max = num(it.max, 100) || 100;
                    const pct = Math.max(0, Math.min(100, Math.round((num(it.value) / max) * 100)));
                    return (
                        <div key={i} className="la-pbar-item">
                            {it.label ? <div className="la-pbar-label">{it.label}</div> : null}
                            <div className="la-pbar-row">
                                <div className="la-pbar-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={it.label}>
                                    <div className={`la-pbar-fill la-pbar-${it.status ?? "info"}`} style={{ width: `${pct}%` }} />
                                </div>
                                <span className="la-pbar-pct">{pct}%</span>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export function SearchList({ title, placeholder, items }: {
    title?: string;
    placeholder?: string;
    items: Array<{ title: string; subtitle?: string; tag?: Tag }>;
}) {
    const [q, setQ] = useState("");
    const shown = useMemo(() => {
        const needle = q.trim().toLowerCase();
        if (!needle) return items;
        return items.filter((it) =>
            [it.title, it.subtitle, it.tag?.label].some((t) => (t ?? "").toLowerCase().includes(needle))
        );
    }, [items, q]);
    const pg = usePager(shown, q);
    return (
        <div className="la-card">
            {title ? <div className="la-title">{title}</div> : null}
            <div className="la-search">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" /><line x1="16.5" y1="16.5" x2="21" y2="21" />
                </svg>
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder || "Search..."} aria-label={placeholder || "Search"} />
                {q ? <button type="button" className="la-x" aria-label="Clear search" onClick={() => setQ("")}>×</button> : null}
            </div>
            <div className="la-sub la-count">{shown.length} of {items.length}</div>
            <ul className="la-slist">
                {shown.length === 0 ? (
                    <li className="la-empty">No matching items.</li>
                ) : (
                    pg.items.map((it, i) => (
                        <li key={pg.start + i}>
                            <span className="la-grow">
                                <span className="la-strong la-block">{it.title}</span>
                                {it.subtitle ? <span className="la-sub la-block">{it.subtitle}</span> : null}
                            </span>
                            <TagPill tag={it.tag} />
                        </li>
                    ))
                )}
            </ul>
            {pg.pager}
        </div>
    );
}
