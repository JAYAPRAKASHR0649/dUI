import { useEffect, useRef, useState } from "react";
import { APP_CONFIG } from "./config";

const TRANSCRIPTION_URL = APP_CONFIG.speech.transcriptionUrl;
const TRANSCRIPTION_TIMEOUT_MS = APP_CONFIG.speech.timeoutMs;

// The service sometimes returns UTF-8 text that was decoded as Windows-1252/Latin-1
// on its way out (e.g. "à¦¹à§à¦²à§" instead of "হ্যালো"). Turn such text back into
// its original bytes and decode them as UTF-8. Text that is already correct is
// returned unchanged.
const CP1252: Record<number, number> = {
    0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86,
    0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c,
    0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
    0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
    0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

export function repairMojibake(text: string): string {
    if (!/[\u00c2-\u00f4][\u0080-\u00bf\u0152-\u2122]/.test(text)) return text;
    const bytes: number[] = [];
    for (const ch of text) {
        const code = ch.codePointAt(0)!;
        if (code < 0x100) bytes.push(code);
        else if (CP1252[code] !== undefined) bytes.push(CP1252[code]);
        else return text;
    }
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    } catch {
        return text;
    }
}

type RecordingStatus =
    | "idle"
    | "recording"
    | "transcribing";

interface SpeechToTextOptions {
    onTranscription: (text: string) => void;
}

export function useSpeechToText({
    onTranscription
}: SpeechToTextOptions) {

    const [status, setStatus] =
        useState<RecordingStatus>("idle");

    const [error, setError] = useState("");

    const mediaRecorderRef =
        useRef<MediaRecorder | null>(null);

    const streamRef =
        useRef<MediaStream | null>(null);

    const audioChunksRef =
        useRef<Blob[]>([]);

    const busyRef = useRef(false);

    const mountedRef = useRef(true);

    const abortRef =
        useRef<AbortController | null>(null);


    // Release microphone

    function releaseMicrophone() {

        streamRef.current
            ?.getTracks()
            .forEach(track => track.stop());

        streamRef.current = null;

    }


    // Select supported audio format

    function getSupportedMimeType(): string {

        const formats = [
            "audio/webm;codecs=opus",
            "audio/webm",
            "audio/mp4"
        ];

        return formats.find(format =>
            MediaRecorder.isTypeSupported(format)
        ) || "";

    }


    // Generate matching file extension

    function getFileExtension(
        contentType: string
    ): string {

        if (contentType.includes("webm")) {
            return "webm";
        }

        if (contentType.includes("mp4")) {
            return "m4a";
        }

        if (contentType.includes("ogg")) {
            return "ogg";
        }

        if (contentType.includes("wav")) {
            return "wav";
        }

        if (contentType.includes("mpeg")) {
            return "mp3";
        }

        throw new Error("Unsupported audio format.");

    }


    // Send recorded audio directly to OutSystems

    async function transcribeAudio(
        audioBlob: Blob
    ) {

        setStatus("transcribing");

        const controller = new AbortController();

        abortRef.current = controller;

        const timeout = window.setTimeout(
            () => controller.abort(),
            TRANSCRIPTION_TIMEOUT_MS
        );

        try {

            if (audioBlob.size === 0) {
                throw new Error("No audio was recorded.");
            }

            const contentType =
                audioBlob.type.split(";")[0];

            const extension =
                getFileExtension(contentType);

            const fileName =
                `recording.${extension}`;

            const response = await fetch(
                TRANSCRIPTION_URL,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/octet-stream",

                        "X-File-Name":
                            fileName,

                        "X-Audio-Type":
                            contentType,

                        ...(APP_CONFIG.speech.clientId && APP_CONFIG.speech.clientSecret
                            ? {
                                client_id: APP_CONFIG.speech.clientId,
                                client_secret: APP_CONFIG.speech.clientSecret
                            }
                            : {})
                    },

                    credentials: "omit",

                    body: audioBlob,

                    signal: controller.signal
                }
            );

            if (!response.ok) {

                throw new Error(
                    `Transcription failed: ${response.status}`
                );

            }

            const text = repairMojibake(await response.text()).trim();

            if (!text) {

                throw new Error(
                    "No speech was detected."
                );

            }

            if (mountedRef.current) {

                onTranscription(text);

            }

        } catch (err) {

            if (mountedRef.current) {

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to transcribe audio."
                );

            }

        } finally {

            window.clearTimeout(timeout);

            abortRef.current = null;

            busyRef.current = false;

            audioChunksRef.current = [];

            if (mountedRef.current) {
                setStatus("idle");
            }

        }

    }


    // Start microphone recording

    async function startRecording() {

        if (busyRef.current) {
            return;
        }

        busyRef.current = true;

        setError("");

        try {

            if (
                !navigator.mediaDevices?.getUserMedia ||
                typeof MediaRecorder === "undefined"
            ) {

                throw new Error(
                    "Microphone recording is not supported."
                );

            }

            const stream =
                await navigator.mediaDevices.getUserMedia({
                    audio: true
                });

            if (!mountedRef.current) {

                stream.getTracks()
                    .forEach(track => track.stop());

                busyRef.current = false;

                return;

            }

            streamRef.current = stream;

            audioChunksRef.current = [];

            const mimeType = getSupportedMimeType();

            if (!mimeType) {
                throw new Error(
                    "No supported audio format is available."
                );
            }

            const recorder = new MediaRecorder(
                stream,
                { mimeType }
            );

            mediaRecorderRef.current = recorder;


            // Collect recorded audio

            recorder.ondataavailable = event => {

                if (event.data.size > 0) {

                    audioChunksRef.current.push(
                        event.data
                    );

                }

            };


            // Recording stopped

            recorder.onstop = () => {

                const audioBlob = new Blob(
                    audioChunksRef.current,
                    {
                        type: recorder.mimeType
                    }
                );

                releaseMicrophone();

                mediaRecorderRef.current = null;

                if (mountedRef.current) {

                    void transcribeAudio(audioBlob);

                }

            };


            // Recording error

            recorder.onerror = () => {

                recorder.onstop = null;

                releaseMicrophone();

                mediaRecorderRef.current = null;

                audioChunksRef.current = [];

                busyRef.current = false;

                if (mountedRef.current) {

                    setError("Audio recording failed.");

                    setStatus("idle");

                }

            };

            recorder.start();

            setStatus("recording");

        } catch (err) {

            releaseMicrophone();

            busyRef.current = false;

            if (mountedRef.current) {

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to access microphone."
                );

                setStatus("idle");

            }

        }

    }


    // Stop recording

    function stopRecording() {

        const recorder = mediaRecorderRef.current;

        if (
            recorder &&
            recorder.state === "recording"
        ) {

            recorder.stop();

        }

    }


    // Cleanup when component is removed

    useEffect(() => {

        mountedRef.current = true;

        return () => {

            mountedRef.current = false;

            abortRef.current?.abort();

            const recorder = mediaRecorderRef.current;

            if (recorder) {

                recorder.onstop = null;

                recorder.ondataavailable = null;

                recorder.onerror = null;

                if (recorder.state !== "inactive") {

                    recorder.stop();

                }

            }

            releaseMicrophone();

            audioChunksRef.current = [];

            busyRef.current = false;

        };

    }, []);


    return {

        status,

        error,

        isRecording: status === "recording",

        isTranscribing: status === "transcribing",

        startRecording,

        stopRecording

    };

}