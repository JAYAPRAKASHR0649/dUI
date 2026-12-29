import { APP_CONFIG } from "./config";
import {
    Component,
    createContext,
    useContext,
    useState,
    useRef,
    useEffect,
    useCallback,
    useMemo,
    type ComponentProps,
    type ReactNode,
} from "react";
import {
    CopilotKitProvider,
    CopilotChat,
    CopilotChatInput,
    CopilotChatView,
    CopilotChatMessageView,
    CopilotChatAttachmentQueue,
    useAgent,
    useAgentContext,
    useCopilotKit,
    type CopilotKitCoreErrorCode,
} from "@copilotkit/react-core/v2";
import {
    COPILOTKIT_CONFIG,
    classifyTransportError,
    resolveTransportConfig,
    sanitizeDiagnosticMessage,
    type TransportMode,
} from "./transport";
import { luveloA2uiCatalog } from "./a2ui/catalog";
import A2UISkeleton from "./a2ui/A2UISkeleton";
import A2UIMessage, { readA2UIEnvelope, type A2UIEnvelope } from "./a2ui/A2UIMessage";
import { dataToEnvelope, looksLikeA2UIEnvelope, readA2UIFallbackText } from "./a2ui/envelope";
import { ReasoningPanel, ReplyTiming, splitReasoning, splitReasoningFinal, type Reasoning } from "./a2ui/reasoning";
import { liveSteps } from "./a2ui/liveSteps";
import { useClinicalContext } from "./useClinicalContext";
import PatientContextCard from "./components/PatientContextCard";
import WelcomeScreen from "./components/WelcomeScreen";
import ChatHistorySidebar, { ChatOpeningLoader, useChatHistory } from "./components/ChatHistory";
import SpeechToTextButton from "./components/SpeechToTextButton";
import MedicalQuestionResults from "./components/MedicalQuestionResults";
import FollowUpQuestions from "./components/FollowUpQuestions";
import DiagnosisResults from "./components/DiagnosisResults";
import { parseAgentResponse } from "./components/diagnosisParsers";
import { dxgptSession, openDxgptSocket, type DxgptConnection } from "./dxgpt";
import "@copilotkit/react-core/v2/styles.css";
import "./App.css";
import "./AttachmentProgress.css";
import "./ChatPolish.css";
import "./components/PatientHeader.css";
const AGENT_ID = COPILOTKIT_CONFIG.agentId;
type ChatInputProps = ComponentProps<typeof CopilotChatInput>;
type ChatViewProps = ComponentProps<typeof CopilotChatView>;
type ChatMessage = NonNullable<ChatViewProps["messages"]>[number];
type MessageFilter = NonNullable<ComponentProps<typeof CopilotKitProvider>["messageFilter"]>;
interface DiagnosisItem {
    diagnosis?: string;
    description?: string;
    symptoms_in_common?: string[];
    symptoms_not_in_common?: string[];
}
function parseJSON(value: unknown): unknown {
    if (typeof value !== "string")
        return value;
    try {
        return JSON.parse(value);
    }
    catch {
        return value;
    }
}
function asObject(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => { const dataUrl = reader.result as string; resolve(dataUrl.substring(dataUrl.indexOf(",") + 1)); };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}
/** True when a message carries a file (an attachment turn). */
function hasFilePart(message: { content?: unknown }): boolean {
    return Array.isArray(message.content) && message.content.some((part) => asObject(part).type !== "text");
}
function formatFinalResult(value: unknown): string {
    const parsed = parseJSON(value);
    if (typeof parsed === "string")
        return parsed;
    if (parsed == null)
        return "No analysis result was received.";
    const object = asObject(parsed);
    const items = Array.isArray(parsed) ? parsed : Array.isArray(object.data) ? object.data : null;
    if (items && items.length > 0 && items.every(item => typeof asObject(item).diagnosis === "string")) {
        let output = "";
        items.forEach((rawItem, index) => {
            const item = rawItem as DiagnosisItem;
            output += `### ${index + 1}. ${item.diagnosis}\n\n`;
            if (item.description)
                output += item.description + "\n\n";
            if (Array.isArray(item.symptoms_in_common) && item.symptoms_in_common.length) {
                output += "**Matching symptoms:**\n\n";
                item.symptoms_in_common.forEach(symptom => { output += `- ${symptom}\n`; });
                output += "\n";
            }
            if (Array.isArray(item.symptoms_not_in_common) && item.symptoms_not_in_common.length) {
                output += "**Non-matching symptoms:**\n\n";
                item.symptoms_not_in_common.forEach(symptom => { output += `- ${symptom}\n`; });
                output += "\n";
            }
            output += "---\n\n";
        });
        return output;
    }
    for (const field of ["response", "answer", "message", "text", "content"]) {
        const text = object[field];
        if (typeof text === "string" && text.trim())
            return text;
    }
    if (object.data != null)
        return formatFinalResult(object.data);
    return "```json\n" + JSON.stringify(parsed, null, 2) + "\n```";
}
// Render from display copies only. Agent history is never modified.
/** Luvelo brand mark: two crossed capsules with four corner dots. */
function LuveloLogo({ size = 30 }: { size?: number }) {
    return (
                            <svg width={size} height={size} viewBox="0 0 100 100" fill="none" strokeWidth="6" strokeLinecap="round">
                                {/* "\\" capsule: red top-left half, yellow bottom-right half */}
                                <g transform="rotate(45 50 50)">
                                    <path d="M50 30 H35 a20 20 0 0 0 0 40 H50" stroke="#EF3B36" />
                                    <path d="M50 30 H65 a20 20 0 0 1 0 40 H50" stroke="#F5C531" />
                                </g>
                                {/* "/" capsule: dark blue top-right half, light blue bottom-left half */}
                                <g transform="rotate(-45 50 50)">
                                    <path d="M50 30 H35 a20 20 0 0 0 0 40 H50" stroke="#1E9BEA" />
                                    <path d="M50 30 H65 a20 20 0 0 1 0 40 H50" stroke="#0A5EA8" />
                                </g>
                                <circle cx="14" cy="14" r="9" fill="#EF3B36" />
                                <circle cx="86" cy="14" r="9" fill="#0A5EA8" />
                                <circle cx="14" cy="86" r="9" fill="#1E9BEA" />
                                <circle cx="86" cy="86" r="9" fill="#F5C531" />
                            </svg>
    );
}

/**
 * Reasoning for a reply that arrived without any: a short, plain explanation
 * based on the kind of reply, so every answer is preceded by reasoning.
 */
function fallbackReasoning(body: string, isLocalReply: boolean): Reasoning {
    if (isLocalReply) return { title: "Handling your request", text: "I could not complete this request, so I am letting you know what happened.", justification: "Telling you right away lets you retry or continue without waiting." };
    const envelope = readA2UIEnvelope(body);
    if (envelope) {
        const summary = envelope.textFallback.replace(/\n?API Name:[^\n]*\s*$/i, "").trim();
        return { title: "Preparing your view", justification: "A structured view makes the details quicker to scan and compare than plain text.", text: summary ? `I gathered the details you asked for and arranged them for easy reading. ${summary}` : "I gathered the details you asked for and arranged them for easy reading." };
    }
    const kind = parseAgentResponse(body).apiName;
    if (kind === "diagnosis") return { title: "Reviewing the clinical picture", text: "I reviewed the clinical description and prepared the most likely diagnoses for your review.", justification: "Listing the likely diagnoses with matching and missing symptoms helps you decide what to check next." };
    if (kind === "attachment") return { title: "Reviewing the attached file", text: "I read the attached file and summarised the clinically relevant findings.", justification: "Pulling out the key findings saves you reading the whole document." };
    if (kind === "followupquestions") return { title: "Gathering more details", text: "I need a little more information to narrow this down, so I prepared a few follow-up questions.", justification: "Your answers will make the next result more accurate." };
    if (kind === "medicalquestion") return { title: "Answering a medical question", text: "I looked up your question in the clinical reference and kept the answer short.", justification: "A short, direct answer is easiest to use during care." };
    if (kind === "hypothesis") return { title: "Exploring a possible condition", text: "I looked more closely at the condition you selected and summarised what supports or argues against it.", justification: "Weighing the evidence for one condition helps confirm or rule it out." };
    return { title: "Answering your message", text: "I read your message and prepared a reply.", justification: "This answers what you asked as directly as possible." };
}

function getDisplayResponse(raw: string) {
    const parsed = parseAgentResponse(raw);
    const clean = parsed.cleanContent
        .split("\n")
        .filter((line) => {
            const normalized = line.trim().replace(/[*_#]/g, "").trim();
            return !/^API\s*Name\s*:/i.test(normalized);
        })
        .join("\n")
        .trim();

    return { ...parsed, cleanContent: clean };
}

// Keep the toolbar component stable while the chat input value changes.
const SpeechToolbarContext = createContext<{
    onAddFile?: () => void;
    onTranscription: (text: string) => void;
    disabled: boolean;
    active: boolean;
    scope: string;
}>({ onTranscription: () => {}, disabled: true, active: false, scope: "" });

function SpeechToolbar() {
    const { onAddFile } = useContext(SpeechToolbarContext);

    return (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <button
                type="button"
                className="lv-attachment-button"
                aria-label="Attach file"
                disabled={!onAddFile}
                onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onAddFile?.();
                }}
            >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                </svg>
            </button>
        </div>
    );
}

// Keep the microphone next to the native CopilotKit send button.
function SpeechSendToolbar(
    props: ComponentProps<typeof CopilotChatInput.SendButton>
) {
    const { onTranscription, disabled, active, scope } = useContext(SpeechToolbarContext);

    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {active && (
                <SpeechToTextButton
                    key={scope}
                    onTranscription={onTranscription}
                    disabled={disabled}
                />
            )}
            <CopilotChatInput.SendButton {...props} />
        </div>
    );
}

const SpeechVisibilityContext = createContext({ active: false, scope: "" });

const AttachmentProgressContext = createContext({
    isProcessing: false,
    progressLabel: "",
});

const ChatErrorContext = createContext("");

interface WelcomeInputControls {
    prepareDraft: (text: string) => void;
    openAttachment: () => void;
}

interface ChatInputBridge {
    isBusy: boolean;
    canEdit: () => boolean;
    registerWelcomeControls: (controls: WelcomeInputControls) => () => void;
    submitUserMessage: (runSubmit: () => Promise<void>) => Promise<boolean>;
}

const ChatInputBridgeContext = createContext<ChatInputBridge | null>(null);

function LuveloChatInput(props: ChatInputProps) {
    const bridge = useContext(ChatInputBridgeContext);
    const { active, scope } = useContext(SpeechVisibilityContext);
    const [localDraft, setLocalDraft] = useState("");
    const { value: propsValue, onChange: onChangeProp, onAddFile: onAddFileProp, onSubmitMessage: onSubmitProp, isRunning } = props;
    const controlled = typeof propsValue === "string" && typeof onChangeProp === "function";
    const draft = controlled ? propsValue : localDraft;
    const draftRef = useRef(draft);
    const changeRef = useRef<(value: string) => void>(() => {});
    const addFileRef = useRef(onAddFileProp);

    useEffect(() => {
        draftRef.current = draft;
    }, [draft]);

    useEffect(() => {
        addFileRef.current = onAddFileProp;
    }, [onAddFileProp]);

    useEffect(() => {
        changeRef.current = (value) => {
            draftRef.current = value;
            if (!controlled) setLocalDraft(value);
            onChangeProp?.(value);
        };
    }, [controlled, onChangeProp]);

    useEffect(() => {
        if (!bridge) return;
        return bridge.registerWelcomeControls({
            prepareDraft: (text: string) => {
                if (bridge.canEdit()) {
                    const previous = draftRef.current.trim();
                    changeRef.current(previous ? previous + "\n" + text : text);
                }
            },
            openAttachment: () => {
                if (bridge.canEdit()) {
                    addFileRef.current?.();
                }
            },
        });
    }, [bridge]);

    const busy = Boolean(bridge?.isBusy);

    return (
        <SpeechToolbarContext.Provider
            value={{
                onAddFile: onAddFileProp
                    ? () => {
                          if (!bridge || bridge.canEdit()) onAddFileProp();
                      }
                    : undefined,
                onTranscription: (text: string) => {
                    const previous = draftRef.current.trim();
                    changeRef.current(previous ? previous + " " + text : text);
                },
                disabled: Boolean(isRunning) || busy,
                active,
                scope,
            }}
        >
            <CopilotChatInput
                {...props}
                value={draft}
                onChange={(value) => changeRef.current(value)}
                onSubmitMessage={async (...args) => {
                    if (bridge && !bridge.canEdit()) return;
                    if (!controlled) changeRef.current("");
                    await beforeSendRef.current();
                    if (!bridge) {
                        await onSubmitProp?.(...args);
                        return;
                    }
                    await bridge.submitUserMessage(async () => {
                        await onSubmitProp?.(...args);
                    });
                }}
                addMenuButton={SpeechToolbar}
                sendButton={SpeechSendToolbar}
            />
        </SpeechToolbarContext.Provider>
    );
}

function ChatErrorBanner() {
    const message = useContext(ChatErrorContext);
    if (!message) return null;

    return (
        <div
            role="alert"
            style={{ margin: "8px 12px", padding: "8px 10px", color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, fontSize: 12 }}
        >
            {message}
        </div>
    );
}

function AttachmentProgress({ normalRunning = false }: { normalRunning?: boolean }) {
    const { isProcessing, progressLabel } = useContext(AttachmentProgressContext);
    if (!isProcessing && !normalRunning) return null;

    return (
        <div className="luvelo-attachment-progress" role="status" aria-live="polite">
            <span className="luvelo-attachment-progress-dot" aria-hidden="true" />
            {isProcessing && <span>{progressLabel || "Analysing attachment..."}</span>}
        </div>
    );
}

// User messages are rendered as plain text by CopilotKit. Use real JSX
// for this one display-only bubble, leaving the agent history untouched.
function FollowUpAnswersBubble({ content }: { content: string }) {
    const [copied, setCopied] = useState(false);
    const entries = content.split(/\r?\n\s*\r?\n(?=\d+[.)]\s)/);

    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", width: "100%", gap: 8 }}>
            <div style={{ width: "88%", maxWidth: "100%", boxSizing: "border-box", borderRadius: 20, background: "#f2f2f5", padding: "14px 16px", color: "#303749", fontSize: 12, lineHeight: "18px", overflowWrap: "anywhere" }}>
                <b style={{ display: "block", marginBottom: 10 }}>Follow-up Answers</b>
                {entries.map((entry, index) => {
                    const match = entry.match(/^([\s\S]*?)\r?\n[ \t]*Answer[ \t]*:[ \t]*([\s\S]*)$/i);
                    return (
                        <div key={index} style={{ paddingBottom: index === entries.length - 1 ? 0 : 10, marginBottom: index === entries.length - 1 ? 0 : 10, borderBottom: index === entries.length - 1 ? "none" : "1px solid #d9dbe0", whiteSpace: "pre-wrap" }}>
                            {match ? (
                                <>
                                    <b style={{ display: "block", marginBottom: 6 }}>{match[1].trim()}</b>
                                    <div><b>Answer:</b> {match[2].trim()}</div>
                                </>
                            ) : entry}
                        </div>
                    );
                })}
            </div>
            <button type="button" aria-label={copied ? "Copied" : "Copy follow-up answers"} title={copied ? "Copied" : "Copy"}
                onClick={async () => {
                    try {
                        await navigator.clipboard.writeText("Follow-up Answers\n\n" + content);
                        setCopied(true);
                    } catch { setCopied(false); }
                }}
                style={{ background: "transparent", border: 0, padding: 4, color: "#777", cursor: "pointer", display: "flex", alignItems: "center" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {copied ? <path d="m5 12 4 4L19 6" /> : <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>}
                </svg>
            </button>
        </div>
    );
}

function ChatTranscript({ messages, isRunning, localReplies, submitClinical, requestHypothesis, hiddenRequests, socketTurns, attachmentDescriptions }: {
    messages: ChatMessage[];
    isRunning: boolean;
    localReplies: ReadonlySet<string>;
    submitClinical: (content: string) => Promise<void>;
    requestHypothesis: (content: string) => Promise<string>;
    hiddenRequests: ReadonlySet<string>;
    socketTurns: ReadonlySet<string>;
    attachmentDescriptions: ReadonlyMap<string, string>;
}) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const followBottom = useRef(true);
    // True while a new reply is pinned to its first line. Only a real user
    // scroll (wheel, touch, keys, scrollbar drag) or a new question releases it,
    // so content growing below the reply never drags the view to the end.
    const pinnedToReply = useRef(false);
    const lastVisibleResponse = useRef<string | undefined>(undefined);
    const [showScrollDown, setShowScrollDown] = useState(false);

    const updateScrollButton = useCallback(() => {
        const element = scrollRef.current;
        if (!element) return;
        const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
        setShowScrollDown(distance > 52);
    }, []);

    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        const sync = () => {
            if (followBottom.current) element.scrollTop = element.scrollHeight;
            updateScrollButton();
        };
        sync();
        const observer = new ResizeObserver(sync);
        observer.observe(element);
        const stack = element.firstElementChild;
        if (stack) observer.observe(stack);
        return () => observer.disconnect();
    }, [updateScrollButton]);

    useEffect(() => {
        const element = scrollRef.current;
        if (element && followBottom.current) element.scrollTop = element.scrollHeight;
        updateScrollButton();
    }, [messages, isRunning, updateScrollButton]);

    function scrollToLatest() {
        const element = scrollRef.current;
        if (!element) return;
        pinnedToReply.current = false;
        followBottom.current = true;
        element.scrollTop = element.scrollHeight;
        updateScrollButton();
    }

    // Reasoning: replies that arrived during this session type out their
    // reasoning first; the answer is revealed once typing finishes.
    const liveIds = useRef(new Set<string>());
    const [typedIds, setTypedIds] = useState<ReadonlySet<string>>(() => new Set());
    const markTyped = useCallback((id: string) => setTypedIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id))), []);

    // Keep ordinary messages together so the standard renderer can associate
    // tool calls with tool results. Split only around completed diagnosis cards.
    const rows: Array<
        | { kind: "messages"; key: string; messages: ChatMessage[] }
        | { kind: "diagnosis"; key: string; content: string; originalDescription: string }
        | { kind: "followup"; key: string; content: string; originalDescription: string }
        | { kind: "answers"; key: string; content: string }
        | { kind: "medical"; key: string; content: string }
        | { kind: "a2ui"; key: string; envelope: A2UIEnvelope }
        | { kind: "a2ui-loading"; key: string }
        | { kind: "timing"; key: string; id: string }
        | { kind: "reasoning"; key: string; id: string; reasoning?: Reasoning; thinking: boolean; live: boolean; animate: boolean }
    > = [];
    let pending: ChatMessage[] = [];
    const flush = () => {
        if (!pending.length) return;
        rows.push({ kind: "messages", key: pending[0].id, messages: pending });
        pending = [];
    };

    const lastUserIndex = messages.reduce(
        (last, message, index) => message.role === "user" ? index : last,
        -1
    );

    let currentUserId = "";
    let currentIsSocketTurn = false;
    let originalDescription = "";
    messages.forEach((message, index) => {
        if (message.role === "user") {
            currentUserId = message.id;
            currentIsSocketTurn = socketTurns.has(message.id);
            if (hiddenRequests.has(currentUserId)) return;
            const text = typeof message.content === "string" ? message.content : Array.isArray(message.content) ? message.content.map(part => { const obj = asObject(part); return typeof obj.text === "string" ? obj.text : ""; }).join("\n") : "";
            const improve = text.match(/Original Description:\s*([\s\S]*?)\s*Diseases:/i);
            const refine = text.match(/Refined Diagnosis Request:\s*([\s\S]*?)\s*Refine Diagnosis:\s*true/i);
            originalDescription = improve?.[1]?.trim() || refine?.[1]?.trim() || text.trim();
            if (improve && /Improve Result:\s*true/i.test(text)) {
                pending.push({ ...message, content: "Improve Results" });
                return;
            }
            if (refine) {
                const answers = refine[1].split("Additional Clinical Information:").pop() || "";
                flush();
                rows.push({ kind: "answers", key: message.id, content: answers.trim() });
                return;
            }
        }
        const isLocalReply = localReplies.has(message.id);
        if (hiddenRequests.has(currentUserId) && !isLocalReply) return;
        // Socket attachment turns: the analysis result arrives over the socket as a
        // local reply, so the agent's own acknowledgement and tool steps stay hidden.
        // Without the socket (fallback) the agent's reply is shown as before.
        if (currentIsSocketTurn && !isLocalReply && message.role !== "user") return;
        const hasToolCalls =
            message.role === "assistant" &&
            Array.isArray((message as { toolCalls?: unknown[] }).toolCalls) &&
            (message as { toolCalls?: unknown[] }).toolCalls!.length > 0;
        if (
            message.role !== "assistant" ||
            typeof message.content !== "string" ||
            hasToolCalls
        ) {
            pending.push(message);
            return;
        }

        const finished = !(isRunning && index > lastUserIndex);
        const split = isLocalReply ? null : finished ? splitReasoningFinal(message.content) : splitReasoning(message.content);
        const body = split ? split.rest : message.content;
        const isLatest = index > lastUserIndex && index === messages.length - 1;
        if (isRunning && index > lastUserIndex && !isLocalReply) liveIds.current.add(message.id);

        // Buffer plain-text assistant replies until the run completes so API Name
        // markers do not flash during DxGPT runs; show the reasoning as it streams.
        if (isRunning && index > lastUserIndex && !isLocalReply) {
            if (isLatest) {
                flush();
                rows.push({ kind: "reasoning", key: `${message.id}-reasoning`, id: message.id, reasoning: split?.reasoning,
                    thinking: !split?.reasoning, live: true, animate: true });
            }
            return;
        }

        const reasoning = split?.reasoning ?? (body.trim() ? fallbackReasoning(body, isLocalReply) : undefined);
        if (reasoning) {
            const animate = liveIds.current.has(message.id) && !typedIds.has(message.id);
            flush();
            rows.push({ kind: "reasoning", key: `${message.id}-reasoning`, id: message.id, reasoning,
                thinking: false, live: false, animate });
            // Hold the answer back until its reasoning has finished typing.
            if (animate) return;
        }
        const addTiming = () => {
            if (!reasoning || isLocalReply) return;
            flush();
            rows.push({ kind: "timing", key: `${message.id}-timing`, id: message.id });
        };

        const envelope = isLocalReply ? null : readA2UIEnvelope(body);
        if (envelope) {
            flush();
            rows.push({ kind: "a2ui", key: message.id, envelope });
            addTiming();
            return;
        }
        // Plain data (a JSON object or list) instead of an envelope: show it as a
        // key-value list or table rather than raw JSON. Clinical replies keep
        // their own renderers.
        if (!isLocalReply) {
            const kind = getDisplayResponse(body);
            const special = kind.isDiagnosis || ["medicalquestion", "followupquestions", "hypothesis", "attachment"].includes(String(kind.apiName ?? "").toLowerCase());
            const dataView = special ? null : dataToEnvelope(body);
            if (dataView) {
                flush();
                rows.push({ kind: "a2ui", key: message.id, envelope: dataView });
                addTiming();
                return;
            }
        }
        // A broken or unsupported A2UI reply: show its plain-text fallback, never raw JSON.
        // While the reply is still streaming, show a skeleton instead of partial JSON.
        if (!isLocalReply && message.role === "assistant" && looksLikeA2UIEnvelope(body)) {
            flush();
            if (isRunning && index === messages.length - 1) {
                rows.push({ kind: "a2ui-loading", key: message.id });
            } else {
                pending.push({ ...message, content: readA2UIFallbackText(body) });
                addTiming();
            }
            return;
        }

        const parsed = getDisplayResponse(body);

        if (parsed.apiName === "medicalquestion" && parsed.cleanContent) {
            flush();
            rows.push({ kind: "medical", key: message.id, content: parsed.cleanContent });
        } else if (parsed.apiName === "followupquestions" && parsed.cleanContent) {
            flush();
            rows.push({ kind: "followup", key: message.id, content: parsed.cleanContent, originalDescription });
        } else if (parsed.isDiagnosis && parsed.cleanContent) {
            flush();
            const json = parseJSON(
                parsed.cleanContent
                    .replace(/^```(?:json)?\s*\n/i, "")
                    .replace(/\n```\s*$/, "")
            );
            const content = typeof json === "string"
                ? parsed.cleanContent
                : formatFinalResult(json);
            // Attachment results use the description DxGPT read from the document.
            const description = attachmentDescriptions.get(message.id) ?? originalDescription;
            rows.push({ kind: "diagnosis", key: message.id, content, originalDescription: description });
        } else {
            pending.push({ ...message, content: parsed.cleanContent });
        }
        addTiming();
    });
    flush();
    // Waiting for the first words of a reply: show the reasoning panel thinking.
    if (isRunning && lastUserIndex >= 0 && !messages.slice(lastUserIndex + 1).some((m) => m.role === "assistant" && typeof m.content === "string" && m.content.trim())
        && !hiddenRequests.has(messages[lastUserIndex].id)) {
        rows.push({ kind: "reasoning", key: `${messages[lastUserIndex].id}-thinking`, id: "", thinking: true, live: true, animate: true });
    }

    // Track only responses actually rendered in the main transcript.
    // Hidden hypothesis requests and tool acknowledgements do not trigger this.
    let latestResponseId: string | undefined;
    for (const row of rows) {
        if (row.kind === "diagnosis" || row.kind === "medical" || row.kind === "followup" || row.kind === "a2ui") {
            latestResponseId = row.key;
        } else if (row.kind === "messages") {
            for (const message of row.messages) {
                if (message.role === "assistant" && typeof message.content === "string" && message.content.trim()) {
                    latestResponseId = message.id;
                }
            }
        }
    }

    useEffect(() => {
        if (!latestResponseId || latestResponseId === lastVisibleResponse.current) return;
        lastVisibleResponse.current = latestResponseId;
        // Pin the top of the new reply (its reasoning header, if any) and stop following the bottom.
        followBottom.current = false;
        pinnedToReply.current = true;
        const element = scrollRef.current;
        if (element) {
            const row = element.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(latestResponseId)}-reasoning"]`)
                ?? element.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(latestResponseId)}"]`);
            if (row) element.scrollTop += row.getBoundingClientRect().top - element.getBoundingClientRect().top - 8;
        }
        updateScrollButton();
    }, [latestResponseId, updateScrollButton]);

    // A new question follows the bottom again until its reply arrives.
    const lastUserId = lastUserIndex >= 0 ? messages[lastUserIndex].id : undefined;
    useEffect(() => {
        if (!lastUserId) return;
        pinnedToReply.current = false;
        followBottom.current = true;
        const element = scrollRef.current;
        if (element) element.scrollTop = element.scrollHeight;
    }, [lastUserId]);

    return (
        <div className="luvelo-transcript-frame">
        <div
            className="luvelo-transcript"
            ref={scrollRef}
            onWheel={() => { pinnedToReply.current = false; }}
            onTouchStart={() => { pinnedToReply.current = false; }}
            onPointerDown={() => { pinnedToReply.current = false; }}
            onKeyDown={() => { pinnedToReply.current = false; }}
            onScroll={() => {
                const element = scrollRef.current;
                if (element && pinnedToReply.current) {
                    followBottom.current = false;
                    updateScrollButton();
                } else if (element) {
                    followBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight <= 24;
                    updateScrollButton();
                }
            }}
            style={{ flex: "1 1 0", minHeight: 0, minWidth: 0, overflowY: "auto", padding: "12px", boxSizing: "border-box" }}
        >
            <div className="luvelo-transcript-stack" style={{ display: "flex", flexDirection: "column", gap: "8px", width: "100%", minWidth: 0 }}>
                {rows.map(row => (
                    <div key={row.key} data-row-key={row.key} style={{ display: "flow-root", flex: "0 0 auto", width: "100%", minWidth: 0, position: "relative" }}>
                        {row.kind === "diagnosis" ? (
                            <DiagnosisResults content={row.content} originalDescription={row.originalDescription} onSubmitClinical={submitClinical} onHypothesisRequest={requestHypothesis} />
                        ) : row.kind === "medical" ? (
                            <MedicalQuestionResults content={row.content} />
                        ) : row.kind === "answers" ? (
                            <FollowUpAnswersBubble content={row.content} />
                        ) : row.kind === "timing" ? (
                            <ReplyTiming messageId={row.id} />
                        ) : row.kind === "reasoning" ? (
                            <ReasoningPanel reasoning={row.reasoning} thinking={row.thinking} live={row.live} animate={row.animate} messageId={row.id}
                                onDone={row.id ? () => markTyped(row.id) : undefined} />
                        ) : row.kind === "a2ui" ? (
                            <A2UIMessage envelope={row.envelope} />
                        ) : row.kind === "a2ui-loading" ? (
                            <A2UISkeleton />
                        ) : row.kind === "followup" ? (
                            <FollowUpQuestions content={row.content} originalDescription={row.originalDescription} onSubmitClinical={submitClinical} />
                        ) : (
                            <CopilotChatMessageView messages={row.messages} isRunning={false}>
                                {({ messageElements }) => (
                                    <div className="luvelo-native-message-stack" style={{ display: "flex", flexDirection: "column", gap: "8px", width: "100%", minWidth: 0 }}>
                                        {messageElements}
                                    </div>
                                )}
                            </CopilotChatMessageView>
                        )}
                    </div>
                ))}
            </div>
        </div>
        {showScrollDown && (
            <div className="luvelo-scroll-latest-row">
            <button type="button" className="luvelo-scroll-latest"
                aria-label="Scroll to latest message" title="Scroll to latest message"
                onClick={scrollToLatest}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 5v14m-6-6 6 6 6-6" />
                </svg>
            </button>
            </div>
        )}
        </div>
    );
}

const beforeSendRef: { current: () => Promise<void> } = { current: async () => undefined };

function PatientHealthIdContext({ healthId }: { healthId: string }) {
    useAgentContext({
        description: "Current patient Health ID from the OutSystems screen (PatientHealthId). Use it for every patient lookup.",
        value: healthId ? JSON.stringify({ PatientHealthId: healthId }) : "No patient Health ID provided.",
    });
    return null;
}

function LuveloChat({
    mode = "embedded",
    agentId = AGENT_ID,
    cloudError,
    clearCloudError,
    hideHeader = false,
    title,
    subtitle,
    welcomeTitle,
    welcomeSubtitle,
    userId,
    userRole,
    screenHealthId = "",
}: {
    mode?: "embedded" | "floating";
    agentId?: string;
    userId?: string | number;
    userRole?: string;
    screenHealthId?: string;
    cloudError: string;
    clearCloudError: () => void;
    hideHeader?: boolean;
    title?: string;
    subtitle?: string;
    welcomeTitle?: string;
    welcomeSubtitle?: string;
}) {
    const isEmbedded = mode === "embedded";
    const { patient, hasPatientContext } = useClinicalContext();
    const [isOpen, setIsOpen] = useState(() => isEmbedded);
    const [isExpanded, setIsExpanded] = useState(false);
    const activePatientKey = patient ? `${patient.patientId}:${patient.visitId}` : null;
    const [drawerPatientKey, setDrawerPatientKey] = useState<string | null>(null);
    const patientDrawerVisible = hasPatientContext && activePatientKey !== null && drawerPatientKey === activePatientKey;
    const [isProcessing, setIsProcessing] = useState(false);
    const [progressLabel, setProgressLabel] = useState("");
    const [attachmentError, setAttachmentError] = useState("");
    const welcomeInputRef = useRef<{
        prepareDraft: (text: string) => void;
        openAttachment: () => void;
    } | null>(null);
    const attachmentCountRef = useRef(0);
    const localReplies = useRef(new Set<string>());
    const processingRef = useRef(false);
    const submittingRef = useRef(false);
    const dxgptConnection = useRef<DxgptConnection | null>(null);
    const socketTurns = useRef(new Set<string>());
    const attachmentDescriptions = useRef(new Map<string, string>());
    const awaitingSocketTurn = useRef<string | null>(null);
    const latestUserId = useRef("");
    useEffect(() => () => dxgptConnection.current?.close(), []);
    const { agent } = useAgent({ agentId });
    const { copilotkit } = useCopilotKit();
    const history = useChatHistory(agent as never, {
        userId,
        userRole,
        patientName: patient?.displayName ?? "",
        getHealthId: () => screenHealthId
            || String((window.LuveloClinicalContext as { patientHealthId?: unknown } | undefined)?.patientHealthId ?? "").trim()
            || String((patient as { healthId?: unknown } | null | undefined)?.healthId ?? "").trim(),
    });
    beforeSendRef.current = history.beforeSend;
    const [historyOpen, setHistoryOpen] = useState(false);
    // Live thinking steps for the Reasoning panel, from the agent's run events.
    useEffect(() => {
        const sub = agent.subscribe({
            onRunInitialized: ({ messages }) => {
                const last = [...messages].reverse().find((m) => m.role === "user");
                const content = last?.content;
                const text = typeof content === "string" ? content
                    : Array.isArray(content) ? content.map((p) => (p.type === "text" ? p.text : "")).join(" ") : "";
                const hasFile = Array.isArray(content) && content.some((p) => p.type !== "text");
                liveSteps.start(text, hasFile);
            },
            onToolCallStartEvent: ({ event }) => { liveSteps.tool(event.toolCallName); },
            onStepStartedEvent: ({ event }) => { liveSteps.tool(event.stepName); },
            onTextMessageStartEvent: ({ event }) => { liveSteps.replyStarted(event.messageId); },
            onRunFinalized: () => { liveSteps.finish(); },
            onRunFailed: () => { liveSteps.finish(); },
        });
        return () => sub.unsubscribe();
    }, [agent]);
    const submitClinical = useCallback(async (content: string) => {
        if (processingRef.current || submittingRef.current || agent.isRunning) {
            throw new Error("Another request is in progress.");
        }
        submittingRef.current = true;
        try {
            await history.beforeSend();
            agent.addMessage({ id: crypto.randomUUID(), role: "user", content });
            await copilotkit.runAgent({ agent });
        } finally {
            submittingRef.current = false;
        }
    }, [agent, copilotkit, history.beforeSend]);
    const addAssistantMessage = useCallback((content: string, attachmentDescription?: string) => {
        const id = crypto.randomUUID();
        localReplies.current.add(id);
        if (attachmentDescription) attachmentDescriptions.current.set(id, attachmentDescription);
        agent.addMessage({ id, role: "assistant", content });
    }, [agent]);
    const [quickActionRunning, setQuickActionRunning] = useState(false);
    const handleQuickAction = useCallback(async (prompt: string) => {
        if (processingRef.current || submittingRef.current || agent.isRunning) return;
        setQuickActionRunning(true);
        clearCloudError();
        try {
            await submitClinical(prompt);
        } catch (error) {
            const classified = classifyTransportError(error);
            console.error("[Luvelo] Quick action failed:", classified.code);
            if (!classified.isAbort) {
                addAssistantMessage(classified.userMessage);
            }
        } finally {
            setQuickActionRunning(false);
        }
    }, [agent, submitClinical, clearCloudError, addAssistantMessage]);
    const hiddenRequests = useRef(new Set<string>());
    // The hidden request uses the same agent and shared submission lock.
    const requestHypothesis = useCallback(async (content: string): Promise<string> => {
        if (processingRef.current || submittingRef.current || agent.isRunning) {
            throw new Error("Another request is in progress.");
        }
        submittingRef.current = true;
        try {
            const requestId = crypto.randomUUID();
            const existingIds = new Set(agent.messages.map(message => message.id));
            hiddenRequests.current.add(requestId);
            agent.addMessage({ id: requestId, role: "user", content });
            await copilotkit.runAgent({ agent });
            const replies = agent.messages.filter(message =>
                !existingIds.has(message.id) && message.role === "assistant"
            );
            const raw = replies.map(message => typeof message.content === "string" ? message.content : "")
                .filter(value => value.trim());
            // Lift the reasoning block off each reply so the hypothesis payload parses;
            // the first reasoning found is passed back ahead of the answer.
            const parts = raw.map(value => splitReasoningFinal(value));
            const reasoning = parts.find(part => part.reasoning)?.reasoning;
            const text = parts.map(part => part.rest).filter(value => value.trim());
            const marked = text.filter(value => getDisplayResponse(value).apiName === "hypothesis");
            const response = marked.length ? marked.map(value => getDisplayResponse(value).cleanContent).join("\n\n") : text[text.length - 1];
            // If the whole answer landed inside the reasoning block, show that text instead of failing.
            if (!response?.trim() && reasoning?.text?.trim()) return reasoning.text.trim();
            if (!response?.trim()) throw new Error("No hypothesis response received.");
            const body = getDisplayResponse(response).cleanContent;
            return reasoning ? `<reasoning title="${(reasoning.title ?? "").replace(/"/g, "'")}">${reasoning.text}</reasoning>\n${body}` : body;
        } finally {
            submittingRef.current = false;
        }
    }, [agent, copilotkit]);
    const CustomChatView = useCallback((props: ChatViewProps) => {
        attachmentCountRef.current = props.attachments?.length ?? 0;
        const messages = props.messages ?? [];
        const lastUser = [...messages].reverse().find((message) => message.role === "user");
        if (lastUser) {
            const awaiting = awaitingSocketTurn.current;
            if (awaiting !== null && lastUser.id !== awaiting && hasFilePart(lastUser)) {
                socketTurns.current.add(lastUser.id);
                awaitingSocketTurn.current = null;
            }
            latestUserId.current = lastUser.id;
        }
        if (messages.length === 0) {
            return <CopilotChatView {...props} />;
        }
        return (
            <CopilotChatView {...props}>
                {({ input, suggestionView }) => (
                    <div
                        onDragOver={props.onDragOver}
                        onDragLeave={props.onDragLeave}
                        onDrop={props.onDrop}
                        style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, width: "100%" }}
                    >
                        <ChatTranscript
                            messages={messages}
                            isRunning={Boolean(props.isRunning)}
                            localReplies={localReplies.current}
                            submitClinical={submitClinical}
                            requestHypothesis={requestHypothesis}
                            hiddenRequests={hiddenRequests.current}
                            socketTurns={socketTurns.current}
                            attachmentDescriptions={attachmentDescriptions.current}
                        />
                        <div style={{ flexShrink: 0 }}>
                            {suggestionView}
                            <ChatErrorBanner />
                            <AttachmentProgress
                                normalRunning={Boolean(props.isRunning)}
                            />
                            {props.attachments && props.attachments.length > 0 && (
                                <CopilotChatAttachmentQueue
                                    attachments={props.attachments}
                                    onRemoveAttachment={(id) => props.onRemoveAttachment?.(id)}
                                />
                            )}
                            {input}
                        </div>
                    </div>
                )}
            </CopilotChatView>
        );
    }, [submitClinical, requestHypothesis]);
    const canEdit = useCallback(
        () => !processingRef.current && !submittingRef.current,
        []
    );
    const registerWelcomeControls = useCallback((controls: WelcomeInputControls) => {
        welcomeInputRef.current = controls;
        return () => {
            if (welcomeInputRef.current === controls) {
                welcomeInputRef.current = null;
            }
        };
    }, []);
    const submitUserMessage = useCallback(
        async (runSubmit: () => Promise<void>): Promise<boolean> => {
            if (processingRef.current || submittingRef.current) return false;
            submittingRef.current = true;
            clearCloudError();
            const hasAttachment = attachmentCountRef.current > 0;
            let keepProcessing = false;
            try {
                if (hasAttachment) {
                    processingRef.current = true;
                    setIsProcessing(true);
                    setProgressLabel("Connecting...");
                    dxgptConnection.current?.close();
                    const uuid = crypto.randomUUID();
                    dxgptSession.uuid = uuid;
                    let description = "";
                    const endAnalysis = (reply: string, attachmentDescription?: string) => {
                        dxgptConnection.current = null;
                        dxgptSession.uuid = "";
                        addAssistantMessage(reply, attachmentDescription);
                        processingRef.current = false;
                        setIsProcessing(false);
                        setProgressLabel("");
                    };
                    try {
                        dxgptConnection.current = await openDxgptSocket(uuid, {
                            onProgress: (label) => setProgressLabel(label),
                            onDescription: (text) => { description = text; },
                            onResult: (result) => endAnalysis("API Name : Attachment\n\n" + formatFinalResult(result), description),
                            onError: (message) => endAnalysis(message),
                        });
                    } catch (error) {
                        // Socket blocked or down: send the file to the agent as before
                        // and show its own reply.
                        console.warn("[Luvelo] Attachment channel unavailable, using direct reply:", error instanceof Error ? error.message : "unknown");
                        dxgptSession.uuid = "";
                        dxgptConnection.current = null;
                    }
                    if (dxgptConnection.current) awaitingSocketTurn.current = latestUserId.current;
                    setProgressLabel("Analysing attachment...");
                }
                await runSubmit();
                awaitingSocketTurn.current = null;
                keepProcessing = hasAttachment && dxgptConnection.current !== null;
                return true;
            } catch (error) {
                dxgptConnection.current?.close();
                dxgptConnection.current = null;
                dxgptSession.uuid = "";
                const classified = classifyTransportError(error);
                console.error("[CopilotKit] Request failed:", classified.code);
                if (!classified.isAbort) {
                    addAssistantMessage(classified.userMessage);
                }
                return false;
            } finally {
                // An attachment stays "processing" until the socket delivers its result.
                if (!keepProcessing) {
                    processingRef.current = false;
                    setIsProcessing(false);
                    setProgressLabel("");
                }
                submittingRef.current = false;
            }
        },
        [clearCloudError, addAssistantMessage]
    );
    const chatInputBridge = useMemo<ChatInputBridge>(
        () => ({
            isBusy: isProcessing || quickActionRunning,
            canEdit,
            registerWelcomeControls,
            submitUserMessage,
        }),
        [isProcessing, quickActionRunning, canEdit, registerWelcomeControls, submitUserMessage]
    );

    const widgetClassName = [
        "luvelo-widget",
        isEmbedded ? "luvelo-embedded" : "",
        hideHeader ? "luvelo-no-header" : "",
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <div className={widgetClassName}>
            {!isEmbedded && !isOpen && (
                <button type="button" className="luvelo-launcher" onClick={() => setIsOpen(true)} aria-label="Open Luvelo Genie">
                    <LuveloLogo size={38} />
                </button>
            )}
            <div
                className={`luvelo-panel ${isEmbedded || isOpen ? "luvelo-open" : "luvelo-closed"}${isExpanded ? " luvelo-expanded" : ""}`}
                inert={!isEmbedded && !isOpen}
            >
                {!hideHeader && (
                    <header className="luvelo-header">
                        {history.available && <button type="button" className="lv-history-toggle" aria-label="Recent chats" title="Recent chats"
                            aria-expanded={historyOpen} onClick={() => setHistoryOpen((v) => !v)}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M4 6h16M4 12h16M4 18h10" />
                            </svg>
                        </button>}
                        <div className="luvelo-avatar luvelo-logo" aria-hidden="true">
                            <LuveloLogo size={30} />
                        </div>
                        <div className="luvelo-brand">
                            <div className="luvelo-title">{title?.trim() || "Luvelo Genie"}</div>
                            <div className="luvelo-subtitle">
                                <span className="luvelo-status" aria-hidden="true" />
                                {subtitle?.trim() || "Clinical Assistant"}
                            </div>
                        </div>
                        {hasPatientContext && patient && (
                            <button type="button" className="lv-patient-header-profile"
                                aria-label="View patient profile" aria-expanded={patientDrawerVisible}
                                aria-controls="lv-patient-drawer"
                                onClick={() => setDrawerPatientKey(current => current === activePatientKey ? null : activePatientKey)}>
                                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="3" y="4" width="18" height="16" rx="3" />
                                    <circle cx="9" cy="10" r="2" />
                                    <path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3" />
                                </svg>
                                <span className="lv-patient-header-text">
                                    <span className="lv-patient-header-name" title={patient.displayName}>{patient.displayName}</span>
                                    <span className="lv-patient-header-id" title={patient.healthId}>{patient.healthId || "Health ID unavailable"}</span>
                                </span>
                            </button>
                        )}
                        {!isEmbedded && (
                            <button type="button" className="luvelo-collapse" onClick={() => { setIsOpen(false); setIsExpanded(false); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".luvelo-launcher")?.focus()); }} aria-label="Minimize chatbot">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="m6 9 6 6 6-6" />
                                </svg>
                            </button>
                        )}
                    </header>
                )}
                <ChatHistorySidebar history={history} open={historyOpen && !hideHeader && history.available}
                    busy={isProcessing || agent.isRunning || history.opening} onClose={() => setHistoryOpen(false)} />
                {patientDrawerVisible && patient && (
                    <PatientContextCard patient={patient} onClose={() => setDrawerPatientKey(null)} />
                )}
                <main className="luvelo-chat-body" style={patientDrawerVisible ? { display: "none" } : undefined}>
                    <ChatOpeningLoader show={history.opening} />
                    <ChatErrorContext.Provider value={attachmentError || cloudError}>
                    <ChatInputBridgeContext.Provider value={chatInputBridge}>
                    <AttachmentProgressContext.Provider value={{ isProcessing, progressLabel }}>
                    <SpeechVisibilityContext.Provider value={{
                        active: (isEmbedded || isOpen) && !patientDrawerVisible,
                        scope: `${patient?.patientId || ""}:${patient?.visitId || ""}`
                    }}>
                    <CopilotChat
                        agentId={agentId}
                        chatView={CustomChatView}
                        input={LuveloChatInput}
                        attachments={{
                            enabled: true,
                            accept: APP_CONFIG.attachments.accept,
                            maxSize: APP_CONFIG.attachments.maxSizeBytes,
                            maxConcurrentUploads: APP_CONFIG.attachments.maxConcurrentUploads,
                            onUpload: async (file) => {
                                setAttachmentError("");
                                const base64 = await fileToBase64(file);
                                return {
                                    type: "data",
                                    value: base64,
                                    mimeType: file.type || "application/octet-stream",
                                    metadata: { size: file.size },
                                };
                            },
                            onUploadFailed: (error) => {
                                setAttachmentError(error.message);
                                console.error("[CopilotKit] Attachment upload failed:", error.message);
                            },
                        }}
                        labels={{ chatInputPlaceholder: "Ask Luvelo AI anything..." }}
                        welcomeScreen={({ input, suggestionView }) => (
                            <WelcomeScreen
                                title={welcomeTitle}
                                subtitle={welcomeSubtitle}
                                disabled={isProcessing || quickActionRunning || agent.isRunning}
                                onMedicalHistory={() => {
                                    const target = patient?.displayName ? ` for ${patient.displayName}` : "";
                                    const prompt = `Show medical history${target}, including diagnoses, conditions, allergies, and treatments.`;
                                    if (attachmentCountRef.current > 0) {
                                        welcomeInputRef.current?.prepareDraft(prompt);
                                        return;
                                    }
                                    void handleQuickAction(prompt);
                                }}
                                onVisitHistory={() => {
                                    const target = patient?.displayName ? ` for ${patient.displayName}` : "";
                                    const prompt = `Show visit history${target} as an interactive horizontal alternating timeline with past and upcoming visits, reasons, and notes.`;
                                    if (attachmentCountRef.current > 0) {
                                        welcomeInputRef.current?.prepareDraft(prompt);
                                        return;
                                    }
                                    void handleQuickAction(prompt);
                                }}
                                onSurgeryDetails={() => {
                                    const target = patient?.displayName ? ` for ${patient.displayName}` : "";
                                    const prompt = `Show surgery details${target}, including past surgeries, dates, procedure, and outcome.`;
                                    if (attachmentCountRef.current > 0) {
                                        welcomeInputRef.current?.prepareDraft(prompt);
                                        return;
                                    }
                                    void handleQuickAction(prompt);
                                }}
                            >
                                {suggestionView}
                                {input}
                            </WelcomeScreen>
                        )}
                    />
                    </SpeechVisibilityContext.Provider>
                    </AttachmentProgressContext.Provider>
                    </ChatInputBridgeContext.Provider>
                    </ChatErrorContext.Provider>
                </main>
            </div>
        </div>
    );
}

class ChatErrorBoundary extends Component<
    { mode: "embedded" | "floating"; hideHeader: boolean; children: ReactNode },
    { hasError: boolean; message: string }
> {
    constructor(props: { mode: "embedded" | "floating"; hideHeader: boolean; children: ReactNode }) {
        super(props);
        this.state = { hasError: false, message: "" };
    }

    static getDerivedStateFromError(error: Error) {
        const raw = error?.message || "";
        const isAgentMissing = /not found|unknown agent|no agent/i.test(raw);
        return {
            hasError: true,
            message: isAgentMissing
                ? "The configured agent is not registered or reachable on the active CopilotKit transport."
                : raw || "Unable to initialize the clinical assistant.",
        };
    }

    componentDidCatch(error: Error) {
        console.error("[Luvelo] Chat initialization error:", error?.name || "Error");
    }

    render() {
        if (this.state.hasError) {
            const widgetClassName = [
                "luvelo-widget",
                this.props.mode === "embedded" ? "luvelo-embedded" : "",
                this.props.hideHeader ? "luvelo-no-header" : "",
            ]
                .filter(Boolean)
                .join(" ");
            return (
                <div className={widgetClassName}>
                    <div className="luvelo-panel luvelo-open" style={{ padding: 16 }}>
                        <div role="alert" style={{ color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 12, fontSize: 13 }}>
                            {this.state.message}
                        </div>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

export interface AppProps {
    patientHealthId?: string;
    mode?: "embedded" | "floating";
    transport?: TransportMode;
    publicApiKey?: string;
    agentId?: string;
    cloudUrl?: string;
    agentHeaders?: Record<string, string>;
    hideHeader?: boolean;
    title?: string;
    subtitle?: string;
    welcomeTitle?: string;
    welcomeSubtitle?: string;
    /** Logged-in user's ID; turns on the saved chat history. */
    userId?: string | number;
    /** NURSE, DOCTOR or PATIENT. */
    userRole?: string;
}


/** Front-end check of the screen data against the Health ID; the agent re-verifies it. */
function checkContextData(data: unknown, healthId: string): { status: string; dataHealthIds: string[] } {
    if (!data || typeof data !== "object" || !Object.keys(data as object).length) return { status: "no_data", dataHealthIds: [] };
    const ids = new Set<string>();
    const walk = (value: unknown, depth: number) => {
        if (!value || typeof value !== "object" || depth > 6) return;
        for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
            if (/^health_?id$/i.test(key) && inner !== null && inner !== undefined && String(inner).trim()) ids.add(String(inner).trim());
            else walk(inner, depth + 1);
        }
    };
    walk(data, 0);
    const dataHealthIds = [...ids];
    if (!healthId) return { status: "no_health_id", dataHealthIds };
    if (!dataHealthIds.length) return { status: "no_health_id_in_data", dataHealthIds };
    return { status: dataHealthIds.every(id => id === healthId) ? "match" : "mismatch", dataHealthIds };
}

export default function App({
    patientHealthId = "",
    mode = "embedded",
    transport,
    publicApiKey,
    agentId,
    cloudUrl,
    agentHeaders,
    hideHeader = false,
    title,
    subtitle,
    welcomeTitle,
    welcomeSubtitle,
    userId,
    userRole,
}: AppProps) {
    const screenPatientHealthId = patientHealthId.trim();
    const config = useMemo(
        () =>
            resolveTransportConfig({
                transport,
                publicApiKey,
                agentId,
                cloudUrl,
            }),
        [transport, publicApiKey, agentId, cloudUrl]
    );
    const { context: applicationContext } = useClinicalContext();
    const buildOutgoingPrefix = useCallback(() => {
        // The agent only reads the message text, so the screen context must
        // travel inside it. Always send [APPLICATION_CONTEXT]; add the patient
        // block whenever a Health ID is known (mount arg, setHealthId or setContext).
        // Read the live window value at send time so a late OnAfterFetch update is never missed.
        const ctx = (window.LuveloClinicalContext ?? applicationContext) as unknown as Record<string, unknown>;
        const healthId =
            screenPatientHealthId ||
            String(ctx?.patientHealthId ?? "").trim();
        const appBlock =
            "[APPLICATION_CONTEXT]" +
            JSON.stringify({
                source: ctx?.source ?? "OutSystems",
                application: ctx?.application ?? "",
                screen: ctx?.screen ?? "",
                screenTitle: ctx?.screenTitle ?? "",
                activeTab: ctx?.activeTab ?? "",
                PatientHealthId: healthId || null,
                data: ctx?.data ?? {},
                dataCheck: checkContextData(ctx?.data, healthId),
            }) +
            "[/APPLICATION_CONTEXT]\n";
        const patientBlock = healthId
            ? "[SCREEN_PATIENT_CONTEXT]" + JSON.stringify({ PatientHealthId: healthId }) + "[/SCREEN_PATIENT_CONTEXT]\n"
            : "";
        return appBlock + patientBlock + "\n";
    }, [screenPatientHealthId, applicationContext]);
    const normalizeMessages: MessageFilter = useCallback((messages) => {
        let lastUserIndex = -1;
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].role === "user") {
                lastUserIndex = i;
                break;
            }
        }
        return messages.map((message, index) => {
            if (message.role !== "user" || index !== lastUserIndex)
                return message;
            // The agent always strips "[PROVIDER_UUID]" + 36 characters from the start,
            // so every message must begin with the tag. Plain questions get a fresh UUID.
            const provider = "[PROVIDER_UUID]" + (dxgptSession.uuid || crypto.randomUUID());
            const prefix = provider + buildOutgoingPrefix();
            if (!prefix) return message;
            if (!Array.isArray(message.content)) {
                return { ...message, content: prefix + (message.content ?? "") };
            }
            const textIndex = message.content.findIndex((part) => part.type === "text");
            if (textIndex < 0) {
                return {
                    ...message,
                    content: [{ type: "text", text: prefix }, ...message.content],
                };
            }
            return {
                ...message,
                content: message.content.map((part, partIndex) =>
                    partIndex === textIndex && part.type === "text"
                        ? { ...part, text: prefix + part.text }
                        : part
                ),
            };
        });
    }, [buildOutgoingPrefix]);
    const a2uiConfig = useMemo(
        () => ({ catalog: luveloA2uiCatalog, includeSchema: true, loadingComponent: A2UISkeleton }),
        []
    );
    const [cloudError, setCloudError] = useState("");
    const clearCloudError = useCallback(() => setCloudError(""), []);
    const handleProviderError = useCallback((event: {
        error: Error;
        code: CopilotKitCoreErrorCode;
        context: Record<string, unknown>;
    }) => {
        const statusCandidate = event.context?.runtimeStatus ?? event.context?.status;
        const errorInput = typeof statusCandidate === "number"
            ? { message: event.error?.message ?? "", status: statusCandidate }
            : event.error;
        const classified = classifyTransportError(errorInput);
        if (classified.isAbort) {
            console.info("[Luvelo] Request cancelled");
            return;
        }
        setCloudError(classified.userMessage);
        console.error(
            "[Luvelo] CopilotKit transport error:",
            event.code,
            classified.code,
            sanitizeDiagnosticMessage(event.error)
        );
    }, []);

    if (config.error) {
        console.error("[Luvelo] Transport configuration error:", config.error);
        const widgetClassName = [
            "luvelo-widget",
            mode === "embedded" ? "luvelo-embedded" : "",
            hideHeader ? "luvelo-no-header" : "",
        ]
            .filter(Boolean)
            .join(" ");
        return (
            <div className={widgetClassName}>
                <div className="luvelo-panel luvelo-open" style={{ padding: 16 }}>
                    <div role="alert" style={{ color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 12, fontSize: 13 }}>
                        {config.error}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <CopilotKitProvider
            publicApiKey={config.publicApiKey}
            runtimeUrl={config.cloudUrl}
            useSingleEndpoint={true}
            credentials="omit"
            headers={agentHeaders}
            agentId={config.agentId}
            messageFilter={normalizeMessages}
            onError={handleProviderError}
            a2ui={a2uiConfig}
        >
            <PatientHealthIdContext healthId={screenPatientHealthId} />

            <ChatErrorBoundary mode={mode} hideHeader={hideHeader}>
                <LuveloChat
                    mode={mode}
                    agentId={config.agentId}
                    cloudError={cloudError}
                    clearCloudError={clearCloudError}
                    hideHeader={hideHeader}
                    title={title}
                    subtitle={subtitle}
                    welcomeTitle={welcomeTitle}
                    welcomeSubtitle={welcomeSubtitle}
                    userId={userId}
                    userRole={userRole}
                    screenHealthId={screenPatientHealthId}
                />
            </ChatErrorBoundary>

        </CopilotKitProvider>
    );
}
