import { useState } from "react";

function sameSite(url: string): boolean {
    if (!/^https?:\/\//i.test(url) || typeof location === "undefined") return false;
    try { return new URL(url).origin === location.origin; } catch { return false; }
}

/**
 * Round avatar: a photo when src is an image URL, otherwise initials. With src "initials"
 * the initials come from `name` (the card title); any other text in src is the name itself.
 */
export function Avatar({ src, name }: { src: string; name: string }) {
    const [failed, setFailed] = useState(false);
    // Only pictures from this site or embedded data load; another site would learn who is viewing.
    const isImg = /^data:image\//i.test(src.trim()) || sameSite(src.trim());
    const who = isImg || /^initials$/i.test(src.trim()) ? name : src;
    // Drop a "Patient:" / "Name -" style prefix so "Patient: Sam Matsebula" gives "SM".
    const person = who.replace(/^[^:]*:\s*/, "").replace(/^(patient|name)\s*[-–]\s*/i, "");
    const initials = person.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
    return isImg && !failed
        ? <img className="la-avatar" src={src.trim()} alt={who} referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <span className="la-avatar" role="img" aria-label={who}>{initials}</span>;
}
