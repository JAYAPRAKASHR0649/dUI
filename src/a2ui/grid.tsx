import { useMemo, useState } from "react";
import { usePager } from "./pager";
import { TagPill, type Tag } from "./lists";

export type GridColumn = {
    key: string;
    label?: string;
    type?: "text" | "number" | "currency" | "percent" | "date" | "status" | "progress";
    align?: "left" | "center" | "right";
    prefix?: string;
};
export type GridRow = Record<string, unknown>;

const STATUS_VARIANT: Record<string, string> = {
    active: "success", completed: "success", done: "success", approved: "success", success: "success", paid: "success",
    inactive: "danger", failed: "danger", cancelled: "danger", rejected: "danger", error: "danger", overdue: "danger",
    pending: "warning", "on hold": "warning", warning: "warning", draft: "neutral",
    "in progress": "info", open: "info", new: "info", scheduled: "info",
};

const num = (v: unknown): number | null => {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v !== "string" || !v.trim()) return null;
    const n = Number(v.replace(/[,%\s$₹€£]/g, ""));
    return Number.isFinite(n) ? n : null;
};
const text = (v: unknown): string => (v === null || v === undefined ? "" : typeof v === "object" ? String((v as Tag).label ?? "") : String(v));
const isNumType = (t?: string) => t === "number" || t === "currency" || t === "percent" || t === "progress";

function fmt(col: GridColumn, v: unknown): string {
    const n = num(v);
    if (col.type === "currency" && n !== null) return `${col.prefix ?? "$"}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (col.type === "number" && n !== null) return n.toLocaleString();
    if (col.type === "percent" && n !== null) return `${n}%`;
    return text(v);
}

/** Number filter: "10-20", ">5", "<=50", "=7" or a plain number (exact or contains). */
function matchNumber(v: unknown, f: string): boolean {
    const n = num(v);
    const t = f.replace(/[,\s$₹€£%]/g, "");
    const range = t.match(/^(-?\d*\.?\d+)-(-?\d*\.?\d+)$/);
    if (range) return n !== null && n >= +range[1] && n <= +range[2];
    const op = t.match(/^(>=|<=|>|<|=)(-?\d*\.?\d+)$/);
    if (op) {
        if (n === null) return false;
        const x = +op[2];
        return op[1] === ">" ? n > x : op[1] === "<" ? n < x : op[1] === ">=" ? n >= x : op[1] === "<=" ? n <= x : n === x;
    }
    return text(v).toLowerCase().includes(f.trim().toLowerCase()) || (n !== null && String(n).includes(t));
}

function csvEscape(s: string) {
    // A leading = + - @ (or tab/CR) would run as a formula in a spreadsheet: prefix a quote.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Interactive data grid: typed columns, search, sort, column picker, row selection, density, CSV export, totals. */
export function DataGrid({ title, columns, rows, selectable, showTotals, placeholder }: {
    title?: string;
    columns: GridColumn[];
    rows: GridRow[];
    selectable?: boolean;
    showTotals?: boolean;
    placeholder?: string;
}) {
    const [q, setQ] = useState("");
    const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
    const [hidden, setHidden] = useState<Set<string>>(new Set());
    const [picked, setPicked] = useState<Set<number>>(new Set());
    const [compact, setCompact] = useState(false);
    const [menu, setMenu] = useState(false);
    const [filters, setFilters] = useState<Record<string, string>>({});
    const activeFilters = useMemo(() => Object.entries(filters).filter(([, v]) => v.trim()), [filters]);
    const setFilter = (key: string, v: string) => setFilters((f) => ({ ...f, [key]: v }));
    const statusOptions = useMemo(() => Object.fromEntries(columns.filter((c) => c.type === "status")
        .map((c) => [c.key, [...new Set(rows.map((r) => text(r[c.key])).filter(Boolean))].sort()])), [columns, rows]);

    const visible = columns.filter((c) => !hidden.has(c.key));

    const list = useMemo(() => {
        const needle = q.trim().toLowerCase();
        const out = rows
            .map((r, i) => ({ r, i }))
            .filter(({ r }) => !needle || columns.some((c) => text(r[c.key]).toLowerCase().includes(needle)))
            .filter(({ r }) => activeFilters.every(([key, f]) => {
                const col = columns.find((c) => c.key === key);
                if (!col) return true;
                if (col.type === "status") return text(r[key]).toLowerCase() === f.toLowerCase();
                if (isNumType(col.type)) return matchNumber(r[key], f);
                return text(r[key]).toLowerCase().includes(f.trim().toLowerCase());
            }));
        if (!sort) return out;
        const col = columns.find((c) => c.key === sort.key);
        return out.sort((a, b) => {
            const x = a.r[sort.key], y = b.r[sort.key];
            const nx = num(x), ny = num(y);
            let cmp: number;
            if (col?.type === "date") cmp = (Date.parse(text(x)) || 0) - (Date.parse(text(y)) || 0);
            else if (nx !== null && ny !== null) cmp = nx - ny;
            else cmp = text(x).localeCompare(text(y), undefined, { numeric: true });
            return cmp * sort.dir;
        });
    }, [rows, columns, q, sort, activeFilters]);

    const pg = usePager(list, `${q}|${sort?.key}|${sort?.dir}|${JSON.stringify(activeFilters)}`);
    const onSort = (key: string) => setSort((s) => (s?.key === key ? (s.dir === 1 ? { key, dir: -1 } : null) : { key, dir: 1 }));

    const pageIds = pg.items.map((x) => x.i);
    const allOnPage = pageIds.length > 0 && pageIds.every((i) => picked.has(i));
    const togglePage = () => setPicked((s) => {
        const n = new Set(s);
        for (const i of pageIds) {
            if (allOnPage) n.delete(i); else n.add(i);
        }
        return n;
    });
    const toggleRow = (i: number) => setPicked((s) => {
        const n = new Set(s);
        if (n.has(i)) n.delete(i); else n.add(i);
        return n;
    });

    const exportCsv = () => {
        const source = picked.size ? list.filter((x) => picked.has(x.i)) : list;
        const lines = [visible.map((c) => csvEscape(c.label ?? c.key)).join(",")]
            .concat(source.map(({ r }) => visible.map((c) => csvEscape(fmt(c, r[c.key]))).join(",")));
        const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `${(title ?? "data").replace(/[^\w-]+/g, "_")}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const totals = showTotals
        ? Object.fromEntries(visible.filter((c) => isNumType(c.type) && c.type !== "progress" && c.type !== "percent")
            .map((c) => [c.key, list.reduce((s, { r }) => s + (num(r[c.key]) ?? 0), 0)]))
        : null;

    const renderCell = (c: GridColumn, v: unknown) => {
        if (v && typeof v === "object" && (v as Tag).label) return <TagPill tag={v as Tag} />;
        if (c.type === "status" && text(v)) return <TagPill tag={{ label: text(v), variant: STATUS_VARIANT[text(v).trim().toLowerCase()] ?? "neutral" }} />;
        if (c.type === "progress") {
            const n = Math.max(0, Math.min(100, num(v) ?? 0));
            return (
                <span className="la-dg-prog" title={`${n}%`}>
                    <span className="la-dg-prog-bar"><i style={{ width: `${n}%` }} /></span>
                    <span className="la-dg-prog-txt">{n}%</span>
                </span>
            );
        }
        return fmt(c, v);
    };
    const alignOf = (c: GridColumn) => c.align ?? (isNumType(c.type) && c.type !== "progress" ? "right" : "left");
    const span = visible.length + (selectable ? 1 : 0);

    return (
        <div className={`la-card la-flush la-dg${compact ? " la-dg-compact" : ""}`}>
            <div className="la-dg-bar la-pad">
                {title ? <div className="la-title la-grow">{title}</div> : <div className="la-grow" />}
                <input className="la-dg-search" type="search" value={q} onChange={(e) => setQ(e.target.value)}
                    placeholder={placeholder ?? "Search..."} aria-label="Search rows" />
                <div className="la-dg-menu-wrap">
                    <button type="button" className="la-dg-btn" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>Columns</button>
                    {menu ? (
                        <div className="la-dg-menu" role="menu">
                            {columns.map((c) => (
                                <label key={c.key}>
                                    <input type="checkbox" checked={!hidden.has(c.key)}
                                        disabled={!hidden.has(c.key) && visible.length === 1}
                                        onChange={() => setHidden((h) => {
                                            const n = new Set(h);
                                            if (n.has(c.key)) n.delete(c.key); else n.add(c.key);
                                            return n;
                                        })} />
                                    {c.label ?? c.key}
                                </label>
                            ))}
                        </div>
                    ) : null}
                </div>
                <button type="button" className="la-dg-btn" aria-pressed={compact} onClick={() => setCompact((v) => !v)}>
                    {compact ? "Comfortable" : "Compact"}
                </button>
                <button type="button" className="la-dg-btn" onClick={exportCsv}>Export</button>
            </div>
            <div className="la-sub la-pad la-dg-count">
                {list.length} of {rows.length} rows{selectable && picked.size ? ` · ${picked.size} selected` : ""}
                {selectable && picked.size ? <button type="button" className="la-dg-link" onClick={() => setPicked(new Set())}>Clear</button> : null}
                {activeFilters.length ? <button type="button" className="la-dg-link" onClick={() => setFilters({})}>Clear filters ({activeFilters.length})</button> : null}
            </div>
            <div className="la-table-wrap la-dg-wrap">
                <table className="la-table la-dg-table">
                    <thead>
                        <tr>
                            {selectable ? (
                                <th className="la-dg-sel"><input type="checkbox" checked={allOnPage} onChange={togglePage} aria-label="Select page" /></th>
                            ) : null}
                            {visible.map((c) => (
                                <th key={c.key} style={{ textAlign: alignOf(c) }}
                                    aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                                    <button type="button" onClick={() => onSort(c.key)} style={{ justifyContent: alignOf(c) === "right" ? "flex-end" : alignOf(c) === "center" ? "center" : "flex-start" }}>
                                        {c.label ?? c.key}
                                        <span className="la-sort">{sort?.key === c.key ? (sort.dir === 1 ? "▲" : "▼") : "↕"}</span>
                                    </button>
                                </th>
                            ))}
                        </tr>
                        <tr className="la-dg-filters">
                            {selectable ? <th className="la-dg-sel" /> : null}
                            {visible.map((c) => {
                                const label = c.label ?? c.key;
                                const v = filters[c.key] ?? "";
                                return (
                                    <th key={c.key}>
                                        {c.type === "status" ? (
                                            <select className={`la-dg-filter${v ? " la-on" : ""}`} value={v} onChange={(e) => setFilter(c.key, e.target.value)} aria-label={`Filter ${label}`}>
                                                <option value="">All</option>
                                                {(statusOptions[c.key] ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                                            </select>
                                        ) : (
                                            <span className="la-dg-fwrap">
                                                <input className={`la-dg-filter${v ? " la-on" : ""}`} type="text" value={v}
                                                    onChange={(e) => setFilter(c.key, e.target.value)}
                                                    placeholder={isNumType(c.type) ? ">1000, 10-20" : c.type === "date" ? "2026-12" : "Search"}
                                                    title={isNumType(c.type) ? "Type a number, a range like 10-20, or >, <, >=, <=" : undefined}
                                                    aria-label={`Filter ${label}`} />
                                                {v ? <button type="button" className="la-dg-fx" onClick={() => setFilter(c.key, "")} aria-label={`Clear ${label} filter`}>×</button> : null}
                                            </span>
                                        )}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {list.length === 0 ? (
                            <tr><td className="la-empty" colSpan={span}>{q || activeFilters.length ? "No matching rows." : "No data available."}</td></tr>
                        ) : (
                            pg.items.map(({ r, i }) => (
                                <tr key={i} className={picked.has(i) ? "la-dg-on" : undefined}>
                                    {selectable ? (
                                        <td className="la-dg-sel"><input type="checkbox" checked={picked.has(i)} onChange={() => toggleRow(i)} aria-label={`Select row ${i + 1}`} /></td>
                                    ) : null}
                                    {visible.map((c) => (
                                        <td key={c.key} style={{ textAlign: alignOf(c) }}>{renderCell(c, r[c.key])}</td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                    {totals && list.length ? (
                        <tfoot>
                            <tr>
                                {selectable ? <td /> : null}
                                {visible.map((c, k) => (
                                    <td key={c.key} style={{ textAlign: alignOf(c) }}>
                                        {c.key in totals ? fmt(c, totals[c.key]) : k === 0 ? "Total" : ""}
                                    </td>
                                ))}
                            </tr>
                        </tfoot>
                    ) : null}
                </table>
            </div>
            {pg.pager}
        </div>
    );
}
