"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  editionKindLabel,
  formatEditionPublicationLabel,
  type ProgrammeCode,
  type PublicCatalogueEdition,
} from "../../lib/portal-types";

function nonBreakingId(value: string): string {
  return value.replace(/-/g, "\u2011");
}

export function PublicCatalogueView({
  editions,
  initialProgramme = "ALL",
  initialQuery = "",
}: {
  editions: PublicCatalogueEdition[];
  initialProgramme?: "ALL" | ProgrammeCode;
  initialQuery?: string;
}) {
  const [programme, setProgramme] = useState<"ALL" | ProgrammeCode>(initialProgramme);
  const [query, setQuery] = useState(initialQuery);

  // Sync catalogue filter state with URL (?programme=...&q=...) for shareable links & refresh persistence
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (programme === "ALL") {
      url.searchParams.delete("programme");
    } else {
      url.searchParams.set("programme", programme);
    }
    const cleanQ = query.trim();
    if (!cleanQ) {
      url.searchParams.delete("q");
    } else {
      url.searchParams.set("q", cleanQ);
    }
    const nextRelative = `${url.pathname}${url.search}${url.hash}`;
    const currentRelative = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextRelative !== currentRelative) {
      window.history.replaceState(window.history.state, "", nextRelative);
    }
  }, [programme, query]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const rawProg = (sp.get("programme") || "").toUpperCase();
      setProgramme(rawProg === "AJIC" || rawProg === "AICIC" ? rawProg : "ALL");
      setQuery((sp.get("q") || "").trim().slice(0, 120));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return editions
      .filter((ed) => programme === "ALL" || ed.programme_code === programme)
      .map((ed) => {
        if (!q) return { edition: ed, items: ed.items };
        const editionMatches =
          ed.title.toLowerCase().includes(q) ||
          ed.programme_code.toLowerCase().includes(q) ||
          String(ed.publication_year).includes(q) ||
          (ed.issue_month || "").toLowerCase().includes(q) ||
          (ed.issn_print || "").toLowerCase().includes(q) ||
          (ed.issn_online || "").toLowerCase().includes(q) ||
          (ed.digital_isbn || "").toLowerCase().includes(q) ||
          (ed.print_isbn || "").toLowerCase().includes(q);
        const matchingItems = ed.items.filter((item) => {
          const authorsText = (item.authors || [])
            .map((a) => `${a.display_name} ${a.affiliation || ""}`)
            .join(" ")
            .toLowerCase();
          return (
            item.title.toLowerCase().includes(q) ||
            (item.abstract || "").toLowerCase().includes(q) ||
            (item.keywords || "").toLowerCase().includes(q) ||
            (item.article_number || "").toLowerCase().includes(q) ||
            (item.doi || "").toLowerCase().includes(q) ||
            authorsText.includes(q)
          );
        });
        if (editionMatches) return { edition: ed, items: matchingItems.length ? matchingItems : ed.items };
        if (matchingItems.length > 0) return { edition: ed, items: matchingItems };
        return null;
      })
      .filter((entry): entry is { edition: PublicCatalogueEdition; items: PublicCatalogueEdition["items"] } => entry !== null);
  }, [editions, programme, query]);

  const ajicCount = editions.filter((e) => e.programme_code === "AJIC").length;
  const aicicCount = editions.filter((e) => e.programme_code === "AICIC").length;
  const totalCatalogueRecords = editions.reduce((sum, ed) => sum + 1 + ed.items.length, 0);
  const showSearchBar = totalCatalogueRecords >= 10 || query.trim().length > 0;

  return (
    <div className="catalogue-explorer">
      <div className="catalogue-controls" role="region" aria-label="Filter published catalogue">
        <div className="catalogue-tabs" role="tablist" aria-label="Filter by programme">
          <button
            type="button"
            role="tab"
            aria-selected={programme === "ALL"}
            className={`catalogue-tab ${programme === "ALL" ? "active" : ""}`}
            onClick={() => setProgramme("ALL")}
          >
            All published ({editions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={programme === "AJIC"}
            className={`catalogue-tab ${programme === "AJIC" ? "active" : ""}`}
            onClick={() => setProgramme("AJIC")}
          >
            AJIC Journal ({ajicCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={programme === "AICIC"}
            className={`catalogue-tab ${programme === "AICIC" ? "active" : ""}`}
            onClick={() => setProgramme("AICIC")}
          >
            AICIC Proceedings ({aicicCount})
          </button>
        </div>

        {showSearchBar && (
          <div className="catalogue-search-row">
            <input
              type="search"
              className="policy-search-input"
              aria-label="Search published editions, articles, authors, or keywords"
              placeholder="Search title, author, ISSN, or ISBN…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" className="button outline policy-clear-btn" onClick={() => setQuery("")}>
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {filtered.length ? (
        <div className="catalogue-edition-list">
          {filtered.map(({ edition, items }) => (
            <article key={edition.id} className="catalogue-edition-card">
              <header className="catalogue-edition-head">
                <div className="catalogue-edition-badges">
                  <span className="catalogue-kind-tag">{edition.programme_code} · {editionKindLabel(edition.kind)}</span>
                  <span className="status-pill green">Published</span>
                </div>
                <h2>{edition.title}</h2>
                <p className="catalogue-edition-period">{formatEditionPublicationLabel(edition)}</p>

                <dl className="catalogue-meta-dl">
                  {edition.programme_code === "AJIC" ? (
                    <>
                      {edition.issn_print && (
                        <div>
                          <dt>Print ISSN</dt>
                          <dd><span className="nowrap-id">{nonBreakingId(edition.issn_print)}</span></dd>
                        </div>
                      )}
                      {edition.issn_online && (
                        <div>
                          <dt>Online ISSN</dt>
                          <dd><span className="nowrap-id">{nonBreakingId(edition.issn_online)}</span></dd>
                        </div>
                      )}
                      {edition.licence && (
                        <div>
                          <dt>Licence</dt>
                          <dd>{edition.licence}</dd>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {edition.digital_isbn && (
                        <div>
                          <dt>Digital ISBN</dt>
                          <dd><span className="nowrap-id">{nonBreakingId(edition.digital_isbn)}</span></dd>
                        </div>
                      )}
                      {edition.print_isbn && (
                        <div>
                          <dt>Print ISBN</dt>
                          <dd><span className="nowrap-id">{nonBreakingId(edition.print_isbn)}</span></dd>
                        </div>
                      )}
                      {edition.conference_format && (
                        <div>
                          <dt>Format</dt>
                          <dd>{edition.conference_format}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Licensing</dt>
                        <dd>Proceedings licensing terms pending formal approval</dd>
                      </div>
                    </>
                  )}
                </dl>
              </header>

              <div className="catalogue-items-section">
                {items.length > 0 ? (
                  <>
                    <h3 className="catalogue-items-heading">
                      Published articles ({items.length})
                    </h3>
                    <ol className="catalogue-article-list">
                      {items.map((item) => {
                        const itemKey = `${edition.id}-${item.item_order}`;
                        return (
                          <li key={itemKey} className="catalogue-article-item">
                            <div className="catalogue-article-top">
                              {item.article_number && (
                                <span className="detail-meta-pill num-cell">{item.article_number}</span>
                              )}
                              {item.page_range && (
                                <span className="catalogue-article-pages num-cell">pp. {item.page_range}</span>
                              )}
                              {item.doi && (
                                <a
                                  href={`https://doi.org/${encodeURIComponent(item.doi)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-text-link catalogue-article-doi"
                                >
                                  DOI: {item.doi} ↗
                                </a>
                              )}
                            </div>
                            <h4>{item.title}</h4>
                            {Array.isArray(item.authors) && item.authors.length > 0 && (
                              <p className="catalogue-article-authors">
                                {item.authors
                                  .map((a) => (a.affiliation ? `${a.display_name} (${a.affiliation})` : a.display_name))
                                  .join(" · ")}
                              </p>
                            )}
                            {item.keywords && (
                              <p className="catalogue-article-keywords">
                                <strong>Keywords:</strong> {item.keywords}
                              </p>
                            )}
                            {item.abstract && (
                              <details className="catalogue-abstract-details">
                                <summary>Read abstract</summary>
                                <p>{item.abstract}</p>
                              </details>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </>
                ) : (
                  <div className="catalogue-empty-items">
                    <p>
                      Individual article records for this edition are currently being indexed into the portal catalogue. Please consult the official AJIC website for published issue details.
                    </p>
                    <div className="catalogue-empty-links">
                      {edition.programme_code === "AJIC" ? (
                        <>
                          <Link href="/ajic" className="inline-text-link">AJIC Journal overview</Link>
                          <a href="https://abbacomms.com/ajic/guidelines/" target="_blank" rel="noreferrer" className="inline-text-link">
                            Official AJIC website ↗
                          </a>
                        </>
                      ) : (
                        <>
                          <Link href="/aicic" className="inline-text-link">AICIC Conference overview</Link>
                          <a href="https://abbacomms.com/aicic2027/" target="_blank" rel="noreferrer" className="inline-text-link">
                            Official AICIC 2027 website ↗
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="catalogue-empty-state">
          <h2>
            {query
              ? "No published records match your search"
              : programme === "AICIC"
                ? "No published AICIC proceedings editions yet"
                : "No published editions available yet"}
          </h2>
          <p>
            {query
              ? "Try clearing the search query or switching to All published editions."
              : programme === "AICIC"
                ? "AICIC 2027 Conference Proceedings (14–15 August 2027, Fully Virtual) are currently open for upcoming intake and will appear here after peer review, conference presentation, and formal publication."
                : "Published issues and proceedings editions will appear here automatically upon release."}
          </p>
          <div className="catalogue-empty-links">
            {query && (
              <button type="button" className="button outline" onClick={() => setQuery("")}>
                Clear search
              </button>
            )}
            {programme !== "ALL" && (
              <button type="button" className="button outline" onClick={() => setProgramme("ALL")}>
                View all published editions
              </button>
            )}
            <Link href="/aicic" className="inline-text-link">AICIC 2027 Conference</Link>
            <Link href="/ajic" className="inline-text-link">AJIC Journal</Link>
          </div>
        </div>
      )}
    </div>
  );
}
