import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCopilotKit, useThreads } from "@copilotkit/react-core/v2";
import "./ChatHistory.css";
import { makeChatTitle } from "./chatTitle";

type AgentLike = {
    messages: Array<{ id: string; role: string; content?: unknown }>;
    threadId: string;
    isRunning: boolean;
};

export interface ChatSummary {
    id: string;
    title: string;
    updatedAt: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function when(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const today = new Date();
    if (d.toDateString() === today.toDateString()) {
        const h = d.getHours();
        return `${String(h % 12 || 12).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
    }
    return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export interface ChatHistoryApi {
    chats: ChatSummary[];
    activeId: string;
    /** true only when CopilotKit stores the chats (paid plan); nothing is kept in the browser. */
    available: boolean;
    /** threadId to give the chat for the chat picked from the list. */
    threadId?: string;
    newChat: () => void;
    openChat: (id: string) => void;
    deleteChat: (id: string) => void;
}

export function useChatHistory(agent: AgentLike, agentId: string, patientName: string): ChatHistoryApi {
    const { copilotkit } = useCopilotKit();
    const available = Boolean((copilotkit as { threadEndpoints?: unknown }).threadEndpoints);
    const threadsApi = useThreads({ agentId, enabled: available, limit: 50 });
    const [threadId, setThreadId] = useState<string | undefined>(undefined);
    const titled = useRef(new Set<string>());

    // Give a stored chat a topic title once it has its first reply.
    const nameCurrent = useCallback(() => {
        if (!available || agent.isRunning) return;
        const messages = agent.messages;
        if (!messages.some((m) => m.role === "user") || !messages.some((m) => m.role === "assistant")) return;
        const id = agent.threadId;
        const thread = threadsApi.threads.find((t) => t.id === id);
        if (!thread || thread.name || titled.current.has(id)) return;
        titled.current.add(id);
        threadsApi.renameThread(id, makeChatTitle(messages, patientName)).catch(() => titled.current.delete(id));
    }, [agent, available, patientName, threadsApi]);

    useEffect(() => {
        if (!available) return;
        const sub = (agent as unknown as { subscribe: (s: object) => { unsubscribe: () => void } }).subscribe({
            onRunFinalized: () => setTimeout(nameCurrent, 0),
        });
        return () => sub.unsubscribe();
    }, [agent, available, nameCurrent]);
    useEffect(() => { nameCurrent(); }, [threadsApi.threads, nameCurrent]);

    const newChat = useCallback(() => {
        if (!available || agent.isRunning) return;
        threadsApi.startNewThread();
        setThreadId(undefined);
    }, [agent, available, threadsApi]);

    const openChat = useCallback((id: string) => {
        if (!available || agent.isRunning) return;
        setThreadId(id);
    }, [agent, available]);

    const deleteChat = useCallback((id: string) => {
        if (!available) return;
        threadsApi.deleteThread(id).catch(() => undefined);
        if (id === threadId) newChat();
    }, [available, newChat, threadId, threadsApi]);

    const chats = useMemo<ChatSummary[]>(() => available
        ? threadsApi.threads.map((t) => ({ id: t.id, title: t.name || "New Conversation", updatedAt: t.lastRunAt || t.updatedAt }))
        : [],
    [available, threadsApi.threads]);

    return { chats, activeId: threadId ?? agent.threadId, available, threadId, newChat, openChat, deleteChat };
}

export default function ChatHistorySidebar({ history, open, busy, onClose }: {
    history: ChatHistoryApi;
    open: boolean;
    busy: boolean;
    onClose: () => void;
}) {
    if (!open) return null;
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
            <ul className="lv-history-list">
                {history.chats.length === 0 ? (
                    <li className="lv-history-empty">No chats yet</li>
                ) : history.chats.map((chat) => (
                    <li key={chat.id} className={`lv-history-item${chat.id === history.activeId ? " lv-history-active" : ""}`}>
                        <button type="button" className="lv-history-open" disabled={busy}
                            onClick={() => { history.openChat(chat.id); onClose(); }} title={chat.title}>
                            <span className="lv-history-name">{chat.title}</span>
                            <span className="lv-history-time">{when(chat.updatedAt)}</span>
                        </button>
                        <button type="button" className="lv-history-delete" disabled={busy}
                            onClick={() => history.deleteChat(chat.id)} aria-label={`Delete ${chat.title}`}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
                        </button>
                    </li>
                ))}
            </ul>
        </aside>
    );
}
