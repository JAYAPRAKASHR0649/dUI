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
