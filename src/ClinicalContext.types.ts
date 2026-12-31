export interface ClinicalApplicationContext {

    contextVersion: number;

    application: string;

    screen: string;

    screenTitle: string;


    contextScope?: string;

    patientHealthId?: string;

    data: Record<string, unknown>;
}


export const DEFAULT_CLINICAL_CONTEXT:
    ClinicalApplicationContext = {

        contextVersion: 1,

        application: "",

        screen: "",

        screenTitle: "",


        contextScope: "",

        patientHealthId: "",

        data: {}

    };


export interface PatientDisplayContext {

    patientId: string;

    displayName: string;

    healthId: string;

    phoneNumber: string;

    birthdate: string;

    genderId: string;

    visitId: string;

    visitDate: string;

    application: string;

    screenTitle: string;

}


declare global {

    interface Window {

        LuveloClinicalContext?:
            ClinicalApplicationContext;

    }

}