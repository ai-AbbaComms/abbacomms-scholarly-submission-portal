"use client";

import { useState } from "react";
import { LiveSubmissionWizard } from "./LiveSubmissionWizard";
import { LiveSubmissionsTable, type TableSubmissionItem } from "./LiveSubmissionsTable";
import type { ProgrammeCode, PublicProgrammeInfo } from "../../lib/portal-types";

export function AuthorWorkspaceClient({
  initialNew,
  defaultProgramme,
  programmes,
  authorName,
  authorEmail,
  sourceSubmission,
  submissions,
}: {
  initialNew: boolean;
  defaultProgramme: ProgrammeCode;
  programmes: Record<ProgrammeCode, PublicProgrammeInfo>;
  authorName: string;
  authorEmail: string;
  sourceSubmission?: { id: string; reference: string; title: string; abstract: string; keywords: string } | null;
  submissions: TableSubmissionItem[];
}) {
  const [showWizard, setShowWizard] = useState(initialNew || !!sourceSubmission);

  return (
    <>
      {showWizard && (
        <LiveSubmissionWizard
          defaultProgramme={defaultProgramme}
          programmes={programmes}
          authorName={authorName}
          authorEmail={authorEmail}
          sourceSubmission={sourceSubmission}
          onClose={() => setShowWizard(false)}
        />
      )}

      <section className="live-panel">
        <div className="live-panel-heading">
          <div>
            <div className="overline">SUBMISSION RECORDS</div>
            <h2>Your manuscripts ({submissions.length})</h2>
            <p>Click any submission to inspect peer-review progress, download files, or respond to editorial requests.</p>
          </div>
          {!showWizard && (
            <button type="button" className="button primary" onClick={() => setShowWizard(true)}>
              + New submission
            </button>
          )}
        </div>

        <LiveSubmissionsTable
          role="author"
          items={submissions}
          emptyTitle="No submissions yet"
          emptyDescription="Submit your conference paper to AICIC 2027 or your journal manuscript to AJIC to receive an official reference number."
          showNewCta={!showWizard}
          onNewClick={() => setShowWizard(true)}
        />
      </section>
    </>
  );
}
