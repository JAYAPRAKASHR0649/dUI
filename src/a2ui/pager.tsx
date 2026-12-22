import { useState } from "react";

import { APP_CONFIG } from "../config";

export const PAGE_SIZE = APP_CONFIG.ui.pageSize;

/**
 * Splits a list into pages of PAGE_SIZE. `resetKey` (e.g. the search text or sort)
 * sends the view back to page 1 when it changes.
 */
export function usePager<T>(list: T[], resetKey: unknown = null) {
    const [state, setState] = useState({ page: 0, key: resetKey });
    // A new search/sort goes back to page 1.
    const page = Object.is(state.key, resetKey) ? state.page : 0;
    const setPage = (p: number) => setState({ page: p, key: resetKey });
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    const current = Math.min(page, pages - 1);
    const start = current * PAGE_SIZE;
    return {
        start,
        items: list.slice(start, start + PAGE_SIZE),
        pager: list.length > PAGE_SIZE ? <Pager page={current} pages={pages} total={list.length} start={start} onPage={setPage} /> : null,
    };
}

/** Page numbers to show: first, last, current ±1, with gaps as null. */
function pageList(page: number, pages: number): Array<number | null> {
    const keep = new Set([0, pages - 1, page - 1, page, page + 1].filter((p) => p >= 0 && p < pages));
    const out: Array<number | null> = [];
    let prev = -1;
    for (const p of [...keep].sort((a, b) => a - b)) {
        if (p - prev > 1) out.push(null);
        out.push(p);
        prev = p;
    }
    return out;
}

function Pager({ page, pages, total, start, onPage }: { page: number; pages: number; total: number; start: number; onPage: (p: number) => void }) {
    return (
        <nav className="la-pager" aria-label="Pagination">
            <span className="la-sub">{start + 1}–{Math.min(start + PAGE_SIZE, total)} of {total}</span>
            <div className="la-pager-btns">
                <button type="button" className="la-pg" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="Previous page">‹</button>
                {pageList(page, pages).map((p, i) =>
                    p === null ? (
                        <span key={`g${i}`} className="la-pg-gap">…</span>
                    ) : (
                        <button key={p} type="button" className={`la-pg${p === page ? " la-pg-on" : ""}`} aria-current={p === page ? "page" : undefined}
                            onClick={() => onPage(p)}>{p + 1}</button>
                    )
                )}
                <button type="button" className="la-pg" disabled={page === pages - 1} onClick={() => onPage(page + 1)} aria-label="Next page">›</button>
            </div>
        </nav>
    );
}
