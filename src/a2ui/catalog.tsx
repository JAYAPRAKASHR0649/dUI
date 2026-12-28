import { useState } from "react";
import { createCatalog } from "@copilotkit/a2ui-renderer";
import { LUVELO_A2UI_CATALOG_ID, luveloA2uiDefinitions } from "./definitions";
import { Checklist, IconChip, IconTiles, StatCards, TrendCards, type StatItem, type TrendItem, type CheckItem, type Tile } from "./tiles";
import { BarChart, BreakdownBars, MultiSeriesChart, type MultiSeries, type MultiChartType, RadarChart, type RadarSeries, Heatmap, type BreakdownView, LineChart, RadialChart, type Point, type Slice } from "./charts";
import { DataGrid, type GridColumn, type GridRow } from "./grid";
import { DataList, DataTable, NumberedList, PlainList, RecordList } from "./lists";
import { Alert } from "./feedback";
import { Avatar } from "./avatar";
import { ProgressBars, SearchList } from "./progress-search";
import "./a2ui.css";

type Tag = { label: string; variant?: string };
type Row = { label: string; value: string };

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

function TagPill({ tag }: { tag?: Tag }) {
    if (!tag?.label) return null;
    return <span className={`la-tag la-tag-${tag.variant ?? "neutral"}`}>{tag.label}</span>;
}

function Rows({ rows }: { rows: Row[] }) {
    if (!rows.length) return null;
    return (
        <dl className="la-rows">
            {rows.map((r, i) => (
                <div key={i} className="la-kv">
                    <dt>{r.label}</dt>
                    <dd>{r.value}</dd>
                </div>
            ))}
        </dl>
    );
}

type AccordionItem = { heading: string; body?: string; rows?: Row[]; child?: string; tag?: Tag; defaultOpen?: boolean };

function AccordionView({ title, items, renderChild }: { title?: string; items: AccordionItem[]; renderChild: (id: string) => React.ReactNode }) {
    const [open, setOpen] = useState<Set<number>>(
        () => new Set(items.flatMap((it, i) => (it.defaultOpen ? [i] : [])))
    );
    const toggle = (i: number) =>
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(i)) next.delete(i); else next.add(i);
            return next;
        });
    return (
        <div className="la-card la-acc-card">
            {title ? <div className="la-title">{title}</div> : null}
            {items.map((it, i) => {
                const isOpen = open.has(i);
                return (
                    <div key={i} className={`la-acc${isOpen ? " la-acc-open" : ""}`}>
                        <button type="button" className="la-acc-head" aria-expanded={isOpen} onClick={() => toggle(i)}>
                            <span className="la-grow la-strong">{it.heading}</span>
                            <TagPill tag={it.tag} />
                            <svg className={`la-chev${isOpen ? " la-open" : ""}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <polyline points="6 9 12 15 18 9" />
                            </svg>
                        </button>
                        {isOpen ? (
                            <div className="la-acc-body">
                                {it.body ? <p>{it.body}</p> : null}
                                <Rows rows={arr<Row>(it.rows)} />
                                {it.child ? <div className="la-tab-child">{renderChild(it.child)}</div> : null}
                                {!it.body && !arr(it.rows).length && !it.child ? <p className="la-sub">No details.</p> : null}
                            </div>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}

type TabItem = { label: string; body?: string; rows?: Row[]; child?: string };

function TabsView({ title, tabs, renderChild }: { title?: string; tabs: TabItem[]; renderChild: (id: string) => React.ReactNode }) {
    const [active, setActive] = useState(0);
    const current = tabs[Math.min(active, tabs.length - 1)];
    const onKey = (e: React.KeyboardEvent, i: number) => {
        if (e.key === "ArrowRight") setActive((i + 1) % tabs.length);
        if (e.key === "ArrowLeft") setActive((i - 1 + tabs.length) % tabs.length);
    };
    if (!current) return null;
    return (
        <div className="la-card">
            {title ? <div className="la-title">{title}</div> : null}
            <div className="la-tabs" role="tablist">
                {tabs.map((t, i) => (
                    <button key={i} type="button" role="tab" aria-selected={i === active} tabIndex={i === active ? 0 : -1}
                        className={`la-tab${i === active ? " la-tab-on" : ""}`} onClick={() => setActive(i)} onKeyDown={(e) => onKey(e, i)}>
                        {t.label}
                    </button>
                ))}
            </div>
            <div className="la-tab-panel" role="tabpanel">
                {current.body ? <p>{current.body}</p> : null}
                <Rows rows={arr<Row>(current.rows)} />
                {current.child ? <div className="la-tab-child">{renderChild(current.child)}</div> : null}
                {!current.body && !arr(current.rows).length && !current.child ? <p className="la-sub">No content.</p> : null}
            </div>
        </div>
    );
}

const AFFIRMATIVE = /^(yes|y|true|positive|present|detected|active)$/i;
/** The reason under a key-value row: shown only when the value is affirmative (Yes/True). */
function pairNote(p: { value?: unknown; tag?: { label?: unknown }; note?: unknown; reason?: unknown; details?: unknown; notes?: unknown }): string {
    const value = String(p.tag?.label ?? p.value ?? "").trim();
    if (!AFFIRMATIVE.test(value)) return "";
    const note = [p.note, p.reason, p.details, p.notes].find((v) => typeof v === "string" && v.trim());
    return note ? String(note).trim() : "";
}

/** Luvelo A2UI catalog: Card, Accordion, ProgressCircle, Timeline, Pie/Donut/Bar/Line/Area charts, Heatmap, BreakdownBars, IconTiles, RadarChart, Checklist, StatCards, TrendCards, Tabs, Alert, DataGrid, KeyValue, ProgressBar, SearchList, DataTable, SearchTable, List, Data/Simple/Bullet/Numbered lists (+ Column for layout). */
export const luveloA2uiCatalog = createCatalog(
    luveloA2uiDefinitions,
    {
        Column: ({ props, children }) => (
            <div className="la-column">
                {arr<unknown>(props.children).map((c, i) => {
                    const id = typeof c === "string" ? c : (c as { id?: string })?.id;
                    return id ? <div key={id ?? i}>{children(id)}</div> : null;
                })}
            </div>
        ),
        Card: ({ props }) => (
            <div className="la-card">
                <div className="la-head">
                    {props.avatar ? <Avatar src={String(props.avatar)} name={String(props.title ?? "")} />
                        : <IconChip icon={props.icon} text={`${props.title ?? ""} ${props.subtitle ?? ""}`} size={38} />}
                    <div className="la-grow">
                        <div className="la-title">{props.title}</div>
                        {props.subtitle ? <div className="la-sub">{props.subtitle}</div> : null}
                    </div>
                    <TagPill tag={props.tag as Tag | undefined} />
                </div>
                {props.body ? <p className="la-body">{props.body}</p> : null}
                <Rows rows={arr<Row>(props.rows)} />
                {props.footer ? <div className="la-footer">{props.footer}</div> : null}
            </div>
        ),
        Accordion: ({ props, children }) => <AccordionView title={props.title} items={arr<AccordionItem>(props.items)} renderChild={(id) => children(id)} />,
        ProgressCircle: ({ props }) => {
            const max = num(props.max, 100) || 100;
            const pct = Math.max(0, Math.min(100, Math.round((num(props.value) / max) * 100)));
            const C = 226.2;
            return (
                <div className="la-card la-center">
                    {props.title ? <div className="la-title">{props.title}</div> : null}
                    <svg width="96" height="96" viewBox="0 0 88 88" role="img" aria-label={`${pct}%`}>
                        <circle cx="44" cy="44" r="36" fill="none" className="la-ring-bg" strokeWidth="9" />
                        <circle cx="44" cy="44" r="36" fill="none" className="la-ring" strokeWidth="9" strokeLinecap="round"
                            strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 44 44)" />
                        <text x="44" y="49" textAnchor="middle" className="la-ring-text">{pct}%</text>
                    </svg>
                    {props.caption ? <div className="la-sub">{props.caption}</div> : null}
                </div>
            );
        },
        Timeline: ({ props }) => (
            <div className="la-card">
                {props.title ? <div className="la-title">{props.title}</div> : null}
                <ol className="la-tl">
                    {arr<{ date: string; title: string; description?: string; tag?: Tag; icon?: string }>(props.items).map((it, i) => (
                        <li key={i} className="la-tl-li">
                            <IconChip icon={it.icon} text={`${it.title} ${it.description ?? ""}`} size={22} className="la-tl-ichip" />
                            <span className="la-tl-dot" />
                            <div className="la-tl-top">
                                <span className="la-tl-date">{it.date}</span>
                                <span className="la-strong">{it.title}</span>
                                <TagPill tag={it.tag} />
                            </div>
                            {it.description ? <div className="la-sub">{it.description}</div> : null}
                        </li>
                    ))}
                </ol>
            </div>
        ),
        PieChart: ({ props }) => <RadialChart title={props.title} unit={props.unit} data={arr<Slice>(props.data)} />,
        DonutChart: ({ props }) => (
            <RadialChart title={props.title} unit={props.unit} centerLabel={props.centerLabel} data={arr<Slice>(props.data)} donut />
        ),
        BarChart: ({ props }) => <BarChart title={props.title} unit={props.unit} data={arr<Slice>(props.data)} />,
        ColumnChart: ({ props }) => <BarChart title={props.title} unit={props.unit} data={arr<Slice>(props.data)} />,
        RadarChart: ({ props }) => (
            <RadarChart title={props.title} unit={props.unit} axes={arr<string>(props.axes)} series={arr<RadarSeries>(props.series)} max={props.max} />
        ),
        Checklist: ({ props }) => <Checklist title={props.title} items={arr<CheckItem>(props.items)} />,
        TrendCards: ({ props }) => <TrendCards title={props.title} items={arr<TrendItem>(props.items)} />,
        StatCards: ({ props }) => <StatCards title={props.title} items={arr<StatItem>(props.items)} />,
        IconTiles: ({ props }) => <IconTiles title={props.title} items={arr<Tile>(props.items)} />,
        BreakdownBars: ({ props }) => (
            <BreakdownBars title={props.title} prefix={props.prefix} unit={props.unit} views={arr<BreakdownView>(props.views)} />
        ),
        Heatmap: ({ props }) => (
            <Heatmap title={props.title} unit={props.unit} rows={arr<string>(props.rows)}
                columns={arr<string>(props.columns)} values={arr<number[]>(props.values)} />
        ),
        MultiSeriesChart: ({ props }) => (
            <MultiSeriesChart title={props.title} unit={props.unit} type={props.type as MultiChartType | undefined}
                categories={arr<string>(props.categories)} series={arr<MultiSeries>(props.series)} />
        ),
        LineChart: ({ props }) => <LineChart title={props.title} unit={props.unit} data={arr<Point>(props.data)} />,
        AreaChart: ({ props }) => <LineChart title={props.title} unit={props.unit} data={arr<Point>(props.data)} area />,
        DataTable: ({ props }) => (
            <DataTable title={props.title} columns={arr<string>(props.columns)}
                rows={arr<{ cells: string[]; tag?: Tag }>(props.rows).map((r) => ({ ...r, cells: arr<string>(r?.cells).map(String) }))}
                showIndex={props.showIndex} />
        ),
        DataGrid: ({ props }) => (
            <DataGrid title={props.title} placeholder={props.placeholder} columns={arr<GridColumn>(props.columns)}
                rows={arr<GridRow>(props.rows)} selectable={props.selectable} showTotals={props.showTotals} />
        ),
        SearchTable: ({ props }) => (
            <DataTable title={props.title} columns={arr<string>(props.columns)}
                rows={arr<{ cells: string[]; tag?: Tag }>(props.rows).map((r) => ({ ...r, cells: arr<string>(r?.cells).map(String) }))}
                showIndex={props.showIndex} searchable placeholder={props.placeholder} />
        ),
        List: ({ props }) => <RecordList title={props.title} items={arr(props.items)} />,
        DataList: ({ props }) => <DataList title={props.title} items={arr(props.items)} />,
        SimpleList: ({ props }) => <PlainList title={props.title} items={arr<string>(props.items).map(String)} marker="dot" />,
        BulletList: ({ props }) => <PlainList title={props.title} items={arr<string>(props.items).map(String)} marker="square" />,
        NumberedList: ({ props }) => <NumberedList title={props.title} items={arr(props.items)} />,
        Tabs: ({ props, children }) => (
            <TabsView title={props.title} tabs={arr<TabItem>(props.tabs)} renderChild={(id) => children(id)} />
        ),
        Alert: ({ props }) => (
            <Alert severity={String(props.severity ?? "info")} title={props.title} message={String(props.message ?? "")} dismissible={props.dismissible} />
        ),
        KeyValue: ({ props }) => (
            <div className="la-card">
                {props.title ? <div className="la-title">{props.title}</div> : null}
                <dl className="la-kvl">
                    {arr<{ label: string; value?: string; tag?: Tag; icon?: string; note?: string }>(props.pairs).map((p, i) => {
                        const note = pairNote(p);
                        return (
                            <div key={i} className="la-kvl-row">
                                <dt><IconChip icon={p.icon} text={p.label} size={22} className="la-kv-ichip" />{p.label}</dt>
                                <span className="la-kvl-sep" aria-hidden="true">:</span>
                                <dd>{p.tag?.label ? <TagPill tag={p.tag} /> : (p.value ?? "")}</dd>
                                {note ? <div className="la-kvl-note">{note}</div> : null}
                            </div>
                        );
                    })}
                </dl>
                {typeof props.summary === "string" && props.summary.trim() ? <div className="la-kvl-summary">{props.summary.trim()}</div> : null}
            </div>
        ),
        ProgressBar: ({ props }) => <ProgressBars title={props.title} items={arr(props.items)} />,
        SearchList: ({ props }) => <SearchList title={props.title} placeholder={props.placeholder} items={arr(props.items)} />,
    },
    { catalogId: LUVELO_A2UI_CATALOG_ID, includeBasicCatalog: false }
);
