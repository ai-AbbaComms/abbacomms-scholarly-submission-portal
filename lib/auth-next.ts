export type PathwayContext = {
  programme: "AICIC" | "AJIC" | null;
  isNewSubmission: boolean;
  label: string;
  sublabel: string;
};

export function resolveSafeAuthNext(requestedNext?: string, programme?: string): string {
  if (requestedNext) {
    const trimmed = requestedNext.trim();
    if (
      (trimmed.startsWith("/account") || trimmed.startsWith("/workspace")) &&
      !trimmed.includes("..") &&
      !trimmed.includes("\\") &&
      !trimmed.startsWith("//")
    ) {
      return trimmed;
    }
  }
  const prog = (programme || "").trim().toUpperCase();
  if (prog === "AICIC" || prog === "AJIC") {
    return `/workspace/author?section=new&programme=${prog}`;
  }
  return "/workspace/author";
}

export function describeAuthPathway(nextPath: string): PathwayContext | null {
  try {
    const parsed = new URL(nextPath, "https://scholarly.abbacomms.com");
    const prog = (parsed.searchParams.get("programme") || "").toUpperCase();
    const section = parsed.searchParams.get("section") || "";
    const isNew = section === "new";

    if (prog === "AICIC") {
      const openNow = Date.now() >= new Date("2027-01-16T00:00:00+01:00").getTime();
      return {
        programme: "AICIC",
        isNewSubmission: isNew,
        label: openNow ? "AICIC 2027 Conference — New Submission" : "AICIC 2027 Conference — Prepare Draft",
        sublabel: openNow
          ? "Deadline 31 Mar 2027, 23:59 WAT · Registration fees will be announced."
          : "Formal intake opens 16 Jan 2027 (00:00 WAT) · Save your draft now.",
      };
    }
    if (prog === "AJIC") {
      return {
        programme: "AJIC",
        isNewSubmission: isNew,
        label: "AJIC Journal — New Submission",
        sublabel: "Rolling intake (April & October issues) · APC USD 150 after acceptance only.",
      };
    }
    if (isNew) {
      return {
        programme: null,
        isNewSubmission: true,
        label: "Author Workspace — New Draft / Submission",
        sublabel: "Select AICIC 2027 or AJIC once signed in.",
      };
    }
    if (parsed.pathname.startsWith("/account")) {
      return {
        programme: null,
        isNewSubmission: false,
        label: "Researcher Profile & ORCID",
        sublabel: "Update affiliation, country, and ORCID iD.",
      };
    }
    return null;
  } catch {
    return null;
  }
}
