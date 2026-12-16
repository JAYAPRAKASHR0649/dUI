import test from "node:test";
import assert from "node:assert/strict";
import { bodyToRows, normalizeComponents } from "../src/a2ui/envelope.ts";

test("accordion body written as run-together Label: value pairs becomes rows", () => {
    const [acc] = normalizeComponents([{ id: "a", component: "Accordion", items: [
        { heading: "Patient Details", body: "First Name: Sam Last Name: Matsebula Display Name: Sam Matsebula National ID: 2400123456799 Health ID: CZYZAZ" },
    ] }]);
    assert.equal(acc.items[0].body, undefined);
    assert.deepEqual(acc.items[0].rows, [
        { label: "First Name", value: "Sam" },
        { label: "Last Name", value: "Matsebula" },
        { label: "Display Name", value: "Sam Matsebula" },
        { label: "National ID", value: "2400123456799" },
        { label: "Health ID", value: "CZYZAZ" },
    ]);
});

test("prose bodies are left alone", () => {
    assert.equal(bodyToRows("Patient was reviewed today and is stable."), null);
    assert.equal(bodyToRows("Note: patient is stable."), null);
});

test("bullet list with object items and an alias name is converted to strings", () => {
    const [c] = normalizeComponents([{ id: "root", component: "Bulleted List", items: [
        { date: "12 Nov 2026", reason: "Follow-up", facility: "Mbabane Clinic" },
        "Plain line",
    ] }]);
    assert.equal(c.component, "BulletList");
    assert.deepEqual(c.items, ["12 Nov 2026 — Follow-up · Mbabane Clinic", "Plain line"]);
});

test("envelope reasoning is read as a string or an object", async () => {
    const { readA2UIEnvelope } = await import("../src/a2ui/envelope.ts");
    const make = (reasoning) => JSON.stringify({ text_fallback: "x", reasoning, a2ui_operations: [{ updateComponents: { surfaceId: "s1", components: [{ id: "root", component: "SimpleList", items: ["a"] }] } }] });
    assert.deepEqual(readA2UIEnvelope(make("Looked up visits.")).reasoning, { text: "Looked up visits." });
    assert.deepEqual(readA2UIEnvelope(make({ title: "Visits", text: "Called the API." })).reasoning, { title: "Visits", text: "Called the API." });
    assert.equal(readA2UIEnvelope(make(undefined)).reasoning, undefined);
});

test("reasoning never exposes API / tool names or URLs", async () => {
    const { sanitizeReasoning } = await import("../src/a2ui/envelope.ts");
    assert.equal(sanitizeReasoning("The user asked for the patient's visit history. I called GetPatientVisitsAPI and got 4 visits."),
        "The user asked for the patient's visit history. I checked the patient's records and got 4 visits.");
    const out = sanitizeReasoning("I used the GenerateDiagnosisAPI tool, see https://x.example/api, then get_stock_price.");
    assert.ok(!/API|https?:|get_stock_price/.test(out), out);
});

test("reasoning is read from tagged and JSON replies, also mid-stream", async () => {
    const { splitReasoning } = await import("../src/a2ui/envelope.ts");
    const tagged = splitReasoning('<reasoning title="Answering a question">I used general medical knowledge.</reasoning>\nAPI Name: MedicalQuestion\nTB causes cough.');
    assert.deepEqual(tagged.reasoning, { title: "Answering a question", text: "I used general medical knowledge." });
    assert.equal(tagged.rest, "API Name: MedicalQuestion\nTB causes cough.");
    assert.equal(tagged.complete, true);

    const partTag = splitReasoning('<reasoning title="Visits">I checked the pat');
    assert.equal(partTag.reasoning.text, "I checked the pat");
    assert.equal(partTag.complete, false);
    assert.equal(partTag.rest, "");

    const partJson = splitReasoning('{"api_name":"x","text_fallback":"4 visits.","reasoning":{"title":"Showing visits","text":"I checked the patient\\u0027s rec');
    assert.deepEqual(partJson.reasoning, { title: "Showing visits", text: "I checked the patient's rec" });
    assert.equal(partJson.complete, false);

    assert.equal(splitReasoning("Plain reply").reasoning, undefined);
    assert.equal(splitReasoning("<reaso").complete, false);
});

test("justification is read from tagged and JSON replies", async () => {
    const { splitReasoning, readA2UIEnvelope } = await import("../src/a2ui/envelope.ts");
    const t = splitReasoning('<reasoning title="Visits">I checked the records.</reasoning>\n<justification>A table compares dates best.</justification>\nAnswer here');
    assert.deepEqual(t.reasoning, { title: "Visits", text: "I checked the records.", justification: "A table compares dates best." });
    assert.equal(t.rest, "Answer here");
    const partial = splitReasoning('<reasoning>I checked.</reasoning><justif');
    assert.equal(partial.complete, false);
    const j = splitReasoning('{"text_fallback":"x","reasoning":{"title":"T","text":"Did it.","justification":"Fits best."},"a2ui_operations":[');
    assert.equal(j.reasoning.justification, "Fits best.");
    const env = readA2UIEnvelope(JSON.stringify({ text_fallback: "x", reasoning: { text: "a", justification: "b" }, a2ui_operations: [{ updateComponents: { surfaceId: "s1", components: [{ id: "root", component: "SimpleList", items: ["a"] }] } }] }));
    assert.equal(env.reasoning.justification, "b");
});
