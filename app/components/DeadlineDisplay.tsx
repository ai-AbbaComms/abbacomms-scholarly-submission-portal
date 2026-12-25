"use client";

import { useEffect, useState } from "react";
import { formatUtcDateTime, formatWatDateTime } from "../../lib/portal-types";

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return "";
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  if (days > 0) return `${days} day${days === 1 ? "" : "s"}, ${hours} hr${hours === 1 ? "" : "s"} remaining`;
  const mins = totalMinutes % 60;
  return `${hours} hr${hours === 1 ? "" : "s"}, ${mins} min remaining`;
}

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
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(deadlineDate);
    setLocalText(`${formatted} (${tz})`);

    const updateCountdown = () => {
      const now = Date.now();
      const opensMs = opensIso ? new Date(opensIso).getTime() : NaN;
      if (!Number.isNaN(opensMs) && now < opensMs) {
        setCountdownText(`Opens in ${formatCountdown(opensMs, now)}`);
      } else if (now < deadlineDate.getTime()) {
        setCountdownText(`Closes in ${formatCountdown(deadlineDate.getTime(), now)}`);
      } else {
        setCountdownText("Submission window closed");
      }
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
      <div className="deadline-box-top">
        <span className="deadline-label">{label}</span>
        {countdownText && <span className="deadline-countdown">{countdownText}</span>}
      </div>
      <strong>{formatWatDateTime(iso)}</strong>
      <small>
        Official zone: Africa/Lagos (WAT, UTC+1) · UTC: {formatUtcDateTime(iso)}
        {localText ? ` · Your local time: ${localText}` : ""}
      </small>
    </div>
  );
}
