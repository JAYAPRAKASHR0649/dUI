import test from "node:test";
import assert from "node:assert/strict";
import { parseDxgptEvent } from "../src/dxgpt.ts";

test("progress frame inside hub envelope", () => {
    const frame = JSON.stringify({ type: "message", data: JSON.stringify({ type: "progress", percentage: 40 }) });
    assert.deepEqual(parseDxgptEvent(frame), { kind: "progress", label: "Analysing attachment... 40%" });
});
test("ready frame", () => {
    assert.equal(parseDxgptEvent({ type: "preprocessing", status: "ready" }).kind, "ready");
});
test("result frame parses JSON data", () => {
    const ev = parseDxgptEvent(JSON.stringify({ type: "result", status: "success", data: JSON.stringify([{ diagnosis: "Flu" }]) }));
    assert.equal(ev.kind, "result");
    assert.deepEqual(ev.result, [{ diagnosis: "Flu" }]);
});
test("failed and empty results are errors", () => {
    assert.equal(parseDxgptEvent({ type: "result", status: "failed" }).kind, "error");
    assert.equal(parseDxgptEvent({ type: "success", data: "" }).kind, "error");
    assert.equal(parseDxgptEvent({ type: "error" }).kind, "error");
});
test("unknown frame is ignored", () => {
    assert.equal(parseDxgptEvent("not json").kind, "other");
    assert.equal(parseDxgptEvent({ type: "ack" }).kind, "other");
});
test("description from progress and ready frames", () => {
    assert.equal(parseDxgptEvent({ type: "progress", percentage: 10, data: JSON.stringify({ description: " Fever, cough " }) }).description, "Fever, cough");
    assert.equal(parseDxgptEvent({ type: "preprocessing", status: "ready", description: "Rash" }).description, "Rash");
    assert.equal(parseDxgptEvent({ type: "progress" }).description, undefined);
});
