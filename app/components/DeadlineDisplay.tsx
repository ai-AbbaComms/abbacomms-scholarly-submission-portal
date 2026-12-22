"use client";

import { useEffect, useState } from "react";
import { formatUtcDateTime, formatWatDateTime } from "../../lib/portal-types";

export function DeadlineDisplay({ iso, label = "Submission deadline" }: { iso: string | null; label?: string }) {
  const [localText, setLocalText] = useState<string>("");

  useEffect(() => {
    if (!iso) return;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const formatted = new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
    setLocalText(`${formatted} (${tz})`);
  }, [iso]);

  if (!iso) {
    return (
      <div className="deadline-box">
        <span className="deadline-label">{label}</span>
        <strong>Rolling year-round intake</strong>
        <small>Issues published in April &amp; October · All timestamps shown in WAT (UTC+1)</small>
      </div>
    );
  }

  return (
    <div className="deadline-box">
      <span className="deadline-label">{label}</span>
      <strong>{formatWatDateTime(iso)}</strong>
      <small>
        UTC equivalent: {formatUtcDateTime(iso)}
        {localText ? ` · Your local time: ${localText}` : ""}
      </small>
    </div>
  );
}
