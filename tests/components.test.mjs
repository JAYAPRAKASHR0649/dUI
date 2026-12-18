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
    Heatmap: { rows: ["Mon", "Tue"], columns: ["12 AM", "2 AM"], values: [[1, "3"], [0, 5]] },
    BreakdownBars: { title: "Income", prefix: "$", views: [{ label: "Monthly", rows: [{ label: "April", segments: [{ label: "Salary", value: 1200 }, { label: "Freelance", value: "500.5" }] }] }] },
    IconTiles: { items: [{ title: "Bed Time", subtitle: "09:00 - 6:00 A.M.", icon: "bed" }, { title: "Daily Yoga", subtitle: "6:15 - 7:00 A.M." }] },
    RadarChart: { axes: ["Logistics", "Production", "Quality"], series: [{ name: "2020", values: [40, "55", 30] }] },
    Checklist: { title: "Documents", items: [{ label: "ID proof", checked: true }, { label: "Insurance", checked: "false", note: "Pending" }] },
    StatCards: { items: [{ value: "1165 +", label: "Active Patients", icon: "user" }, { value: 780, label: "Appointments" }] },
    TrendCards: { items: [{ label: "Total Events", value: "24,980", change: "+12.5%", data: [3, 4, "2", 6, 5, 8] }] },
    DataTable: { columns: ["Visit ID", "Check-in"], rows: [{ "Visit ID": 951, "Check-in": "2024-05-07" }, ["1848", "2026-10-05"]] },
    DataGrid: { columns: ["Invoice", { key: "amount", label: "Amount", type: "currency" }, { field: "status", type: "status" }], rows: [{ Invoice: "INV-1", amount: "1200.50", status: "Paid" }, ["INV-2", 300, "Pending"]], showTotals: "true" },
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

test("missing required fields are filled so the reply still renders", () => {
    const cases = {
        TrendCards: { items: [{ label: "Revenue", value: "4.2L", change: "+12.5%" }] },
        DataGrid: { columns: [{ key: "a" }] },
        BarChart: {},
        Checklist: { items: [{ label: "ID proof" }] },
    };
    for (const [name, props] of Object.entries(cases)) {
        const env = readA2UIEnvelope(envelope(name, props));
        assert.ok(env, `${name}: envelope rejected`);
        for (const c of env.operations[1].updateComponents.components) assert.equal(validateComponent(c), null, `${name}: ${validateComponent(c)}`);
    }
});
