import { useCallback, useEffect, useRef, useState } from "react";
import { useCopilotKit } from "@copilotkit/react-core/v2";
import "./ChatHistory.css";
import { APP_CONFIG } from "../config";
import { buildHistoryCommand, readHistoryResult, toAgentMessages, type HistoryAction } from "./chatRestore";

type AgentLike = {
    messages: Array<{ id: string; role: string; content?: unknown }>;
    threadId: string;
    isRunning: boolean;
    setMessages: (messages: Array<{ id: string; role: string; content: string }>) => void;
    subscribe: (s: object) => { unsubscribe: () => void };
    clone: () => AgentLike & { runAgent: () => Promise<unknown> };
};

export interface ChatSummary {
    id: string;
    title: string;
    updatedAt: string;
    patientName: string;
    healthId: string;
}

type ChatItem = { HealthId?: string | number; ChatId?: string | number; Title?: string; PatientName?: string; LastMessageAt?: string; CreatedAt?: string };

const PAGE_SIZE = 20;

/** Agent session ID: 32 random letters and digits. */
export function newSessionId(): string {
    return crypto.randomUUID().replace(/-/g, "");
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function when(iso: string): string {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime()) || d.getFullYear() < 1950) return "";
    const today = new Date();
    if (d.toDateString() === today.toDateString()) {
        const h = d.getHours();
        return `${String(h % 12 || 12).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
    }
    return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

function toSummary(c: ChatItem): ChatSummary | null {
    const id = c?.ChatId === undefined || c?.ChatId === null ? "" : String(c.ChatId).trim();
    if (!id) return null;
    return {
        id,
        title: c.Title?.trim() || "New chat",
        updatedAt: c.LastMessageAt || c.CreatedAt || "",
        patientName: c.PatientName?.trim() || "",
        healthId: c.HealthId === undefined || c.HealthId === null ? "" : String(c.HealthId).trim(),
    };
}

export interface ChatHistoryOptions {
    userId?: string | number;
    patientName: string;
    getHealthId: () => string;
}

export interface ChatHistoryApi {
    chats: ChatSummary[];
    activeId: string;
    /** true when the chat history API is set in .env and a user ID was given. */
    available: boolean;
    loading: boolean;
    /** true while a saved chat's messages are loading. */
    opening: boolean;
    hasMore: boolean;
    error: string;
    /** Value for the "Chat access token" agent context entry. */
    chatToken: string;
    loadMore: () => void;
    refresh: () => void;
    /** Call before every send: saves a new chat the first time. Returns a message when the send must stop. */
    beforeSend: () => Promise<string>;
    newChat: () => void;
    openChat: (id: string) => Promise<void>;
}

export function useChatHistory(agent: AgentLike, options: ChatHistoryOptions): ChatHistoryApi {
    const { apiKey } = APP_CONFIG.chatHistory;
    const userId = String(options.userId ?? "").trim();
    const available = Boolean(apiKey && /^[1-9]\d{0,9}$/.test(userId));
    const [chats, setChats] = useState<ChatSummary[]>([]);
    const [hasMore, setHasMore] = useState(true);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [activeId, setActiveId] = useState("");
    const [chatToken, setChatToken] = useState("");
    const [opening, setOpening] = useState(false);
    const saved = useRef(new Set<string>());
    const activeHealthId = useRef("");
    // The saved chat this session writes to; the session ID itself is always a fresh 32-character code.
    const activeChat = useRef("");
    useEffect(() => {
        if (!/^[A-Za-z0-9]{32}$/.test(agent.threadId)) agent.threadId = newSessionId();
    }, [agent]);
    const creating = useRef<Promise<string> | null>(null);
    // The access token lasts 12 hours; "open" renews it.
    const tokenExpires = useRef(0);
    const readExpiry = (v?: string | null) => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };
    const loadingRef = useRef(false);
    const { copilotkit } = useCopilotKit();
    // Sent with every normal question so the agent stores it in the open chat; set at once, before the run starts.
    const setChatContext = useCallback((chatId: string, token: string) => {
        const core = copilotkit as unknown as { upsertContext: (id: string, c: { description: string; value: string }) => void };
        core.upsertContext("luvelo-chat-id", { description: "Chat ID", value: token ? chatId : "" });
        core.upsertContext("luvelo-chat-token", { description: "Chat access token", value: token ? token : "" });
    }, [copilotkit]);
    const optionsRef = useRef(options);
    optionsRef.current = options;

    // The page only allows the agent connection, so chat history requests travel through it
    // as hidden commands; the agent answers them from the ODC chat tables without the AI.
    const call = useCallback(async <T,>(action: HistoryAction, params: Record<string, unknown> = {}): Promise<T> => {
        const runner = agent.clone();
        runner.threadId = newSessionId();
        runner.setMessages([{ id: crypto.randomUUID(), role: "user", content: buildHistoryCommand(apiKey, userId, action, params) }]);
        await runner.runAgent();
        const reply = [...runner.messages].reverse().find((m) => m.role === "assistant" && typeof m.content === "string");
        return readHistoryResult<T>(String(reply?.content ?? ""));
    }, [agent, apiKey, userId]);

    const fetchPage = useCallback(async (offset: number, replace: boolean) => {
        if (!available || loadingRef.current) return;
        loadingRef.current = true;
        setLoading(true);
        try {
            const res = await call<{ Chats?: ChatItem[]; HasMore?: boolean }>("list", { offset });
            const page = (res.Chats ?? []).map(toSummary).filter((c): c is ChatSummary => c !== null);
            page.forEach((c) => saved.current.add(c.id));
            setChats((prev) => {
                if (replace) {
                    const ids = new Set(page.map((c) => c.id));
                    return [...page, ...prev.slice(PAGE_SIZE).filter((c) => !ids.has(c.id))];
                }
                const ids = new Set(prev.map((c) => c.id));
                return [...prev, ...page.filter((c) => !ids.has(c.id))];
            });
            if (!replace || offset === 0) setHasMore(Boolean(res.HasMore));
            setError("");
        } catch (e) {
            console.warn("[Luvelo] Chat list failed:", e instanceof Error ? e.message : e);
            setError("Could not load chats.");
        } finally {
            loadingRef.current = false;
            setLoading(false);
        }
    }, [available, call]);

    const chatsRef = useRef(chats);
    chatsRef.current = chats;
    const loadMore = useCallback(() => { if (hasMore) void fetchPage(chatsRef.current.length, false); }, [fetchPage, hasMore]);
    const refresh = useCallback(() => { void fetchPage(0, true); }, [fetchPage]);

    useEffect(() => { if (available) refresh(); }, [available, refresh]);

    // Pick up the server title and time after each reply.
    useEffect(() => {
        if (!available) return;
        const sub = agent.subscribe({
            onRunFinalized: () => {
                if (!activeChat.current) return;
                setTimeout(refresh, 1500);
            },
        });
        return () => sub.unsubscribe();
    }, [agent, available, refresh]);

    const create = useCallback(async (): Promise<string> => {
        const healthId = optionsRef.current.getHealthId().trim();
        if (!healthId) {
            setError("This chat isn't being saved: no patient is selected on the screen.");
            return "";
        }
        try {
            const res = await call<{ Chat?: ChatItem; ChatToken?: string; ChatTokenExpiresAt?: string | null }>("create", {
                patientName: optionsRef.current.patientName.slice(0, 200),
                healthId: healthId.slice(0, 100),
            });
            tokenExpires.current = readExpiry(res.ChatTokenExpiresAt);
            const chat = res.Chat ? toSummary(res.Chat) : null;
            if (!chat) throw new Error("No chat returned.");
            if (!chat.healthId) chat.healthId = healthId;
            agent.threadId = newSessionId();
            activeChat.current = chat.id;
            saved.current.add(chat.id);
            activeHealthId.current = chat.healthId;
            setActiveId(chat.id);
            setChatToken(res.ChatToken ?? "");
            setChatContext(chat.id, res.ChatToken ?? "");
            setChats((prev) => [chat, ...prev.filter((c) => c.id !== chat.id)]);
            setError("");
        } catch (e) {
            console.warn("[Luvelo] Chat not saved:", e instanceof Error ? e.message : e);
            setError("This chat isn't being saved. Your questions still work.");
        }
        return "";
    }, [agent, call, setChatContext]);

    const beforeSend = useCallback(async (): Promise<string> => {
        if (!available) return "";
        // A second quick send waits for the first save instead of creating another chat.
        if (creating.current) return creating.current;
        const current = optionsRef.current.getHealthId().trim();
        if (activeHealthId.current && current && activeHealthId.current !== current) {
            return "This chat belongs to another patient. Start a new chat for the patient on this screen.";
        }
        if (activeChat.current) {
            // Renew the access token shortly before it runs out, so long chats keep saving.
            if (tokenExpires.current && tokenExpires.current - Date.now() < 10 * 60 * 1000) {
                try {
                    const res = await call<{ ChatToken?: string; ChatTokenExpiresAt?: string | null }>("open", { chatId: activeChat.current });
                    if (res.ChatToken) {
                        tokenExpires.current = readExpiry(res.ChatTokenExpiresAt);
                        setChatToken(res.ChatToken);
                        setChatContext(activeChat.current, res.ChatToken);
                    }
                } catch (e) {
                    console.warn("[Luvelo] Chat access not renewed:", e instanceof Error ? e.message : e);
                }
            }
            return "";
        }
        if (agent.messages.some((m) => m.role === "user")) return "";
        creating.current = create().finally(() => { creating.current = null; });
        return creating.current;
    }, [agent, available, create, call, setChatContext]);

    const newChat = useCallback(() => {
        if (agent.isRunning) return;
        agent.setMessages([]);
        agent.threadId = newSessionId();
        activeChat.current = "";
        tokenExpires.current = 0;
        setActiveId("");
        setChatToken("");
        activeHealthId.current = "";
        setChatContext("", "");
    }, [agent, setChatContext]);

    const openChat = useCallback(async (id: string) => {
        if (!available || agent.isRunning) return;
        const summary = chatsRef.current.find((c) => c.id === id);
        const current = optionsRef.current.getHealthId().trim();
        if (summary?.healthId && current && summary.healthId !== current) {
            setError("This chat belongs to another patient. Open it from that patient's screen.");
            return;
        }
        setOpening(true);
        try {
            const opened = await call<{ ChatToken?: string; ChatTokenExpiresAt?: string | null }>("open", { chatId: id });
            tokenExpires.current = readExpiry(opened.ChatTokenExpiresAt);
            const messages: Array<{ Id?: number; Role?: string; Content?: string }> = [];
            let before = 0;
            for (let page = 0; page < 30; page++) {
                const res = await call<{ Messages?: typeof messages; HasMore?: boolean; NextBeforeId?: number }>(
                    "messages", { chatId: id, beforeId: before });
                messages.unshift(...(res.Messages ?? []));
                if (!res.HasMore || !res.NextBeforeId) break;
                before = res.NextBeforeId;
            }
            agent.setMessages(toAgentMessages(id, messages));
            agent.threadId = newSessionId();
            activeChat.current = id;
            saved.current.add(id);
            activeHealthId.current = summary?.healthId || current;
            setActiveId(id);
            setChatToken(opened.ChatToken ?? "");
            setChatContext(id, opened.ChatToken ?? "");
            setError("");
        } catch {
            setError("Could not open this chat.");
        } finally {
            setOpening(false);
        }
    }, [agent, available, call]);

    return { chats, activeId, available, loading, opening, hasMore, error, chatToken, loadMore, refresh, beforeSend, newChat, openChat };
}

export default function ChatHistorySidebar({ history, open, busy, onClose }: {
    history: ChatHistoryApi;
    open: boolean;
    busy: boolean;
    onClose: () => void;
}) {
    if (!open) return null;
    const onScroll = (e: React.UIEvent<HTMLUListElement>) => {
        const el = e.currentTarget;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 60 && history.hasMore && !history.loading) history.loadMore();
    };
    return (
        <aside className="lv-history" aria-label="Recent chats">
            <div className="lv-history-head">
                <span className="lv-history-title">Recent chats</span>
                <button type="button" className="lv-history-close" onClick={onClose} aria-label="Close recent chats">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                </button>
            </div>
            <button type="button" className="lv-history-new" disabled={busy} onClick={() => { history.newChat(); onClose(); }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                New chat
            </button>
            <ul className="lv-history-list" onScroll={onScroll}>
                {history.chats.map((chat) => (
                    <li key={chat.id} className={`lv-history-item${chat.id === history.activeId ? " lv-history-active" : ""}`}>
                        <button type="button" className="lv-history-open" disabled={busy}
                            onClick={() => { void history.openChat(chat.id); onClose(); }} title={chat.title}>
                            <span className="lv-history-name">{chat.title}</span>
                            <span className="lv-history-time">{[chat.patientName, when(chat.updatedAt)].filter(Boolean).join(" · ")}</span>
                        </button>
                    </li>
                ))}
                {history.loading && <li className="lv-history-loading"><span className="lv-spinner" aria-label="Loading chats" /></li>}
                {!history.loading && history.error && <li className="lv-history-empty">{history.error}</li>}
                {!history.loading && !history.error && history.chats.length === 0 && <li className="lv-history-empty">No chats yet</li>}
            </ul>
        </aside>
    );
}

/** Primary-colour circle shown over the chat while a saved chat loads. */
export function ChatOpeningLoader({ show }: { show: boolean }) {
    if (!show) return null;
    return (
        <div className="lv-chat-opening" role="status" aria-label="Loading chat">
            <span className="lv-spinner lv-spinner-lg" />
        </div>
    );
}
