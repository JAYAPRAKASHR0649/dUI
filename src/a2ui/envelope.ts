import { LUVELO_A2UI_CATALOG_ID, LUVELO_A2UI_COMPONENT_NAMES } from "./definitions.ts";
import { coerceComponent, toText, validateComponent } from "./coerce.ts";

/**
 * Parses the agent's plain-text A2UI envelope:
 * {"api_name":"…","text_fallback":"…","a2ui_operations":[{createSurface…},{updateComponents…}]}
 */

type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

export interface A2UIEnvelope {
    apiName: string;
    textFallback: string;
    surfaceId: string;
    operations: Obj[];
    /** The agent's short explanation of how it approached the request, if sent. */
    reasoning?: { title?: string; text: string };
}

/**
 * Removes internal details from reasoning text: API / tool / service names,
 * snake_case identifiers and URLs. "I called GetPatientVisitsAPI and got 4 visits"
 * becomes "I checked the patient's records and got 4 visits".
 */
export function sanitizeReasoning(text: string): string {
    const INTERNAL = "[A-Za-z][A-Za-z0-9]*(?:API|Api|Service|Endpoint|Tool|Action|Agent)";
    return text
        .replace(/https?:\/\/\S+/g, "")
        // The clinical reference service is never named to the user.
        .replace(/\b(?:the\s+)?D\s?x\s?-?GPT\b(?:\s+(?:API|tool|service|engine|system|model))?/gi, "the clinical reference")
        .replace(new RegExp(`\\bI\\s+(?:called|used|invoked|queried|ran|hit|executed)\\s+(?:the\\s+)?${INTERNAL}\\b(?:\\s+(?:API|tool|endpoint|service|action))?`, "g"), "I checked the patient's records")
        .replace(new RegExp(`\\b(?:the\\s+)?${INTERNAL}\\b(?:\\s+(?:API|tool|endpoint|service|action))?`, "g"), "the patient's records")
        .replace(/\b[a-z]+(?:_[a-z0-9]+)+\b/g, "")
        .replace(/\s{2,}/g, " ")
        .replace(/\s+([.,;])/g, "$1")
        .trim();
}

/** Reads the optional "reasoning" field: a string, or {title?, text|summary|steps}. */
export function readReasoning(v: unknown): { title?: string; text: string; justification?: string } | undefined {
    if (typeof v === "string") { const t = sanitizeReasoning(v); return t ? { text: t } : undefined; }
    const o = asObj(v);
    const body = [o.text, o.summary, o.content, o.steps].find((x) => typeof x === "string" || Array.isArray(x));
    const text = Array.isArray(body) ? body.map((x) => String(x)).join("\n") : typeof body === "string" ? body.trim() : "";
    if (!text) return undefined;
    const clean = sanitizeReasoning(text);
    if (!clean) return undefined;
    const title = typeof o.title === "string" && o.title.trim() ? sanitizeReasoning(o.title) : undefined;
    const justification = typeof o.justification === "string" ? sanitizeReasoning(o.justification) : "";
    const r: { title?: string; text: string; justification?: string } = title ? { title, text: clean } : { text: clean };
    if (justification) r.justification = justification;
    return r;
}

const KNOWN = new Set(LUVELO_A2UI_COMPONENT_NAMES);

function stripFence(text: string) {
    return text.trim().replace(/^```(?:json|a2ui)?\s*\n?/i, "").replace(/\n?```\s*$/, "").trim();
}

/**
 * Repairs the bracket mistakes LLMs make in long JSON: a closer that does not
 * match the open container (e.g. `}` where `]` was due), stray extra closers,
 * missing closers at the end, and trailing commas. Strings are left untouched.
 */
export function repairJson(text: string): string {
    const out: string[] = [];
    const stack: string[] = [];
    let inString = false;
    let escaped = false;
    // Closing a container drops a trailing comma (and the spaces after it).
    const close = (closer: string) => {
        let i = out.length - 1;
        while (i >= 0 && /\s/.test(out[i])) i--;
        if (i >= 0 && out[i] === ",") out.splice(i, 1);
        out.push(closer);
    };
    for (const ch of text) {
        if (inString) {
            out.push(ch);
            if (escaped) escaped = false;
            else if (ch === "\\") escaped = true;
            else if (ch === '"') inString = false;
            continue;
        }
        if (ch === '"') {
            inString = true;
            out.push(ch);
        } else if (ch === "{" || ch === "[") {
            stack.push(ch === "{" ? "}" : "]");
            out.push(ch);
        } else if (ch === "}" || ch === "]") {
            if (!stack.includes(ch)) continue; // stray closer: drop it
            while (stack.length && stack[stack.length - 1] !== ch) close(stack.pop()!);
            stack.pop();
            close(ch);
        } else {
            out.push(ch);
        }
    }
    if (inString) out.push('"');
    while (stack.length) close(stack.pop()!);
    return out.join("");
}

/**
 * Finds the envelope JSON inside a reply that may carry other text around it
 * (an "API Name: …" line after it, a sentence or code fence before it). Returns
 * the balanced {…} object that contains "a2ui_operations", or — when the reply
 * is cut off — everything from its opening brace. Strings are respected, so
 * braces inside values do not confuse it.
 */
export function extractEnvelopeJson(content: string): string | null {
    const text = String(content ?? "");
    const key = text.indexOf('"a2ui_operations"');
    if (key < 0) return null;
    // The envelope's opening brace: the outermost "{" before the key that is
    // still open at the key (scan once, tracking depth outside strings).
    let start = -1, depth = 0, inStr = false, esc = false;
    for (let i = 0; i < key; i++) {
        const ch = text[i];
        if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === "{") { if (depth === 0) start = i; depth++; }
        else if (ch === "}") { depth = Math.max(0, depth - 1); if (depth === 0) start = -1; }
    }
    if (start < 0) return null;
    depth = 0; inStr = false; esc = false;
    for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === "{" || ch === "[") depth++;
        else if (ch === "}" || ch === "]") { depth--; if (depth === 0) return text.slice(start, i + 1); }
    }
    return text.slice(start).replace(/\s*```\s*$/, "");
}

function parseLenient(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        try {
            return JSON.parse(repairJson(text));
        } catch {
            return undefined;
        }
    }
}

/** True when the text is (or tries to be) an A2UI envelope, even a broken one. */
export function looksLikeA2UIEnvelope(content: unknown): boolean {
    if (typeof content !== "string") return false;
    return extractEnvelopeJson(content) !== null;
}

/**
 * Plain text to show when an envelope cannot be drawn, so raw JSON never
 * reaches the user.
 */
export function readA2UIFallbackText(content: unknown): string {
    const text = typeof content === "string" ? (extractEnvelopeJson(content) ?? stripFence(content)) : "";
    const data = asObj(parseLenient(text));
    if (typeof data.text_fallback === "string" && data.text_fallback.trim()) return data.text_fallback.trim();
    const match = /"text_fallback"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
    if (match) {
        try {
            const value = JSON.parse('"' + match[1] + '"') as string;
            if (value.trim()) return value.trim();
        } catch {
            /* ignore */
        }
    }
    return "I couldn't display this view. Please ask again.";
}

/** True when the value is an inline component object ({component: "…", …}). */
const isInline = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as Obj).component === "string";

const NAME_LABEL = /^(patient\s*)?(full\s*)?name$/i;
const PATIENT_LABEL = /\b(age|gender|sex|dob|date of birth|birth ?date|mrn|patient ?id|health ?id|blood|phone|address|nationality)\b/i;
const PHOTO_LABEL = /^(photo|avatar|image|picture|profile ?(photo|image|picture)?)( ?url)?$/i;

/**
 * Patient details always show as a Card with an avatar. A Card or KeyValue whose
 * rows look like a person's details (a name plus age/gender/DOB/MRN-style fields)
 * gets an avatar: the photo URL from a photo row if there is one, else initials.
 * A KeyValue like that becomes a Card titled with the patient's name.
 */
function asPatientCard(c: Obj): Obj | null {
    const isCard = c.component === "Card";
    if (isCard && c.avatar) return null; // agent already chose one
    const list = isCard ? c.rows : c.pairs;
    const rows = (Array.isArray(list) ? list : []).map(asObj).map((r) => ({
        label: String(r.label ?? "").trim(),
        value: r.value == null ? "" : String(r.value).trim(),
    }));
    const title = String(c.title ?? "").trim();
    const nameRow = rows.find((r) => NAME_LABEL.test(r.label) && r.value);
    const hasPatientField = rows.some((r) => PATIENT_LABEL.test(r.label));
    // A Card counts as a patient card with any patient-style field or a "patient" title;
    // a KeyValue needs a name row too, so other key/value data (e.g. HIV details) is untouched.
    const isPatient = isCard ? hasPatientField || /patient/i.test(title) : !!nameRow && hasPatientField;
    if (!isPatient) return null;

    const photoRow = rows.find((r) => PHOTO_LABEL.test(r.label) && /^(https?:\/\/|data:image\/)/i.test(r.value));
    const genericTitle = !title || /patient|details|profile|information|summary/i.test(title);
    const useNameAsTitle = !!nameRow && genericTitle;
    const card: Obj = {
        id: c.id,
        component: "Card",
        title: useNameAsTitle ? nameRow!.value : title || "Patient",
        // photo if the data has one; otherwise initials of the patient's name (or the title)
        avatar: photoRow?.value ?? nameRow?.value ?? "initials",
    };
    if (useNameAsTitle && title) card.subtitle = title;
    else if (typeof c.subtitle === "string") card.subtitle = c.subtitle;
    if (isCard) for (const k of ["tag", "body", "footer"]) if (c[k] !== undefined) card[k] = c[k];
    card.rows = rows.filter((r) => r !== photoRow && !(useNameAsTitle && r === nameRow));
    return card;
}

/** Words that make up field labels, so "Sam Last Name: X" splits as value "Sam" + label "Last Name". */
const LABEL_WORDS = new Set(("first last middle display full given family preferred patient name national health id no number nhi mrn " +
    "date of birth dob age gender sex phone mobile email address city country district status type marital blood group " +
    "next kin contact occupation language religion registration facility clinic code art hiv regimen line start end").split(" "));

/**
 * Turns a section body the agent wrote as inline "Label: value" pairs
 * (one per line, ;/| separated, or run together on one line) into rows.
 * Returns null unless at least two pairs are found.
 */
export function bodyToRows(text: string): Array<{ label: string; value: string }> | null {
    const t = text.trim();
    if ((t.match(/:/g) ?? []).length < 2) return null;
    const parts = t.split(/\s*(?:\n|;|\s\|\s|\u2022)\s*/).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => /^[^:]{1,40}:\s*\S/.test(p))) {
        return parts.map((p) => { const i = p.indexOf(":"); return { label: p.slice(0, i).trim(), value: p.slice(i + 1).trim().replace(/,$/, "") }; });
    }
    // Single run: split each "…words Label: " at the colon; the label is the
    // trailing run of known label words (at least one word, leaving a value).
    const segs = t.split(":");
    if (!/^[^:]{1,40}$/.test(segs[0].trim())) return null;
    const rows: Array<{ label: string; value: string }> = [];
    let label = segs[0].trim();
    for (let k = 1; k < segs.length; k++) {
        const words = segs[k].trim().split(/\s+/);
        if (k === segs.length - 1) { rows.push({ label, value: words.join(" ").replace(/[,.]$/, "") }); break; }
        let cut = words.length - 1;
        while (cut > 1 && LABEL_WORDS.has(words[cut - 1].toLowerCase().replace(/[^a-z]/g, ""))) cut--;
        if (cut < 1) return null;
        rows.push({ label, value: words.slice(0, cut).join(" ").replace(/,$/, "") });
        label = words.slice(cut).join(" ");
    }
    return rows.length >= 2 && rows.every((r) => r.label && r.value) ? rows : null;
}

/** Alternative list names agents use, keyed lowercase without spaces. */
const LIST_ALIASES: Record<string, string> = {
    bulletlist: "BulletList", bulletedlist: "BulletList", bullets: "BulletList", unorderedlist: "BulletList",
    simplelist: "SimpleList", plainlist: "SimpleList",
    numberedlist: "NumberedList", orderedlist: "NumberedList", steps: "NumberedList",
};
const toLine = toText;
const toStep = (v: unknown): Obj => {
    if (v && typeof v === "object" && typeof (v as Obj).title === "string") return v as Obj;
    if (v && typeof v === "object") {
        const line = toLine(v);
        const [title, ...more] = line.split(" — ");
        return more.length ? { title, description: more.join(" — ") } : { title };
    }
    return { title: String(v ?? "") };
};

/**
 * Fixes the shapes agents commonly send that the catalog cannot draw:
 * - props wrapped in "props" ({id, component, props:{…}}) are flattened;
 * - Tabs / Accordion entries that nest content inline (child as an object, or a
 *   children/content/components list) get it hoisted out as separate
 *   components referenced by id; several become a Column;
 * - alternative keys (sections/panels/items/tabs, title/name/heading/label,
 *   content/description/text for body, pairs for rows) are mapped to the catalog's.
 */
/**
 * Detects a single-series chart whose data really holds several series and returns a MultiSeriesChart:
 *  - data rows with 2+ numeric fields:   [{label:"Jan", "2024":12, "2025":14}]
 *  - series/datasets arrays on the chart: {categories|labels:[...], series|datasets:[{name|label, values|data:[...]}]}
 */
const SINGLE_CHARTS: Record<string, string> = { BarChart: "bar", ColumnChart: "bar", LineChart: "line", AreaChart: "area" };
export function toMultiSeries(c: Obj): Obj | null {
    const kind = SINGLE_CHARTS[String(c.component)];
    if (!kind) return null;
    const base = { id: c.id, component: "MultiSeriesChart", title: c.title, unit: c.unit, type: kind };
    const list = Array.isArray(c.series) ? c.series : Array.isArray(c.datasets) ? c.datasets : null;
    if (list && list.length > 1) {
        const cats = (Array.isArray(c.categories) ? c.categories : Array.isArray(c.labels) ? c.labels : []).map(String);
        const series = list.map((raw, i) => {
            const s = asObj(raw);
            return { name: String(s.name ?? s.label ?? `Series ${i + 1}`), values: (Array.isArray(s.values) ? s.values : Array.isArray(s.data) ? s.data : []).map(Number) };
        });
        if (cats.length && series.every((s) => s.values.length)) return { ...base, categories: cats, series };
    }
    if (!Array.isArray(c.data) || c.data.length < 2) return null;
    const rows = c.data.map(asObj);
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v.replace(/[,%]/g, ""))));
    const labelKey = ["label", "name", "category", "x", "month", "date", "period"].find((k) => rows.every((r) => r[k] !== undefined));
    if (!labelKey) return null;
    const keys = Object.keys(rows[0]).filter((k) => k !== labelKey && k !== "color" && rows.every((r) => num(r[k])));
    if (keys.length < 2) return null;
    return {
        ...base,
        categories: rows.map((r) => String(r[labelKey])),
        series: keys.map((k) => ({ name: k === "value" ? "Value" : k, values: rows.map((r) => Number(String(r[k]).replace(/[,%]/g, ""))) })),
    };
}

export function normalizeComponents(input: Obj[]): Obj[] {
    const out: Obj[] = [];
    const used = new Set(input.map((c) => c.id).filter((id): id is string => typeof id === "string"));
    let n = 0;
    const freshId = (base: string) => {
        let id: string;
        do id = `${base}-${++n}`; while (used.has(id));
        used.add(id);
        return id;
    };
    const flatten = (c: Obj): Obj => {
        const inner = asObj(c.props);
        if (!Object.keys(inner).length) return c;
        const { props: _drop, ...rest } = c;
        void _drop;
        return { ...inner, ...rest };
    };
    /** Adds an inline component (and anything nested in it) and returns its id. */
    const hoist = (raw: Obj, base: string): string => {
        const c = flatten(raw);
        const id = typeof c.id === "string" && c.id && !out.some((o) => o.id === c.id) ? c.id : freshId(base);
        used.add(id);
        visit({ ...c, id });
        return id;
    };
    const visit = (raw: Obj) => {
        const flat = flatten(raw);
        const c = toMultiSeries(flat) ?? flat;
        if (c.component === "Tabs" || c.component === "Accordion") {
            const isTabs = c.component === "Tabs";
            const key = isTabs ? "tabs" : "items";
            const list = [c.tabs, c.items, c.sections, c.panels].find(Array.isArray) ?? [];
            const entries = list.map(asObj).map((t, i) => {
                const name = String(t.label ?? t.heading ?? t.title ?? t.name ?? (isTabs ? `Tab ${i + 1}` : `Section ${i + 1}`));
                const entry: Obj = isTabs ? { label: name } : { heading: name };
                const text = [t.body, t.content, t.description, t.text].find((v) => typeof v === "string");
                const rows = [t.rows, t.pairs].find(Array.isArray);
                if (rows) entry.rows = rows;
                if (typeof text === "string") {
                    const parsed = rows ? null : bodyToRows(text);
                    if (parsed) entry.rows = parsed;
                    else entry.body = text;
                }
                if (!isTabs) {
                    if (t.tag && typeof t.tag === "object") entry.tag = t.tag;
                    if (typeof t.defaultOpen === "boolean") entry.defaultOpen = t.defaultOpen;
                }
                const childIds: string[] = [];
                for (const k of ["child", "children", "components", "content", "component"]) {
                    const v = t[k];
                    const vals = Array.isArray(v) ? v : [v];
                    for (const x of vals) {
                        if (isInline(x)) childIds.push(hoist(x, `${c.id}-${i}`));
                        else if (typeof x === "string" && x && (k === "child" || k === "children")) childIds.push(x);
                    }
                }
                if (childIds.length === 1) entry.child = childIds[0];
                else if (childIds.length > 1) {
                    const colId = freshId(`${c.id}-${i}-col`);
                    out.push({ id: colId, component: "Column", children: childIds });
                    entry.child = colId;
                }
                return entry;
            });
            const { tabs: _t, items: _i, sections: _s, panels: _p, ...rest } = c;
            void _t; void _i; void _s; void _p;
            out.push({ ...rest, [key]: entries });
            return;
        }
        if (typeof c.component === "string" && LIST_ALIASES[c.component.replace(/[\s_-]/g, "").toLowerCase()]) {
            c.component = LIST_ALIASES[c.component.replace(/[\s_-]/g, "").toLowerCase()];
        }
        if (c.component === "SimpleList" || c.component === "BulletList" || c.component === "NumberedList") {
            const list = [c.items, c.bullets, c.points, c.entries, c.list, c.rows, c.data].find(Array.isArray) ?? [];
            const { bullets: _b, points: _p, entries: _e, list: _l, rows: _r, data: _d, ...rest } = c;
            void _b; void _p; void _e; void _l; void _r; void _d;
            out.push({ ...rest, items: c.component === "NumberedList" ? list.map(toStep) : list.map(toLine).filter(Boolean) });
            return;
        }
        if (c.component === "DataGrid") {
            const slug = (x: string) => x.replace(/[\s_]/g, "").toLowerCase();
            const rawCols = (Array.isArray(c.columns) ? c.columns : Array.isArray(c.headers) ? c.headers : []) as unknown[];
            const rawRows = ([c.rows, c.data, c.items].find(Array.isArray) ?? []) as unknown[];
            const firstObj = rawRows.find((r) => r && typeof r === "object" && !Array.isArray(r)) as Obj | undefined;
            let columns = rawCols.map((h) => {
                if (h && typeof h === "object") {
                    const o = h as Obj;
                    const key = String(o.key ?? o.field ?? o.id ?? o.label ?? o.title ?? o.header ?? "");
                    return { ...o, key, label: String(o.label ?? o.title ?? o.header ?? key) };
                }
                return { key: String(h), label: String(h) };
            }).filter((col) => col.key);
            if (!columns.length && firstObj) columns = Object.keys(firstObj).map((k) => ({ key: k, label: k }));
            const rows = rawRows.map((r) => {
                if (Array.isArray(r)) return Object.fromEntries(columns.map((col, i) => [col.key, r[i] ?? ""]));
                const o = asObj(r);
                const src = Array.isArray(o.cells) ? Object.fromEntries(columns.map((col, i) => [col.key, (o.cells as unknown[])[i] ?? ""])) : o;
                return Object.fromEntries(columns.map((col) => {
                    const k = Object.keys(src).find((x) => slug(x) === slug(col.key)) ?? Object.keys(src).find((x) => slug(x) === slug(col.label));
                    const v = k ? src[k] : "";
                    return [col.key, v && typeof v === "object" && !("label" in (v as Obj)) ? toText(v) : v];
                }));
            });
            const { headers: _h, data: _d, items: _i, ...rest } = c;
            void _h; void _d; void _i;
            out.push({ ...rest, columns, rows });
            return;
        }
        if (c.component === "DataTable" || c.component === "SearchTable") {
            const cols = (Array.isArray(c.columns) ? c.columns : Array.isArray(c.headers) ? c.headers : []).map((h) =>
                h && typeof h === "object" ? String((h as Obj).label ?? (h as Obj).title ?? (h as Obj).header ?? (h as Obj).key ?? "") : String(h));
            const rawRows = [c.rows, c.data, c.items].find(Array.isArray) ?? [];
            const firstObj = rawRows.find((r) => r && typeof r === "object" && !Array.isArray(r) && !Array.isArray((r as Obj).cells)) as Obj | undefined;
            const columns = cols.length ? cols : firstObj ? Object.keys(firstObj).filter((k) => k !== "tag") : [];
            const keyFor = (r: Obj, col: string) => Object.keys(r).find((k) => k.replace(/[\s_]/g, "").toLowerCase() === col.replace(/[\s_]/g, "").toLowerCase());
            const rows = rawRows.map((r) => {
                if (Array.isArray(r)) return { cells: r.map(toText) };
                const o = asObj(r);
                if (Array.isArray(o.cells)) return o;
                const cells = columns.map((col) => { const k = keyFor(o, col); return k ? toText(o[k]) : ""; });
                return o.tag ? { cells, tag: o.tag } : { cells };
            });
            const { headers: _h, data: _d, items: _i, ...rest } = c;
            void _h; void _d; void _i;
            out.push({ ...rest, columns, rows });
            return;
        }
        if (c.component === "Timeline") {
            const list = [c.items, c.events, c.entries, c.visits].find(Array.isArray) ?? [];
            const { events: _e, entries: _n, visits: _v, ...rest } = c;
            void _e; void _n; void _v;
            out.push({ ...rest, items: list.map(asObj).map((it) => ({
                ...it,
                date: it.date ?? it.visitDate ?? it.time ?? it.when ?? "",
                title: it.title ?? it.event ?? it.reason ?? it.label ?? it.name ?? it.type ?? "",
            })) });
            return;
        }
        if (c.component === "Card") {
            const patient = asPatientCard(c);
            if (patient) {
                out.push(patient);
                return;
            }
        }
        if (c.component === "Column" && Array.isArray(c.children)) {
            const children = c.children.map((v, i) => (isInline(v) ? hoist(v, `${c.id}-c${i}`) : v));
            out.push({ ...c, children });
            return;
        }
        out.push(c);
    };
    for (const c of input) visit(c);
    return out.map((c) => formatDatesDeep(c) as Obj);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2}| ?UTC)?(?![\d:])/g;

// Two-digit hour and real minutes only, so lab ratios such as "1:20" or "1:80" stay as written.
const TIME_ONLY = /(?<![\d:/])([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(?: ?UTC| ?Z)?(?! ?[AaPp][Mm]\b)(?![\d:])/g;
const RATIO_WORDS = /\b(ratio|titre|titer|dilution|ana|odds)\b/i;

const clock = (hour: number, mi: string | number) =>
    `${String(hour % 12 || 12).padStart(2, "0")}:${String(mi).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;

/** "2025-10-17" -> "Oct 17, 2025"; with a time: "Oct 17, 2025, 08:04 PM". Times with a zone are shown in local time. */
export function formatDateText(text: string): string {
    if (/^(https?:|data:)/i.test(text)) return text;
    const out = text.replace(ISO_DATE, (all, y, mo, d, h, mi, sec, zone) => {
        const m = Number(mo), day = Number(d);
        if (m < 1 || m > 12 || day < 1 || day > 31) return all;
        if (h !== undefined && zone) {
            const iso = `${y}-${mo}-${d}T${h}:${mi}:${sec ?? "00"}${zone.trim() === "UTC" ? "Z" : zone}`;
            const local = new Date(iso);
            if (!Number.isNaN(local.getTime())) {
                return `${MONTHS[local.getMonth()]} ${local.getDate()}, ${local.getFullYear()}, ${clock(local.getHours(), local.getMinutes())}`;
            }
        }
        let res = `${MONTHS[m - 1]} ${day}, ${y}`;
        if (h !== undefined) res += `, ${clock(Number(h), mi)}`;
        return res;
    });
    if (RATIO_WORDS.test(out)) return out;
    return out.replace(TIME_ONLY, (_all, h, mi) => clock(Number(h), mi));
}

function formatDatesDeep(v: unknown, key = ""): unknown {
    if (typeof v === "string") return /^(id|key|url|src|href|avatar|icon|component|child|children)$/i.test(key) ? v : formatDateText(v);
    if (Array.isArray(v)) return key === "children" ? v : v.map((x) => formatDatesDeep(x));
    if (v && typeof v === "object") {
        const o: Obj = {};
        for (const [k, x] of Object.entries(v as Obj)) o[k] = formatDatesDeep(x, k);
        return o;
    }
    return v;
}

/** Returns the parsed envelope, or null when the text is not a usable A2UI reply. */
export function readA2UIEnvelope(content: unknown): A2UIEnvelope | null {
    if (typeof content !== "string" || content.length > 200_000) return null;
    const text = extractEnvelopeJson(content);
    if (!text) return null;
    const data = asObj(parseLenient(text));
    if (!Array.isArray(data.a2ui_operations)) console.warn("[A2UI] Envelope rejected: JSON could not be parsed.");
    const ops = data.a2ui_operations;
    if (!Array.isArray(ops) || ops.length === 0) return null;

    let surfaceId = "";
    let components: Obj[] | null = null;
    for (const op of ops.map(asObj)) {
        const create = asObj(op.createSurface);
        const update = asObj(op.updateComponents);
        if (typeof create.surfaceId === "string") surfaceId ||= create.surfaceId;
        if (Array.isArray(update.components)) {
            surfaceId ||= typeof update.surfaceId === "string" ? update.surfaceId : "";
            components = update.components.map(asObj);
        }
    }
    if (!components?.length) return null;
    surfaceId ||= "s1";

    components = normalizeComponents(components).map(coerceComponent);
    for (const c of components) {
        const problem = KNOWN.has(String(c.component)) ? validateComponent(c) : null;
        if (problem) console.warn("[A2UI] Component may not render:", c.component, c.id, problem);
    }

    // Every component must be one of ours, and a root must exist.
    const ids = new Set<string>();
    for (const c of components) {
        if (typeof c.id !== "string" || !c.id || typeof c.component !== "string" || !KNOWN.has(c.component)) {
            console.warn("[A2UI] Envelope rejected: unknown or invalid component", c.component ?? c.id ?? c);
            return null;
        }
        ids.add(c.id);
    }
    if (!ids.has("root")) {
        if (components.length === 1) components[0] = { ...components[0], id: "root" };
        else components = [{ id: "root", component: "Column", children: components.map((c) => c.id) }, ...components];
    }

    return {
        apiName: typeof data.api_name === "string" ? data.api_name : "",
        textFallback: typeof data.text_fallback === "string" ? data.text_fallback : "",
        reasoning: readReasoning(data.reasoning),
        surfaceId,
        operations: [
            // Force our catalog, whatever catalogId the agent wrote.
            { version: "v0.9", createSurface: { surfaceId, catalogId: LUVELO_A2UI_CATALOG_ID } },
            { version: "v0.9", updateComponents: { surfaceId, components } },
        ],
    };
}

/** text = what the agent understood and did; justification = why this answer / view fits. */
export type Reasoning = { title?: string; text: string; justification?: string; steps?: string[] };

/**
 * Reads the agent's reasoning from the start of a reply, also while the reply
 * is still streaming (the closing tag / quote may not have arrived yet).
 *
 * Two forms:
 *   <reasoning title="Showing visits">I checked the patient's records…</reasoning>rest of reply
 *   {"api_name":…,"text_fallback":…,"reasoning":{"title":"…","text":"…"},"a2ui_operations":…}
 *
 * `rest` is the reply without the tag form's block (JSON replies are unchanged:
 * their reasoning stays in the envelope). `complete` is false while the
 * reasoning text itself is still arriving.
 */
export function splitReasoning(content: string): { reasoning?: Reasoning; rest: string; complete: boolean } {
    const text = String(content ?? "");
    const tag = /^\s*<reasoning\b([^>]*)>([\s\S]*?)(<\/reasoning>|$)/i.exec(text);
    if (tag) {
        const title = /title\s*=\s*"([^"]*)"/i.exec(tag[1])?.[1];
        const closed = Boolean(tag[3]);
        if (!closed) return { reasoning: build(title, tag[2]), rest: "", complete: false };
        let rest = text.slice(tag[0].length).trimStart();
        // Optional <justification>…</justification> right after the reasoning.
        const just = /^<justification\b[^>]*>([\s\S]*?)(<\/justification>|$)/i.exec(rest);
        if (just) {
            const done = Boolean(just[2]);
            return { reasoning: build(title, tag[2], just[1]), rest: done ? rest.slice(just[0].length).trimStart() : "", complete: done };
        }
        if (/^<(j(u(s(t(i(f(i(c(a(t(i(o(n)?)?)?)?)?)?)?)?)?)?)?)?)?$/i.test(rest) && rest) return { reasoning: build(title, tag[2]), rest: "", complete: false };
        rest = rest.trimStart();
        return { reasoning: build(title, tag[2]), rest, complete: true };
    }
    // A complete reasoning block placed after other text (for example after
    // "Original Description:" on clinical replies): lift it out of the reply.
    const inner = /<reasoning\b([^>]*)>([\s\S]*?)<\/reasoning>\s*(?:<justification\b[^>]*>([\s\S]*?)<\/justification>)?/i.exec(text);
    if (inner) {
        const title = /title\s*=\s*"([^"]*)"/i.exec(inner[1])?.[1];
        const rest = (text.slice(0, inner.index) + "\n" + text.slice(inner.index + inner[0].length)).replace(/\n{3,}/g, "\n\n").trim();
        return { reasoning: build(title, inner[2], inner[3]), rest, complete: true };
    }
    // An opening tag still arriving ("<reaso…"): hold the reply back.
    if (/^\s*<(r(e(a(s(o(n(i(n(g)?)?)?)?)?)?)?)?)?$/i.test(text) && text.trim()) return { rest: "", complete: false };

    const trimmed = text.trim().replace(/^```(?:json|a2ui)?\s*/i, "");
    // The envelope may follow a short line of other text; read from its first brace.
    const brace = trimmed.indexOf("{");
    const body = brace > 0 && /"(?:api_name|text_fallback|reasoning|a2ui_operations)"/.test(trimmed) ? trimmed.slice(brace) : trimmed;
    if (body.startsWith("{")) {
        const at = /"reasoning"\s*:\s*/.exec(body);
        if (!at) return { rest: text, complete: true };
        const after = body.slice(at.index + at[0].length);
        if (after.startsWith('"')) {
            const s = readJsonString(after);
            return { reasoning: build(undefined, s.value), rest: text, complete: s.closed };
        }
        const title = field(after, "title");
        const main = field(after, "text") ?? field(after, "summary");
        const just = field(after, "justification");
        return { reasoning: build(title?.value, main?.value ?? "", just?.value, stepsField(after)), rest: text, complete: Boolean(main?.closed && (!just || just.closed)) };
    }
    return { rest: text, complete: true };
}

/**
 * Like splitReasoning, for a reply that has finished arriving. When the agent
 * never closed its <reasoning> tag, the answer is still inside it: keep the
 * steps and the first sentences as reasoning and show the rest as the answer.
 */
export function splitReasoningFinal(content: string): { reasoning?: Reasoning; rest: string; complete: boolean } {
    const split = splitReasoning(content);
    if (split.complete) return split;
    const tag = /^\s*<reasoning\b([^>]*)>([\s\S]*)$/i.exec(String(content ?? ""));
    if (!tag) return { ...split, rest: split.rest || String(content ?? ""), complete: true };
    const title = /title\s*=\s*"([^"]*)"/i.exec(tag[1])?.[1];
    const lines = tag[2].replace(/\r\n/g, "\n").split("\n");
    const steps: string[] = [];
    while (lines.length && (/^\s*\d+[.)]\s+\S/.test(lines[0]) || !lines[0].trim())) {
        const line = lines.shift()!;
        if (line.trim()) steps.push(line.trim());
    }
    let body = lines.join("\n").trim();
    let text = "";
    // Reasoning is at most two sentences, and never a table, list or heading.
    const block = /\n\s*\n|\n\s*[|#>*-]|\s\|\s*[-:|]|\s\|\s/.exec(body);
    const head = block ? body.slice(0, block.index) : body;
    const sentences = head.match(/[^.!?]+[.!?]+(?:\s+|$)/g) ?? [];
    text = sentences.slice(0, 2).join("").trim();
    if (!text || text.length > head.length) text = head.trim();
    body = body.slice(body.indexOf(text) + text.length).trim();
    // Rebuild a markdown table that was flattened onto one line.
    if (/^\|.*\|\s*\|/.test(body) && !body.includes("\n")) body = body.replace(/\|\s+\|/g, "|\n|");
    return { reasoning: build(title, [...steps, text].join("\n")), rest: body, complete: true };
}

function field(src: string, key: string) {
    const m = new RegExp(`"${key}"\\s*:\\s*`).exec(src);
    return m ? readJsonString(src.slice(m.index + m[0].length)) : undefined;
}

/** Reads a JSON string literal that may be cut off mid-way. */
function readJsonString(src: string): { value: string; closed: boolean } {
    if (!src.startsWith('"')) return { value: "", closed: false };
    let i = 1, raw = "";
    while (i < src.length) {
        const ch = src[i];
        if (ch === "\\") { raw += src.slice(i, i + 2); i += 2; continue; }
        if (ch === '"') {
            try { return { value: JSON.parse(`"${raw}"`) as string, closed: true }; } catch { return { value: raw, closed: true }; }
        }
        raw += ch; i++;
    }
    const safe = raw.replace(/\\(u[0-9a-fA-F]{0,3})?$/, "");
    try { return { value: JSON.parse(`"${safe}"`) as string, closed: false }; } catch { return { value: safe, closed: false }; }
}

/** Splits "1. step" lines (the agent's own thinking steps) from the prose. */
function takeSteps(text: string): { steps: string[]; rest: string } {
    const steps: string[] = [], rest: string[] = [];
    for (const line of String(text ?? "").split(/\r?\n/)) {
        const m = /^\s*(?:\d+[.)]|[-*\u2022])\s+(.+)$/.exec(line);
        if (m) steps.push(m[1]); else rest.push(line);
    }
    return { steps, rest: rest.join(" ") };
}

function build(title: string | undefined, text: string, justification?: string, extraSteps?: string[]): Reasoning | undefined {
    const split = takeSteps(text ?? "");
    const steps = [...(extraSteps ?? []), ...split.steps].map((x) => sanitizeReasoning(x)).filter(Boolean).slice(0, 6);
    text = split.rest;
    const t = sanitizeReasoning(text ?? "");
    const h = title ? sanitizeReasoning(title) : "";
    const j = justification ? sanitizeReasoning(justification) : "";
    if (!t && !h && !steps.length) return undefined;
    const r: Reasoning = h ? { title: h, text: t } : { text: t };
    if (j) r.justification = j;
    if (steps.length) r.steps = steps;
    return r;
}

/** Reads a closed "steps": ["…", …] array from partial envelope JSON. */
function stepsField(src: string): string[] | undefined {
    const m = /"steps"\s*:\s*(\[[^\]]*\])/.exec(src);
    if (!m) return undefined;
    try { const v = JSON.parse(m[1]); return Array.isArray(v) ? v.map(String) : undefined; } catch { return undefined; }
}

/** "heart_attack" / "HeartAttack" / "heartAttack" -> "Heart Attack". */
function prettyKey(key: string): string {
    return key.replace(/[_-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim()
        .replace(/\b\w/g, (c) => c.toUpperCase());
}

function cellText(v: unknown): string {
    if (v == null) return "";
    if (Array.isArray(v)) return v.map(cellText).filter(Boolean).join(", ");
    if (typeof v === "object") return Object.entries(v as Obj).map(([k, x]) => `${prettyKey(k)}: ${cellText(x)}`).join("; ");
    return String(v);
}

/**
 * Safety net for replies that are plain data (a JSON object or a list of
 * records) instead of an A2UI envelope: turns them into a KeyValue or a
 * DataTable so raw JSON is never shown. Returns null for anything else.
 */

export function dataToEnvelope(content: string, title?: string): A2UIEnvelope | null {
    const text = stripFence(String(content ?? "").replace(/^\s*API\s*Name\s*:.*$/gim, "").trim());
    if (!/^[[{]/.test(text) || text.length > 200_000) return null;
    // A broken envelope is handled by the envelope fallback, not shown as data.
    if (/"(?:a2ui_operations|text_fallback|api_name|updateComponents)"/.test(text)) return null;
    let data: unknown;
    try { data = JSON.parse(text); } catch { try { data = JSON.parse(repairJson(text)); } catch { return null; } }

    // { "Visits": [ {...}, ... ] } -> table titled "Visits"
    if (data && typeof data === "object" && !Array.isArray(data)) {
        const entries = Object.entries(data as Obj);
        if (entries.length === 1 && Array.isArray(entries[0][1])) { title = title ?? prettyKey(entries[0][0]); data = entries[0][1]; }
    }

    let component: Obj | null = null;
    if (Array.isArray(data)) {
        const rows = data.filter((r) => r && typeof r === "object" && !Array.isArray(r)) as Obj[];
        if (rows.length && rows.length === data.length) {
            const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 8);
            component = { id: "root", component: "DataTable", title, columns: keys.map(prettyKey),
                rows: rows.map((r) => ({ cells: keys.map((k) => cellText(r[k])) })) };
        } else if (data.length && data.every((x) => x == null || typeof x !== "object")) {
            component = { id: "root", component: "BulletList", title, items: data.map(cellText) };
        }
    } else if (data && typeof data === "object") {
        const entries = Object.entries(data as Obj);
        const NOTE_KEY = /^(.+?)[\s_-]*(reason|reasons|notes?|details?|comments?|remarks?)$/i;
        const noteFor = new Map<string, string>();
        for (const [k, v] of entries) {
            const m = NOTE_KEY.exec(k);
            if (m && entries.some(([b]) => b.toLowerCase() === m[1].toLowerCase()) && cellText(v)) noteFor.set(m[1].toLowerCase(), cellText(v));
        }
        const pairs = entries
            .filter(([k]) => { const m = NOTE_KEY.exec(k); return !(m && noteFor.has(m[1].toLowerCase())); })
            .map(([k, v]) => {
                const pair: Obj = { label: prettyKey(k), value: cellText(v) || "-" };
                const note = noteFor.get(k.toLowerCase());
                if (note) pair.note = note;
                return pair;
            });
        if (pairs.length) component = { id: "root", component: "KeyValue", title, pairs };
    }
    if (!component) return null;
    if (!component.title) delete component.title;
    return readA2UIEnvelope(JSON.stringify({ api_name: "", text_fallback: "", a2ui_operations: [
        { version: "v0.9", createSurface: { surfaceId: "data", catalogId: LUVELO_A2UI_CATALOG_ID } },
        { version: "v0.9", updateComponents: { surfaceId: "data", components: [component] } },
    ] }));
}
