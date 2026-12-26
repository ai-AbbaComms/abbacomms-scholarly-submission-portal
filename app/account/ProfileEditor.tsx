"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { updateProfileAction } from "../../lib/workflow-actions";

const COUNTRIES = [
  "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan",
  "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi",
  "Cabo Verde", "Cambodia", "Cameroon", "Canada", "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros", "Congo (Democratic Republic)", "Congo (Republic)", "Costa Rica", "Côte d'Ivoire", "Croatia", "Cuba", "Cyprus", "Czechia",
  "Denmark", "Djibouti", "Dominica", "Dominican Republic",
  "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia",
  "Fiji", "Finland", "France",
  "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana",
  "Haiti", "Honduras", "Hungary",
  "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy",
  "Jamaica", "Japan", "Jordan",
  "Kazakhstan", "Kenya", "Kiribati", "Kuwait", "Kyrgyzstan",
  "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg",
  "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar",
  "Namibia", "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway",
  "Oman",
  "Pakistan", "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal",
  "Qatar",
  "Romania", "Russia", "Rwanda",
  "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino", "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria",
  "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan", "Tuvalu",
  "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Uruguay", "Uzbekistan",
  "Vanuatu", "Vatican City", "Venezuela", "Vietnam",
  "Yemen",
  "Zambia", "Zimbabwe",
];

export function ProfileEditor({
  initial,
  orcidVerified = false,
  orcidBanner = null,
}: {
  initial: { display_name: string; affiliation: string; country: string; orcid: string };
  orcidVerified?: boolean;
  orcidBanner?: string | null;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(initial.display_name);
  const [affiliation, setAffiliation] = useState(initial.affiliation);
  const [country, setCountry] = useState(initial.country);
  const [orcid, setOrcid] = useState(initial.orcid);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(
    orcidBanner === "connected"
      ? { type: "ok", text: "ORCID iD authenticated and linked via the official ORCID Public API." }
      : orcidBanner === "unconfigured"
        ? { type: "error", text: "Authenticated ORCID sign-in is awaiting ORCID Public API client credentials (ORCID_CLIENT_ID / ORCID_CLIENT_SECRET). You may use the clearly labelled unverified manual fallback below in the meantime." }
        : orcidBanner === "cancelled"
          ? { type: "error", text: "ORCID authentication was cancelled or expired. You can retry Connect ORCID anytime." }
          : orcidBanner === "error"
            ? { type: "error", text: "Could not verify your ORCID iD with ORCID right now. Please try again shortly." }
            : null
  );
  const [pending, startTransition] = useTransition();

  const countryOptions =
    country && !COUNTRIES.includes(country) ? [country, ...COUNTRIES] : COUNTRIES;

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
        router.refresh();
      } else {
        setStatus({ type: "error", text: res.error });
      }
    });
  }

  const isDirty =
    displayName.trim() !== initial.display_name.trim() ||
    affiliation.trim() !== initial.affiliation.trim() ||
    country !== initial.country ||
    orcid.trim() !== initial.orcid.trim();
  const isValid = displayName.trim().length >= 2;

  return (
    <form className="profile-form" onSubmit={onSubmit}>
      <div className="profile-grid">
        <label className="form-field">
          <span>Full display name</span>
          <input required minLength={2} maxLength={120} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </label>
        <label className="form-field">
          <span>Institution / Affiliation</span>
          <input maxLength={200} placeholder="e.g. Federal University Dutsin-Ma" value={affiliation} onChange={(e) => setAffiliation(e.target.value)} />
        </label>
        <label className="form-field">
          <span>Country</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">Select country</option>
            {countryOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="orcid-connect-box">
        <div className="orcid-connect-head">
          <div>
            <strong>ORCID iD Authentication</strong>
            <p>Connect your official ORCID record via the ORCID Public API to attach an authenticated researcher identifier.</p>
          </div>
          <span className={`status-pill ${orcidVerified ? "green" : orcid.trim() ? "gold" : ""}`}>
            {orcidVerified
              ? "Authenticated via ORCID"
              : orcid.trim()
                ? "Unverified (self-reported)"
                : "Not connected"}
          </span>
        </div>

        <div className="orcid-connect-actions">
          <a href="/api/auth/orcid/start" className="button outline">
            <span className="orcid-dot" aria-hidden="true">iD</span>
            {orcidVerified ? "Reconnect ORCID" : "Connect ORCID"}
          </a>
          {orcid.trim() && (
            <span className="orcid-value">
              Current iD: <code>{orcid.trim()}</code>
            </span>
          )}
        </div>

        <details className="orcid-manual-fallback" open={!orcidVerified && Boolean(orcid.trim())}>
          <summary>Manual ORCID fallback (unverified)</summary>
          <label className="form-field" style={{ marginTop: 10 }}>
            <span>Self-reported ORCID iD — unverified fallback only (optional)</span>
            <input
              maxLength={40}
              placeholder="0000-0000-0000-0000"
              value={orcid}
              onChange={(e) => setOrcid(e.target.value)}
            />
            <small className="muted-note">
              Manually typed ORCID iDs are marked unverified until linked via Connect ORCID above.
            </small>
          </label>
        </details>
      </div>
      {status && (
        <p className={`inline-feedback ${status.type}`} role="status">
          {status.text}
        </p>
      )}
      <div className="form-actions">
        <button
          type="submit"
          className="button primary"
          disabled={pending || !isDirty || !isValid}
          title={!isDirty ? "Modify a profile field to save changes" : !isValid ? "Display name must be at least 2 characters" : undefined}
        >
          {pending ? "Saving profile…" : "Save researcher profile"}
        </button>
      </div>
    </form>
  );
}
