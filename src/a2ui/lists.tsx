import { useMemo, useState } from "react";
import { usePager } from "./pager";

export type Tag = { label: string; variant?: string };

export function TagPill({ tag }: { tag?: Tag }) {
    if (!tag?.label) return null;
    return <span className={`la-tag la-tag-${tag.variant ?? "neutral"}`}>{tag.label}</span>;
}

/** Status words the table turns into colored badges when no explicit tag is given. */
const STATUS_VARIANT: Record<string, string> = {
    active: "success", completed: "success", done: "success", approved: "success", success: "success",
    inactive: "danger", failed: "danger", cancelled: "danger", rejected: "danger", error: "danger",
    pending: "warning", "on hold": "warning", warning: "warning", draft: "neutral",
    "in progress": "info", open: "info", new: "info",
};

const isNumeric = (v: string) => v.trim() !== "" && !Number.isNaN(Number(v.replace(/[,%\s]/g, "")));

export function DataTable({ title, columns, rows, showIndex, searchable, placeholder }: {
    title?: string;
    columns: string[];
    rows: Array<{ cells: string[]; tag?: Tag }>;
    showIndex?: boolean;
    searchable?: boolean;
    placeholder?: string;
}) {
    // Every table shows a serial-number column, unless the agent already sent one.
    showIndex = !/^(#|s\.?\s*no\.?|sl\.?\s*no\.?|serial( no\.?| number)?|no\.?)$/i.test((columns[0] ?? "").trim());
    const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
    const [q, setQ] = useState("");
    const statusCol = columns.findIndex((c) => /^status$/i.test(c.trim()));
    const sorted = useMemo(() => {
        const needle = searchable ? q.trim().toLowerCase() : "";
        const list = rows
            .map((r, i) => ({ ...r, i }))
            .filter((r) => !needle || [...r.cells, r.tag?.label ?? ""].some((v) => v.toLowerCase().includes(needle)));
        if (!sort) return list;
        return list.sort((a, b) => {
            const x = a.cells[sort.col] ?? "", y = b.cells[sort.col] ?? "";
            const cmp = isNumeric(x) && isNumeric(y)
                ? Number(x.replace(/[,%\s]/g, "")) - Number(y.replace(/[,%\s]/g, ""))
                : x.localeCompare(y, undefined, { numeric: true });
            return cmp * sort.dir;
        });
    }, [rows, sort, q, searchable]);
    const pg = usePager(sorted, `${q}|${sort?.col}|${sort?.dir}`);
    const onSort = (col: number) =>
        setSort((s) => (s?.col === col ? (s.dir === 1 ? { col, dir: -1 } : null) : { col, dir: 1 }));

    const renderCell = (row: { cells: string[]; tag?: Tag }, c: number) => {
        const value = row.cells[c] ?? "";
        const isLast = c === columns.length - 1;
        if (row.tag && isLast) return <TagPill tag={row.tag} />;
        if (c === statusCol && value) {
            return <TagPill tag={{ label: value, variant: STATUS_VARIANT[value.trim().toLowerCase()] ?? "neutral" }} />;
        }
        return value;
    };

    return (
        <div className="la-card la-flush">
            {title ? <div className="la-title la-pad">{title}</div> : null}
            {searchable ? (
                <div className="la-pad">
                    <SearchBox value={q} onChange={setQ} placeholder={placeholder} />
                    <div className="la-sub la-count">{sorted.length} of {rows.length}</div>
                </div>
            ) : null}
            <div className="la-table-wrap">
                <table className="la-table">
                    <thead>
                        <tr>
                            {showIndex ? <th className="la-idx">S.No</th> : null}
                            {columns.map((c, i) => (
                                <th key={i} aria-sort={sort?.col === i ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                                    <button type="button" onClick={() => onSort(i)}>
                                        {c}
                                        <span className="la-sort">{sort?.col === i ? (sort.dir === 1 ? "▲" : "▼") : "↕"}</span>
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {sorted.length === 0 ? (
                            <tr><td className="la-empty" colSpan={columns.length + (showIndex ? 1 : 0)}>{q ? "No matching rows." : "No data available."}</td></tr>
                        ) : (
                            pg.items.map((r, k) => (
                                <tr key={r.i}>
                                    {showIndex ? <td className="la-idx">{pg.start + k + 1}</td> : null}
                                    {columns.map((_, c) => (
                                        <td key={c} className={isNumeric(r.cells[c] ?? "") ? "la-num-cell" : ""}>{renderCell(r, c)}</td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
            {pg.pager}
        </div>
    );
}

const BoxIcon = () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M12 2 3 7v10l9 5 9-5V7z" />
        <path d="m3 7 9 5 9-5M12 12v10" />
    </svg>
);

export function DataList({ title, items }: {
    title?: string;
    items: Array<{ title: string; subtitle?: string; details?: string; tag?: Tag }>;
}) {
    const [open, setOpen] = useState<number | null>(null);
    const pg = usePager(items);
    return (
        <div className="la-card la-flush">
            {title ? <div className="la-title la-pad">{title}</div> : null}
            <div className="la-dl">
                {pg.items.map((it, k) => {
                    const i = pg.start + k;
                    const expandable = Boolean(it.details);
                    const isOpen = open === i;
                    return (
                        <div key={i} className="la-dl-item">
                            <button type="button" className="la-dl-row" aria-expanded={expandable ? isOpen : undefined}
                                onClick={() => expandable && setOpen(isOpen ? null : i)}>
                                <span className="la-dl-icon"><BoxIcon /></span>
                                <span className="la-grow">
                                    <span className="la-strong la-block">{it.title}</span>
                                    {it.subtitle ? <span className="la-sub la-block">{it.subtitle}</span> : null}
                                </span>
                                <TagPill tag={it.tag} />
                                <svg className={`la-chev${isOpen ? " la-open-r" : ""}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <polyline points="9 6 15 12 9 18" />
                                </svg>
                            </button>
                            {isOpen ? <div className="la-dl-detail">{it.details}</div> : null}
                        </div>
                    );
                })}
            </div>
            {pg.pager}
        </div>
    );
}

export function PlainList({ title, items, marker }: { title?: string; items: string[]; marker: "dot" | "square" }) {
    return (
        <div className="la-card">
            {title ? <div className="la-title">{title}</div> : null}
            <ul className={`la-list la-list-${marker}`}>
                {items.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
        </div>
    );
}

export function NumberedList({ title, items }: { title?: string; items: Array<{ title: string; description?: string }> }) {
    return (
        <div className="la-card">
            {title ? <div className="la-title">{title}</div> : null}
            <ol className="la-list la-list-num">
                {items.map((s, i) => (
                    <li key={i}>
                        <span className="la-n">{i + 1}.</span>
                        <span>
                            <span className="la-strong la-block">{s.title}</span>
                            {s.description ? <span className="la-sub la-block">{s.description}</span> : null}
                        </span>
                    </li>
                ))}
            </ol>
        </div>
    );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
    return (
        <div className="la-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><line x1="16.5" y1="16.5" x2="21" y2="21" />
            </svg>
            <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || "Search..."} aria-label={placeholder || "Search"} />
            {value ? <button type="button" className="la-x" aria-label="Clear search" onClick={() => onChange("")}>×</button> : null}
        </div>
    );
}

/** Normal list of records: title, optional subtitle, optional right-side meta text or tag. */
export function RecordList({ title, items }: {
    title?: string;
    items: Array<{ title: string; subtitle?: string; meta?: string; tag?: Tag }>;
}) {
    const pg = usePager(items);
    return (
        <div className="la-card">
            {title ? <div className="la-title">{title}</div> : null}
            <ul className="la-slist la-rlist">
                {items.length === 0 ? (
                    <li className="la-empty">No data available.</li>
                ) : (
                    pg.items.map((it, i) => (
                        <li key={pg.start + i}>
                            <span className="la-grow">
                                <span className="la-strong la-block">{it.title}</span>
                                {it.subtitle ? <span className="la-sub la-block">{it.subtitle}</span> : null}
                            </span>
                            {it.meta ? <span className="la-sub">{it.meta}</span> : null}
                            <TagPill tag={it.tag} />
                        </li>
                    ))
                )}
            </ul>
            {pg.pager}
        </div>
    );
}
