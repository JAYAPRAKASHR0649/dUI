import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { CopilotKitCore, ProxiedCopilotRuntimeAgent } from "@copilotkit/core";
import { EventType } from "@ag-ui/core";

import {
    COPILOTKIT_CONFIG,
    classifyTransportError,
    resolveTransportConfig,
    sanitizeDiagnosticMessage,
} from "../src/transport.ts";
import { getPatientDisplayContext } from "../src/useClinicalContext.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

test("resolveTransportConfig enforces Cloud-only endpoint and credentials", () => {
    const valid = resolveTransportConfig({});
    assert.equal(valid.error, null);
    assert.equal(valid.transport, "cloud");
    assert.equal(valid.cloudUrl, COPILOTKIT_CONFIG.cloudUrl);
    assert.equal(valid.agentId, COPILOTKIT_CONFIG.agentId);

    const rejectDirect = resolveTransportConfig({ transport: "direct" });
    assert.match(rejectDirect.error ?? "", /Direct agent transport is disabled/i);

    const rejectOutSystemsUrl = resolveTransportConfig({
        cloudUrl: "https://luvelo-af-1-dev.outsystems.app/PatientCareAgent/rest/AGUIAdapter/RunAgent",
    });
    assert.match(rejectOutSystemsUrl.error ?? "", /Only the configured CopilotKit Cloud endpoint URL/i);

    const rejectEmptyAgent = resolveTransportConfig({ agentId: "   " });
    assert.match(rejectEmptyAgent.error ?? "", /Agent ID is missing/i);

    const rejectWrongAgent = resolveTransportConfig({ agentId: "other-agent" });
    assert.match(rejectWrongAgent.error ?? "", /Only the configured CopilotKit Cloud agent/i);

    const rejectEmptyKey = resolveTransportConfig({ publicApiKey: "" });
    assert.match(rejectEmptyKey.error ?? "", /public API key is missing/i);
});

test("classifyTransportError categorizes all failure modes safely without leaking secrets", () => {
    assert.equal(classifyTransportError({ status: 400 }).code, "HTTP_400");
    assert.equal(classifyTransportError({ status: 401 }).code, "HTTP_401");
    assert.equal(classifyTransportError({ status: 403 }).code, "HTTP_403");
    assert.equal(classifyTransportError({ status: 408 }).code, "TIMEOUT");
    assert.equal(classifyTransportError({ status: 429 }).code, "HTTP_429");
    assert.equal(classifyTransportError({ status: 503 }).code, "HTTP_503");
    assert.equal(classifyTransportError(new Error("Request timed out")).code, "TIMEOUT");
    assert.equal(classifyTransportError(new TypeError("Failed to fetch")).code, "NETWORK_ERROR");
    assert.equal(classifyTransportError(new Error("SSE stream unexpected end")).code, "STREAM_INTERRUPTED");
    assert.equal(classifyTransportError(new Error("Invalid AG-UI JSON event")).code, "INVALID_AGUI_RESPONSE");

    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    const classifiedAbort = classifyTransportError(abortErr);
    assert.equal(classifiedAbort.code, "ABORTED");
    assert.equal(classifiedAbort.isAbort, true);

    const scrubbed = sanitizeDiagnosticMessage(
        new Error("Auth failed with key ck_pub_secret123 and Bearer jwt.token.value")
    );
    assert.equal(scrubbed.includes("ck_pub_secret123"), false);
    assert.equal(scrubbed.includes("jwt.token.value"), false);
    assert.match(scrubbed, /\[REDACTED_KEY\]/);
});

test("getPatientDisplayContext validates matching PatientId and VisitId and rejects mismatches", () => {
    const validContext = {
        contextVersion: 1,
        application: "Sandbox_Solverines",
        screen: "OpenGuiTest",
        screenTitle: "OpenGuiTest",
        activeTab: "",
        data: {
            patientDetails: [{
                LocalPatient: {
                    Id: "101",
                    DisplayName: "Synthetic Patient",
                    HealthID: "HID-101",
                    Phone1: "555-0100",
                    Birthdate: "1990-01-01",
                    GenderId: "1",
                },
            }],
            visitDetails: [{
                LocalVisit: {
                    Id: "501",
                    PatientId: "101",
                    DateTime: "2026-12-09T10:00:00Z",
                },
            }],
        },
    };
    const resolved = getPatientDisplayContext(validContext);
    assert.equal(resolved?.patientId, "101");
    assert.equal(resolved?.visitId, "501");
    assert.equal(resolved?.healthId, "HID-101");

    const mismatchedContext = {
        ...validContext,
        data: {
            ...validContext.data,
            visitDetails: [{ LocalVisit: { Id: "501", PatientId: "999", DateTime: "2026-12-09T10:00:00Z" } }],
        },
    };
    assert.equal(getPatientDisplayContext(mismatchedContext), null);
});

test("ProxiedCopilotRuntimeAgent handles HTTP 401 and RUN_ERROR / interrupted streams cleanly", async () => {
    const failingAgent = new ProxiedCopilotRuntimeAgent({
        runtimeUrl: COPILOTKIT_CONFIG.cloudUrl,
        agentId: COPILOTKIT_CONFIG.agentId,
        transport: "single",
        credentials: "omit",
        fetch: async () => new Response("Unauthorized", { status: 401 }),
    });

    let caughtError = null;
    await new Promise((resolve) => {
        failingAgent.run({
            threadId: "t2",
            runId: "r2",
            tools: [],
            context: [],
            forwardedProps: {},
            state: {},
            messages: [{ id: "u2", role: "user", content: "Hello" }],
        }).subscribe({
            error: (err) => {
                caughtError = err;
                resolve();
            },
            complete: resolve,
        });
    });

    assert.ok(caughtError);
    assert.equal(classifyTransportError(caughtError).code, "HTTP_401");

    const errorEventStream = [
        { type: EventType.RUN_STARTED, threadId: "t3", runId: "r3" },
        { type: EventType.RUN_ERROR, message: "LLM timeout while generating tool arguments" },
    ]
        .map((ev) => `data: ${JSON.stringify(ev)}\n\n`)
        .join("");

    const runErrorAgent = new ProxiedCopilotRuntimeAgent({
        runtimeUrl: COPILOTKIT_CONFIG.cloudUrl,
        agentId: COPILOTKIT_CONFIG.agentId,
        transport: "single",
        credentials: "omit",
        fetch: async () => new Response(errorEventStream, {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
        }),
    });

    const received = [];
    await new Promise((resolve, reject) => {
        runErrorAgent.run({
            threadId: "t3",
            runId: "r3",
            tools: [],
            context: [],
            forwardedProps: {},
            state: {},
            messages: [{ id: "u3", role: "user", content: "Dashboard" }],
        }).subscribe({
            next: (ev) => received.push(ev),
            error: reject,
            complete: resolve,
        });
    });

    const errEv = received.find((e) => e.type === EventType.RUN_ERROR);
    assert.ok(errEv);
    assert.equal(classifyTransportError(new Error(errEv.message)).code, "TIMEOUT");
});

test("ProxiedCopilotRuntimeAgent preserves multimodal attachments and applies messageFilter on last user message", async () => {
    let sentBody = null;
    const sse = [
        { type: EventType.RUN_STARTED, threadId: "t4", runId: "r4" },
        { type: EventType.RUN_FINISHED, threadId: "t4", runId: "r4" },
    ]
        .map((ev) => `data: ${JSON.stringify(ev)}\n\n`)
        .join("");

    const agent = new ProxiedCopilotRuntimeAgent({
        runtimeUrl: COPILOTKIT_CONFIG.cloudUrl,
        agentId: COPILOTKIT_CONFIG.agentId,
        transport: "single",
        credentials: "omit",
        messageFilter: (messages) => messages.map((msg, idx) => (
            idx === messages.length - 1 && msg.role === "user" && Array.isArray(msg.content)
                ? { ...msg, content: [{ type: "text", text: "[SCREEN_PATIENT_CONTEXT]{\"PatientHealthId\":\"HID-1\"}[/SCREEN_PATIENT_CONTEXT]\n\n" }, ...msg.content] }
                : msg
        )),
        fetch: async (_url, init) => {
            sentBody = JSON.parse(init.body);
            return new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } });
        },
    });

    await new Promise((resolve, reject) => {
        agent.run({
            threadId: "t4",
            runId: "r4",
            tools: [],
            context: [],
            forwardedProps: {},
            state: {},
            messages: [{
                id: "u4",
                role: "user",
                content: [{ type: "data", value: "base64sample", mimeType: "application/pdf" }],
            }],
        }).subscribe({ error: reject, complete: resolve });
    });

    const outboundParts = sentBody.body.messages[0].content;
    assert.equal(Array.isArray(outboundParts), true);
    assert.match(outboundParts[0].text, /\[SCREEN_PATIENT_CONTEXT\]/);
    assert.equal(outboundParts[1].mimeType, "application/pdf");
});

test("Built dist/copilotkit.js bundle exposes CopilotKitEmbed and removes Open Generative UI, OpenUI Lang, and direct OutSystems URLs", () => {
    const bundlePath = path.join(projectRoot, "dist", "copilotkit.js");
    const bundle = fs.readFileSync(bundlePath, "utf8");

    assert.equal(bundle.includes("luvelo-af-1-dev"), false);
    assert.equal(bundle.includes("AGUIAdapter/RunAgent"), false);
    assert.equal(bundle.includes("[A2UI DEBUG]"), false);
    assert.equal(bundle.includes("luveloCatalog"), false);
    assert.equal(bundle.includes("GetPatientDetailsAPI"), false);
    assert.equal(bundle.includes("A2UIResponse"), false);
    assert.equal(bundle.includes("OpenUIResponse"), false);
    assert.equal(bundle.includes("readA2UI"), false);
    assert.equal(bundle.includes("readOpenUI"), false);
    assert.equal(bundle.includes("openUILibrary"), false);
    assert.equal(bundle.includes("openui-lang"), false);

    assert.equal(bundle.includes("CopilotKitEmbed"), true);
    assert.equal(bundle.includes("mountValidation"), true);
    assert.equal(bundle.includes("unmountValidation"), true);
    assert.equal(bundle.includes("e.mount="), true);
    assert.equal(bundle.includes("e.unmount="), true);
    assert.equal(bundle.includes("e.setContext="), true);
    assert.equal(bundle.includes("e.getOpenUIPrompt="), false);
    assert.equal(bundle.includes("designSkill:"), false);
    assert.equal(bundle.includes("LuveloOpenGenerativeUIActivity"), false);
    assert.equal(bundle.includes("luvelo.app/a2ui/catalogs/generic/v1"), true);
    assert.equal(bundle.includes("la-tl-dot"), true);
    assert.equal(bundle.includes("https://api.cloud.copilotkit.ai/copilotkit/v1"), true);
});

test("A2UI catalog defines Card, Accordion, ProgressCircle and Timeline", async () => {
    const { luveloA2uiDefinitions, LUVELO_A2UI_COMPONENT_NAMES } = await import("../src/a2ui/definitions.ts");
    for (const name of ["Card", "Accordion", "ProgressCircle", "Timeline", "Column", "PieChart", "DonutChart", "BarChart", "LineChart", "AreaChart", "ColumnChart", "DataTable", "DataList", "SimpleList", "BulletList", "NumberedList", "Tabs", "Alert", "KeyValue", "ProgressBar", "SearchList"]) {
        assert.equal(LUVELO_A2UI_COMPONENT_NAMES.includes(name), true, name);
    }
    assert.equal(luveloA2uiDefinitions.ProgressCircle.props.safeParse({ value: 75 }).success, true);
    assert.equal(luveloA2uiDefinitions.Timeline.props.safeParse({ items: [{ date: "12 Dec 2026", title: "Event One" }] }).success, true);
    assert.equal(luveloA2uiDefinitions.Card.props.safeParse({}).success, false);
});

test("readA2UIEnvelope parses the agent envelope with new component names and rejects old ones", async () => {
    const { readA2UIEnvelope } = await import("../src/a2ui/envelope.ts");
    const ok = JSON.stringify({
        api_name: "GetPatientVisitsAPI",
        text_fallback: "2 visits found.",
        a2ui_operations: [
            { version: "v0.9", createSurface: { surfaceId: "s1", catalogId: "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json" } },
            { version: "v0.9", updateComponents: { surfaceId: "s1", components: [{ id: "root", component: "Timeline", items: [{ date: "2024-05-07", title: "Visit 951" }] }] } },
        ],
    });
    const env = readA2UIEnvelope(ok);
    assert.ok(env);
    assert.equal(env.apiName, "GetPatientVisitsAPI");
    assert.equal(env.operations[0].createSurface.catalogId, "https://luvelo.app/a2ui/catalogs/generic/v1");
    assert.ok(readA2UIEnvelope("```json\n" + ok + "\n```"));
    assert.equal(readA2UIEnvelope(ok.replace('"Timeline"', '"TagTable"')), null);
    assert.equal(readA2UIEnvelope("Plain answer\nAPI Name: MedicalQuestion"), null);

    const noRoot = readA2UIEnvelope(ok.replace('"id":"root"', '"id":"t1"'));
    assert.equal(noRoot.operations[1].updateComponents.components[0].id, "root");
});

test("readA2UIEnvelope repairs LLM bracket mistakes and never leaks raw JSON", async () => {
    const { readA2UIEnvelope, repairJson, looksLikeA2UIEnvelope, readA2UIFallbackText } = await import("../src/a2ui/envelope.ts");
    // Exact failing reply from production: extra "}" before "]" and a missing "]".
    const broken = '{"api_name":"GetPatientVisitsAPI","text_fallback":"Here is the patient visit history in a search list format.","a2ui_operations":[{"version":"v0.9","createSurface":{"surfaceId":"s1","catalogId":"https://luvelo.app/a2ui/catalogs/generic/v1"}},{"version":"v0.9","updateComponents":{"surfaceId":"s1","components":[{"id":"root","component":"SearchList","title":"Patient Visit History","items":[{"title":"Visit ID: 1878","subtitle":"Check-In: November 25, 2026"},{"title":"Visit ID: 951","subtitle":"Check-In: May 7, 2024, 05:48 AM"}]}}]}}]}';
    const env = readA2UIEnvelope(broken);
    assert.ok(env, "broken envelope should be repaired");
    const comps = env.operations[1].updateComponents.components;
    assert.equal(comps[0].component, "SearchList");
    assert.equal(comps[0].items.length, 2);

    // Trailing commas, missing closers, brackets inside strings stay intact.
    assert.deepEqual(JSON.parse(repairJson('{"a":[1,2,],"b":"x ] } ,]"')), { a: [1, 2], b: "x ] } ,]" });

    // Unrenderable envelope: show text_fallback, never JSON.
    const unknown = '{"api_name":"x","text_fallback":"Plain answer.","a2ui_operations":[{"updateComponents":{"components":[{"id":"root","component":"Nope"}]}}]}';
    assert.equal(readA2UIEnvelope(unknown), null);
    assert.equal(looksLikeA2UIEnvelope(unknown), true);
    assert.equal(readA2UIFallbackText(unknown), "Plain answer.");
    assert.equal(readA2UIFallbackText('{"text_fallback":"Cut off', ), "Cut off");
    assert.equal(readA2UIFallbackText('{"a2ui_operations":[garbage'), "I couldn't display this view. Please ask again.");
});

test("A2UI catalog accepts the List and SearchTable components", async () => {
    const { readA2UIEnvelope } = await import("../src/a2ui/envelope.ts");
    const { luveloA2uiDefinitions } = await import("../src/a2ui/definitions.ts");
    for (const [name, props] of [
        ["List", { items: [{ title: "Visit 1878", subtitle: "Check-in 06:49", meta: "2026-11-25" }] }],
        ["SearchTable", { columns: ["Visit ID", "Check-In"], rows: [{ cells: ["1878", "06:49"] }] }],
    ]) {
        assert.ok(luveloA2uiDefinitions[name].props.safeParse(props).success, name);
        const env = readA2UIEnvelope(JSON.stringify({ text_fallback: "x", a2ui_operations: [{ updateComponents: { surfaceId: "s1", components: [{ id: "root", component: name, ...props }] } }] }));
        assert.ok(env, name);
    }
});

test("readA2UIEnvelope hoists inline Tabs content into referenced components", async () => {
    const { readA2UIEnvelope } = await import("../src/a2ui/envelope.ts");
    const data = [{ label: "Jan", value: 1 }, { label: "Feb", value: 2 }];
    const env = readA2UIEnvelope(JSON.stringify({ text_fallback: "fb", a2ui_operations: [
        { version: "v0.9", createSurface: { surfaceId: "s1", catalogId: "x" } },
        { version: "v0.9", updateComponents: { surfaceId: "s1", components: [
            { id: "root", component: "Tabs", tabs: [
                { label: "Line", child: { component: "LineChart", data } },
                { label: "Both", children: [{ component: "AreaChart", data }, { component: "BarChart", data }] },
            ] },
        ] } },
    ] }));
    assert.ok(env);
    const comps = env.operations[1].updateComponents.components;
    const tabs = comps.find((c) => c.id === "root").tabs;
    const byId = new Map(comps.map((c) => [c.id, c]));
    assert.equal(byId.get(tabs[0].child).component, "LineChart");
    assert.equal(byId.get(tabs[1].child).component, "Column");
    assert.deepEqual(byId.get(tabs[1].child).children.map((id) => byId.get(id).component), ["AreaChart", "BarChart"]);
});

test("readA2UIEnvelope normalizes Accordion sections with alternate keys and inline content", async () => {
    const { readA2UIEnvelope } = await import("../src/a2ui/envelope.ts");
    const env = readA2UIEnvelope(JSON.stringify({ text_fallback: "fb", a2ui_operations: [
        { version: "v0.9", createSurface: { surfaceId: "s1", catalogId: "x" } },
        { version: "v0.9", updateComponents: { surfaceId: "s1", components: [
            { id: "root", component: "Accordion", sections: [
                { title: "Notes", content: "Stable." },
                { title: "Meds", child: { component: "DataTable", columns: ["Drug"], rows: [{ cells: ["A"] }] } },
            ] },
        ] } },
    ] }));
    assert.ok(env);
    const comps = env.operations[1].updateComponents.components;
    const items = comps.find((c) => c.id === "root").items;
    assert.deepEqual(items[0], { heading: "Notes", body: "Stable." });
    assert.equal(comps.find((c) => c.id === items[1].child).component, "DataTable");
});

test("patient details get an avatar card by default", async () => {
    const { readA2UIEnvelope } = await import("../src/a2ui/envelope.ts");
    const wrap = (c) => readA2UIEnvelope(JSON.stringify({ text_fallback: "fb", a2ui_operations: [
        { version: "v0.9", createSurface: { surfaceId: "s1", catalogId: "x" } },
        { version: "v0.9", updateComponents: { surfaceId: "s1", components: [c] } }] })).operations[1].updateComponents.components[0];
    // Card without avatar -> initials of the name row, name becomes the title
    const a = wrap({ id: "root", component: "Card", title: "Patient Details", rows: [{ label: "Name", value: "John Smith" }, { label: "Age", value: "54" }] });
    assert.equal(a.avatar, "John Smith");
    assert.equal(a.title, "John Smith");
    assert.equal(a.subtitle, "Patient Details");
    assert.deepEqual(a.rows, [{ label: "Age", value: "54" }]);
    // KeyValue patient details stay a key-value card
    const b = wrap({ id: "root", component: "KeyValue", title: "Patient", pairs: [{ label: "Patient Name", value: "Ann Lee" }, { label: "Gender", value: "F" }] });
    assert.equal(b.component, "KeyValue");
    // Card titled with the name already -> initials avatar
    const c = wrap({ id: "root", component: "Card", title: "John Smith", rows: [{ label: "DOB", value: "1970-01-01" }] });
    assert.equal(c.avatar, "initials");
    // Agent-chosen avatar and unrelated KeyValue are untouched
    assert.equal(wrap({ id: "root", component: "Card", title: "X", avatar: "https://y", rows: [{ label: "Age", value: "1" }] }).avatar, "https://y");
    assert.equal(wrap({ id: "root", component: "KeyValue", pairs: [{ label: "Viral load", value: "<50" }] }).component, "KeyValue");
});

test("getPatientDisplayContext shows a Health ID only card without inventing patient data", () => {
    const resolved = getPatientDisplayContext({
        contextVersion: 1, application: "OPD", screen: "", screenTitle: "Visit Details",
        activeTab: "", patientHealthId: "TEST001", data: {},
    });
    assert.equal(resolved?.healthId, "TEST001");
    assert.equal(resolved?.displayName, "");
    assert.equal(resolved?.phoneNumber, "");
    assert.equal(resolved?.visitId, "");
    assert.equal(getPatientDisplayContext({
        contextVersion: 1, application: "OPD", screen: "", screenTitle: "", activeTab: "",
        patientHealthId: "", data: {},
    }), null);
});

test("getPatientDisplayContext shows the full card from patient details without a visit", () => {
    const resolved = getPatientDisplayContext({
        contextVersion: 1, application: "OPD", screen: "", screenTitle: "Visit Details",
        patientHealthId: "TEST001",
        data: { patientDetails: [{ LocalPatient: { Id: "1001", FirstName: "Test", LastName: "Patient", HealthID: "TEST001", Phone1: "9876543210" } }] },
    });
    assert.equal(resolved?.displayName, "Test Patient");
    assert.equal(resolved?.phoneNumber, "9876543210");
    assert.equal(resolved?.visitId, "");
});
