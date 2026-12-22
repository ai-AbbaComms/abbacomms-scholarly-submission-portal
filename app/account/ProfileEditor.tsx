"use client";

import { FormEvent, useState, useTransition } from "react";
import { updateProfileAction } from "../../lib/workflow-actions";

export function ProfileEditor({
  initial,
}: {
  initial: { display_name: string; affiliation: string; country: string; orcid: string };
}) {
  const [displayName, setDisplayName] = useState(initial.display_name);
  const [affiliation, setAffiliation] = useState(initial.affiliation);
  const [country, setCountry] = useState(initial.country);
  const [orcid, setOrcid] = useState(initial.orcid);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    startTransition(async () => {
      const res = await updateProfileAction({
        display_name: displayName,
        affiliation,
        country,
        orcid,
      });
      if (res.ok) {
        setStatus({ type: "ok", text: res.message || "Profile saved." });
      } else {
        setStatus({ type: "error", text: res.error });
      }
    });
  }

  return (
    <form className="profile-form" onSubmit={onSubmit}>
      <div className="profile-grid">
        <label className="form-field">
          <span>Full display name</span>
          <input required maxLength={120} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </label>
        <label className="form-field">
          <span>Institution / Affiliation</span>
          <input maxLength={200} placeholder="e.g. University of Lagos" value={affiliation} onChange={(e) => setAffiliation(e.target.value)} />
        </label>
        <label className="form-field">
          <span>Country</span>
          <input maxLength={100} placeholder="e.g. Nigeria" value={country} onChange={(e) => setCountry(e.target.value)} />
        </label>
        <label className="form-field">
          <span>ORCID iD (optional)</span>
          <input maxLength={40} placeholder="0000-0002-1825-0097" value={orcid} onChange={(e) => setOrcid(e.target.value)} />
        </label>
      </div>
      {status && (
        <p className={`inline-feedback ${status.type}`} role="status">
          {status.text}
        </p>
      )}
      <button type="submit" className="button primary" disabled={pending}>
        {pending ? "Saving profile…" : "Save researcher profile"}
      </button>
    </form>
  );
}
