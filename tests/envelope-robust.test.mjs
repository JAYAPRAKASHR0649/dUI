import test from "node:test";
import assert from "node:assert/strict";
import { readA2UIEnvelope, readA2UIFallbackText, looksLikeA2UIEnvelope, splitReasoning } from "../src/a2ui/envelope.ts";

const env = {
    api_name: "GetPatientVisitsAPI",
    text_fallback: "4 visits found.",
    reasoning: { title: "Showing visit history", text: "I checked the patient's records and found 4 visits.", justification: "A timeline shows the order {of} visits." },
    a2ui_operations: [
        { version: "v0.9", createSurface: { surfaceId: "s1", catalogId: "x" } },
        { version: "v0.9", updateComponents: { surfaceId: "s1", components: [{ id: "root", component: "Timeline", title: "Visit History", items: [{ date: "2026-11-25", title: "Visit 1878" }] }] } },
    ],
};
const json = JSON.stringify(env);

const cases = {
    "plain JSON": json,
    "API Name line after": `${json}\nAPI Name: GetPatientVisitsAPI`,
    "text before": `Here is the visit history:\n${json}`,
    "fenced": "```json\n" + json + "\n```",
    "fenced with text after": "```json\n" + json + "\n```\nAPI Name: GetPatientVisitsAPI",
    "reasoning tags before": `<reasoning title="Visits">I checked.</reasoning>\n<justification>Timeline fits.</justification>\n${json}`,
    "pretty printed": JSON.stringify(env, null, 2) + "\n\nAPI Name: GetPatientVisitsAPI",
};

for (const [name, raw] of Object.entries(cases)) {
    test(`envelope renders: ${name}`, () => {
        const body = splitReasoning(raw).rest;
        assert.ok(looksLikeA2UIEnvelope(body), "not detected");
        const e = readA2UIEnvelope(body);
        assert.ok(e, "rejected");
        assert.equal(e.operations[1].updateComponents.components[0].component, "Timeline");
    });
}

test("reasoning is read when the envelope follows other text", () => {
    assert.equal(splitReasoning(`Here you go:\n${json}`).reasoning?.title, "Showing visit history");
});

test("fallback text is still found in a broken envelope with text after it", () => {
    assert.equal(readA2UIFallbackText('{"text_fallback":"4 visits found.","a2ui_operations":[{"bad"\nAPI Name: X'), "4 visits found.");
});
