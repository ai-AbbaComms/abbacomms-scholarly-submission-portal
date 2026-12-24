"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { grantFeeWaiverAction } from "../../lib/workflow-actions";
import { formatWatDateTime, type PortalRole } from "../../lib/portal-types";

export type PaymentRecord = {
  id: string;
  reference: string;
  amount_kobo: number;
  currency: string;
  status: "initialized" | "paid" | "failed" | "waived";
  channel: string | null;
  waiver_reason: string | null;
  paid_at: string | null;
};

function formatMoney(amountKobo: number, currency: string): string {
  const major = amountKobo / 100;
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(2)}`;
  }
}

export function PaymentCard({
  role,
  submissionId,
  feeRequired,
  feeKobo,
  currency,
  payments,
}: {
  role: PortalRole;
  submissionId: string;
  feeRequired: boolean;
  feeKobo: number;
  currency: string;
  payments: PaymentRecord[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [waiverReason, setWaiverReason] = useState("");
  const [showWaiver, setShowWaiver] = useState(false);
  const [pending, startTransition] = useTransition();

  const settled = payments.find((p) => p.status === "paid" || p.status === "waived");

  if ((!feeRequired || feeKobo <= 0) && !settled) return null;

  async function startPaystack() {
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId }),
      });
      const data = (await res.json()) as { authorizationUrl?: string; error?: string };
      if (!res.ok || !data.authorizationUrl) {
        setError(data.error || "Could not start Paystack checkout.");
        setBusy(false);
        return;
      }
      window.location.href = data.authorizationUrl;
    } catch {
      setError("Network error while connecting to Paystack.");
      setBusy(false);
    }
  }

  function handleWaiver(e: FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const res = await grantFeeWaiverAction({ submissionId, reason: waiverReason });
      if (!res.ok) {
        setError(res.error);
      } else {
        setShowWaiver(false);
        setWaiverReason("");
        router.refresh();
      }
    });
  }

  return (
    <section className="app-card payment-card">
      <div className="app-card-head">
        <div>
          <h2>Submission &amp; Publication Fee</h2>
          <p>Secured via Paystack with cryptographic server-side transaction verification.</p>
        </div>
        {settled ? (
          <span className="status-pill green">
            {settled.status === "waived" ? "Fee waived" : "Paid"}
          </span>
        ) : (
          <span className="status-pill gold">Payment pending</span>
        )}
      </div>

      {settled ? (
        <div className="callout-box highlight" style={{ marginTop: 0 }}>
          <strong>
            {settled.status === "waived"
              ? `Official Fee Waiver · ${settled.reference}`
              : `Payment Verified · ${formatMoney(settled.amount_kobo, settled.currency)}`}
          </strong>
          <p>
            {settled.status === "waived"
              ? settled.waiver_reason
              : `Paystack Reference: ${settled.reference} · Channel: ${settled.channel || "Paystack"} · Paid ${formatWatDateTime(settled.paid_at)}`}
          </p>
        </div>
      ) : (
        <div className="payment-due-row">
          <div>
            <span className="muted-note">Amount due</span>
            <div className="payment-amount">{formatMoney(feeKobo, currency)}</div>
          </div>
          <div className="form-actions">
            {role === "author" && (
              <button type="button" className="button primary" disabled={busy} onClick={startPaystack}>
                {busy ? "Connecting to Paystack…" : "Pay securely with Paystack →"}
              </button>
            )}
            {role === "admin" && !showWaiver && (
              <button type="button" className="button outline" onClick={() => setShowWaiver(true)}>
                Grant fee waiver
              </button>
            )}
          </div>
        </div>
      )}

      {role === "admin" && showWaiver && !settled && (
        <form className="portal-form" style={{ marginTop: 14 }} onSubmit={handleWaiver}>
          <label className="form-field">
            <span>Authorized waiver reason</span>
            <input
              required
              minLength={5}
              value={waiverReason}
              onChange={(e) => setWaiverReason(e.target.value)}
              placeholder="e.g. Approved student / institutional fee waiver"
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={pending}>
              {pending ? "Recording waiver…" : "Confirm waiver"}
            </button>
            <button type="button" className="button outline" onClick={() => setShowWaiver(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && <p className="inline-feedback error" role="alert" style={{ marginTop: 12 }}>{error}</p>}
    </section>
  );
}
