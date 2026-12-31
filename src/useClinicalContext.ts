import { useEffect, useState } from "react";

import {
    DEFAULT_CLINICAL_CONTEXT,
    type ClinicalApplicationContext,
    type PatientDisplayContext
} from "./ClinicalContext.types.ts";

type DataRecord = Record<string, unknown>;

function getEntityRecord(
    dataset: unknown,
    entityName: string
): DataRecord | null {

    if (!Array.isArray(dataset) || dataset.length !== 1) {
        return null;
    }

    const entity = dataset[0]?.[entityName];

    if (!entity || typeof entity !== "object") {
        return null;
    }

    return entity as DataRecord;
}

function toText(value: unknown): string {
    return value === null || value === undefined
        ? ""
        : String(value).trim();
}

export function getPatientDisplayContext(
    context: ClinicalApplicationContext
): PatientDisplayContext | null {

    const patient = getEntityRecord(
        context.data?.patientDetails,
        "LocalPatient"
    );

    const visit = getEntityRecord(
        context.data?.visitDetails,
        "LocalVisit"
    );

    // Only a Health ID: show a card with just the ID and screen, no other patient data.
    const healthIdOnly = (): PatientDisplayContext | null => {
        const healthId = toText(context.patientHealthId);
        if (!healthId) return null;
        return {
            patientId: healthId,
            displayName: "",
            healthId,
            phoneNumber: "",
            birthdate: "",
            genderId: "",
            visitId: "",
            visitDate: "",
            application: context.application,
            screenTitle: context.screenTitle
        };
    };

    if (!patient) {
        return healthIdOnly();
    }

    const patientId = toText(patient.Id);

    if (!patientId || patientId === "0") {
        return healthIdOnly();
    }

    // The visit is optional; when one is given it must belong to this patient.
    const visitId = visit ? toText(visit.Id) : "";
    if (visit && (!visitId || visitId === "0" || toText(visit.PatientId) !== patientId)) {
        return healthIdOnly();
    }

    const displayName =
        toText(patient.DisplayName) ||
        [
            toText(patient.FirstName),
            toText(patient.LastName)
        ].filter(Boolean).join(" ");

    if (!displayName) {
        return healthIdOnly();
    }

    return {
        patientId,
        displayName,

        healthId: toText(patient.HealthID),

        phoneNumber:
            toText(patient.Phone1) ||
            toText(patient.Phone2),

        birthdate: toText(patient.Birthdate),

        genderId: toText(patient.GenderId),

        visitId,

        visitDate: visit ? toText(visit.DateTime) : "",

        application: context.application,

        screenTitle: context.screenTitle
    };
}

export function useClinicalContext() {

    const [context, setContext] =
        useState<ClinicalApplicationContext>(
            () =>
                window.LuveloClinicalContext ??
                DEFAULT_CLINICAL_CONTEXT
        );

    useEffect(() => {

        const handleContextUpdate = (event: Event) => {

            const customEvent =
                event as CustomEvent<ClinicalApplicationContext>;

            setContext(
                customEvent.detail ??
                DEFAULT_CLINICAL_CONTEXT
            );
        };

        window.addEventListener(
            "luvelo:context-updated",
            handleContextUpdate
        );

        // OnAfterFetch can set the context between the first render and this
        // listener being attached; pick up whatever is there now.
        if (window.LuveloClinicalContext) {
            setContext(window.LuveloClinicalContext);
        }

        return () => {
            window.removeEventListener(
                "luvelo:context-updated",
                handleContextUpdate
            );
        };

    }, []);

    const patient = getPatientDisplayContext(context);

    const hasPatientContext = patient !== null;

    return {
        context,
        patient,
        hasPatientContext
    };
}