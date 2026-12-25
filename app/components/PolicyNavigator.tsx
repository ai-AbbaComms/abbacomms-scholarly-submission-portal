"use client";

import { useEffect, useMemo, useState } from "react";
import { SupportTriggerButton } from "./SupportTriggerButton";

export type PolicySectionItem = {
  id: string;
  num: string;
  title: string;
  body: string;
  aliasAnchor?: string;
  waiverAction?: boolean;
};

export function PolicyNavigator({
  sections,
  navLabel,
  searchPlaceholder = "Search sections (e.g. waiver, ORCID, peer review, AI)…",
}: {
  sections: readonly PolicySectionItem[];
  navLabel: string;
  searchPlaceholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? "");
  const [showTop, setShowTop] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.body.toLowerCase().includes(q) ||
        s.num.includes(q)
    );
  }, [sections, query]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScroll = () => setShowTop(window.scrollY > 360);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;
    const elements = filtered
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-96px 0px -55% 0px", threshold: 0.05 }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [filtered]);

  return (
    <div className="policy-explorer">
      <div className="policy-search-bar">
        <label htmlFor="policy-filter-input" className="sr-only">
          Filter sections
        </label>
        <input
          id="policy-filter-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={searchPlaceholder}
          className="policy-search-input"
        />
        {query.trim() && (
          <button
            type="button"
            className="btn-subtle policy-clear-btn"
            onClick={() => setQuery("")}
          >
            Clear
          </button>
        )}
        <span className="policy-count" aria-live="polite">
          Showing {filtered.length} of {sections.length}
        </span>
      </div>

      <div className="policy-layout">
        <aside className="policy-toc-rail" aria-label={navLabel}>
          <div className="policy-toc-sticky">
            <div className="policy-toc-title">On this page</div>
            <nav className="policy-toc-list" aria-label={navLabel}>
              {filtered.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className={activeId === s.id ? "active" : undefined}
                  aria-current={activeId === s.id ? "location" : undefined}
                >
                  <span>{s.num}</span>
                  <span>{s.title}</span>
                </a>
              ))}
            </nav>
          </div>
        </aside>

        <div className="policy-sections">
          {filtered.length === 0 ? (
            <div className="policy-card">
              <h2>No matching sections</h2>
              <p>
                No sections matched &ldquo;{query.trim()}&rdquo;. Clear the filter to view all published sections.
              </p>
            </div>
          ) : (
            filtered.map((s) => (
              <section id={s.id} key={s.id} className="policy-card">
                {s.aliasAnchor && <span id={s.aliasAnchor} className="anchor-alias" aria-hidden="true" />}
                <div className="policy-card-head">
                  <span className="policy-num">{s.num}</span>
                  <h2>{s.title}</h2>
                </div>
                <p>{s.body}</p>
                {s.waiverAction && (
                  <div className="policy-inline-actions">
                    <SupportTriggerButton
                      label="Request an AJIC fee waiver (before submitting)"
                      className="button outline"
                      tab="ticket"
                      category="Payment & Billing"
                      subject="AJIC Pre-Submission Fee Waiver Request"
                    />
                  </div>
                )}
              </section>
            ))
          )}
        </div>
      </div>

      {showTop && (
        <button
          type="button"
          className="back-to-top-btn"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          ↑ Back to top
        </button>
      )}
    </div>
  );
}
