export type StoredMessage = { Id?: number; Role?: string; Content?: string };
export type RestoredMessage = { id: string; role: "user" | "assistant"; content: string };

/** Turns saved chat rows into agent messages; assistant text is kept exactly as stored so every UI component renders as it did live. */
export function toAgentMessages(chatId: string, rows: StoredMessage[]): RestoredMessage[] {
    const out: RestoredMessage[] = [];
    let skipReply = false;
    rows.forEach((m, i) => {
        const role = String(m?.Role ?? "").trim().toLowerCase();
        const content = typeof m?.Content === "string" ? m.Content : "";
        if ((role !== "user" && role !== "assistant") || !content.trim()) return;
        // Hidden follow-up requests (and their answers) were never shown as chat messages.
        if (role === "user") skipReply = isHiddenRequest(cleanUserText(content));
        if (skipReply) return;
        const text = role === "user" ? cleanUserText(content) : content;
        if (!text.trim()) return;
        out.push({ id: `hist-${chatId}-${m.Id ?? i}`, role, content: text });
    });
    return out;
}

/** A hypothesis follow-up the app sends on its own, not a question the user typed. */
export function isHiddenRequest(text: string): boolean {
    return /^\s*QuestionType:\s*\d+[\s\S]*\bHypothesis:\s*True\s*$/i.test(text);
}

/** Removes the hidden blocks sent along with a question, leaving only what the user typed. */
export function cleanUserText(content: string): string {
    return content
        .replace(/\[PROVIDER_UUID\][0-9a-f-]{36}/gi, "")
        .replace(/\[([A-Z_]+)\][\s\S]*?\[\/\1\]/g, "")
        .trim();
}

export type HistoryAction = "list" | "create" | "open" | "messages";

/** Hidden message the agent answers with chat history data instead of an AI reply. */
export function buildHistoryCommand(apiKey: string, userId: string, action: HistoryAction, params: Record<string, unknown> = {}): string {
    return "[CHAT_HISTORY]" + JSON.stringify({ apiKey, userId, action, ...params }) + "[/CHAT_HISTORY]";
}

/** Reads the agent's [CHAT_HISTORY_RESULT] reply; throws with the error message when it failed. */
export function readHistoryResult<T>(text: string): T {
    const m = /\[CHAT_HISTORY_RESULT\]([\s\S]*?)\[\/CHAT_HISTORY_RESULT\]/.exec(text || "");
    if (!m) throw new Error("No chat history result in the reply.");
    const parsed = JSON.parse(m[1]) as { Status?: number; Data?: { ErrorMessage?: string } };
    const status = Number(parsed.Status ?? 0);
    const data = (parsed.Data ?? {}) as T & { ErrorMessage?: string };
    if (status !== 200 || data.ErrorMessage) throw new Error(data.ErrorMessage || `Status ${status}`);
    return data;
}
