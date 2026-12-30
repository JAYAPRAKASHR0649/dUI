export interface ParsedHypothesisPayload {
    type?: string;
    content?: string;
    symptoms?: Array<{ name?: string; checked?: boolean }>;
}

/** Builds a structured hypothesis follow-up prompt for SpecificDiseaseInfoAPI. */
export function buildHypothesisRequest(
    questionType: number,
    disease: string,
    medicalDescription: string,
    uploadId = ""
): string {
    return [
        `QuestionType: ${questionType}`,
        `Disease: ${disease.trim()}`,
        `MedicalDescription: ${medicalDescription.trim()}`,
        `UploadId: ${uploadId.trim()}`,
        "",
        "Hypothesis: True",
    ].join("\n");
}

/** Extracts display content and detects diagnosis/attachment API markers without mutating agent history. */
export function parseAgentResponse(content: string) {
    const text = String(content || "").replace(/\r\n/g, "\n");
    const marker = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?API[ \t]*Name(?:\*\*)?[ \t]*:[ \t]*(?:\*\*)?(Diagnosis|Attachment|MedicalQuestion|FollowUpQuestions|Hypothesis)(?:\*\*)?[ \t.]*$/gim;
    const matches = [...text.matchAll(marker)];
    let apiName = matches[0]?.[1].toLowerCase() || "";
    // A diagnosis reply sent without its API Name line still shows as cards:
    // a numbered "1." item plus a Matching / Non-matching Symptoms section.
    if (!apiName && looksLikeDiagnosis(text)) apiName = "diagnosis";
    return {
        apiName,
        cleanContent: text.replace(marker, "").trim(),
        isDiagnosis: apiName === "diagnosis" || apiName === "attachment",
    };
}

function looksLikeDiagnosis(text: string): boolean {
    if (/^\s*[{[]/.test(text)) return false;
    const firstItem = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?1\.[ \t]+\S/m.test(text);
    const symptoms = /^[ \t]*(?:[-*•][ \t]+)?(?:#{1,6}[ \t]+)?(?:\*\*|__)?(?:Matching|Non[- ]?matching|Missing)[ \t]+Symptoms/im.test(text);
    return firstItem && symptoms;
}

/** Removes internal API Name markers and horizontal rule separators from a hypothesis response. */
export function stripHypothesisMarker(text: string): string {
    return String(text || "")
        .replace(/^[ \t]*(?:\*\*)?API\s*Name\s*:\s*(?:Diagnosis|Attachment|MedicalQuestion|FollowUpQuestions|Hypothesis)(?:\*\*)?[ \t]*$/gim, "")
        .replace(/(?:^|\n)[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*(?=\n|$)/g, "\n")
        .trim();
}

/** Safely extracts JSON hypothesis payload if returned by SpecificDiseaseInfoAPI; returns null for prose. */
export function parseHypothesisPayload(normalized: string): ParsedHypothesisPayload | null {
    try {
        const parsed = JSON.parse(normalized) as { data?: ParsedHypothesisPayload };
        return parsed?.data ?? null;
    } catch {
        return null;
    }
}
