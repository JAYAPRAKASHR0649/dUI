import test from "node:test";
import assert from "node:assert/strict";
import { readA2UIEnvelope } from "../src/a2ui/envelope.ts";
import { validateComponent } from "../src/a2ui/coerce.ts";
import { LUVELO_A2UI_COMPONENT_NAMES } from "../src/a2ui/definitions.ts";

/** Typical near-miss agent output per component: strings for numbers, loose tags, objects for strings… */
const SAMPLES = {
    Card: { title: "Sam Matsebula", subtitle: 42, tag: "Active", rows: [{ label: "Age", value: 42 }] },
    Accordion: { items: [{ heading: "Patient Details", body: "First Name: Sam Last Name: Matsebula" }, { title: "History", content: "Stable." }] },
    ProgressCircle: { value: "85%", caption: "Complete" },
    Timeline: { items: [{ date: "2026-10-05", reason: "Follow-up" }, { visitDate: "2026-11-25", title: "Review", tag: { label: "Done", variant: "completed" } }] },
    PieChart: { data: [{ label: "A", value: "45" }, { label: "B", value: 55 }] },
    DonutChart: { data: [{ label: "Completed", value: "72%" }, { label: "Open", value: 28 }] },
    BarChart: { data: [{ label: "Jan", value: "35" }, { label: "Feb", value: 50 }] },
    ColumnChart: { data: [{ label: "Q1", value: 30 }, { label: "Q2", value: "40" }] },
    LineChart: { data: [{ label: "Jan", value: "20" }, { label: "Feb", value: 40 }] },
    AreaChart: { data: [{ label: "Jan", value: 20 }, { label: "Feb", value: "45.5" }] },
    DataTable: { columns: ["Visit ID", "Check-in"], rows: [{ "Visit ID": 951, "Check-in": "2024-05-07" }, ["1848", "2026-10-05"]] },
    SearchTable: { headers: [{ label: "Name" }, { label: "Status" }], data: [{ name: "Alpha", status: "Active", tag: { label: "Active", variant: "active" } }] },
    List: { items: [{ title: "Visit 951", meta: 2024, tag: "Closed" }] },
    DataList: { items: [{ title: "Item One", subtitle: "Brief", tag: { label: "High", variant: "high" } }] },
    SimpleList: { items: ["One", { name: "Two" }] },
    BulletList: { items: [{ date: "2026-10-05", reason: "Follow-up", facility: "Clinic" }, "Plain"] },
    NumberedList: { items: ["Create a request", { title: "Review", description: "Check" }] },
    Tabs: { tabs: [{ label: "Overview", body: "Summary" }, { title: "Details", rows: [{ label: "ID", value: 1001 }] }] },
    Alert: { severity: "danger", message: "Something went wrong." },
    KeyValue: { pairs: [{ label: "Created", value: 2026 }, { label: "Status", tag: "Active" }] },
    ProgressBar: { items: [{ label: "Sync", value: "60%", status: "error" }, { label: "Config", value: 40 }] },
    SearchList: { items: [{ title: "User Management", subtitle: 3, tag: "New" }] },
};

const envelope = (component, props) => JSON.stringify({
    text_fallback: "fallback",
    a2ui_operations: [{ updateComponents: { surfaceId: "s1", components: [{ id: "root", component, ...props }] } }],
});

test("every catalog component has a sample", () => {
    for (const name of LUVELO_A2UI_COMPONENT_NAMES) if (name !== "Column") assert.ok(SAMPLES[name], `missing sample for ${name}`);
});

for (const [name, props] of Object.entries(SAMPLES)) {
    test(`${name}: near-miss agent output still validates`, () => {
        const env = readA2UIEnvelope(envelope(name, props));
        assert.ok(env, "envelope rejected");
        const comps = env.operations[1].updateComponents.components;
        for (const c of comps) assert.equal(validateComponent(c), null, `${c.component}: ${validateComponent(c)}`);
    });
}

test("alias component names are accepted", () => {
    for (const alias of ["Bulleted List", "bullet_list", "OrderedList"]) {
        assert.ok(readA2UIEnvelope(envelope(alias, { items: ["a", "b"] })), alias);
    }
});
