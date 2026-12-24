import type { ReactNode } from "react";
import "./WelcomeScreen.css";

interface WelcomeScreenProps {
    onMedicalHistory?: () => void;
    onVisitHistory?: () => void;
    onSurgeryDetails?: () => void;
    disabled?: boolean;
    title?: string;
    subtitle?: string;
    children?: ReactNode;
}

/** Simple welcome screen: centered greeting with the composer below. */
export default function WelcomeScreen({ title, subtitle, children }: WelcomeScreenProps) {
    return (
        <div className="lv-welcome-dashboard lv-welcome-simple">
            <div className="lv-welcome-intro">
                <h2>{title?.trim() || "Hello! I'm Luvelo AI."}</h2>
                <p>{subtitle?.trim() || "How can I help you today?"}</p>
            </div>
            <div className="lv-welcome-bottom">
                <div className="lv-welcome-composer">{children}</div>
            </div>
        </div>
    );
}
