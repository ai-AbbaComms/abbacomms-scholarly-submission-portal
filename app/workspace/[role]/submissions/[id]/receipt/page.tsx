import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "../../../../../../lib/supabase/server";
import { PrintReceiptButton } from "../../../../PrintReceiptButton";
import {
  formatBytes,
  formatUtcDateTime,
  formatWatDateTime,
  type SubmissionAuthorRow,
  type SubmissionFileRow,
  type SubmissionRow,
} from "../../../../../../lib/portal-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Official Submission Receipt",
  description: "Printable official submission receipt with timestamp and SHA-256 verification.",
};

export default async function SubmissionReceiptPage({
  params,
}: {
  params: Promise<{ role: string; id: string }>;
}) {
  const { role, id } = await params;
  // Reviewers must never access submission receipts (protects double-anonymous author identities)
  if (role === "reviewer" || !/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${role}/submissions/${id}/receipt`)}`);

  const { data: roleRows } = await supabase
    .from("programme_roles")
    .select("role")
    .eq("user_id", user.id)
    .eq("role", role);
  if (!roleRows?.length) notFound();

  const { data: subData } = await supabase.from("submissions").select("*").eq("id", id).maybeSingle();
  if (!subData) notFound();
  const submission = subData as SubmissionRow;

  const [{ data: track }, { data: authors }, { data: files }, { data: payments }] = await Promise.all([
    supabase.from("tracks").select("name").eq("id", submission.track_id).maybeSingle(),
    supabase.from("submission_authors").select("*").eq("submission_id", id).order("author_order"),
    supabase.from("submission_files").select("*").eq("submission_id", id).order("created_at", { ascending: false }),
    supabase.from("payments").select("reference, amount_kobo, currency, status, paid_at").eq("submission_id", id).order("created_at", { ascending: false }),
  ]);

  const authorList = (authors || []) as SubmissionAuthorRow[];
  const fileList = (files || []) as (SubmissionFileRow & { sha256_hash?: string | null })[];
  const paidPayment = (payments || []).find((p: { status: string }) => p.status === "paid" || p.status === "waived") as
    | { reference: string; amount_kobo: number; currency: string; status: string; paid_at: string | null }
    | undefined;

  return (
    <main id="main-content" tabIndex={-1} className="receipt-page">
      <div className="receipt-toolbar no-print">
        <Link href={`/workspace/${role}/submissions/${id}`} className="button outline">
          ← Back to submission
        </Link>
        <PrintReceiptButton />
      </div>

      <article className="receipt-sheet">
        <header className="receipt-sheet-header">
          <div>
            <img src="/abbacomms.jpeg" alt="AbbaComms" className="receipt-logo" />
            <div className="receipt-kicker">OFFICIAL SUBMISSION ACKNOWLEDGEMENT</div>
          </div>
          <div className="receipt-ref-block">
            <span>Reference Number</span>
            <strong>{submission.reference}</strong>
          </div>
        </header>

        <section className="receipt-section">
          <h1>{submission.title}</h1>
          <dl className="receipt-dl">
            <div><dt>Programme</dt><dd>{submission.programme_code === "AICIC" ? "AICIC 2027 Conference (Virtual)" : "AbbaComms Journal of Innovation & Communication (AJIC)"}</dd></div>
            <div><dt>{submission.programme_code === "AICIC" ? "Academic Track" : "Focus Area"}</dt><dd>{track?.name || "—"}</dd></div>
            <div><dt>Category</dt><dd>{submission.category}</dd></div>
            <div><dt>Current Status</dt><dd>{submission.stage} (Round {submission.current_round})</dd></div>
            <div><dt>Submitted (WAT)</dt><dd>{formatWatDateTime(submission.submitted_at)}</dd></div>
            <div><dt>Submitted (UTC)</dt><dd>{formatUtcDateTime(submission.submitted_at)}</dd></div>
          </dl>
        </section>

        <section className="receipt-section">
          <h2>Authors</h2>
          <ul className="receipt-list">
            {authorList.map((a) => (
              <li key={a.author_order}>
                <strong>{a.display_name}</strong>
                {a.is_corresponding ? " (Corresponding Author)" : ""}
                {a.affiliation ? ` — ${a.affiliation}` : ""}
                {a.email ? ` · ${a.email}` : ""}
              </li>
            ))}
          </ul>
        </section>

        <section className="receipt-section">
          <h2>Uploaded Manuscript Files &amp; Integrity Fingerprints</h2>
          {fileList.length ? (
            <ul className="receipt-list">
              {fileList.map((f) => (
                <li key={f.id}>
                  <strong>{f.original_name}</strong> ({f.file_kind}, Round {f.round}, {formatBytes(f.size_bytes)})
                  {f.sha256_hash && <div className="receipt-hash">SHA-256: {f.sha256_hash}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-note">No files attached yet.</p>
          )}
        </section>

        {paidPayment && (
          <section className="receipt-section">
            <h2>Payment / Fee Status</h2>
            <p>
              <strong>Status:</strong> {paidPayment.status.toUpperCase()} · <strong>Reference:</strong> {paidPayment.reference}
              {paidPayment.amount_kobo > 0 ? ` · Amount: ${paidPayment.currency} ${(paidPayment.amount_kobo / 100).toLocaleString()}` : ""}
            </p>
          </section>
        )}

        <footer className="receipt-sheet-footer">
          <p>
            This official receipt confirms registration of the manuscript in the AbbaComms Scholarly Portal. AICIC conference proceedings and AJIC journal publication remain strictly independent pathways.
          </p>
        </footer>
      </article>
    </main>
  );
}
