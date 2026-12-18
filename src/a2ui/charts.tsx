import { useId, useMemo, useState } from "react";

export type Slice = { label: string; value: number; color?: string };
export type Point = { label: string; value: number };

/** Crimson-shade palette (primary #BE1230 first), alternating dark/light so neighbours stay distinct. */
const PALETTE = ["#BE1230", "#E0475F", "#F28B9B", "#8E0E24", "#FBC4CD", "#D96A7D", "#5E0918", "#F5A3B1"];

const clean = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const fmt = (v: number, unit?: string) => `${Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1)}${unit ? ` ${unit}` : ""}`;

function Frame({ title, children }: { title?: string; children: React.ReactNode }) {
    return (
        <div className="la-card">
            {title ? <div className="la-title">{title}</div> : null}
            {children}
        </div>
    );
}

function Legend({ items, total, unit }: { items: Array<Slice & { color: string }>; total: number; unit?: string }) {
    return (
        <ul className="la-legend">
            {items.map((s, i) => (
                <li key={i}>
                    <span className="la-swatch" style={{ background: s.color }} />
                    <span className="la-grow">{s.label}</span>
                    <span className="la-strong">{fmt(s.value, unit)}</span>
                    <span className="la-sub">{total ? Math.round((s.value / total) * 100) : 0}%</span>
                </li>
            ))}
        </ul>
    );
}

/** Pie (inner=0) or donut (inner>0) chart built from SVG arc paths. */
export function RadialChart({ title, unit, data, donut, centerLabel }: {
    title?: string; unit?: string; data: Slice[]; donut?: boolean; centerLabel?: string;
}) {
    const [hover, setHover] = useState<number | null>(null);
    const items = data.map((d, i) => ({ ...d, value: clean(d.value), color: d.color || PALETTE[i % PALETTE.length] }));
    const total = items.reduce((a, b) => a + b.value, 0);
    const R = 50, r = donut ? 31 : 0, c = 56;
    let angle = -Math.PI / 2;
    const arcs = items.map((s) => {
        const sweep = total ? (s.value / total) * Math.PI * 2 : 0;
        const a0 = angle, a1 = angle + sweep;
        angle = a1;
        const large = sweep > Math.PI ? 1 : 0;
        const p = (rad: number, a: number) => `${c + rad * Math.cos(a)},${c + rad * Math.sin(a)}`;
        if (sweep >= Math.PI * 2 - 1e-6) {
            // full circle: two half arcs
            return donut
                ? `M${p(R, a0)} A${R},${R} 0 1 1 ${p(R, a0 + Math.PI)} A${R},${R} 0 1 1 ${p(R, a0)} M${p(r, a0)} A${r},${r} 0 1 0 ${p(r, a0 + Math.PI)} A${r},${r} 0 1 0 ${p(r, a0)} Z`
                : `M${p(R, a0)} A${R},${R} 0 1 1 ${p(R, a0 + Math.PI)} A${R},${R} 0 1 1 ${p(R, a0)} Z`;
        }
        return donut
            ? `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${large} 0 ${p(r, a0)} Z`
            : `M${c},${c} L${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} Z`;
    });
    const h = hover !== null ? items[hover] : null;
    return (
        <Frame title={title}>
            <div className="la-radial">
                <svg width="132" height="132" viewBox="0 0 112 112" role="img" aria-label={title || (donut ? "Donut chart" : "Pie chart")}>
                    {total === 0 ? <circle cx={c} cy={c} r={R} fill="#F1F5F9" /> : null}
                    {arcs.map((d, i) =>
                        items[i].value > 0 ? (
                            <path key={i} d={d} fill={items[i].color} fillRule="evenodd" stroke="#fff" strokeWidth="1.5"
                                className={hover !== null && hover !== i ? "la-dim" : ""}
                                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                                <title>{`${items[i].label}: ${fmt(items[i].value, unit)}`}</title>
                            </path>
                        ) : null
                    )}
                    {donut ? (
                        <>
                            <text x={c} y={c + 2} textAnchor="middle" className="la-donut-value">
                                {h ? fmt(h.value) : centerLabel || fmt(total)}
                            </text>
                            <text x={c} y={c + 15} textAnchor="middle" className="la-donut-label">
                                {h ? h.label : centerLabel ? "" : "Total"}
                            </text>
                        </>
                    ) : null}
                </svg>
                <Legend items={items} total={total} unit={unit} />
            </div>
        </Frame>
    );
}

export function BarChart({ title, unit, data }: { title?: string; unit?: string; data: Slice[] }) {
    const items = data.map((d, i) => ({ ...d, value: clean(d.value), color: d.color, i }));
    const max = Math.max(...items.map((d) => d.value), 0) || 1;
    return (
        <Frame title={title}>
            <div className="la-bars" role="img" aria-label={title || "Bar chart"}>
                {items.map((d) => (
                    <div key={d.i} className="la-bar-col" title={`${d.label}: ${fmt(d.value, unit)}`}>
                        <span className="la-bar-val">{fmt(d.value)}</span>
                        <div className="la-bar-track">
                            <div className="la-bar" style={{ height: `${(d.value / max) * 100}%`, ...(d.color ? { background: d.color } : {}) }} />
                        </div>
                        <span className="la-bar-label">{d.label}</span>
                    </div>
                ))}
            </div>
            {unit ? <div className="la-sub la-unit">Values in {unit}</div> : null}
        </Frame>
    );
}

const SEG_COLORS = ["#2F80FF", "#FF6EB4", "#FFC400", "#FF7A00", "#22C55E", "#8B5CF6", "#14B8A6", "#EF4444"];
export type BreakdownView = { label?: string; rows?: { label?: string; segments?: Slice[] }[] };

/** Totals with a segmented bar each; segments show a tooltip on hover or keyboard focus. */
export function BreakdownBars({ title, prefix, unit, views }: { title?: string; prefix?: string; unit?: string; views: BreakdownView[] }) {
    const [vi, setVi] = useState(0);
    const view = views[Math.min(vi, views.length - 1)] ?? { rows: [] };
    const money = (v: number) => `${prefix ?? ""}${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ""}`;
    return (
        <div className="la-card la-brk">
            <div className="la-brk-head">
                {title ? <div className="la-brk-title">{title}</div> : <span />}
                {views.length > 1 ? (
                    <select className="la-brk-select" value={vi} onChange={(e) => setVi(Number(e.target.value))} aria-label="Change view">
                        {views.map((v, i) => <option key={i} value={i}>{v.label || `View ${i + 1}`}</option>)}
                    </select>
                ) : null}
            </div>
            {(view.rows ?? []).map((row, r) => {
                const segs = (row.segments ?? []).map((s, i) => ({ ...s, value: clean(s.value), color: s.color || SEG_COLORS[i % SEG_COLORS.length] }));
                const total = segs.reduce((a, s) => a + s.value, 0);
                return (
                    <div key={r} className="la-brk-row">
                        <div className="la-brk-total">
                            <div className="la-brk-amt">{money(total)}</div>
                            {row.label ? <div className="la-brk-cap">{row.label}</div> : null}
                        </div>
                        <div className="la-brk-bar">
                            {segs.filter((s) => s.value > 0).map((s, i) => (
                                <span key={i} className="la-brk-seg" tabIndex={0} style={{ flexGrow: s.value, background: s.color, ["--i" as string]: i + r * 2 }}
                                    aria-label={`${s.label}: ${money(s.value)}`}>
                                    <span className="la-brk-tip" role="tooltip">
                                        <i style={{ background: s.color }} />{s.label}<b>{money(s.value)}</b>
                                        <em>{total ? Math.round((s.value / total) * 100) : 0}%</em>
                                    </span>
                                </span>
                            ))}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

const RADAR_COLORS = ["#7C6CF2", "#22B8CF", "#F59E0B", "#EF4466", "#22C55E"];
export type RadarSeries = { name?: string; values?: number[]; color?: string };

/** Radar (spider) chart: one polygon per series over shared axes; hover a point for "Series - Axis : value". */
export function RadarChart({ title, unit, axes, series, max }: { title?: string; unit?: string; axes: string[]; series: RadarSeries[]; max?: number }) {
    const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
    const n = Math.max(axes.length, 3);
    const W = 360, H = 300, cx = W / 2, cy = H / 2, R = 105;
    const vals = series.map((s) => axes.map((_, i) => clean(s.values?.[i])));
    const dataMax = Math.max(...vals.flat(), 0);
    const step = niceStep((typeof max === "number" && max > 0 ? max : dataMax) / 4);
    const top = Math.max(step * 4, typeof max === "number" && max > 0 ? max : 0) || 1;
    const pt = (i: number, v: number) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        return [cx + Math.cos(a) * R * (v / top), cy + Math.sin(a) * R * (v / top)] as const;
    };
    const ring = (v: number) => axes.map((_, i) => pt(i, v).join(",")).join(" ");
    const levels = [1, 2, 3, 4].map((k) => (top / 4) * k);
    return (
        <Frame title={title}>
            <div className="la-chart la-radar">
                <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title || "Radar chart"} onMouseLeave={() => setTip(null)}>
                    {levels.map((v) => <polygon key={v} points={ring(v)} className="la-radar-grid" />)}
                    {axes.map((_, i) => { const [x, y] = pt(i, top); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} className="la-radar-grid" />; })}
                    {[0, ...levels].map((v) => <text key={v} x={cx} y={cy - (R * v) / top + 3} className="la-radar-tick">{fmt(+v.toFixed(2))}</text>)}
                    {axes.map((a, i) => {
                        const [x, y] = pt(i, top * 1.16);
                        const anchor = Math.abs(x - cx) < 4 ? "middle" : x > cx ? "start" : "end";
                        return <text key={a + i} x={x} y={y + 4} textAnchor={anchor} className="la-radar-axis">{a}</text>;
                    })}
                    {series.map((s, si) => {
                        const color = s.color || RADAR_COLORS[si % RADAR_COLORS.length];
                        const pts = vals[si].map((v, i) => pt(i, v));
                        return (
                            <g key={si}>
                                <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={color} fillOpacity={0.3} stroke={color} strokeWidth={2} strokeLinejoin="round" className="la-radar-shape" style={{ transformOrigin: `${cx}px ${cy}px`, ["--i" as string]: si }} />
                                {pts.map(([x, y], i) => (
                                    <circle key={i} cx={x} cy={y} r={9} className="la-radar-hit" tabIndex={0}
                                        aria-label={`${s.name ?? `Series ${si + 1}`} - ${axes[i]} : ${fmt(vals[si][i], unit)}`}
                                        onMouseEnter={() => setTip({ x, y, text: `${s.name ?? `Series ${si + 1}`} - ${axes[i]} : ${fmt(vals[si][i], unit)}` })}
                                        onFocus={() => setTip({ x, y, text: `${s.name ?? `Series ${si + 1}`} - ${axes[i]} : ${fmt(vals[si][i], unit)}` })}
                                        onBlur={() => setTip(null)}
                                        style={{ ["--c" as string]: color }} />
                                ))}
                            </g>
                        );
                    })}
                </svg>
                {tip ? <div className="la-radar-tip" style={{ left: `${(tip.x / W) * 100}%`, top: `${(tip.y / H) * 100}%` }}>{tip.text}</div> : null}
                {series.length > 1 ? (
                    <div className="la-radar-legend">
                        {series.map((s, si) => <span key={si}><i style={{ background: s.color || RADAR_COLORS[si % RADAR_COLORS.length] }} />{s.name ?? `Series ${si + 1}`}</span>)}
                    </div>
                ) : null}
            </div>
        </Frame>
    );
}

function niceStep(raw: number) {
    if (!(raw > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(raw));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** Heatmap: a grid of cells whose purple shade follows the value (low = light, high = dark). */
export function Heatmap({ title, unit, rows, columns, values }: {
    title?: string; unit?: string; rows: string[]; columns: string[]; values: number[][];
}) {
    const cell = (r: number, c: number) => clean(Array.isArray(values[r]) ? values[r][c] : 0);
    const all = rows.flatMap((_, r) => columns.map((_, c) => cell(r, c)));
    const max = Math.max(...all, 0), min = Math.min(...all, max);
    const span = max - min || 1;
    const shade = (v: number) => `color-mix(in srgb, #6D28D9 ${Math.round(12 + ((v - min) / span) * 88)}%, #F3F0FF)`;
    return (
        <Frame title={title}>
            <div className="la-heat" role="img" aria-label={title || "Heatmap"}
                style={{ gridTemplateColumns: `auto repeat(${columns.length}, minmax(14px, 1fr))` }}>
                {rows.map((row, r) => [
                    <span key={`l${r}`} className="la-heat-row">{row}</span>,
                    ...columns.map((col, c) => (
                        <span key={`${r}-${c}`} className="la-heat-cell" style={{ background: shade(cell(r, c)), ["--i" as string]: r + c }}
                            title={`${row}, ${col}: ${fmt(cell(r, c), unit)}`} />
                    )),
                ])}
                <span />
                {columns.map((col, c) => <span key={`c${c}`} className="la-heat-col">{col}</span>)}
            </div>
            <div className="la-heat-legend">
                <span>{fmt(min)}</span><span className="la-heat-scale" /><span>{fmt(max)}</span>
            </div>
            {unit ? <div className="la-sub la-unit">Values in {unit}</div> : null}
        </Frame>
    );
}

/** Line graph; with `area` the region under the line is filled. */
export function LineChart({ title, unit, data, area }: { title?: string; unit?: string; data: Point[]; area?: boolean }) {
    const [hover, setHover] = useState<number | null>(null);
    const gid = `la-g${useId().replace(/:/g, "")}`;
    const W = 320, H = 150, L = 34, R = 310, T = 14, B = 118;
    const { geo, min, max } = useMemo(() => {
        const vals = data.map((p) => (typeof p.value === "number" && Number.isFinite(p.value) ? p.value : 0));
        // Fit the axis to the data (with padding) so trends stay visible;
        // keep 0 as the floor only when the data already sits near it.
        const dMax = Math.max(...vals), dMin = Math.min(...vals);
        const pad = (dMax - dMin) * 0.15 || Math.abs(dMax) * 0.1 || 1;
        const hi = dMax + pad;
        const lo = dMin >= 0 && dMin - pad <= 0 ? 0 : dMin - pad;
        const span = hi - lo || 1;
        const step = data.length > 1 ? (R - L) / (data.length - 1) : 0;
        return {
            geo: data.map((p, i) => ({ x: data.length > 1 ? L + i * step : (L + R) / 2, y: B - ((vals[i] - lo) / span) * (B - T), p, v: vals[i] })),
            min: lo, max: hi,
        };
    }, [data]);
    const line = geo.map((g) => `${g.x},${g.y}`).join(" ");
    const fill = geo.length > 1 ? `M${geo[0].x},${B} L${geo.map((g) => `${g.x},${g.y}`).join(" L")} L${geo[geo.length - 1].x},${B} Z` : "";
    const every = Math.max(1, Math.ceil(data.length / 7));
    const tip = hover ?? (geo.length ? geo.length - 1 : null);
    return (
        <Frame title={title}>
            <div className="la-chart">
                <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title || (area ? "Area chart" : "Line chart")}>
                    {area ? (
                        <defs>
                            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0" stopColor="#BE1230" stopOpacity="0.28" />
                                <stop offset="1" stopColor="#BE1230" stopOpacity="0.02" />
                            </linearGradient>
                        </defs>
                    ) : null}
                    {[0, 0.5, 1].map((f) => {
                        const y = B - f * (B - T);
                        return (
                            <g key={f}>
                                <line x1={L} x2={R} y1={y} y2={y} className="la-grid" />
                                <text x={L - 6} y={y + 3} textAnchor="end" className="la-axis">{fmt(+(min + f * (max - min)).toFixed(1))}</text>
                            </g>
                        );
                    })}
                    {area && fill ? <path d={fill} fill={`url(#${gid})`} /> : null}
                    <polyline points={line} fill="none" className="la-line" />
                    {geo.map((g, i) => (
                        <circle key={i} cx={g.x} cy={g.y} r={tip === i ? 5 : area ? 0 : 3.5} className="la-dot" />
                    ))}
                    {geo.map((g, i) => (
                        <rect key={`h${i}`} x={g.x - 12} y={T - 8} width={24} height={B - T + 16} fill="transparent"
                            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
                    ))}
                    {geo.map((g, i) =>
                        i % every === 0 ? <text key={`t${i}`} x={g.x} y={H - 10} textAnchor="middle" className="la-axis">{g.p.label}</text> : null
                    )}
                </svg>
                {tip !== null && geo[tip] ? (
                    <div className="la-tip" style={{ left: `${(geo[tip].x / W) * 100}%`, top: `${(geo[tip].y / H) * 100}%` }}>
                        {geo[tip].p.label}: <b>{fmt(geo[tip].v, unit)}</b>
                    </div>
                ) : null}
            </div>
        </Frame>
    );
}
