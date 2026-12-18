import { luveloA2uiDefinitions } from "./definitions.ts";

/**
 * Bends agent output toward each component's zod schema before the renderer
 * validates it, so a near-miss (a number sent as "85%", a tag given as a bare
 * string, an object where a string is expected) still draws instead of the
 * whole reply dropping to plain text.
 */

type Obj = Record<string, unknown>;
// zod3 schema internals; only the fields read here.
type Schema = { _def: { typeName: string; innerType?: Schema; type?: Schema; values?: string[]; shape?: () => Record<string, Schema> } };

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

const ENUM_SYNONYMS: Record<string, string> = {
    error: "danger", critical: "danger", high: "danger", red: "danger", failed: "danger", fail: "danger", inactive: "danger",
    danger: "error", // for Alert.severity (error/warning/success/info)
    warn: "warning", medium: "warning", amber: "warning", pending: "warning", orange: "warning", yellow: "warning",
    ok: "success", active: "success", completed: "success", complete: "success", done: "success", green: "success", low: "success", normal: "success",
    primary: "info", blue: "info", note: "info", notice: "info", "in progress": "info", inprogress: "info",
    default: "neutral", grey: "neutral", gray: "neutral", secondary: "neutral", muted: "neutral",
};

const TEXT_KEYS = ["title", "label", "heading", "name", "date", "text", "value"];

/** One line of text from any value ({date, reason} → "date — reason"). */
export function toText(v: unknown): string {
    if (v === null || v === undefined) return "";
    if (typeof v !== "object") return String(v);
    if (Array.isArray(v)) return v.map(toText).filter(Boolean).join(", ");
    const o = v as Obj;
    const head = TEXT_KEYS.map((k) => o[k]).find((x) => typeof x === "string" || typeof x === "number");
    const rest = Object.values(o).filter((x) => x !== head && x !== null && x !== undefined && x !== "" && typeof x !== "object").map(String);
    return head !== undefined ? [String(head), rest.join(" · ")].filter(Boolean).join(" — ") : rest.join(" · ");
}

function toNumber(v: unknown): unknown {
    if (typeof v === "number") return v;
    if (typeof v === "string") {
        const n = parseFloat(v.replace(/[,\s%]/g, ""));
        if (Number.isFinite(n)) return n;
    }
    return v;
}

function unwrap(s: Schema): { s: Schema; optional: boolean } {
    let optional = false;
    while (s._def.typeName === "ZodOptional" || s._def.typeName === "ZodNullable" || s._def.typeName === "ZodDefault") {
        optional = true;
        s = s._def.innerType!;
    }
    return { s, optional };
}

const DROP = Symbol("drop");

/** Empty stand-in for a required field the agent left out (DROP when the field is optional). */
function emptyFor(schema: Schema): unknown {
    const { s, optional } = unwrap(schema);
    if (optional) return DROP;
    switch (s._def.typeName) {
        case "ZodString": return "";
        case "ZodNumber": return 0;
        case "ZodBoolean": return false;
        case "ZodArray": return [];
        case "ZodEnum": return s._def.values![0];
        case "ZodObject": return coerce(s, {});
        case "ZodRecord": return {};
        default: return DROP;
    }
}

function coerce(schema: Schema, v: unknown): unknown {
    const { s, optional } = unwrap(schema);
    if (v === null || v === undefined) return optional ? DROP : v;
    switch (s._def.typeName) {
        case "ZodString":
            return typeof v === "string" ? v : toText(v);
        case "ZodNumber":
            return toNumber(v);
        case "ZodBoolean":
            return typeof v === "string" ? /^(true|yes|1)$/i.test(v) : v;
        case "ZodEnum": {
            const values = s._def.values!;
            const raw = String(v).trim().toLowerCase();
            const hit = values.find((x) => x === raw) ?? values.find((x) => x === ENUM_SYNONYMS[raw]) ?? values.find((x) => x === ENUM_SYNONYMS[ENUM_SYNONYMS[raw]]);
            return hit ?? (optional ? DROP : v);
        }
        case "ZodArray": {
            const list = Array.isArray(v) ? v : isObj(v) ? Object.values(v) : [v];
            return list.map((x) => coerce(s._def.type!, x)).filter((x) => x !== DROP);
        }
        case "ZodObject": {
            const shape = s._def.shape!();
            // A bare value where an object is expected: put it in the first text field (e.g. tag "Active" → {label:"Active"}).
            if (!isObj(v)) {
                const first = Object.keys(shape).find((k) => ["label", "title", "message"].includes(k));
                if (!first) return v;
                v = { [first]: v };
            }
            const out: Obj = { ...(v as Obj) };
            for (const [k, sub] of Object.entries(shape)) {
                if (!(k in out) || out[k] === null || out[k] === undefined) {
                    // A missing required field would fail validation and drop the whole reply to text: fill an empty value.
                    const filler = emptyFor(sub);
                    if (filler === DROP) delete out[k];
                    else out[k] = filler;
                    continue;
                }
                const c = coerce(sub, out[k]);
                if (c === DROP) delete out[k];
                else out[k] = c;
            }
            return out;
        }
        default:
            return v;
    }
}

const BASE_KEYS = new Set(["id", "component", "child", "children"]);

/** Coerces one component's props to its catalog schema; unknown components pass through. */
export function coerceComponent(c: Obj): Obj {
    const def = (luveloA2uiDefinitions as Record<string, { props: unknown }>)[String(c.component)];
    if (!def) return c;
    const props: Obj = {};
    const keep: Obj = {};
    for (const [k, v] of Object.entries(c)) (BASE_KEYS.has(k) ? keep : props)[k] = v;
    const fixed = coerce(def.props as Schema, props);
    return { ...(isObj(fixed) ? fixed : props), ...keep };
}

/** Validates a component's props against its schema (for tests and logging). */
export function validateComponent(c: Obj): string | null {
    const def = (luveloA2uiDefinitions as Record<string, { props: { safeParse: (v: unknown) => { success: boolean; error?: { message: string } } } }>)[String(c.component)];
    if (!def) return `unknown component ${String(c.component)}`;
    const props: Obj = {};
    for (const [k, v] of Object.entries(c)) if (!BASE_KEYS.has(k)) props[k] = v;
    const r = def.props.safeParse(props);
    return r.success ? null : (r.error?.message ?? "invalid");
}
