"use client";

import { useEffect, useState } from "react";
import {
  formatDeadlineStatusLine,
  formatLongUtcDateTime,
  formatLongWatDateTime,
} from "../../lib/portal-types";

export function DeadlineDisplay({
  iso,
  opensIso = null,
  label = "Submission deadline",
  programme = "AICIC",
}: {
  iso: string | null;
  opensIso?: string | null;
  label?: string;
  programme?: "AICIC" | "AJIC";
}) {
  const [localText, setLocalText] = useState<string>("");
  const [countdownText, setCountdownText] = useState<string>("");

  useEffect(() => {
    if (!iso) return;
    const deadlineDate = new Date(iso);
    if (Number.isNaN(deadlineDate.getTime())) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const formatted = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(deadlineDate);
    setLocalText(`${formatted} (${tz})`);

    const updateCountdown = () => {
      setCountdownText(formatDeadlineStatusLine(iso, opensIso, Date.now()));
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 60_000);
    return () => clearInterval(timer);
  }, [iso, opensIso]);

  if (!iso || programme === "AJIC") {
    return (
      <div className="deadline-box">
        <span className="deadline-label">{label}</span>
        <strong>Rolling year-round intake · April Issue &amp; October Issue</strong>
        <small>
          Manuscripts are accepted year-round and scheduled into the next April or October issue upon completion of double-anonymous peer review and production checks. All portal timestamps are shown in West Africa Time (Africa/Lagos, WAT, UTC+1).
        </small>
      </div>
    );
  }

  return (
    <div className="deadline-box">
      <div className="deadline-primary">
        <span className="deadline-label">{label}</span>
        <strong>{formatLongWatDateTime(iso)}</strong>
        <small>
          Official zone: Africa/Lagos (WAT, UTC+1) · UTC: {formatLongUtcDateTime(iso)}
          {localText ? ` · Your local time: ${localText}` : ""}
        </small>
      </div>
      {countdownText && (
        <div className="deadline-status-row">
          <span className="deadline-countdown">{countdownText}</span>
        </div>
      )}
    </div>
  );
}
