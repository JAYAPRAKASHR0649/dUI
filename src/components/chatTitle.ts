type Msg = { role: string; content?: unknown };

/** Plain text of a message, without the hidden context blocks sent to the agent. */
export function plainText(content: unknown): string {
    const text = typeof content === "string"
        ? content
        : Array.isArray(content)
            ? content.map((p) => (p && typeof p === "object" && (p as { type?: string }).type === "text" ? String((p as { text?: unknown }).text ?? "") : "")).join(" ")
            : "";
    return text
        .replace(/\[([A-Z_]+)\][\s\S]*?\[\/\1\]/g, " ")
        .replace(/\[PROVIDER_UUID\][0-9a-f-]{36}/gi, " ")
        .replace(/\[[A-Z_]{3,}\][^\n]*/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

const TOPICS: Array<[RegExp, string]> = [
    [/\bvisit/i, "Visit History"],
    [/\bsurg/i, "Surgery Details"],
    [/\bhiv\b|\bart\b|antiretro/i, "HIV Details"],
    [/\bregimen|medication|prescri/i, "Treatment Regimen"],
    [/medical history|history of|past history|\bhistory\b/i, "Medical History"],
    [/patient (detail|profile|info)|demograph|\bprofile\b/i, "Patient Details"],
    [/\b(search|find|look ?up|select)\b.*\bpatient|\bpatient\b.*\b(search|find)\b/i, "Patient Search"],
    [/\b(image|photo|scan|x-?ray|report|attachment|document|file|pdf)\b/i, "Report Analysis"],
    [/\bhypothes/i, "Hypothesis Review"],
    [/follow[- ]?up/i, "Follow-up Questions"],
];

const STOP = new Set(("a an the and or of for to in on at by with about from into is are was were be been am do does did " +
    "can could should would will shall may might must i me my we our you your he she it they them this that these those " +
    "what which who whom how why when where please tell show give explain describe help need want know get let make " +
    "patient patients hi hello hey thanks thank ok okay some any more most very just also there here have has had " +
    "me us its his her their than then so not no yes year years old aged age male female man woman boy girl child baby " +
    "month months week weeks day days since presenting presents complains complaining having has had suffering").split(" "));

const titleCase = (s: string) => s.replace(/\b([a-z])/g, (c) => c.toUpperCase());

/** A short, descriptive title for a chat, based on its topic rather than its first question. */
export function makeChatTitle(messages: Msg[], patientName = ""): string {
    const userTexts = messages.filter((m) => m.role === "user").map((m) => plainText(m.content)).filter(Boolean);
    const GREETING = /^(hi|hello|hey|good (morning|afternoon|evening)|thanks|thank you|ok|okay)[\s!.,]*$/i;
    const first = userTexts.find((t) => !GREETING.test(t)) ?? "";
    const firstReply = messages.find((m) => m.role === "assistant" && typeof m.content === "string")?.content as string | undefined;
    const apiName = (/API Name:\s*([A-Za-z|_ ]+)/i.exec(firstReply ?? "")?.[1] ?? "").trim().toLowerCase();
    const suffix = patientName ? ` · ${patientName}` : "";

    for (const [re, label] of TOPICS) if (re.test(first)) return label + (label.startsWith("Patient Search") ? "" : suffix);

    const words = first.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/)
        .filter((w) => w.length > 2 && !STOP.has(w));
    const topic = titleCase([...new Set(words)].slice(0, 4).join(" "));
    if (apiName.includes("diagnosis")) return topic ? `Diagnosis: ${topic}` : "Diagnosis Review";
    if (apiName.includes("attachment")) return "Report Analysis" + suffix;
    if (apiName.includes("followup")) return topic ? `Follow-up: ${topic}` : "Follow-up Questions";
    if (/\b(symptom|pain|fever|cough|ache|rash|bleed|swell|vomit|nause|dizz|breath)/i.test(first)) return topic ? `Symptoms: ${topic}` : "Symptom Review";
    if (topic) return topic;
    return "New Conversation";
}

