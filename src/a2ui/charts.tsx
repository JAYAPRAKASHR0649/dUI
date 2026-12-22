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

/** Total / average / peak chips shown above bar, line and area charts. */
function ChartStats({ values, labels, unit, trend }: { values: number[]; labels: string[]; unit?: string; trend?: boolean }) {
    if (!values.length) return null;
    const total = values.reduce((s, v) => s + v, 0);
    const avg = total / values.length;
    const peakI = values.indexOf(Math.max(...values));
    const first = values[0], last = values[values.length - 1];
    const change = trend && values.length > 1 && first !== 0 ? ((last - first) / Math.abs(first)) * 100 : null;
    const short = (v: number) => fmt(Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1), unit);
    return (
        <div className="la-cstats">
            <div className="la-cstat"><span>{trend ? "Latest" : "Total"}</span><b>{short(trend ? last : total)}</b></div>
            <div className="la-cstat"><span>Average</span><b>{short(avg)}</b></div>
            <div className="la-cstat"><span>Peak · {labels[peakI]}</span><b>{short(values[peakI])}</b></div>
            {change !== null ? (
                <div className={`la-cstat la-cstat-chg ${change >= 0 ? "la-up" : "la-down"}`}>
                    <span>Change</span><b>{change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)}%</b>
                </div>
            ) : null}
        </div>
    );
}

const compact = (v: number) =>
    Math.abs(v) >= 1e9 ? `${+(v / 1e9).toFixed(1)}B` : Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(1)}M`
        : Math.abs(v) >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : `${+v.toFixed(1)}`;

export function BarChart({ title, unit, data }: { title?: string; unit?: string; data: Slice[] }) {
    const [hover, setHover] = useState<number | null>(null);
    const items = data.map((d, i) => ({ ...d, value: clean(d.value), color: d.color, i }));
    const values = items.map((d) => d.value);
    const total = values.reduce((s, v) => s + v, 0);
    const step = niceStep((Math.max(...values, 0) || 1) / 4);
    const top = Math.ceil((Math.max(...values, 0) || 1) / step) * step;
    const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, k) => k * step);
    const avg = values.length ? total / values.length : 0;
    const peak = Math.max(...values, 0);
    return (
        <Frame title={title}>
            <ChartStats values={values} labels={items.map((d) => d.label)} unit={unit} />
            <div className="la-bx" role="img" aria-label={title || "Bar chart"}>
                <div className="la-bx-axis">
                    {[...ticks].reverse().map((t) => <span key={t}>{compact(t)}</span>)}
                </div>
                <div className="la-bx-plot">
                    {ticks.map((t) => <i key={t} className="la-bx-grid" style={{ bottom: `${(t / top) * 100}%` }} />)}
                    {avg > 0 ? (
                        <div className="la-bx-avg" style={{ bottom: `${(avg / top) * 100}%` }}><em>Avg {compact(avg)}</em></div>
                    ) : null}
                    <div className="la-bx-cols">
                        {items.map((d) => {
                            const isPeak = d.value === peak && peak > 0;
                            return (
                                <div key={d.i} className={`la-bx-col${hover === d.i ? " la-on" : ""}${hover !== null && hover !== d.i ? " la-dim" : ""}`}
                                    tabIndex={0} onMouseEnter={() => setHover(d.i)} onMouseLeave={() => setHover(null)}
                                    onFocus={() => setHover(d.i)} onBlur={() => setHover(null)}
                                    aria-label={`${d.label}: ${fmt(d.value, unit)}`}>
                                    <div className="la-bx-bar" style={{ height: `${(d.value / top) * 100}%`, ["--i" as string]: d.i, ...(d.color ? { background: d.color } : {}) }}>
                                        <span className="la-bx-val">{compact(d.value)}</span>
                                        {isPeak ? <span className="la-bx-peak">Peak</span> : null}
                                        {hover === d.i ? (
                                            <span className="la-bx-tip">
                                                <b>{d.label}</b>{fmt(d.value, unit)}
                                                <em>{total ? ((d.value / total) * 100).toFixed(1) : 0}% of total</em>
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
                <div />
                <div className="la-bx-labels">
                    {items.map((d) => <span key={d.i} className={hover === d.i ? "la-on" : undefined}>{d.label}</span>)}
                </div>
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

/** Heatmap: a grid of cells whose red shade follows the value (low = light, high = dark). */
export function Heatmap({ title, unit, rows, columns, values }: {
    title?: string; unit?: string; rows: string[]; columns: string[]; values: number[][];
}) {
    const cell = (r: number, c: number) => clean(Array.isArray(values[r]) ? values[r][c] : 0);
    const all = rows.flatMap((_, r) => columns.map((_, c) => cell(r, c)));
    const max = Math.max(...all, 0), min = Math.min(...all, max);
    const span = max - min || 1;
    const shade = (v: number) => `color-mix(in srgb, #BE1230 ${Math.round(10 + ((v - min) / span) * 90)}%, #FFF5F7)`;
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
/** Smooth path through points (Catmull-Rom converted to cubic Béziers). */
function smooth(pts: Array<{ x: number; y: number }>) {
    if (pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
    let d = `M${pts[0].x},${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
        const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
        const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
        d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`;
    }
    return d;
}

export function LineChart({ title, unit, data, area }: { title?: string; unit?: string; data: Point[]; area?: boolean }) {
    const [hover, setHover] = useState<number | null>(null);
    const gid = `la-g${useId().replace(/:/g, "")}`;
    const W = 480, H = 230, L = 44, R = 466, T = 18, B = 196;
    const { geo, min, max, vals } = useMemo(() => {
        const vals = data.map((p) => (typeof p.value === "number" && Number.isFinite(p.value) ? p.value : 0));
        const dMax = Math.max(...vals), dMin = Math.min(...vals);
        const pad = (dMax - dMin) * 0.15 || Math.abs(dMax) * 0.1 || 1;
        const hi = dMax + pad;
        const lo = dMin >= 0 && dMin - pad <= 0 ? 0 : dMin - pad;
        const span = hi - lo || 1;
        const step = data.length > 1 ? (R - L) / (data.length - 1) : 0;
        return {
            geo: data.map((p, i) => ({ x: data.length > 1 ? L + i * step : (L + R) / 2, y: B - ((vals[i] - lo) / span) * (B - T), p, v: vals[i] })),
            min: lo, max: hi, vals,
        };
    }, [data]);
    const path = smooth(geo);
    const fill = geo.length > 1 ? `${path} L${geo[geo.length - 1].x},${B} L${geo[0].x},${B} Z` : "";
    const every = Math.max(1, Math.ceil(data.length / 7));
    const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
    const avgY = B - ((avg - min) / (max - min || 1)) * (B - T);
    const peakI = vals.indexOf(Math.max(...vals));
    const tip = hover ?? (geo.length ? geo.length - 1 : null);
    return (
        <Frame title={title}>
            <ChartStats values={vals} labels={data.map((p) => p.label)} unit={unit} trend />
            <div className="la-chart la-lx">
                <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title || (area ? "Area chart" : "Line chart")}
                    onMouseLeave={() => setHover(null)}>
                    <defs>
                        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor="#BE1230" stopOpacity={area ? 0.32 : 0.12} />
                            <stop offset="1" stopColor="#BE1230" stopOpacity="0" />
                        </linearGradient>
                    </defs>
                    {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                        const y = B - f * (B - T);
                        return (
                            <g key={f}>
                                <line x1={L} x2={R} y1={y} y2={y} className="la-grid" />
                                <text x={L - 6} y={y + 3} textAnchor="end" className="la-axis">{compact(min + f * (max - min))}</text>
                            </g>
                        );
                    })}
                    {fill ? <path d={fill} fill={`url(#${gid})`} className="la-lx-fill" /> : null}
                    {geo.length > 1 ? (
                        <g className="la-lx-avg">
                            <line x1={L} x2={R} y1={avgY} y2={avgY} />
                            <text x={R} y={avgY - 4} textAnchor="end">Avg {compact(avg)}</text>
                        </g>
                    ) : null}
                    {tip !== null && geo[tip] ? <line className="la-lx-cross" x1={geo[tip].x} x2={geo[tip].x} y1={T} y2={B} /> : null}
                    <path d={path} fill="none" className="la-line la-lx-line" pathLength={1} />
                    {geo.map((g, i) => (
                        <circle key={i} cx={g.x} cy={g.y} r={tip === i ? 5.5 : i === peakI ? 4.5 : area ? 0 : 3.2}
                            className={`la-dot${i === peakI ? " la-lx-peak" : ""}`} style={{ ["--i" as string]: i }} />
                    ))}
                    {geo.map((g, i) => {
                        const w = geo.length > 1 ? (R - L) / (geo.length - 1) : R - L;
                        return <rect key={`h${i}`} x={g.x - w / 2} y={T - 8} width={w} height={B - T + 16} fill="transparent" onMouseEnter={() => setHover(i)} />;
                    })}
                    {geo.map((g, i) =>
                        i % every === 0 ? <text key={`t${i}`} x={g.x} y={H - 14} textAnchor="middle" className="la-axis">{g.p.label}</text> : null
                    )}
                </svg>
                {tip !== null && geo[tip] ? (
                    <div className="la-tip la-lx-tip" style={{ left: `${Math.min(82, Math.max(18, (geo[tip].x / W) * 100))}%`, top: `${(geo[tip].y / H) * 100}%` }}>
                        <span>{geo[tip].p.label}</span><b>{fmt(geo[tip].v, unit)}</b>
                        {tip > 0 && vals[tip - 1] ? (
                            <em className={geo[tip].v >= vals[tip - 1] ? "la-up" : "la-down"}>
                                {geo[tip].v >= vals[tip - 1] ? "▲" : "▼"} {Math.abs(((geo[tip].v - vals[tip - 1]) / Math.abs(vals[tip - 1])) * 100).toFixed(1)}%
                            </em>
                        ) : null}
                    </div>
                ) : null}
            </div>
            {unit ? <div className="la-sub la-unit">Values in {unit}</div> : null}
        </Frame>
    );
}

export type MultiSeries = { name?: string; values?: unknown[]; color?: string; type?: string };
export type MultiChartType = "bar" | "stacked" | "line" | "area" | "combo";

/** Brand-red series palette: strong crimson first, then contrasting shades and a neutral slate. */
const MULTI_COLORS = ["#BE1230", "#F28B9B", "#5E0918", "#E0475F", "#64748B", "#FBC4CD", "#8E0E24", "#94A3B8"];

const toNum = (v: unknown) => {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^0-9.+-eE]/g, "")) : NaN;
    return Number.isFinite(n) ? n : 0;
};

/**
 * Multi-series chart over shared categories: grouped bars, stacked bars, lines, areas,
 * or a combo (each series picks "bar" or "line"). Click a legend item to hide/show a series;
 * hover a category to see every series' value.
 */
export function MultiSeriesChart({ title, unit, type = "bar", categories, series }: {
    title?: string; unit?: string; type?: MultiChartType; categories: string[]; series: MultiSeries[];
}) {
    const [hidden, setHidden] = useState<Set<number>>(() => new Set());
    const [hover, setHover] = useState<number | null>(null);
    const gid = `la-m${useId().replace(/:/g, "")}`;
    const W = 520, H = 250, L = 48, R = 506, T = 16, B = 206;
    const cats = categories.length ? categories : (series[0]?.values ?? []).map((_, i) => `${i + 1}`);
    const all = series.slice(0, 8).map((s, i) => ({
        name: s.name || `Series ${i + 1}`,
        color: s.color || MULTI_COLORS[i % MULTI_COLORS.length],
        kind: type === "combo" ? (s.type === "line" ? "line" : "bar") : type === "line" || type === "area" ? "line" : "bar",
        values: cats.map((_, ci) => toNum(s.values?.[ci])),
        i,
    }));
    const shown = all.filter((s) => !hidden.has(s.i));
    const bars = shown.filter((s) => s.kind === "bar");
    const lines = shown.filter((s) => s.kind === "line");
    const stacked = type === "stacked";
    const peaks = cats.map((_, ci) => stacked
        ? bars.reduce((sum, s) => sum + Math.max(0, s.values[ci]), 0)
        : Math.max(0, ...shown.map((s) => s.values[ci])));
    const lows = cats.map((_, ci) => Math.min(0, ...shown.map((s) => s.values[ci])));
    const step = niceStep((Math.max(...peaks, 0) - Math.min(...lows, 0) || 1) / 4);
    const top = Math.ceil((Math.max(...peaks, 0) || step) / step) * step;
    const bottom = Math.floor(Math.min(...lows, 0) / step) * step;
    const span = top - bottom || 1;
    const y = (v: number) => B - ((v - bottom) / span) * (B - T);
    const band = (R - L) / Math.max(cats.length, 1);
    const cx = (ci: number) => L + band * ci + band / 2;
    const groupW = band * 0.72;
    const barW = stacked || !bars.length ? groupW : groupW / bars.length;
    const ticks = Array.from({ length: Math.round(span / step) + 1 }, (_, k) => bottom + k * step);
    const every = Math.max(1, Math.ceil(cats.length / 8));
    const toggle = (i: number) => setHidden((prev) => {
        const next = new Set(prev);
        if (next.has(i)) next.delete(i); else if (all.length - next.size > 1) next.add(i);
        return next;
    });
    return (
        <Frame title={title}>
            <div className="la-chart la-ms">
                <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title || "Multi-series chart"} onMouseLeave={() => setHover(null)}>
                    <defs>
                        {lines.map((s) => (
                            <linearGradient key={s.i} id={`${gid}-${s.i}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0" stopColor={s.color} stopOpacity={type === "area" ? 0.3 : 0} />
                                <stop offset="1" stopColor={s.color} stopOpacity="0" />
                            </linearGradient>
                        ))}
                    </defs>
                    {ticks.map((t) => (
                        <g key={t}>
                            <line x1={L} x2={R} y1={y(t)} y2={y(t)} className={t === 0 ? "la-ms-zero" : "la-grid"} />
                            <text x={L - 6} y={y(t) + 3} textAnchor="end" className="la-axis">{compact(t)}</text>
                        </g>
                    ))}
                    {hover !== null ? <rect x={L + band * hover} y={T} width={band} height={B - T} className="la-ms-hover" /> : null}
                    {cats.map((_, ci) => {
                        let base = 0;
                        return bars.map((s, bi) => {
                            const v = s.values[ci];
                            const x = stacked ? cx(ci) - groupW / 2 : cx(ci) - groupW / 2 + bi * barW;
                            const y0 = stacked ? y(base + Math.max(0, v)) : y(Math.max(0, v));
                            const h = stacked ? y(base) - y(base + Math.max(0, v)) : Math.abs(y(v) - y(0));
                            if (stacked) base += Math.max(0, v);
                            return <rect key={`${ci}-${s.i}`} x={x + 1} y={stacked ? y0 : v >= 0 ? y(v) : y(0)} width={Math.max(barW - 2, 1)} height={Math.max(h, 0)}
                                rx={stacked ? 0 : 3} fill={s.color} className={`la-ms-bar${hover !== null && hover !== ci ? " la-dim" : ""}`} style={{ ["--i" as string]: ci }} />;
                        });
                    })}
                    {lines.map((s) => {
                        const geo = s.values.map((v, ci) => ({ x: cx(ci), y: y(v) }));
                        const path = smooth(geo);
                        return (
                            <g key={s.i}>
                                {type === "area" && geo.length > 1 ? <path d={`${path} L${geo[geo.length - 1].x},${y(Math.max(bottom, 0))} L${geo[0].x},${y(Math.max(bottom, 0))} Z`} fill={`url(#${gid}-${s.i})`} /> : null}
                                <path d={path} fill="none" stroke={s.color} strokeWidth={2.4} strokeLinecap="round" className="la-ms-line" pathLength={1} />
                                {geo.map((g, ci) => <circle key={ci} cx={g.x} cy={g.y} r={hover === ci ? 5 : 3} fill="#fff" stroke={s.color} strokeWidth={2} />)}
                            </g>
                        );
                    })}
                    {cats.map((_, ci) => <rect key={`h${ci}`} x={L + band * ci} y={T} width={band} height={B - T + 20} fill="transparent"
                        onMouseEnter={() => setHover(ci)} onFocus={() => setHover(ci)} tabIndex={0} aria-label={`${cats[ci]}: ${shown.map((s) => `${s.name} ${fmt(s.values[ci], unit)}`).join(", ")}`} />)}
                    {cats.map((c, ci) => ci % every === 0 ? <text key={`l${ci}`} x={cx(ci)} y={H - 22} textAnchor="middle" className="la-axis">{c}</text> : null)}
                </svg>
                {hover !== null ? (
                    <div className="la-ms-tip" style={{ left: `${Math.min(80, Math.max(20, (cx(hover) / W) * 100))}%` }}>
                        <b>{cats[hover]}</b>
                        {shown.map((s) => <span key={s.i}><i style={{ background: s.color }} />{s.name}<em>{fmt(s.values[hover], unit)}</em></span>)}
                        {stacked && bars.length > 1 ? <span className="la-ms-total">Total<em>{fmt(peaks[hover], unit)}</em></span> : null}
                    </div>
                ) : null}
                <div className="la-ms-legend">
                    {all.map((s) => (
                        <button key={s.i} type="button" className={hidden.has(s.i) ? "la-off" : undefined} onClick={() => toggle(s.i)} aria-pressed={!hidden.has(s.i)}>
                            <i className={s.kind === "line" ? "la-ms-key-line" : undefined} style={{ background: s.color }} />{s.name}
                        </button>
                    ))}
                </div>
            </div>
            {unit ? <div className="la-sub la-unit">Values in {unit}</div> : null}
        </Frame>
    );
}
