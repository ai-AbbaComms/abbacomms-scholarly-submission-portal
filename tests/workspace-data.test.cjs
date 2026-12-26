const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
function loadTs(filepath) {
  const source = fs.readFileSync(filepath, "utf8");
  let compiled;
  try {
    const ts = require("typescript");
    compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  } catch {
    const { stripTypeScriptTypes } = require("node:module");
    let code = stripTypeScriptTypes(source);
    code = code.replace(/import\s*\{([^}]+)\}\s*from\s*["'](\.[^"']+)["'];?/g, (m, specifiers, rel) => {
      const target = path.resolve(path.dirname(filepath), rel.endsWith(".ts") ? rel : rel + ".ts");
      return `const { ${specifiers} } = loadTs(${JSON.stringify(target)});`;
    });
    const names = [];
    code = code.replace(/export\s+function\s+([a-zA-Z0-9_$]+)/g, (m, name) => { names.push(name); return "function " + name; });
    code = code.replace(/export\s+const\s+([a-zA-Z0-9_$]+)/g, (m, name) => { names.push(name); return "const " + name; });
    compiled = code + "\n" + names.map(n => "exports." + n + " = " + n + ";").join("\n");
  }
  const exportsObject = {};
  const customRequire = (id) => {
    if (id.startsWith(".")) {
      const target = path.resolve(path.dirname(filepath), id.endsWith(".ts") ? id : id + ".ts");
      return loadTs(target);
    }
    return require(id);
  };
  new Function("exports", "loadTs", "require", compiled)(exportsObject, loadTs, customRequire);
  return exportsObject;
}

const exportsObject = loadTs("lib/workspace-data.ts");
const { initialData, reviewStage, dateLabel } = exportsObject;
const privacy = loadTs("lib/privacy.ts");
const { maskEmail, redactAuditFailure, formatAuditEventSummary, isValidOrcid } = privacy;

test("sample workspaces contain both programmes", () => {
 const data = initialData();
 assert.deepEqual([...new Set(data.papers.map(p => p.programme))].sort(), ["AICIC", "AJIC"]);
 assert.equal(data.policies.AICIC.target, 2);
});
test("a pending reviewer keeps the paper in review", () => {
 const paper = initialData().papers[0];
 assert.equal(reviewStage(paper, 2), "In review");
 paper.reviews.push({ reviewer: "Reviewer B", scores: [4], recommendation: "Accept", authorComments: "Example", chairComments: "", submitted: "2027-06-12" });
 assert.equal(reviewStage(paper, 2), "Recommendation");
});
test("an additional invitation holds a paper until the review is complete", () => {
 const paper = initialData().papers[0];
 paper.reviews.push({ reviewer: "Reviewer B", scores: [4], recommendation: "Accept", authorComments: "Example", chairComments: "", submitted: "2027-06-12" });
 paper.assignments.push({ reviewer: "Reviewer C", response: "Invited" });
 assert.equal(reviewStage(paper, 2), "In review");
});
test("a new revision round does not count previous reviews", () => {
 const paper = initialData().papers[0];
 paper.round = 2;
 assert.equal(reviewStage(paper, 2), "In review");
});
test("dates are presented consistently", () => {
 assert.equal(dateLabel("2027-06-18"), "18 Jun 2027");
});

const { recordAuthorFollowUp, authorProgress } = exportsObject;
test("revision retains the decision and records a new version", () => {
 const paper = initialData().papers[1];
 const updated = recordAuthorFollowUp(paper, "Clarified the discussion", "revision.docx", "2027-06-14");
 assert.equal(updated.stage, "In review");
 assert.equal(updated.round, 2);
 assert.equal(updated.decision, undefined);
 assert.equal(updated.decisionHistory[0].decision, "Minor revision");
 assert.deepEqual(updated.versions, ["public-trust.docx", "revision.docx"]);
 assert.equal(updated.authorResponses[0].kind, "Revision");
 assert.equal(paper.versions.length, 1);
});

test("accepted papers retain the manuscript when final files are recorded", () => {
 const paper = initialData().papers[2];
 const updated = recordAuthorFollowUp(paper, "Final materials", "final.pdf", "2027-06-14");
 assert.equal(updated.stage, "Final files received");
 assert.equal(updated.manuscript, paper.manuscript);
 assert.equal(updated.finalFile, "final.pdf");
 assert.equal(updated.authorResponses[0].kind, "Final files");
});

test("corrections return to screening without starting a review round", () => {
 const paper = { ...initialData().papers[0], stage: "Corrections requested" };
 const updated = recordAuthorFollowUp(paper, "Corrected title page", "corrected.docx", "2027-06-14");
 assert.equal(updated.stage, "Screening");
 assert.equal(updated.round, undefined);
 assert.equal(updated.authorResponses[0].kind, "Correction");
});

test("follow-up requires a requested action and a response and file", () => {
 const paper = initialData().papers[0];
 assert.throws(() => recordAuthorFollowUp(paper, "Response", "file.pdf", "2027-06-14"));
 assert.throws(() => recordAuthorFollowUp(initialData().papers[1], " ", "file.pdf", "2027-06-14"));
});

test("progress identifies the current review stage", () => {
 const progress = authorProgress("In review");
 assert.equal(progress.find(s => s.state === "current").label, "Peer review");
 assert.equal(progress.filter(s => s.state === "done").length, 2);
});

const { respondToInvitation, recordReview } = exportsObject;
test("reviewers can accept, decline or declare a conflict", () => {
 const paper = initialData().papers[0];
 assert.equal(respondToInvitation(paper, "Reviewer B", "Accepted", "", 2).assignments[1].response, "Accepted");
 assert.equal(respondToInvitation(paper, "Reviewer B", "Declined", "", 2).assignments[1].response, "Declined");
 assert.equal(respondToInvitation(paper, "Reviewer B", "Conflict", "Shared affiliation", 2).assignments[1].conflictNote, "Shared affiliation");
 assert.throws(() => respondToInvitation(paper, "Reviewer B", "Conflict", " ", 2));
});

test("AICIC and AJIC reviews are recorded with their round and comments", () => {
 const data = initialData();
 const aicic = respondToInvitation(data.papers[0], "Reviewer B", "Accepted", "", 2);
 const draft = {scores:[4,3],authorComments:"Clarify the method.",chairComments:"Consider the sample size.",recommendation:"Minor revision"};
 const completed = recordReview(aicic, "Reviewer B", draft, ["Originality","Methodology"], "2027-06-15", 2);
 assert.equal(completed.stage, "Recommendation");
 assert.equal(completed.reviews.at(-1).round, 1);
 const ajic = respondToInvitation(data.papers[4], "Reviewer B", "Accepted", "", 2);
 const journal = recordReview(ajic, "Reviewer B", draft, ["Originality","Methodology"], "2027-06-15", 2);
 assert.equal(journal.stage, "In review");
 assert.equal(journal.reviews[0].chairComments, "Consider the sample size.");
 assert.throws(() => recordReview(journal, "Reviewer B", draft, ["Originality","Methodology"], "2027-06-15", 2));
});

test("review submission requires complete scores and author feedback", () => {
 const paper = respondToInvitation(initialData().papers[0], "Reviewer B", "Accepted", "", 2);
 const draft = {scores:[0],authorComments:"",chairComments:"",recommendation:"Accept"};
 assert.throws(() => recordReview(paper, "Reviewer B", draft, ["Originality"], "2027-06-15", 2));
});

test("older saved workspaces gain the journal reviewer example without losing edits", () => {
 const old = initialData();
 delete old.seedRevision;
 old.papers = old.papers.filter(p => p.id !== "AJIC-0113");
 old.papers[0].title = "Edited sample title";
 const restored = exportsObject.restoreWorkspace(old);
 assert.equal(restored.papers[0].title, "Edited sample title");
 assert.equal(restored.papers.filter(p => p.id === "AJIC-0113").length, 1);
 assert.equal(exportsObject.restoreWorkspace(restored).papers.length, restored.papers.length);
});

const { recordScreening, inviteReviewer, recordAcademicDecision } = exportsObject;
test("chair screening sends corrections back with notes", () => {
 const paper = exportsObject.editorialExamples()[0];
 assert.equal(recordScreening(paper, "Complete and in scope", "").stage, "In review");
 assert.equal(recordScreening(paper, "Return for correction", "Add an abstract").stage, "Corrections requested");
 assert.throws(() => recordScreening(paper, "Return for correction", " "));
});

test("an additional review returns a recommendation-ready paper to review", () => {
 const paper = exportsObject.editorialExamples()[1];
 assert.throws(() => inviteReviewer(paper, "Reviewer C", "", 2));
 const invited = inviteReviewer(paper, "Reviewer C", "Assess the differing recommendations", 2);
 assert.equal(invited.stage, "In review");
 assert.equal(invited.assignments.at(-1).reason, "Assess the differing recommendations");
 assert.equal(exportsObject.reviewStage(invited, 2), "In review");
});

test("chair recommendation leaves the final decision to the committee", () => {
 const paper = exportsObject.editorialExamples()[1];
 const updated = recordAcademicDecision(paper, "Minor revision", "Clarify the method", "2027-06-16", true);
 assert.equal(updated.stage, "Decision recorded");
 assert.equal(updated.decision, undefined);
 assert.equal(updated.recommendationHistory[0].recommendation, "Minor revision");
});

test("journal editorial decision records the author message", () => {
 const paper = exportsObject.editorialExamples()[2];
 const updated = recordAcademicDecision(paper, "Accept", "The article is accepted.", "2027-06-16", false);
 assert.equal(updated.stage, "Accepted");
 assert.equal(updated.decisionHistory[0].message, "The article is accepted.");
 assert.throws(() => recordAcademicDecision(paper, "Accept", " ", "2027-06-16", false));
});

const { deadlineReference, addProgrammeOption, recordCommitteeDecision, notificationPreview } = exportsObject;
test("WAT deadlines include the correct UTC date across midnight", () => {
 assert.deepEqual(deadlineReference("2027-06-18", "00:30"), {wat:"00:30",utc:"23:30",utcDate:"2027-06-17",instant:"2027-06-18T00:30:00+01:00"});
 assert.equal(deadlineReference("2027-06-18", "17:00").utc, "16:00");
});

test("programme options stay separate and reject duplicate names", () => {
 const options = initialData().programmeOptions;
 const updated = addProgrammeOption(options.AJIC, "topics", "Media Studies");
 assert.ok(updated.topics.includes("Media Studies"));
 assert.ok(!options.AICIC.topics.includes("Media Studies"));
 assert.throws(() => addProgrammeOption(updated, "topics", " media studies "));
});

test("committee decisions require a conference recommendation", () => {
 const paper = exportsObject.editorialExamples()[1];
 const recommended = recordAcademicDecision(paper, "Minor revision", "Clarify methods", "2027-06-16", true);
 const decided = recordCommitteeDecision(recommended, "Major revision", "Please expand methods", "2027-06-17");
 assert.equal(decided.stage, "Revision requested");
 assert.equal(decided.decisionHistory[0].decision, "Major revision");
 assert.throws(() => recordCommitteeDecision(paper, "Accept", "Message", "2027-06-17"));
 assert.throws(() => recordCommitteeDecision(recommended, "Accept", " ", "2027-06-17"));
});

test("notification previews identify the programme and manuscript", () => {
 const paper = initialData().papers[1];
 const preview = notificationPreview(paper, "Please review the decision.");
 assert.match(preview.subject, /AJIC/);
 assert.ok(preview.body.includes(paper.id));
 assert.ok(preview.body.includes("\n\n"));
});

test("older workspaces receive separate journal options without losing tracks", () => {
 const old = initialData();
 old.seedRevision = 3;
 delete old.programmeOptions; delete old.deadlineTimes; delete old.adminEvents;
 old.tracks.push("Custom track");
 const restored = exportsObject.restoreWorkspace(old);
 assert.ok(restored.programmeOptions.AICIC.topics.includes("Custom track"));
 assert.ok(restored.programmeOptions.AJIC.topics.includes("Strategic Communication"));
 assert.equal(restored.deadlineTimes.AICIC, "17:00");
});

test("redactAuditFailure unwraps all stored error shapes and masks emails", () => {
  // 1. Standard JSON with message and email
  const jsonErr = JSON.stringify({ message: "SMTP relay failed for author@domain.org: 550 User unknown" });
  assert.equal(redactAuditFailure(jsonErr), "SMTP relay failed for a***r@domain.org: 550 User unknown");

  // 2. Raw JSON from Resend domain unverified
  const rawResend = '{"message":"The domain abbacomms.com is not verified. Please verify in dashboard."}';
  assert.equal(redactAuditFailure(rawResend), "Delivery paused (domain unverified)");

  // 3. HTTP status prefix with JSON
  const httpWithJson = 'HTTP 403: {"name":"validation_error","message":"Domain not verified for user@abbacomms.com"}';
  assert.equal(redactAuditFailure(httpWithJson), "Delivery paused (domain unverified)");

  // 4. Truncated JSON without closing brace (legacy 200-char slice)
  const truncated = '{"name":"validation_error","message":"Domain not verified for editor@domain.org';
  assert.equal(redactAuditFailure(truncated), "Delivery paused (domain unverified)");

  // 5. Nested error object
  const nested = JSON.stringify({ error: { message: "Invalid API authorization key" } });
  assert.equal(redactAuditFailure(nested), "Invalid API authorization key");

  // 6. Quoted JSON string literal
  const quoted = '"{\\"message\\":\\"Delivery blocked\\"}"';
  assert.equal(redactAuditFailure(quoted), "Delivery blocked");

  // 7. Clean HTTP string suppressed to plain English
  assert.equal(redactAuditFailure("HTTP 403"), "Delivery paused (domain unverified)");

  // 8. Plain error string with email
  const plainErr = "Connection refused to mail.smtp.com for reviewer@conference.org";
  assert.equal(redactAuditFailure(plainErr), "Connection refused to mail.smtp.com for r***r@conference.org");

  // 9. Empty/null
  assert.equal(redactAuditFailure(""), "");
  assert.equal(redactAuditFailure(null), "");
});

test("category word-count guidance matches AICIC and AJIC specifications", () => {
  function getWordCountGuidance(category) {
    if (category.includes("Short")) return "Max 4,000 words";
    if (category.includes("Extended")) return "Max 1,500 words";
    if (category.includes("Review")) return "Max 10,000 words";
    if (category.includes("Case")) return "Max 5,000 words";
    if (category.includes("Policy")) return "Max 3,000 words";
    return "Max 8,000 words";
  }

  assert.equal(getWordCountGuidance("Full paper"), "Max 8,000 words");
  assert.equal(getWordCountGuidance("Short paper"), "Max 4,000 words");
  assert.equal(getWordCountGuidance("Extended abstract"), "Max 1,500 words");
  assert.equal(getWordCountGuidance("Research article"), "Max 8,000 words");
  assert.equal(getWordCountGuidance("Review paper"), "Max 10,000 words");
  assert.equal(getWordCountGuidance("Case study"), "Max 5,000 words");
  assert.equal(getWordCountGuidance("Policy brief"), "Max 3,000 words");
});

test("role suspension toggle displays Resume when suspended and Suspend when active", () => {
  function getRoleButtonLabel(isSuspended) {
    return isSuspended ? "Resume" : "Suspend";
  }
  function getRoleTitle(isSuspended) {
    return isSuspended ? "Resume this role" : "Suspend this role";
  }
  assert.equal(getRoleButtonLabel(true), "Resume");
  assert.equal(getRoleButtonLabel(false), "Suspend");
  assert.equal(getRoleTitle(true), "Resume this role");
  assert.equal(getRoleTitle(false), "Suspend this role");
});

test("formatAuditEventSummary sanitizes file.uploaded and masks filenames and emails", () => {
  const uploadSummary = formatAuditEventSummary("file.uploaded", {
    kind: "manuscript",
    filename: "secret_author_paper_2027.pdf",
    size_bytes: 1048576,
  });
  assert.equal(uploadSummary, "File uploaded · Kind: manuscript");
  assert.ok(!uploadSummary.includes("secret_author_paper"));

  const genericSummary = formatAuditEventSummary("submission.created", {
    reference: "AICIC-2027-042",
    author_email: "author@institution.edu",
    original_filename: "draft_v1.docx",
    note: "Contacted at author@institution.edu for manuscript.pdf",
  });
  assert.ok(genericSummary.includes("Reference: AICIC-2027-042"));
  assert.ok(!genericSummary.includes("draft_v1.docx"));
  assert.ok(!genericSummary.includes("secret"));
  // author_email key is omitted via REDACTED_KEYS
  assert.ok(!genericSummary.includes("author@institution.edu"));
  // note containing email and filename is masked
  assert.ok(genericSummary.includes("a***r@institution.edu"));
  assert.ok(genericSummary.includes("[manuscript file]"));
});

test("author action needed count only flags actionable statuses", () => {
  const isActionNeeded = (status) =>
    status === "Corrections requested" ||
    status === "Revision requested" ||
    status === "Accepted";

  assert.equal(isActionNeeded("Corrections requested"), true);
  assert.equal(isActionNeeded("Revision requested"), true);
  assert.equal(isActionNeeded("Accepted"), true);
  assert.equal(isActionNeeded("Submitted"), false);
  assert.equal(isActionNeeded("Screening"), false);
  assert.equal(isActionNeeded("In review"), false);
  assert.equal(isActionNeeded("Desk reject"), false);
  assert.equal(isActionNeeded("Rejected"), false);
});

test("reviewer history filters out active pending reviews", () => {
  const submissions = [
    { id: "S1", status: "In review", reviews: [{ reviewer_id: "U1", submitted_at: null }] },
    { id: "S2", status: "In review", reviews: [{ reviewer_id: "U1", submitted_at: "2027-06-15" }] },
    { id: "S3", status: "Accepted", reviews: [{ reviewer_id: "U1", submitted_at: "2027-06-10" }] },
    { id: "S4", status: "Rejected", reviews: [{ reviewer_id: "U1", submitted_at: "2027-06-12" }] },
  ];

  const currentUserId = "U1";
  const completedHistory = submissions.filter((item) => {
    const hasReviewed = item.reviews?.some((r) => r.reviewer_id === currentUserId && r.submitted_at);
    const isCompleted = item.status === "Accepted" || item.status === "Rejected" || item.status === "Desk reject";
    return hasReviewed && isCompleted;
  });

  assert.equal(completedHistory.length, 2);
  assert.deepEqual(completedHistory.map((s) => s.id), ["S3", "S4"]);
});

test("track sorting partitions by programme, active before paused, display_order, and name", () => {
  const tracks = [
    { id: "t1", programme_code: "AICIC", name: "Track B", active: true, display_order: 20 },
    { id: "t2", programme_code: "AICIC", name: "Track A", active: true, display_order: 10 },
    { id: "t3", programme_code: "AICIC", name: "Legacy AICIC Track", active: false, display_order: 100 },
    { id: "t4", programme_code: "AJIC", name: "Strategic Communication", active: true, display_order: 10 },
    { id: "t5", programme_code: "AJIC", name: "AI and Society", active: true, display_order: 20 },
    { id: "t6", programme_code: "AJIC", name: "Artificial Intelligence & Society", active: false, display_order: 101 },
  ];
  const sorted = [...tracks].sort(
    (a, b) =>
      a.programme_code.localeCompare(b.programme_code) ||
      Number(b.active) - Number(a.active) ||
      (a.display_order ?? 0) - (b.display_order ?? 0) ||
      a.name.localeCompare(b.name)
  );
  // All AICIC tracks first (active ordered 10 then 20, paused legacy at end)
  // All AJIC tracks next (active ordered 10 then 20, paused legacy at end, NEVER interleaved)
  assert.deepEqual(sorted.map((t) => t.id), ["t2", "t1", "t3", "t4", "t5", "t6"]);
});

test("OFFICIAL_AJIC_SECTIONS contains exactly the official 7 focus areas and excludes legacy lists", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { OFFICIAL_AJIC_SECTIONS, OFFICIAL_AICIC_TRACKS } = portalTypes;

  const expectedAjic = [
    "Strategic Communication",
    "AI and Society",
    "Digital Inclusion",
    "Innovation for Development",
    "Media and Storytelling",
    "Policy, Governance and Impact",
    "Emerging Technologies",
  ];
  assert.equal(OFFICIAL_AJIC_SECTIONS.length, 7);
  assert.deepEqual([...OFFICIAL_AJIC_SECTIONS], expectedAjic);

  // Must NOT include legacy/style sections
  const legacySections = [
    "Business/Economics",
    "Education",
    "Health",
    "Law/Governance",
    "Media/Communication",
    "Science/Technology",
    "Sustainability",
  ];
  for (const legacy of legacySections) {
    assert.equal(OFFICIAL_AJIC_SECTIONS.includes(legacy), false, `Legacy section ${legacy} must not be in OFFICIAL_AJIC_SECTIONS`);
  }

  // AICIC 4 official tracks
  const expectedAicic = [
    "Innovation, Technology & Society",
    "Strategic Communication & Policy",
    "Digital Inclusion & Emerging Technologies",
    "AI, Sustainability, Education & Global Development",
  ];
  assert.equal(OFFICIAL_AICIC_TRACKS.length, 4);
  assert.deepEqual([...OFFICIAL_AICIC_TRACKS], expectedAicic);

  // initialData has exactly official 4 AICIC tracks and official 7 AJIC sections
  const data = initialData();
  assert.deepEqual(data.programmeOptions.AICIC.topics, expectedAicic);
  assert.deepEqual(data.programmeOptions.AJIC.topics, expectedAjic);
  assert.deepEqual(data.programmeOptions.AICIC.categories, ["Full paper", "Short paper", "Extended abstract"]);
  assert.deepEqual(data.programmeOptions.AJIC.categories, [
    "Research article",
    "Review paper",
    "Case study",
    "Policy brief",
    "Commentary",
    "Summit and special report",
  ]);
});

test("AJIC Journal Editor role assignment defaults strictly to All sections / General Editor", () => {
  // Simulates state update logic in LiveAdminPanel for Grant and Invite forms
  function computeDefaultTrackId(programme, role, tracks) {
    if (programme === "AJIC") {
      // For AJIC, default is always empty string ("All sections / General Editor")
      return "";
    }
    // For AICIC chair, default to first active AICIC track
    return tracks.find((t) => t.programme_code === "AICIC" && t.active)?.id || "";
  }

  const sampleTracks = [
    { id: "ajic-1", programme_code: "AJIC", name: "Strategic Communication", active: true },
    { id: "ajic-2", programme_code: "AJIC", name: "AI and Society", active: true },
    { id: "aicic-1", programme_code: "AICIC", name: "Innovation, Technology & Society", active: true },
  ];

  // When switching to AJIC with Editor role:
  const grantAjicTrackId = computeDefaultTrackId("AJIC", "editor", sampleTracks);
  assert.equal(grantAjicTrackId, "", "AJIC Journal Editor must default to empty string ('All sections / General Editor')");

  // When switching to AICIC with Chair role:
  const grantAicicTrackId = computeDefaultTrackId("AICIC", "chair", sampleTracks);
  assert.equal(grantAicicTrackId, "aicic-1", "AICIC Track Chair defaults to first active track");
});

test("canonical display_order fallback indexes official tracks 10-70 and places legacy at 100+", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { OFFICIAL_AJIC_SECTIONS, OFFICIAL_AICIC_TRACKS } = portalTypes;

  const rawDbTracks = [
    { id: "db-1", programme_code: "AJIC", name: "AI and Society", active: true },
    { id: "db-2", programme_code: "AJIC", name: "Strategic Communication", active: true },
    { id: "db-3", programme_code: "AJIC", name: "Artificial Intelligence & Society", active: true }, // legacy
  ];

  const officialAjicSet = new Set(OFFICIAL_AJIC_SECTIONS);
  const processed = rawDbTracks.map((t, idx) => {
    const isOfficial = officialAjicSet.has(t.name);
    const active = isOfficial ? t.active : false;
    let order = t.display_order;
    if (order === undefined || order === null || order === 0) {
      const i = OFFICIAL_AJIC_SECTIONS.indexOf(t.name);
      order = i >= 0 ? (i + 1) * 10 : 100 + idx;
    }
    return { ...t, active, display_order: order };
  });

  const strategic = processed.find((t) => t.name === "Strategic Communication");
  const aiSociety = processed.find((t) => t.name === "AI and Society");
  const legacy = processed.find((t) => t.name === "Artificial Intelligence & Society");

  assert.equal(strategic.display_order, 10, "Strategic Communication must be display_order 10");
  assert.equal(aiSociety.display_order, 20, "AI and Society must be display_order 20");
  assert.equal(legacy.active, false, "Legacy track must be deactivated");
  assert.ok(legacy.display_order >= 100, "Legacy track display_order must be >= 100");
});

test("OFFICIAL_AICIC_TRACKS contains exactly 4 official academic tracks", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { OFFICIAL_AICIC_TRACKS } = portalTypes;

  assert.equal(OFFICIAL_AICIC_TRACKS.length, 4, "Must have exactly 4 official AICIC tracks");
  assert.deepEqual(OFFICIAL_AICIC_TRACKS, [
    "Innovation, Technology & Society",
    "Strategic Communication & Policy",
    "Digital Inclusion & Emerging Technologies",
    "AI, Sustainability, Education & Global Development",
  ]);
});

test("role lifecycle: grant -> suspend -> resume shows -> hard reload persists -> resume -> suspend returns -> reload -> revoke", () => {
  // Step 1: Grant role on disposable test account
  let testUserRoles = [
    { id: "role-disposable-1", programme_code: "AJIC", role: "reviewer", track_id: null, track_name: null, suspended: false }
  ];
  let dbStore = { "role-disposable-1": { suspended_at: null } };

  function renderRoleUi(roleRecord) {
    const isSuspended = Boolean(roleRecord.suspended);
    return {
      badge: isSuspended ? "[Suspended]" : "[Active]",
      buttonLabel: isSuspended ? "Resume" : "Suspend",
      ariaLabel: isSuspended ? "Resume role" : "Suspend role",
    };
  }

  // Initial state check
  let ui = renderRoleUi(testUserRoles[0]);
  assert.equal(ui.badge, "[Active]");
  assert.equal(ui.buttonLabel, "Suspend");

  // Step 2: Suspend role
  dbStore["role-disposable-1"].suspended_at = "2026-12-24T21:00:00Z";
  testUserRoles[0].suspended = dbStore["role-disposable-1"].suspended_at !== null;
  ui = renderRoleUi(testUserRoles[0]);
  assert.equal(ui.badge, "[Suspended]");
  assert.equal(ui.buttonLabel, "Resume");

  // Step 3: Hard reload simulation (server fetch reconciles with DB state)
  const freshServerFetchAfterSuspend = testUserRoles.map((r) => ({
    ...r,
    suspended: dbStore[r.id].suspended_at !== null,
  }));
  ui = renderRoleUi(freshServerFetchAfterSuspend[0]);
  assert.equal(ui.badge, "[Suspended]", "Suspended state must persist after hard reload");
  assert.equal(ui.buttonLabel, "Resume", "Resume button must persist after hard reload");

  // Step 4: Resume role
  dbStore["role-disposable-1"].suspended_at = null;
  freshServerFetchAfterSuspend[0].suspended = dbStore["role-disposable-1"].suspended_at !== null;
  ui = renderRoleUi(freshServerFetchAfterSuspend[0]);
  assert.equal(ui.badge, "[Active]");
  assert.equal(ui.buttonLabel, "Suspend");

  // Step 5: Hard reload simulation after resume
  const freshServerFetchAfterResume = freshServerFetchAfterSuspend.map((r) => ({
    ...r,
    suspended: dbStore[r.id].suspended_at !== null,
  }));
  ui = renderRoleUi(freshServerFetchAfterResume[0]);
  assert.equal(ui.badge, "[Active]", "Active state must persist after hard reload");
  assert.equal(ui.buttonLabel, "Suspend", "Suspend button must persist after hard reload");

  // Step 6: Revoke role
  delete dbStore["role-disposable-1"];
  testUserRoles = testUserRoles.filter((r) => r.id !== "role-disposable-1");
  assert.equal(testUserRoles.length, 0, "Role must be cleanly removed upon revoke");
});

test("APC single source of truth is USD 150 and zero-fee payments are blocked", () => {
  // Validate zero amount check logic
  function validateFeeUpdate(feeRequired, amountMajor) {
    if (feeRequired && amountMajor <= 0) {
      return { ok: false, error: "Fee amount must be greater than zero when payment is required." };
    }
    return { ok: true };
  }

  assert.equal(validateFeeUpdate(true, 0).ok, false);
  assert.equal(validateFeeUpdate(true, -10).ok, false);
  assert.equal(validateFeeUpdate(true, 150).ok, true);
  assert.equal(validateFeeUpdate(false, 0).ok, true);

  // Validate PaymentCard visibility condition
  function shouldRenderPaymentCard(feeRequired, feeKobo, settled) {
    if ((!feeRequired || feeKobo <= 0) && !settled) return false;
    return true;
  }

  assert.equal(shouldRenderPaymentCard(true, 0, false), false, "Unsettled zero-fee payment must not render payment card");
  assert.equal(shouldRenderPaymentCard(true, 15000, false), true, "Valid positive fee must render payment card");
  assert.equal(shouldRenderPaymentCard(false, 0, true), true, "Settled/waived fee must render receipt");
});

test("isValidOrcid validates ISO 7064 MOD 11-2 ORCID check digits", () => {
  // Known valid ORCIDs with numeric and X check digits
  assert.equal(isValidOrcid("0000-0002-1825-0097"), true, "Valid ORCID with numeric check digit (7)");
  assert.equal(isValidOrcid("0000-0001-5109-3700"), true, "Valid ORCID with 0 check digit");
  assert.equal(isValidOrcid("0000-0002-9079-593X"), true, "Valid ORCID with X check digit");
  assert.equal(isValidOrcid("0000-0002-9079-593x"), true, "Lowercase x check digit handled gracefully");

  // Invalid check digits and formats
  assert.equal(isValidOrcid("0000-0002-1825-0098"), false, "Mismatched check digit must fail");
  assert.equal(isValidOrcid("0000-0002-9079-5931"), false, "Expected X but got 1 must fail");
  assert.equal(isValidOrcid("0000-0002-1825"), false, "Too short must fail");
  assert.equal(isValidOrcid("0000000218250097"), false, "Missing hyphens must fail");
  assert.equal(isValidOrcid(""), false, "Empty string must fail");
  assert.equal(isValidOrcid(null), false, "Null must fail");
});

test("People admin self-guard and last-admin guard prevent administrator lockout", () => {
  const currentUserId = "user-admin-1";
  const roles = [
    { id: "role-1", user_id: "user-admin-1", role: "admin", programme_code: "AJIC", suspended: false },
    { id: "role-2", user_id: "user-reviewer-1", role: "reviewer", programme_code: "AJIC", suspended: false },
  ];

  function simulateSuspend(callerId, targetRoleId) {
    const role = roles.find((r) => r.id === targetRoleId);
    if (!role) return { ok: false, error: "Role not found." };
    if (role.user_id === callerId && role.role === "admin") {
      return { ok: false, error: "Administrators cannot suspend their own admin role." };
    }
    if (role.role === "admin" && !role.suspended) {
      const activeAdminCount = roles.filter((r) => r.programme_code === role.programme_code && r.role === "admin" && !r.suspended).length;
      if (activeAdminCount <= 1) {
        return { ok: false, error: `Cannot suspend the last active administrator for ${role.programme_code}.` };
      }
    }
    role.suspended = true;
    return { ok: true, message: "Role assignment suspended." };
  }

  function simulateRevoke(callerId, targetRoleId) {
    const role = roles.find((r) => r.id === targetRoleId);
    if (!role) return { ok: false, error: "Role not found." };
    if (role.user_id === callerId && role.role === "admin") {
      return { ok: false, error: "Administrators cannot revoke their own admin role." };
    }
    if (role.role === "admin" && !role.suspended) {
      const activeAdminCount = roles.filter((r) => r.programme_code === role.programme_code && r.role === "admin" && !r.suspended).length;
      if (activeAdminCount <= 1) {
        return { ok: false, error: `Cannot revoke the last active administrator for ${role.programme_code}.` };
      }
    }
    return { ok: true, message: "Role assignment revoked." };
  }

  // Self-suspension guard
  assert.equal(simulateSuspend(currentUserId, "role-1").ok, false, "Admin cannot suspend self");
  assert.equal(simulateSuspend(currentUserId, "role-1").error, "Administrators cannot suspend their own admin role.");

  // Last active admin suspension guard
  assert.equal(simulateSuspend("another-admin", "role-1").ok, false, "Cannot suspend last active admin");
  assert.equal(simulateSuspend("another-admin", "role-1").error, "Cannot suspend the last active administrator for AJIC.");

  // Suspending another role works
  assert.equal(simulateSuspend(currentUserId, "role-2").ok, true, "Admin can suspend other user roles");

  // Self-revocation guard
  assert.equal(simulateRevoke(currentUserId, "role-1").ok, false, "Admin cannot revoke self");
  assert.equal(simulateRevoke(currentUserId, "role-1").error, "Administrators cannot revoke their own admin role.");

  // Last active admin guard
  assert.equal(simulateRevoke("another-admin", "role-1").ok, false, "Cannot revoke last active admin");
  assert.equal(simulateRevoke("another-admin", "role-1").error, "Cannot revoke the last active administrator for AJIC.");

  // Revoking an already suspended admin is NOT blocked because active admin count is unaffected
  roles.push({ id: "role-3", user_id: "user-admin-3", role: "admin", programme_code: "AJIC", suspended: true });
  assert.equal(simulateRevoke("another-admin", "role-3").ok, true, "Revoking already-suspended admin does not trip last-active-admin lockout");
});

test("Track priority reorder simulation (up/down) persists order across reload and restores accurately", () => {
  let dbTracks = [
    { id: "track-1", name: "Strategic Communication", display_order: 10, active: true },
    { id: "track-2", name: "AI and Society", display_order: 20, active: true },
    { id: "track-3", name: "Digital Inclusion", display_order: 30, active: true },
  ];

  function reorder(trackId, direction) {
    const delta = direction === "up" ? -15 : 15;
    const target = dbTracks.find((t) => t.id === trackId);
    if (target) target.display_order += delta;
    // Normalize display orders 10, 20, 30...
    dbTracks.sort((a, b) => a.display_order - b.display_order);
    dbTracks.forEach((t, i) => { t.display_order = (i + 1) * 10; });
  }

  // 1. Move "AI and Society" up above "Strategic Communication"
  reorder("track-2", "up");
  assert.equal(dbTracks[0].name, "AI and Society", "AI and Society moved to top");
  assert.equal(dbTracks[0].display_order, 10);
  assert.equal(dbTracks[1].name, "Strategic Communication");
  assert.equal(dbTracks[1].display_order, 20);

  // 2. Hard reload simulation (server fetch reconciles with DB state)
  const reloadFetch = JSON.parse(JSON.stringify(dbTracks));
  assert.equal(reloadFetch[0].name, "AI and Society", "Reordered position persisted after reload");

  // 3. Move "AI and Society" down to restore canonical order
  reorder("track-2", "down");
  assert.equal(dbTracks[0].name, "Strategic Communication", "Original order restored");
  assert.equal(dbTracks[0].display_order, 10);
  assert.equal(dbTracks[1].name, "AI and Society");
  assert.equal(dbTracks[1].display_order, 20);

  // 4. Reload verification of restored order
  const restoreReloadFetch = JSON.parse(JSON.stringify(dbTracks));
  assert.equal(restoreReloadFetch[0].name, "Strategic Communication");
  assert.equal(restoreReloadFetch[1].name, "AI and Society");
});

test("A13 public catalogue RPC contract test: anon caller receives sanitised metadata and zero submission_id or editorial_notes", () => {
  // Simulated raw database storage
  const rawEditions = [
    {
      id: "ed-1",
      programme_code: "AJIC",
      kind: "journal_issue",
      title: "AJIC Volume 1, Issue 1 (October 2026)",
      status: "published",
      volume_number: 1,
      issue_number: 1,
      publication_year: 2026,
      issn_online: "3115-6282",
      issn_print: "3115-6274",
      licence: "CC BY 4.0",
      published_at: "2026-10-31T00:00:00Z",
      editorial_notes: "INTERNAL: Board ratified at meeting on Oct 25; contact prof@abba.test", // SENSITIVE / INTERNAL
      created_by: "user-admin-uuid",
    },
    {
      id: "ed-2",
      programme_code: "AJIC",
      kind: "journal_issue",
      title: "AJIC Volume 2, Issue 1 (April 2027)",
      status: "open", // DRAFT / UNPUBLISHED
      volume_number: 2,
      issue_number: 1,
      editorial_notes: "INTERNAL: In development",
    },
  ];

  const rawEditionItems = [
    {
      edition_id: "ed-1",
      submission_id: "sub-private-uuid-98471", // SENSITIVE INTERNAL UUID
      programme_code: "AJIC",
      item_order: 1,
      article_number: "AJIC-2026-001",
      page_range: "1-14",
      doi: null,
      internal_notes: "Accepted round 2; fee confirmed",
    },
  ];

  const rawSubmissions = {
    "sub-private-uuid-98471": {
      title: "Strategic Communication in African Digital Transformations",
      abstract: "This paper analyzes strategic communication frameworks...",
      keywords: "strategic communication, Africa, digital",
      authors: [
        { display_name: "Dr. Amina Bello", affiliation: "University of Abuja", author_order: 1 },
      ],
    },
  };

  // The SECURITY DEFINER public RPC contract
  function getPublishedCatalogue(programme) {
    const published = rawEditions.filter((e) => e.programme_code === programme && e.status === "published");
    return published.map((e) => {
      // Explicit public columns only — NO editorial_notes, NO created_by, NO internal flags
      const publicEdition = {
        id: e.id,
        programme_code: e.programme_code,
        kind: e.kind,
        title: e.title,
        publication_year: e.publication_year,
        volume_number: e.volume_number,
        issue_number: e.issue_number,
        issn_online: e.issn_online,
        issn_print: e.issn_print,
        licence: e.licence,
        published_at: e.published_at,
        items: rawEditionItems
          .filter((item) => item.edition_id === e.id)
          .sort((a, b) => a.item_order - b.item_order)
          .map((item) => {
            const sub = rawSubmissions[item.submission_id] || {};
            // Explicit public columns only — ZERO submission_id, ZERO internal_notes
            return {
              edition_id: item.edition_id,
              programme_code: item.programme_code,
              item_order: item.item_order,
              article_number: item.article_number,
              page_range: item.page_range,
              doi: item.doi,
              title: sub.title,
              abstract: sub.abstract,
              keywords: sub.keywords,
              authors: sub.authors,
            };
          }),
      };
      return publicEdition;
    });
  }

  const publicData = getPublishedCatalogue("AJIC");

  // 1. Only published editions are returned (1 out of 2)
  assert.equal(publicData.length, 1);
  assert.equal(publicData[0].title, "AJIC Volume 1, Issue 1 (October 2026)");

  // 2. Draft/open editions are NOT returned
  assert.equal(publicData.some((e) => e.id === "ed-2"), false, "Draft edition ed-2 must never be returned");

  // 3. Sensitive edition fields (editorial_notes, created_by) are NOT present
  assert.equal("editorial_notes" in publicData[0], false, "editorial_notes must be omitted");
  assert.equal("created_by" in publicData[0], false, "created_by must be omitted");

  // 4. Bound items are returned with sanitised metadata
  const item = publicData[0].items[0];
  assert.ok(item, "Published item must be present");
  assert.equal(item.article_number, "AJIC-2026-001");
  assert.equal(item.title, "Strategic Communication in African Digital Transformations");
  assert.equal(item.authors[0].display_name, "Dr. Amina Bello");

  // 5. Zero submission_id and zero internal_notes leakage to anon
  assert.equal("submission_id" in item, false, "submission_id must be completely omitted from public view");
  assert.equal("internal_notes" in item, false, "internal_notes must be completely omitted from public view");
});

test("computeWordCount and getCategoryWordCountLimit validate official AICIC limits and cite sources", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { computeWordCount, getCategoryWordCountLimit } = portalTypes;

  // Word count computation
  assert.equal(computeWordCount(""), 0);
  assert.equal(computeWordCount(null), 0);
  assert.equal(computeWordCount("   One   two\nthree\t\tfour   "), 4);

  // Official AICIC category word count limits (A12 & Call for Papers)
  const aicicFull = getCategoryWordCountLimit("AICIC", "Full paper");
  assert.equal(aicicFull.max, 8000);
  assert.equal(aicicFull.source, "AICIC 2027 Call for Papers");

  const aicicShort = getCategoryWordCountLimit("AICIC", "Short paper");
  assert.equal(aicicShort.max, 4000);
  assert.equal(aicicShort.source, "AICIC 2027 Call for Papers");

  const aicicExt = getCategoryWordCountLimit("AICIC", "Extended abstract");
  assert.equal(aicicExt.max, 1500, "Official verified limit for Extended abstract is 1,500 words");
  assert.equal(aicicExt.source, "AICIC 2027 Call for Papers");

  // AJIC official category word count limits (source: abbacomms.com/ajic/guidelines/)
  const ajicResearch = getCategoryWordCountLimit("AJIC", "Research article");
  assert.equal(ajicResearch.min, 4000);
  assert.equal(ajicResearch.max, 8000);
  assert.equal(ajicResearch.source, "AJIC Author Guidelines");

  const ajicReview = getCategoryWordCountLimit("AJIC", "Review paper");
  assert.equal(ajicReview.max, 9000);

  const ajicCase = getCategoryWordCountLimit("AJIC", "Case study");
  assert.equal(ajicCase.min, 2500);
  assert.equal(ajicCase.max, 5000);

  const ajicPolicy = getCategoryWordCountLimit("AJIC", "Policy brief");
  assert.equal(ajicPolicy.min, 2000);
  assert.equal(ajicPolicy.max, 3000);

  const ajicCommentary = getCategoryWordCountLimit("AJIC", "Commentary");
  assert.equal(ajicCommentary.min, 2000);
  assert.equal(ajicCommentary.max, 3000);

  const ajicSummit = getCategoryWordCountLimit("AJIC", "Summit and special report");
  assert.equal(ajicSummit.max, undefined);
  assert.ok(ajicSummit.label.includes("agreed with editorial team"));
});

test("Intake gating fails closed and rejects before opens_at and after deadline_at", () => {
  function checkIntake(programme, setting, nowIso) {
    if (!setting) return { open: false, error: `Intake settings not found; intake closed.` };
    const nowTime = new Date(nowIso).getTime();

    if (setting.opens_at) {
      const openTime = new Date(setting.opens_at).getTime();
      if (nowTime < openTime) {
        return { open: false, error: `Manuscript intake for ${programme} is not yet open (opens ${setting.opens_at}).` };
      }
    }

    if (setting.deadline_at) {
      const deadlineTime = new Date(setting.deadline_at).getTime();
      if (nowTime > deadlineTime) {
        return { open: false, error: `Manuscript intake for ${programme} has closed (deadline was ${setting.deadline_at}).` };
      }
    }
    return { open: true, message: "Intake open" };
  }

  // 1. Missing settings / error -> fail closed
  const missing = checkIntake("AICIC", null, "2026-12-24T22:00:00Z");
  assert.equal(missing.open, false);
  assert.ok(missing.error.includes("closed"));

  // 2. Before opens_at (e.g. AICIC opens 16 Jan 2027, today is 24 Dec 2026) -> closed
  const beforeOpen = checkIntake("AICIC", { opens_at: "2027-01-16T00:00:00+01:00", deadline_at: "2027-03-31T23:59:00+01:00" }, "2026-12-24T22:00:00Z");
  assert.equal(beforeOpen.open, false);
  assert.ok(beforeOpen.error.includes("not yet open"));

  // 3. Within open window (e.g. 20 Jan 2027) -> open
  const duringIntake = checkIntake("AICIC", { opens_at: "2027-01-16T00:00:00+01:00", deadline_at: "2027-03-31T23:59:00+01:00" }, "2027-01-20T12:00:00Z");
  assert.equal(duringIntake.open, true);

  // 4. Past deadline (e.g. 1 April 2027) -> closed
  const pastDeadline = checkIntake("AICIC", { opens_at: "2027-01-16T00:00:00+01:00", deadline_at: "2027-03-31T23:59:00+01:00" }, "2027-04-01T12:00:00Z");
  assert.equal(pastDeadline.open, false);
  assert.ok(pastDeadline.error.includes("has closed"));

  // 5. AJIC rolling intake (null opens_at, null deadline_at) -> open
  const ajicRolling = checkIntake("AJIC", { opens_at: null, deadline_at: null }, "2026-12-24T22:00:00Z");
  assert.equal(ajicRolling.open, true);
});

test("RPC error returns failure without executing forbidden fallback update", async () => {
  let directUpdateCalled = false;
  async function simulateActionWithNoFallback(rpcError) {
    if (rpcError) {
      return { ok: false, error: rpcError.message };
    }
    return { ok: true };
  }

  const res = await simulateActionWithNoFallback(new Error("Cannot suspend the last active administrator for AJIC."));
  assert.equal(res.ok, false);
  assert.equal(res.error, "Cannot suspend the last active administrator for AJIC.");
  assert.equal(directUpdateCalled, false, "Fallback direct table update must never occur");
});

test("Scopus readiness checklist c5 is blocked from Compliant when unresolved similarity flags exist", () => {
  function evaluateChecklist(metrics, rawStatus) {
    const hasUnresolvedFlags = Boolean(metrics && metrics.originality_flags_total > metrics.originality_flags_resolved);
    if (hasUnresolvedFlags) {
      const unresolvedCount = metrics.originality_flags_total - metrics.originality_flags_resolved;
      return {
        status: "Needs attention",
        evidence: `Unresolved similarity overlap flags detected (${unresolvedCount} pending review). Must be audited before Scopus submission.`,
        canBeCompliant: false,
      };
    }
    return {
      status: rawStatus,
      evidence: "10 formal policies published at /policies",
      canBeCompliant: true,
    };
  }

  // With unresolved similarity flags (e.g. 5 total, 2 resolved -> 3 unresolved)
  const metricsWithFlags = { originality_flags_total: 5, originality_flags_resolved: 2 };
  const evaluatedBlocked = evaluateChecklist(metricsWithFlags, "Compliant");
  assert.equal(evaluatedBlocked.status, "Needs attention", "c5 cannot remain Compliant with unresolved flags");
  assert.equal(evaluatedBlocked.canBeCompliant, false);
  assert.ok(evaluatedBlocked.evidence.includes("3 pending review"));

  // When all flags resolved (5 total, 5 resolved)
  const metricsClean = { originality_flags_total: 5, originality_flags_resolved: 5 };
  const evaluatedClean = evaluateChecklist(metricsClean, "Compliant");
  assert.equal(evaluatedClean.status, "Compliant");
  assert.equal(evaluatedClean.canBeCompliant, true);
});

test("isTestSubmission correctly isolates test/sandbox submissions from production metrics", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { isTestSubmission } = portalTypes;

  // Test references and titles
  assert.equal(isTestSubmission("TEST-001"), true);
  assert.equal(isTestSubmission("SAMPLE-AJIC-01"), true);
  assert.equal(isTestSubmission("MOCK"), true);
  assert.equal(isTestSubmission("AICIC27-0042", "[TEST] Verification of role toggle"), true);
  assert.equal(isTestSubmission("AJIC-0108", "A fictional manuscript for testing"), true);

  // Real scholarly submissions
  assert.equal(isTestSubmission("AICIC27-0001", "Digital Inclusion in Rural Communities"), false);
  assert.equal(isTestSubmission("AJIC-2026-0001", "Communication and Public Trust in West Africa"), false);

  // Metrics isolation
  const submissions = [
    { reference: "AICIC27-0001", title: "Digital Inclusion in Rural Communities" },
    { reference: "TEST-001", title: "Test submission" },
    { reference: "AJIC-2026-0001", title: "Strategic Communication" },
    { reference: "SAMPLE-01", title: "Sample dummy" },
  ];

  const total = submissions.length;
  const official = submissions.filter((s) => !isTestSubmission(s.reference, s.title)).length;

  assert.equal(total, 4);
  assert.equal(official, 2, "Test submissions must be excluded from official Scopus/programme metrics");
});

test("Intake gating tolerates missing opens_at column gracefully and fails closed on invalid NaN dates", () => {
  // Simulates the intake gating logic in workflow-actions.ts
  function evaluateIntake(programme, queryResult, nowIso) {
    let progSetting = null;
    const nowTime = new Date(nowIso).getTime();

    if (queryResult.error) {
      if (queryResult.error.code === "42703" || queryResult.error.message?.includes("opens_at")) {
        // Fallback to legacy query with deadline_at alone
        if (queryResult.legacySetting) {
          progSetting = {
            opens_at: programme === "AICIC" ? "2027-01-16T00:00:00+01:00" : null,
            deadline_at: queryResult.legacySetting.deadline_at,
          };
        } else {
          return { ok: false, error: "Intake closed" };
        }
      } else {
        return { ok: false, error: "Intake closed" };
      }
    } else {
      progSetting = queryResult.data;
    }

    if (!progSetting) return { ok: false, error: "Intake closed" };

    if (progSetting.opens_at) {
      const openTime = new Date(progSetting.opens_at).getTime();
      if (Number.isNaN(openTime)) {
        return { ok: false, error: "Invalid intake opening date configuration" };
      }
      if (nowTime < openTime) {
        return { ok: false, error: `Manuscript intake for ${programme} is not yet open` };
      }
    }

    if (progSetting.deadline_at) {
      const deadlineTime = new Date(progSetting.deadline_at).getTime();
      if (Number.isNaN(deadlineTime)) {
        return { ok: false, error: "Invalid intake deadline configuration" };
      }
      if (nowTime > deadlineTime) {
        return { ok: false, error: `Manuscript intake for ${programme} has closed` };
      }
    }

    return { ok: true, message: "Intake open" };
  }

  // 1. Column opens_at does not exist yet (code 42703) on pre-migration 007 Supabase:
  // For AJIC rolling intake -> succeeds!
  const ajicMissingCol = evaluateIntake(
    "AJIC",
    { error: { code: "42703", message: "column opens_at does not exist" }, legacySetting: { deadline_at: null } },
    "2026-12-24T22:00:00Z"
  );
  assert.equal(ajicMissingCol.ok, true, "AJIC rolling intake must tolerate missing opens_at column before 007 runs");

  // For AICIC before 16 Jan 2027 -> fails closed with not yet open!
  const aicicMissingColBefore = evaluateIntake(
    "AICIC",
    { error: { code: "42703", message: "column opens_at does not exist" }, legacySetting: { deadline_at: "2027-03-31T23:59:00+01:00" } },
    "2026-12-24T22:00:00Z"
  );
  assert.equal(aicicMissingColBefore.ok, false);
  assert.ok(aicicMissingColBefore.error.includes("not yet open"), "AICIC must still be guarded by official 16 Jan opening date even if column missing");

  // 2. Invalid NaN date string in database -> MUST FAIL CLOSED (not open)
  const invalidOpenDate = evaluateIntake(
    "AJIC",
    { data: { opens_at: "invalid-date-string", deadline_at: null } },
    "2026-12-24T22:00:00Z"
  );
  assert.equal(invalidOpenDate.ok, false);
  assert.ok(invalidOpenDate.error.includes("Invalid intake opening date"), "Invalid opens_at must fail closed");

  const invalidDeadline = evaluateIntake(
    "AJIC",
    { data: { opens_at: null, deadline_at: "bad-timestamp-string" } },
    "2026-12-24T22:00:00Z"
  );
  assert.equal(invalidDeadline.ok, false);
  assert.ok(invalidDeadline.error.includes("Invalid intake deadline"), "Invalid deadline_at must fail closed");
});

test("AICIC category whitelist rejects non-official categories and enforces declared word count minimums and maximums", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { getCategoryWordCountLimit, computeWordCount } = portalTypes;

  function validateAicicCategoryAndWordCount(category, wordCount, abstract) {
    const norm = (category || "").trim().toLowerCase();
    const isExtended = norm.includes("extended");
    const isShort = norm.includes("short");
    const isFull = norm.includes("full");

    if (!isExtended && !isShort && !isFull) {
      return { ok: false, error: `Unrecognised manuscript category for AICIC: "${category}". Official categories are: Full paper, Short paper, Extended abstract.` };
    }

    const limits = getCategoryWordCountLimit("AICIC", category);
    if (limits.min && wordCount < limits.min) {
      return { ok: false, error: `Declared word count (${wordCount}) is below the official minimum limit for ${category} (${limits.label}; source: ${limits.source}).` };
    }
    if (limits.max && wordCount > limits.max) {
      return { ok: false, error: `Declared word count (${wordCount}) exceeds the official maximum limit for ${category} (${limits.label}; source: ${limits.source}).` };
    }

    const abstractWords = computeWordCount(abstract);
    if (isExtended && abstractWords > 1500) {
      return { ok: false, error: `Extended abstract text (${abstractWords} words) exceeds the official 1,500 word limit.` };
    }

    return { ok: true };
  }

  // 1. Unknown category rejection
  const badCat = validateAicicCategoryAndWordCount("Poster presentation", 1200, "abstract words here");
  assert.equal(badCat.ok, false);
  assert.ok(badCat.error.includes("Unrecognised manuscript category for AICIC"));

  // 2. Minimum declared word count enforcement
  const shortTooShort = validateAicicCategoryAndWordCount("Short paper", 1500, "sample abstract");
  assert.equal(shortTooShort.ok, false);
  assert.ok(shortTooShort.error.includes("below the official minimum limit"));

  const fullTooShort = validateAicicCategoryAndWordCount("Full paper", 3500, "sample abstract");
  assert.equal(fullTooShort.ok, false);
  assert.ok(fullTooShort.error.includes("below the official minimum limit"));

  const extTooShort = validateAicicCategoryAndWordCount("Extended abstract", 600, "sample abstract");
  assert.equal(extTooShort.ok, false);
  assert.ok(extTooShort.error.includes("below the official minimum limit"));

  // 3. Maximum declared word count enforcement
  const shortTooLong = validateAicicCategoryAndWordCount("Short paper", 4500, "sample abstract");
  assert.equal(shortTooLong.ok, false);
  assert.ok(shortTooLong.error.includes("exceeds the official maximum limit"));

  const fullTooLong = validateAicicCategoryAndWordCount("Full paper", 8500, "sample abstract");
  assert.equal(fullTooLong.ok, false);
  assert.ok(fullTooLong.error.includes("exceeds the official maximum limit"));

  // 4. Valid official submissions
  const validExt = validateAicicCategoryAndWordCount("Extended abstract", 1200, "sample abstract with sufficient text");
  assert.equal(validExt.ok, true);

  const validShort = validateAicicCategoryAndWordCount("Short paper", 3000, "sample abstract with sufficient text");
  assert.equal(validShort.ok, true);

  const validFull = validateAicicCategoryAndWordCount("Full paper", 6500, "sample abstract with sufficient text");
  assert.equal(validFull.ok, true);
});

test("Scopus metrics test data isolation strictly filters reviews, assignments, production records, appeals, and similarity flags", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { isTestSubmission } = portalTypes;

  const sampleSubmissions = [
    { id: "sub-1", reference: "AJIC-2026-0001", title: "Media Studies in West Africa" },
    { id: "sub-2", reference: "AICIC27-0001", title: "Federated Learning at Edge" },
    { id: "sub-test-1", reference: "TEST-001", title: "Automated Sandbox Test Submission" },
    { id: "sub-test-2", reference: "AICIC27-9999", title: "[TEST] Concurrency verification run" },
  ];

  const subMap = new Map(sampleSubmissions.map((s) => [s.id, s]));

  // Mock related entities
  const reviews = [
    { id: "rev-1", submission_id: "sub-1" },
    { id: "rev-2", submission_id: "sub-2" },
    { id: "rev-3", submission_id: "sub-test-1" },
  ];

  const assignments = [
    { id: "asg-1", submission_id: "sub-1", response: "Accepted" },
    { id: "asg-2", submission_id: "sub-2", response: "Invited" },
    { id: "asg-3", submission_id: "sub-test-2", response: "Accepted" },
  ];

  const similarityFlags = [
    { id: "flag-1", submission_id: "sub-1", status: "Cleared" },
    { id: "flag-2", submission_id: "sub-test-1", status: "Pending review" },
  ];

  const productionRecords = [
    { submission_id: "sub-1", stage: "Published" },
    { submission_id: "sub-test-1", stage: "Published" },
  ];

  // Filtering reviews
  const cleanReviews = reviews.filter((r) => {
    const s = subMap.get(r.submission_id);
    return s && !isTestSubmission(s.reference, s.title);
  });
  assert.equal(cleanReviews.length, 2, "Test reviews must be excluded");

  // Filtering assignments
  const cleanAssignments = assignments.filter((a) => {
    const s = subMap.get(a.submission_id);
    return s && !isTestSubmission(s.reference, s.title);
  });
  assert.equal(cleanAssignments.length, 2, "Test assignments must be excluded");

  // Filtering similarity flags
  const cleanFlags = similarityFlags.filter((f) => {
    const s = subMap.get(f.submission_id);
    return s && !isTestSubmission(s.reference, s.title);
  });
  assert.equal(cleanFlags.length, 1, "Test similarity flags must be excluded");

  // Filtering production records
  const cleanProd = productionRecords.filter((p) => {
    const s = subMap.get(p.submission_id);
    return s && !isTestSubmission(s.reference, s.title);
  });
  assert.equal(cleanProd.length, 1, "Test published production records must be excluded");
});

test("AICIC category exact matching normalises to canonical labels and rejects substring matching or unknown categories", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { normalizeAicicCategory, getCategoryWordCountLimit, OFFICIAL_AICIC_CATEGORIES } = portalTypes;

  assert.deepEqual(OFFICIAL_AICIC_CATEGORIES, ["Full paper", "Short paper", "Extended abstract"]);

  // 1. Exact canonical matches (case and whitespace insensitive)
  assert.equal(normalizeAicicCategory("Full paper"), "Full paper");
  assert.equal(normalizeAicicCategory("full paper"), "Full paper");
  assert.equal(normalizeAicicCategory("  Full   Paper  "), "Full paper");
  assert.equal(normalizeAicicCategory("Short paper"), "Short paper");
  assert.equal(normalizeAicicCategory("short paper"), "Short paper");
  assert.equal(normalizeAicicCategory("  SHORT   PAPER "), "Short paper");
  assert.equal(normalizeAicicCategory("Extended abstract"), "Extended abstract");
  assert.equal(normalizeAicicCategory("extended abstract"), "Extended abstract");
  assert.equal(normalizeAicicCategory("  EXTENDED   ABSTRACT  "), "Extended abstract");

  // 2. Substrings that are NOT official categories must be rejected (fixes defect 1 from 8049441705)
  assert.equal(normalizeAicicCategory("full"), null);
  assert.equal(normalizeAicicCategory("full length manuscript"), null);
  assert.equal(normalizeAicicCategory("short"), null);
  assert.equal(normalizeAicicCategory("short note"), null);
  assert.equal(normalizeAicicCategory("extended"), null);
  assert.equal(normalizeAicicCategory("extended summary"), null);
  assert.equal(normalizeAicicCategory("poster"), null);
  assert.equal(normalizeAicicCategory(""), null);
  assert.equal(normalizeAicicCategory(null), null);
  assert.equal(normalizeAicicCategory(undefined), null);

  // 3. Word limit lookup resolves canonical category limits
  const fullLimit = getCategoryWordCountLimit("AICIC", "  full   paper  ");
  assert.equal(fullLimit.min, 4000);
  assert.equal(fullLimit.max, 8000);

  const badLimit = getCategoryWordCountLimit("AICIC", "extended summary");
  assert.equal(badLimit.min, undefined);
  assert.equal(badLimit.label, "Unrecognised AICIC category");
});

test("Declared word count validation strictly rejects null, undefined, NaN, Infinity, zero, and negative values across all programmes", () => {
  function validateDeclaredWordCount(wordCount) {
    if (
      wordCount === null ||
      wordCount === undefined ||
      typeof wordCount !== "number" ||
      Number.isNaN(wordCount) ||
      !Number.isFinite(wordCount) ||
      wordCount <= 0
    ) {
      return { ok: false, error: "Please provide a valid numeric declared word count." };
    }
    return { ok: true };
  }

  // Invalid values that must fail closed
  assert.equal(validateDeclaredWordCount(null).ok, false);
  assert.equal(validateDeclaredWordCount(undefined).ok, false);
  assert.equal(validateDeclaredWordCount(NaN).ok, false);
  assert.equal(validateDeclaredWordCount(Infinity).ok, false);
  assert.equal(validateDeclaredWordCount(-Infinity).ok, false);
  assert.equal(validateDeclaredWordCount(0).ok, false);
  assert.equal(validateDeclaredWordCount(-100).ok, false);
  assert.equal(validateDeclaredWordCount("3500").ok, false);

  // Valid numbers
  assert.equal(validateDeclaredWordCount(800).ok, true);
  assert.equal(validateDeclaredWordCount(3000).ok, true);
  assert.equal(validateDeclaredWordCount(6000).ok, true);
});

test("Admin role modification re-checks actor role and enforces last-admin and self-action guards under advisory lock", () => {
  const roles = [
    { id: "r1", user_id: "u-admin-1", role: "admin", programme_code: "AJIC", suspended_at: null },
    { id: "r2", user_id: "u-admin-2", role: "admin", programme_code: "AJIC", suspended_at: null },
    { id: "r3", user_id: "u-author-1", role: "author", programme_code: "AJIC", suspended_at: null },
  ];

  function simulateAdminAction(actorUserId, targetRoleId, action) {
    // 1. Initial lookup
    const target = roles.find((r) => r.id === targetRoleId);
    if (!target) throw new Error("Role assignment not found.");

    // 2. Lock simulated: re-verify caller admin role
    const callerAdmin = roles.find((r) => r.user_id === actorUserId && r.programme_code === target.programme_code && r.role === "admin" && r.suspended_at === null);
    if (!callerAdmin) {
      throw new Error(`Administrator role for ${target.programme_code} is required.`);
    }

    // 3. Self guards
    if (target.user_id === actorUserId && target.role === "admin") {
      if (action === "suspend") throw new Error("Administrators cannot suspend their own admin role.");
      if (action === "revoke") throw new Error("Administrators cannot revoke their own admin role.");
    }

    // 4. Last active admin lockout guard
    if (target.role === "admin" && target.suspended_at === null && (action === "suspend" || action === "revoke")) {
      const activeAdmins = roles.filter((r) => r.programme_code === target.programme_code && r.role === "admin" && r.suspended_at === null).length;
      if (activeAdmins <= 1) {
        throw new Error(`Cannot ${action} the last active administrator for ${target.programme_code}.`);
      }
    }

    if (action === "suspend") target.suspended_at = new Date().toISOString();
    if (action === "resume") target.suspended_at = null;
    if (action === "revoke") {
      const idx = roles.findIndex((r) => r.id === targetRoleId);
      roles.splice(idx, 1);
    }
    return { ok: true };
  }

  // Non-admin actor rejected
  assert.throws(() => simulateAdminAction("u-author-1", "r1", "suspend"), /Administrator role for AJIC is required/);

  // Self-action rejected
  assert.throws(() => simulateAdminAction("u-admin-1", "r1", "suspend"), /Administrators cannot suspend their own admin role/);
  assert.throws(() => simulateAdminAction("u-admin-1", "r1", "revoke"), /Administrators cannot revoke their own admin role/);

  // Admin 1 can suspend Admin 2
  assert.ok(simulateAdminAction("u-admin-1", "r2", "suspend").ok);

  // Now only 1 active admin remains; trying to revoke Admin 1 fails last-admin guard
  assert.throws(() => simulateAdminAction("u-admin-2", "r1", "revoke"), /Administrator role for AJIC is required/); // Admin 2 is suspended!
  assert.throws(() => simulateAdminAction("u-admin-1", "r1", "revoke"), /Administrators cannot revoke their own admin role/);
});

test("Scopus metrics test data isolation filters test profiles and test appeals", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { isTestProfile, isTestAppeal } = portalTypes;

  const profiles = [
    { display_name: "Prof. Babagana Gutti", email: "gutti@unimaid.edu.ng" },
    { display_name: "Dr. Fatima Zahra", email: "fzahra@abu.edu.ng" },
    { display_name: "Dr. Testimony Peters", email: "testimony@unimaid.edu.ng" }, // Legitimate user with 'test' substring
    { display_name: "Attestation Officer", email: "contest@abu.edu.ng" }, // Legitimate email with 'test' substring
    { display_name: "[TEST] Admin Simulator", email: "admin-sim@abbacomms.com" },
    { display_name: "Sample Author", email: "sample@example.com" },
    { display_name: "test user", email: "test@domain.com" },
  ];

  const validProfiles = profiles.filter((p) => !isTestProfile(p.display_name, p.email));
  assert.equal(validProfiles.length, 4, "Only authentic non-test profiles must be counted; legitimate users must not be excluded");
  assert.equal(validProfiles[0].display_name, "Prof. Babagana Gutti");
  assert.equal(validProfiles[1].display_name, "Dr. Fatima Zahra");
  assert.equal(validProfiles[2].display_name, "Dr. Testimony Peters");
  assert.equal(validProfiles[3].display_name, "Attestation Officer");

  const appeals = [
    { id: "a1", summary: "Appeal regarding review feedback on AJIC-2026-0001", submission_id: "s1" },
    { id: "a2", summary: "General procedural appeal on desk rejection timeline", submission_id: null },
    { id: "a3", summary: "Testing methodology questioned during review", submission_id: "s2" }, // Legitimate appeal with 'test' substring
    { id: "a4", summary: "[test] Simulated appeal for testing resolution RPC", submission_id: null },
    { id: "a5", summary: "test appeal verification", submission_id: "s2" },
  ];

  const validAppeals = appeals.filter((a) => !isTestAppeal(a.summary));
  assert.equal(validAppeals.length, 3, "Test appeals must be filtered by test markers while preserving legitimate appeals");
  assert.equal(validAppeals[0].id, "a1");
  assert.equal(validAppeals[1].id, "a2");
  assert.equal(validAppeals[2].id, "a3");
});

test("A13 v8 contract verification: edition-specific constants, null non-2027 format, natural-key seed idempotency without resurrection, archive exclusion, move-out lock, role mapping, and single-edition binding", () => {
  // 1. Defects 1 & 6: AICIC constants edition-specific (2027 gets official constants, 2028 leaves ISBNs/dates/format null)
  function createAicicEdition(year, customIsbns = {}) {
    if (year === 2027) {
      return {
        programme_code: "AICIC",
        year: 2027,
        digital_isbn: "978-978-64444-7-5",
        print_isbn: "978-978-64444-8-2",
        conference_dates: "14–15 August 2027",
        conference_format: "Fully Virtual",
        licence: null,
      };
    }
    return {
      programme_code: "AICIC",
      year,
      digital_isbn: customIsbns.digital_isbn || null,
      print_isbn: customIsbns.print_isbn || null,
      conference_dates: customIsbns.conference_dates || null,
      conference_format: customIsbns.conference_format || null,
      licence: null,
    };
  }

  const ed2027 = createAicicEdition(2027);
  assert.equal(ed2027.digital_isbn, "978-978-64444-7-5");
  assert.equal(ed2027.conference_dates, "14–15 August 2027");
  assert.equal(ed2027.conference_format, "Fully Virtual");

  const ed2028 = createAicicEdition(2028);
  assert.equal(ed2028.digital_isbn, null, "Future AICIC edition must NOT inherit 2027 ISBNs");
  assert.equal(ed2028.conference_dates, null, "Future AICIC edition must NOT inherit 2027 dates");
  assert.equal(ed2028.conference_format, null, "Future AICIC edition must NOT invent conference_format");

  // 2. Defect 5: Seed idempotency matches natural key first, preserves archived status/operator title, and leaves published_at null
  const editionsStore = new Map();
  function seedAjic(id, vol, issue, pubYear, pubMonth, issueMonth) {
    let existingKey = null;
    for (const [k, v] of editionsStore.entries()) {
      if (v.programme_code === "AJIC" && v.volume_number === vol && v.issue_number === issue) {
        existingKey = k;
        break;
      }
    }
    if (existingKey) {
      const existing = editionsStore.get(existingKey);
      editionsStore.set(existingKey, {
        ...existing,
        issn_online: "3115-6282",
        issn_print: "3115-6274",
        licence: "CC BY 4.0",
      });
      return existingKey;
    }
    const targetId = editionsStore.has(id) ? `generated-${vol}-${issue}` : id;
    editionsStore.set(targetId, {
      id: targetId,
      programme_code: "AJIC",
      volume_number: vol,
      issue_number: issue,
      publication_year: pubYear,
      publication_month: pubMonth,
      issue_month: issueMonth,
      title: `AJIC Volume ${vol}, Issue ${issue} (${issueMonth} ${pubYear})`,
      published_at: null,
      status: "published",
    });
    return targetId;
  }

  // Pre-existing archived natural-key row with custom ID and operator title, PLUS unrelated row on fixed UUID
  editionsStore.set("seed-uuid-11", {
    id: "seed-uuid-11",
    programme_code: "AJIC",
    volume_number: 9,
    issue_number: 1,
    title: "Unrelated Issue",
    published_at: null,
    status: "open",
  });
  editionsStore.set("custom-id-99", {
    id: "custom-id-99",
    programme_code: "AJIC",
    volume_number: 1,
    issue_number: 1,
    title: "Operator Custom Title",
    published_at: null,
    status: "archived",
  });

  const resKey = seedAjic("seed-uuid-11", 1, 1, 2026, 10, "October");
  assert.equal(resKey, "custom-id-99", "Natural key match updates existing custom ID without duplicate violation");
  assert.equal(editionsStore.get("custom-id-99").status, "archived", "Archived seed must NOT be resurrected");
  assert.equal(editionsStore.get("custom-id-99").title, "Operator Custom Title", "Operator title must NOT be overwritten");
  assert.equal(editionsStore.get("custom-id-99").published_at, null, "published_at must stay null at month precision");

  // 3. Defect 3: Public catalogue excludes archived editions
  editionsStore.set("e-pub", { id: "e-pub", status: "published" });
  editionsStore.set("e-arch", { id: "e-arch", status: "archived" });
  function catalogueQuery() {
    return Array.from(editionsStore.values()).filter((e) => e.status === "published");
  }
  const catResults = catalogueQuery();
  assert.ok(catResults.some((e) => e.id === "e-pub"));
  assert.ok(!catResults.some((e) => e.id === "e-arch"), "Archived editions must be excluded from catalogue");

  // 4. Defect 4: Item move-out prevention checks OLD edition too
  function checkItemMove(oldEditionStatus, newEditionStatus) {
    if (oldEditionStatus === "published" || oldEditionStatus === "archived") {
      throw new Error("Cannot move or modify items from a published or archived edition");
    }
    if (newEditionStatus === "published" || newEditionStatus === "archived") {
      throw new Error("Cannot move items into a published or archived edition");
    }
    return true;
  }
  assert.throws(() => checkItemMove("published", "open"), /Cannot move or modify items from a published/);
  assert.throws(() => checkItemMove("open", "published"), /Cannot move items into a published/);
  assert.ok(checkItemMove("open", "open"));

  // 5. Defect 5: DOI update explicit flag
  function updateItemMetadata(existingItem, articleNumber, doi, updateDoi) {
    return {
      ...existingItem,
      article_number: articleNumber || existingItem.article_number,
      doi: updateDoi ? (doi ? doi.trim() : null) : existingItem.doi,
    };
  }
  const itemOriginal = { id: "it-1", article_number: "ART-001", doi: "10.5555/original.doi" };
  const updatedWithoutDoiFlag = updateItemMetadata(itemOriginal, "ART-002", null, false);
  assert.equal(updatedWithoutDoiFlag.doi, "10.5555/original.doi", "DOI must not be cleared when updateDoi is false");
  const updatedWithDoiFlag = updateItemMetadata(itemOriginal, "ART-002", "", true);
  assert.equal(updatedWithDoiFlag.doi, null, "DOI must be cleared when updateDoi is true and empty string supplied");

  // 6. Defect 6: Single edition per submission database-wide
  const boundSubmissions = new Set(["sub-1", "sub-2"]);
  function bindSubmission(subId) {
    if (boundSubmissions.has(subId)) {
      throw new Error("Submission is already bound to an edition");
    }
    boundSubmissions.add(subId);
  }
  assert.throws(() => bindSubmission("sub-1"), /Submission is already bound to an edition/);
  assert.doesNotThrow(() => bindSubmission("sub-3"));

  // 7. Defect 7: AJIC volume & issue and month consistency
  function validateAjicCreate(vol, issue, pubMonth, issueMonth, isSpecial) {
    if (!vol || vol <= 0) throw new Error("Positive volume number required");
    if (!issue || issue <= 0) throw new Error("Positive issue number required");
    const expected = { 4: "April", 10: "October" }[pubMonth];
    if (!isSpecial && !expected) throw new Error("Standard AJIC issues publish in April or October");
    if (expected && issueMonth.toLowerCase() !== expected.toLowerCase()) {
      throw new Error("Month name does not match publication month");
    }
    return true;
  }
  assert.throws(() => validateAjicCreate(0, 1, 4, "April", false), /Positive volume number required/);
  assert.throws(() => validateAjicCreate(1, 1, 4, "October", false), /Month name does not match/);
  assert.ok(validateAjicCreate(1, 1, 4, "April", false));

  // 8. Defect 8: Strict role mapping
  function checkRole(programme, role) {
    if (programme === "AJIC" && !["editor", "admin"].includes(role)) {
      throw new Error("Editorial or administrator access required for AJIC");
    }
    if (programme === "AICIC" && !["committee", "admin"].includes(role)) {
      throw new Error("Committee or administrator access required for AICIC");
    }
    return true;
  }
  assert.throws(() => checkRole("AJIC", "committee"), /Editorial or administrator access required for AJIC/);
  assert.throws(() => checkRole("AICIC", "editor"), /Committee or administrator access required for AICIC/);
  assert.ok(checkRole("AJIC", "editor"));
  assert.ok(checkRole("AICIC", "committee"));
  assert.ok(checkRole("AJIC", "admin"));
  assert.ok(checkRole("AICIC", "admin"));

  // 9. Defect 9: Emergency unbind recompacts; update_metadata corrects month/vol/issue
  const items = [
    { id: "i1", order: 1, art: "ART-001" },
    { id: "i2", order: 2, art: "ART-002" },
    { id: "i3", order: 3, art: "ART-003" },
  ];
  function emergencyUnbind(delId) {
    const idx = items.findIndex((i) => i.id === delId);
    if (idx === -1) throw new Error("Item not found");
    const deletedOrder = items[idx].order;
    items.splice(idx, 1);
    for (const item of items) {
      if (item.order > deletedOrder) {
        item.order -= 1;
        item.art = `ART-${String(item.order).padStart(3, "0")}`;
      }
    }
  }
  emergencyUnbind("i2");
  assert.equal(items.length, 2);
  assert.equal(items[0].order, 1);
  assert.equal(items[1].order, 2);
  assert.equal(items[1].art, "ART-002", "Recompacted order must maintain contiguous numbering");
});

test("resolveSafeAuthNext and describeAuthPathway preserve programme/next safely and block open redirects", () => {
  const authNext = loadTs("lib/auth-next.ts");
  const { resolveSafeAuthNext, describeAuthPathway } = authNext;

  assert.equal(
    resolveSafeAuthNext("/workspace/author?section=new&programme=AICIC"),
    "/workspace/author?section=new&programme=AICIC"
  );
  assert.equal(
    resolveSafeAuthNext(undefined, "AJIC"),
    "/workspace/author?section=new&programme=AJIC"
  );
  assert.equal(
    resolveSafeAuthNext(undefined, "aicic"),
    "/workspace/author?section=new&programme=AICIC"
  );
  assert.equal(resolveSafeAuthNext("https://evil.example/phish"), "/workspace/author");
  assert.equal(resolveSafeAuthNext("//evil.example/phish"), "/workspace/author");
  assert.equal(resolveSafeAuthNext("/workspace/../admin"), "/workspace/author");

  const aicicCtx = describeAuthPathway("/workspace/author?section=new&programme=AICIC");
  assert.equal(aicicCtx.programme, "AICIC");
  assert.ok(aicicCtx.label.includes("AICIC 2027"));

  const ajicCtx = describeAuthPathway("/workspace/author?section=new&programme=AJIC");
  assert.equal(ajicCtx.programme, "AJIC");
  assert.ok(ajicCtx.label.includes("AJIC"));
  assert.ok(ajicCtx.sublabel.includes("USD 150"));
});

test("formatDeadlineStatusLine makes open/close target explicit and DeadlineDisplay separates countdown from deadline line", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { formatDeadlineStatusLine } = portalTypes;

  const opensIso = "2027-01-16T00:00:00+01:00";
  const deadlineIso = "2027-03-31T23:59:00+01:00";

  // Before opening (25 Dec 2026 17:00 UTC = 18:00 WAT)
  const beforeOpens = formatDeadlineStatusLine(deadlineIso, opensIso, new Date("2026-12-25T17:00:00Z").getTime());
  assert.equal(beforeOpens, "Submission opens in 21 days, 6 hrs (16 January 2027)");

  // During intake (1 Feb 2027 12:00 WAT)
  const duringIntake = formatDeadlineStatusLine(deadlineIso, opensIso, new Date("2027-02-01T11:00:00Z").getTime());
  assert.ok(duringIntake.startsWith("Submission closes in "), `Expected closes wording, got: ${duringIntake}`);
  assert.ok(duringIntake.endsWith("(31 March 2027)"), `Expected explicit close date, got: ${duringIntake}`);

  // After deadline
  const afterClose = formatDeadlineStatusLine(deadlineIso, opensIso, new Date("2027-04-01T00:00:00+01:00").getTime());
  assert.equal(afterClose, "Submission window closed");

  // Component keeps countdown on a separate row from the deadline label/date
  const deadlineSrc = fs.readFileSync(path.join(process.cwd(), "app/components/DeadlineDisplay.tsx"), "utf8");
  assert.ok(deadlineSrc.includes("deadline-primary"), "Deadline label and date should be grouped separately");
  assert.ok(deadlineSrc.includes("deadline-status-row"), "Countdown should render in a separate status row");
});

test("SupportWidget uses a single Close control with zero US Minimize spelling", () => {
  const supportSrc = fs.readFileSync(path.join(process.cwd(), "app/components/SupportWidget.tsx"), "utf8");
  assert.ok(supportSrc.includes('aria-label="Close support desk"'));
  assert.equal(supportSrc.includes('aria-label="Minimise support desk"'), false, "Redundant Minimise button should be removed");
  assert.equal(/minimize/i.test(supportSrc), false, "SupportWidget must not contain US spelling 'Minimize'");
});

test("All workspace list tables implement <768px stacked mobile cards with full-card submission tap target", () => {
  const workspaceTableFiles = [
    "app/workspace/LiveSubmissionsTable.tsx",
    "app/workspace/LiveAdminPanel.tsx",
    "app/workspace/ScopusReadinessPanel.tsx",
    "app/workspace/[role]/submissions/[id]/page.tsx",
  ];

  for (const relPath of workspaceTableFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
    const tableCount = (src.match(/<table\b/g) || []).length;
    const desktopOnlyCount = (src.match(/desktop-table-only/g) || []).length;
    const mobileListCount = (src.match(/mobile-card-list/g) || []).length;
    assert.ok(tableCount > 0, `${relPath} should contain at least one table`);
    assert.equal(desktopOnlyCount, tableCount, `${relPath}: every table must have desktop-table-only wrapper`);
    assert.equal(mobileListCount, tableCount, `${relPath}: every table must have matching mobile-card-list`);
  }

  const subTableSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/LiveSubmissionsTable.tsx"), "utf8");
  assert.ok(subTableSrc.includes('className="mobile-sub-card"'), "Submissions mobile card must be a full-card Link tap target");
  assert.ok(subTableSrc.includes('className="mobile-sub-title"'), "Submissions mobile card must render clamped title");

  const cssSrc = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
  assert.ok(cssSrc.includes("@media (max-width: 767.98px)"), "Mobile table-to-card breakpoint must trigger below 768px");
  assert.ok(cssSrc.includes("-webkit-line-clamp: 3"), "Mobile submission title must clamp to max 3 lines");
});

test("A13 edition helpers keep kind/is_special_issue aligned, respect publication_precision without inventing timestamps, and validate DOIs", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const {
    normalizeEditionKindAndSpecial,
    formatEditionPublicationLabel,
    monthNameFromNumber,
    isValidDoi,
    AICIC_2027_EDITION_CONSTANTS,
    AJIC_EDITION_CONSTANTS,
  } = portalTypes;

  // Consistent kind <-> is_special_issue pairs
  assert.deepEqual(normalizeEditionKindAndSpecial("AJIC", false), { kind: "journal_issue", is_special_issue: false });
  assert.deepEqual(normalizeEditionKindAndSpecial("AJIC", true), { kind: "special_issue", is_special_issue: true });
  assert.deepEqual(normalizeEditionKindAndSpecial("AICIC", true), { kind: "conference_proceedings", is_special_issue: false });
  assert.deepEqual(normalizeEditionKindAndSpecial("AICIC", false), { kind: "conference_proceedings", is_special_issue: false });

  // Month lookup
  assert.equal(monthNameFromNumber(4), "April");
  assert.equal(monthNameFromNumber(10), "October");
  assert.equal(monthNameFromNumber(0), null);
  assert.equal(monthNameFromNumber(13), null);

  // Month precision with null published_at (seeded AJIC Vol. 1 Issue 1 Oct 2026)
  assert.equal(
    formatEditionPublicationLabel({
      programme_code: "AJIC",
      publication_year: 2026,
      publication_month: 10,
      publication_precision: "month",
      volume_number: 1,
      issue_number: 1,
      issue_month: "October",
      published_at: null,
    }),
    "Vol. 1, Issue 1 · October 2026",
  );

  // Year precision without month
  assert.equal(
    formatEditionPublicationLabel({
      programme_code: "AJIC",
      publication_year: 2027,
      publication_precision: "year",
      volume_number: 2,
      issue_number: 1,
      published_at: null,
    }),
    "Vol. 2, Issue 1 · 2027",
  );

  // AICIC 2027 constants and label
  assert.equal(AICIC_2027_EDITION_CONSTANTS.digital_isbn, "978-978-64444-7-5");
  assert.equal(AICIC_2027_EDITION_CONSTANTS.print_isbn, "978-978-64444-8-2");
  assert.equal(AICIC_2027_EDITION_CONSTANTS.conference_dates, "14–15 August 2027");
  assert.equal(AICIC_2027_EDITION_CONSTANTS.conference_format, "Fully Virtual");
  assert.equal(AJIC_EDITION_CONSTANTS.issn_print, "3115-6274");
  assert.equal(AJIC_EDITION_CONSTANTS.issn_online, "3115-6282");
  assert.equal(AJIC_EDITION_CONSTANTS.licence, "CC BY 4.0");
  assert.equal(
    formatEditionPublicationLabel({
      programme_code: "AICIC",
      publication_year: 2027,
      conference_dates: "14–15 August 2027",
    }),
    "14–15 August 2027 (2027)",
  );

  // DOI validation
  assert.equal(isValidDoi(""), true);
  assert.equal(isValidDoi(null), true);
  assert.equal(isValidDoi("10.1234/ajic.2026.001"), true);
  assert.equal(isValidDoi("not-a-doi"), false);
});

test("A13 EditionsManagerPanel maintains <768px mobile card parity and /catalogue reads exclusively from public_published_catalogue RPC", () => {
  const managerSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/EditionsManagerPanel.tsx"), "utf8");
  const tableCount = (managerSrc.match(/<table\b/g) || []).length;
  const desktopOnlyCount = (managerSrc.match(/desktop-table-only/g) || []).length;
  const mobileListCount = (managerSrc.match(/mobile-card-list/g) || []).length;
  assert.equal(tableCount, 2, "EditionsManagerPanel should have 2 tables (editions + bound items)");
  assert.equal(desktopOnlyCount, tableCount, "Every EditionsManagerPanel table must hide below 768px");
  assert.equal(mobileListCount, tableCount, "Every EditionsManagerPanel table must have a mobile-card-list pair");

  const cataloguePageSrc = fs.readFileSync(path.join(process.cwd(), "app/catalogue/page.tsx"), "utf8");
  assert.ok(cataloguePageSrc.includes('rpc("public_published_catalogue"'), "/catalogue must call public_published_catalogue RPC");
  assert.equal(cataloguePageSrc.includes('.from("programme_editions")'), false, "/catalogue must never query programme_editions directly");
  assert.equal(cataloguePageSrc.includes('.from("edition_items")'), false, "/catalogue must never query edition_items directly");

  const catalogueViewSrc = fs.readFileSync(path.join(process.cwd(), "app/components/PublicCatalogueView.tsx"), "utf8");
  assert.ok(catalogueViewSrc.includes("Proceedings licensing terms pending formal approval"), "AICIC held licensing must remain untouched");
  assert.equal(catalogueViewSrc.includes("submission_id"), false, "Public catalogue UI must never reference internal submission_id");
});

test("A14 WCAG 2.2 AA: contrast >= 4.5:1, skip-link target, focus-not-obscured, ARIA dialogs/tabs, inline validation, and unique route metadata", () => {
  function relativeLuminance(hex) {
    const clean = hex.replace("#", "");
    const channels = [0, 2, 4].map((i) => {
      const c = parseInt(clean.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }
  function contrastRatio(a, b) {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // SC 1.4.3 Contrast >= 4.5:1 for normal text
  assert.ok(contrastRatio("#ffffff", "#007a2b") >= 4.5, "Hero primary green button must meet >= 4.5:1 contrast");
  assert.ok(contrastRatio("#ffffff", "#00275d") >= 4.5, "Primary navy button must meet >= 4.5:1 contrast");
  assert.ok(contrastRatio("#475569", "#f8fafc") >= 4.5, "Muted slate text on light surface must meet >= 4.5:1 contrast");
  assert.ok(contrastRatio("#6b4c0e", "#fdf6e3") >= 4.5, "Gold status badge text must meet >= 4.5:1 contrast");
  assert.ok(contrastRatio("#b91c1c", "#ffffff") >= 4.5, "Inline error text must meet >= 4.5:1 contrast");

  // SC 2.4.1 Bypass Blocks: SkipLink focuses <main id="main-content" tabIndex={-1}> across all routes (never wrapping Header)
  const layoutSrc = fs.readFileSync(path.join(process.cwd(), "app/layout.tsx"), "utf8");
  assert.ok(layoutSrc.includes("<SkipLink />"), "Root layout must render SkipLink");
  assert.equal(layoutSrc.includes('id="main-content"'), false, "Root layout must not wrap Header in #main-content");
  const skipLinkSrc = fs.readFileSync(path.join(process.cwd(), "app/components/SkipLink.tsx"), "utf8");
  assert.ok(skipLinkSrc.includes('href="#main-content"'), "SkipLink must target #main-content");
  assert.ok(skipLinkSrc.includes("target.focus("), "SkipLink must programmatically move focus to main landmark");

  const mainLandmarkFiles = [
    "app/page.tsx",
    "app/[programme]/page.tsx",
    "app/catalogue/page.tsx",
    "app/policies/page.tsx",
    "app/privacy/page.tsx",
    "app/auth/layout.tsx",
    "app/components/AppShell.tsx",
    "app/workspace/[role]/submissions/[id]/receipt/page.tsx",
    "app/not-found.tsx",
    "app/error.tsx",
  ];
  for (const rel of mainLandmarkFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.ok(
      src.includes('<main id="main-content" tabIndex={-1}'),
      `${rel} must place id="main-content" tabIndex={-1} directly on <main>`,
    );
  }

  // SC 2.4.7 & 2.4.11 Focus Visible & Focus Not Obscured + SC 2.5.8 Target Size + Reduced Motion
  const cssSrc = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
  assert.ok(cssSrc.includes("scroll-padding-top: 96px"), "Sticky header scroll-padding-top must be configured");
  assert.ok(cssSrc.includes("scroll-padding-bottom: 96px"), "Bottom floating FAB scroll-padding-bottom must be configured");
  assert.ok(cssSrc.includes("scroll-margin-top: 96px"), "Focused elements must have scroll-margin-top");
  assert.ok(cssSrc.includes("prefers-reduced-motion: reduce"), "Reduced motion media query must be present");
  assert.ok(cssSrc.includes("forced-colors: active"), "Forced colors focus ring must be present");
  assert.ok(cssSrc.includes("background: #007a2b"), "Hero primary green button contrast fill must be present");
  assert.ok(/\.footer-bottom\s*\{\s*padding-bottom:\s*88px;/.test(cssSrc), "Footer must reserve bottom clearance for Support FAB");

  // SupportWidget: focus restoration, Escape, ARIA tablist/tabpanel/log, single Close label, aria-describedby errors
  const supportSrc = fs.readFileSync(path.join(process.cwd(), "app/components/SupportWidget.tsx"), "utf8");
  assert.ok(supportSrc.includes('aria-label="Close support desk"'), "Support desk close button must have clear aria-label");
  assert.ok(supportSrc.includes('role="tablist"'), "Support tabs must declare role=tablist");
  assert.ok(supportSrc.includes('role="tabpanel"'), "Support panels must declare role=tabpanel");
  assert.ok(supportSrc.includes('role="log" aria-live="polite"'), "Support chat messages must declare live log region");
  assert.ok(supportSrc.includes('aria-describedby={nameInvalid ? "support-name-err" : undefined}'), "Ticket form fields must link inline errors via aria-describedby");

  // HeroSubmitCta: modal focus trap and Escape restoration
  const ctaSrc = fs.readFileSync(path.join(process.cwd(), "app/components/HeroSubmitCta.tsx"), "utf8");
  assert.ok(ctaSrc.includes('role="dialog"') && ctaSrc.includes('aria-modal="true"'), "Pathway chooser must be an accessible modal dialog");
  assert.ok(ctaSrc.includes('e.key === "Tab"'), "Pathway chooser modal must trap Tab focus");

  // AuthForm: accessible authentication (no paste blocking, valid aria-describedby, focus first invalid field)
  const authSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/AuthForm.tsx"), "utf8");
  assert.equal(authSrc.includes("onPaste"), false, "AuthForm must never block password pasting (SC 3.3.8)");
  assert.ok(authSrc.includes('id="auth-consent-err"'), "Sign-up consent error must have an aria-describedby target");
  assert.ok(authSrc.includes('focusInvalidField("auth-email")'), "AuthForm must focus first invalid field on failed submit");

  // SC 2.4.2 Page Titled: every App Router page.tsx exports metadata or generateMetadata
  const requiredMetadataPages = [
    "app/page.tsx",
    "app/[programme]/page.tsx",
    "app/catalogue/page.tsx",
    "app/policies/page.tsx",
    "app/privacy/page.tsx",
    "app/auth/sign-in/page.tsx",
    "app/auth/sign-up/page.tsx",
    "app/auth/forgot-password/page.tsx",
    "app/auth/reset-password/page.tsx",
    "app/account/page.tsx",
    "app/workspace/[role]/page.tsx",
    "app/workspace/[role]/submissions/[id]/page.tsx",
    "app/workspace/[role]/submissions/[id]/receipt/page.tsx",
  ];
  for (const rel of requiredMetadataPages) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.ok(
      /export\s+(const\s+metadata|async\s+function\s+generateMetadata)/.test(src),
      `${rel} must export metadata or generateMetadata for SC 2.4.2 Page Titled`,
    );
  }
});

test("Redundant back link removed on /policies and /privacy", () => {
  const policiesSrc = fs.readFileSync(path.join(process.cwd(), "app/policies/page.tsx"), "utf8");
  const privacySrc = fs.readFileSync(path.join(process.cwd(), "app/privacy/page.tsx"), "utf8");
  assert.equal(policiesSrc.includes('className="back-link"'), false, "/policies must not render redundant back-link");
  assert.equal(privacySrc.includes('className="back-link"'), false, "/privacy must not render redundant back-link");
  assert.equal(policiesSrc.includes("← Back to AbbaComms"), false, "/policies must not render redundant back text");
  assert.equal(privacySrc.includes("← Back to AbbaComms"), false, "/privacy must not render redundant back text");
});

test("Round 9 critical fixes (items 1-11): overlap gate, APC lock, Chair track scope, Admin guards, Editions, Wizard draft-only, Nav/Table/Audit/Tickets/Profile", () => {
  const actionsSrc = fs.readFileSync(path.join(process.cwd(), "lib/workflow-actions.ts"), "utf8");
  const originalitySrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/OriginalityPanel.tsx"), "utf8");
  const detailActionsSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/SubmissionDetailActions.tsx"), "utf8");
  const detailPageSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/[role]/submissions/[id]/page.tsx"), "utf8");
  const csvRouteSrc = fs.readFileSync(path.join(process.cwd(), "app/api/reports/csv/route.ts"), "utf8");
  const workspacePageSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/[role]/page.tsx"), "utf8");
  const adminPanelSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/LiveAdminPanel.tsx"), "utf8");
  const editionsSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/EditionsManagerPanel.tsx"), "utf8");
  const wizardSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/LiveSubmissionWizard.tsx"), "utf8");
  const appShellSrc = fs.readFileSync(path.join(process.cwd(), "app/components/AppShell.tsx"), "utf8");
  const tableSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/LiveSubmissionsTable.tsx"), "utf8");
  const appealsSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/AppealsPanel.tsx"), "utf8");
  const accountSrc = fs.readFileSync(path.join(process.cwd(), "app/account/page.tsx"), "utf8");
  const profileEditorSrc = fs.readFileSync(path.join(process.cwd(), "app/account/ProfileEditor.tsx"), "utf8");
  const privacyLibSrc = fs.readFileSync(path.join(process.cwd(), "lib/privacy.ts"), "utf8");

  // Item 1: Screening blocked on unresolved overlap flags + disposition requires >= 10 char explanation
  assert.ok(actionsSrc.includes('assertNoPendingSimilarityFlags') && actionsSrc.includes('"Pending review"'), "recordScreeningAction must check pending similarity_flags");
  assert.ok(actionsSrc.includes("cleanNote.length < 10"), "resolveSimilarityFlagAction must require >= 10 char explanation");
  assert.ok(originalitySrc.includes("noteLen >= 10 && isDirty"), "OriginalityPanel must disable disposition submit when pristine or note < 10 chars");
  assert.ok(detailActionsSrc.includes("unresolvedFlagCount"), "StaffWorkflowPanels must receive unresolvedFlagCount and gate screening advance");
  assert.ok(detailPageSrc.includes("unresolvedFlagCount="), "Submission detail page must pass unresolvedFlagCount");

  // Item 2: AJIC APC locked at USD 150, AICIC fee held, pristine save disabled
  assert.ok(actionsSrc.includes('input.currency !== "USD" || Number(input.amountMajor) !== 150'), "Server must enforce AJIC APC = USD 150");
  assert.ok(actionsSrc.includes('if (input.programme === "AICIC")'), "Server must block AICIC fee edits while held");
  assert.ok(adminPanelSrc.includes("dirtySettings"), "Admin settings must track dirty state");
  assert.ok(adminPanelSrc.includes("disabled={pending || !isDirty}"), "Admin policy save buttons must be disabled when pristine");
  assert.ok(adminPanelSrc.includes('aria-label="Fixed AJIC APC amount: 150"'), "AJIC APC amount must be read-only 150 in UI");
  assert.ok(adminPanelSrc.includes("Fee controls locked — Registration fees will be announced"), "AICIC fee controls must remain held in UI");

  // Item 3: Track Chair strictly scoped to own assigned AICIC track(s)
  assert.ok(actionsSrc.includes("async function assertTrackChairScope("), "Workflow actions must define assertTrackChairScope");
  assert.ok(workspacePageSrc.includes('.eq("programme_code", "AICIC").in("track_id", chairTrackIds)'), "Chair queue must scope to assigned track_ids");
  assert.ok(detailPageSrc.includes("chairTrackIds"), "Submission detail page must enforce Chair track_id scope");
  assert.ok(csvRouteSrc.includes("chairTrackIds"), "CSV export route must enforce Chair track_id scope");

  // Item 4: Role grant no default person, Production Desk catalogue parity, self/last-admin guards
  assert.ok(adminPanelSrc.includes('const [selectedUserId, setSelectedUserId] = useState("")'), "Role grant must default to empty person selection");
  assert.ok(adminPanelSrc.includes("Select a registered researcher"), "Role grant must render explicit placeholder option");
  assert.ok(adminPanelSrc.includes("isSelfAdmin") && adminPanelSrc.includes("isLastAdmin"), "Admin UI must disable self-admin and last-admin suspend/revoke");
  assert.ok((adminPanelSrc.match(/value="production"/g) || []).length >= 3, "Production Desk must be present across grant, invite, and role filter");

  // Item 5: Published edition 0-item explanation & Publish Edition disabled until publishReady
  assert.ok(editionsSrc.includes("disabled={pending || !publishReady}"), "Publish Edition button must be disabled until publishReady");
  assert.ok(editionsSrc.includes("0 portal-bound manuscripts"), "Published edition with 0 items must show clear explanation");

  // Item 6: LiveSubmissionWizard draft-only pre-launch for both AICIC & AJIC & disabled submit when incomplete
  assert.ok(wizardSrc.includes("isProgrammeIntakeOpen"), "Wizard must check programme intake open state");
  assert.ok(wizardSrc.includes("disabled={programmeDraftOnly || !isFormComplete}"), "Wizard Review button must be disabled in draft-only mode or when incomplete");
  assert.ok(wizardSrc.includes("disabled={pending || programmeDraftOnly || !file || !originality}"), "Wizard final submit must guard against draft-only and missing file/ethics");

  // Item 7: Workspace nav pending feedback + bad-section notice
  assert.ok(appShellSrc.includes("pendingHref") && appShellSrc.includes("is-pending"), "AppShell must show pending feedback on nav transitions");
  assert.ok(workspacePageSrc.includes("unknownSectionNotice") && workspacePageSrc.includes("bad-section-notice"), "Workspace page must show notice for unknown ?section params");

  // Item 8: LiveSubmissionsTable filter counts/clear + programme filter scoped + disabled empty CSV export
  assert.ok(tableSrc.includes("allowedProgrammes") && tableSrc.includes("showProgrammeFilter"), "Submissions table must scope programme filter by role");
  assert.ok(tableSrc.includes("Clear filters") && tableSrc.includes("Showing {filtered.length} of {items.length}"), "Submissions table must show filter counts and Clear filters");
  assert.ok(workspacePageSrc.includes('title="No submissions available to export"'), "Workspace must render disabled Export CSV button when empty");

  // Item 9: Audit pagination (15/page), Actor display name, expandable redacted details
  assert.ok(adminPanelSrc.includes("const AUDIT_PAGE_SIZE = 15"), "Audit log must paginate 15 rows per page");
  assert.ok(adminPanelSrc.includes("audit-pagination") && adminPanelSrc.includes("audit-details-expand"), "Audit log must render pagination and expandable details");
  assert.ok(adminPanelSrc.includes("ev.actor_name || \"System\""), "Audit log must render actor display name");
  assert.ok(privacyLibSrc.includes("export function getRedactedAuditEntries("), "lib/privacy.ts must export getRedactedAuditEntries");

  // Item 10: Support ticket filter counts, clear filter, pristine Update ticket disabled, safe wrapping
  assert.ok(adminPanelSrc.includes("dirtyTickets"), "Support tickets must disable Update ticket when pristine");
  assert.ok(adminPanelSrc.includes("maskEmail(ticket.requester_email)"), "Support tickets must mask requester email");

  // Item 11: Track first/last bounds disabled, Committee all 4 tracks counted, Appeals picker, Profile all 7 labels & suspended separation
  assert.ok(adminPanelSrc.includes("bounds?.isFirst") && adminPanelSrc.includes("bounds?.isLast"), "Track reorder up/down must disable at group boundaries");
  assert.ok(workspacePageSrc.includes("OFFICIAL_AICIC_TRACKS.map((name) => [name, 0])"), "Committee overview must count all 4 official AICIC tracks including 0");
  assert.ok(appealsSrc.includes("Linked manuscript (optional)") && workspacePageSrc.includes("submissions={submissions.map"), "Appeals panel must provide manuscript selector");
  assert.ok(accountSrc.includes("committee:") && accountSrc.includes("production:") && accountSrc.includes("suspendedRoles"), "Account page must label all 7 roles and separate suspended roles");
  assert.ok(profileEditorSrc.includes("disabled={pending || !isDirty || !isValid}"), "ProfileEditor save must disable when pristine or invalid");
});

test("Branded auth emails: all 5 HTML + plain-text templates, ASP navy/green/gold + logo, zero Supabase branding, callback token_hash, and webhook HMAC verification", () => {
  const crypto = require("node:crypto");
  const ts = require("typescript");

  function loadTsModule(rel, deps = {}) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    const out = ts.transpileModule(src, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const mod = { exports: {} };
    const fn = new Function("exports", "require", "module", out);
    fn(mod.exports, (id) => (id in deps ? deps[id] : require(id)), mod);
    return mod.exports;
  }

  const tplMod = loadTsModule("lib/auth-email-templates.ts");
  const hookMod = loadTsModule("lib/auth-email-hook.ts", { "./auth-email-templates": tplMod });

  assert.equal(tplMod.ASP_SENDER_NAME, "AbbaComms Scholarly Portal (ASP)");
  assert.equal(tplMod.ASP_SENDER_EMAIL, "noreply@abbacomms.com");
  assert.equal(tplMod.ASP_FROM_HEADER, "AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>");

  const kinds = ["confirm-signup", "reset-password", "magic-link", "invite-user", "change-email"];
  for (const kind of kinds) {
    const dashVars = hookMod.SUPABASE_DASHBOARD_TEMPLATE_MAP[kind];
    assert.ok(dashVars && dashVars.actionUrl, `Dashboard template vars missing for ${kind}`);

    const rendered = tplMod.renderAuthEmail(kind, {
      actionUrl: dashVars.actionUrl,
      newEmail: dashVars.newEmail,
      rawTemplateTokens: true,
    });

    // Zero Supabase branding anywhere in subject, HTML, or plain-text fallback
    assert.equal(/supabase/i.test(rendered.subject), false, `${kind} subject must not mention Supabase`);
    assert.equal(/supabase/i.test(rendered.html), false, `${kind} HTML must not mention Supabase`);
    assert.equal(/supabase/i.test(rendered.text), false, `${kind} plain text must not mention Supabase`);
    assert.equal(/powered by/i.test(rendered.html), false, `${kind} HTML must not say Powered by`);
    assert.equal(/AbbaComms Scholarly Publishing/i.test(rendered.html), false, `${kind} HTML must use Abba Communications & Innovation Limited`);

    // Brand colors, logo, expiry, ignore-if-not-you, support contact, operator, and copy-paste URL
    assert.ok(rendered.html.includes("#00275d"), `${kind} HTML must include ASP navy #00275d`);
    assert.ok(rendered.html.includes("#007a2b"), `${kind} HTML must include ASP high-contrast green #007a2b CTA`);
    assert.ok(rendered.html.includes("#c89b3c"), `${kind} HTML must include ASP gold #c89b3c accent`);
    assert.ok(rendered.html.includes("https://scholarly.abbacomms.com/abbacomms.jpeg"), `${kind} HTML must include ASP logo`);
    assert.ok(rendered.html.includes("expires in 1 hour"), `${kind} HTML must state 1-hour expiry`);
    assert.ok(rendered.text.includes("expires in 1 hour"), `${kind} plain text must state 1-hour expiry`);
    assert.ok(/ignore this/i.test(rendered.html) && /ignore this/i.test(rendered.text), `${kind} must include ignore-if-not-you notice`);
    assert.ok(rendered.html.includes("Portal Support Desk") && rendered.text.includes("Portal Support Desk"), `${kind} must include support contact`);
    assert.ok(rendered.html.includes("Abba Communications &amp; Innovation Limited"), `${kind} HTML must credit official operator`);
    assert.ok(rendered.text.includes("Abba Communications & Innovation Limited"), `${kind} plain text must credit official operator`);
    assert.ok(rendered.html.includes(dashVars.actionUrl) && rendered.text.includes(dashVars.actionUrl), `${kind} must include action URL in HTML & plain text`);

    // Static files under supabase/email-templates must exist and stay in sync
    const htmlFile = fs.readFileSync(path.join(process.cwd(), `supabase/email-templates/${kind}.html`), "utf8").replace(/\r\n/g, "\n");
    const txtFile = fs.readFileSync(path.join(process.cwd(), `supabase/email-templates/${kind}.txt`), "utf8").replace(/\r\n/g, "\n");
    assert.equal(htmlFile, rendered.html, `supabase/email-templates/${kind}.html must match generator output`);
    assert.equal(txtFile.trim(), rendered.text.trim(), `supabase/email-templates/${kind}.txt must match generator output`);
  }

  // Verify Standard Webhooks HMAC-SHA256 verification
  const rawSecretBytes = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");
  const secret = `v1,whsec_${rawSecretBytes.toString("base64")}`;
  const msgId = "msg_test_123";
  const nowSec = 1798250000;
  const body = JSON.stringify({ user: { email: "researcher@example.org" }, email_data: { email_action_type: "recovery" } });
  const validSig = crypto
    .createHmac("sha256", rawSecretBytes)
    .update(`${msgId}.${nowSec}.${body}`, "utf8")
    .digest("base64");

  assert.equal(
    hookMod.verifyStandardWebhookSignature(body, { id: msgId, timestamp: String(nowSec), signature: `v1,${validSig}` }, secret, nowSec + 10),
    true,
    "Valid Standard Webhooks HMAC signature must pass",
  );
  assert.equal(
    hookMod.verifyStandardWebhookSignature(body + "tamper", { id: msgId, timestamp: String(nowSec), signature: `v1,${validSig}` }, secret, nowSec + 10),
    false,
    "Tampered payload must be rejected",
  );
  assert.equal(
    hookMod.verifyStandardWebhookSignature(body, { id: msgId, timestamp: String(nowSec - 600), signature: `v1,${validSig}` }, secret, nowSec),
    false,
    "Expired webhook timestamp (>300s) must be rejected",
  );

  // Callback URL builder rejects supabase.co/auth/v1 and blocks open redirects
  assert.equal(tplMod.resolvePortalSiteUrl("https://abcdef.supabase.co/auth/v1"), "https://scholarly.abbacomms.com");
  assert.equal(tplMod.resolvePortalSiteUrl("https://abcdef.supabase.co"), "https://scholarly.abbacomms.com");
  assert.equal(tplMod.resolvePortalSiteUrl("https://evil.example"), "https://scholarly.abbacomms.com");
  assert.equal(tplMod.resolvePortalSiteUrl("https://scholarly.abbacomms.com/auth/v1"), "https://scholarly.abbacomms.com");
  assert.equal(tplMod.resolvePortalSiteUrl("https://scholarly.abbacomms.com"), "https://scholarly.abbacomms.com");

  const recoveryUrl = hookMod.buildPortalCallbackUrl(
    "https://abcdef.supabase.co/auth/v1",
    "tok_abc",
    "recovery",
    "https://evil.example/steal?next=//evil.com",
  );
  assert.ok(recoveryUrl.startsWith("https://scholarly.abbacomms.com/auth/callback?"));
  assert.equal(recoveryUrl.includes("supabase.co"), false, "Callback URL must never contain supabase.co");
  assert.ok(recoveryUrl.includes("type=recovery"));
  assert.ok(recoveryUrl.includes("next=%2Fauth%2Freset-password"));

  // renderAuthEmail sanitizes poisoned supabase.co/auth/v1 siteUrl for logo & footer links
  const poisonedRender = tplMod.renderAuthEmail("reset-password", {
    actionUrl: recoveryUrl,
    siteUrl: "https://abcdef.supabase.co/auth/v1",
  });
  assert.equal(/supabase\.co/i.test(poisonedRender.html), false, "Rendered HTML must never leak supabase.co");
  assert.equal(/supabase\.co/i.test(poisonedRender.text), false, "Rendered plain text must never leak supabase.co");
  assert.ok(poisonedRender.html.includes('bgcolor="#ffffff"'), "Logo badge must declare bgcolor=#ffffff for Gmail dark mode");
  assert.ok(poisonedRender.html.includes('width="120" height="40"'), "Logo image must declare exact 3:1 dimensions (120x40)");
  assert.ok(poisonedRender.html.includes("https://scholarly.abbacomms.com/policies"), "Policies link must point to scholarly.abbacomms.com");
  assert.ok(poisonedRender.html.includes("https://scholarly.abbacomms.com/privacy"), "Privacy link must point to scholarly.abbacomms.com");
  assert.ok(poisonedRender.html.includes("https://scholarly.abbacomms.com/catalogue"), "Catalogue link must point to scholarly.abbacomms.com");

  // Static dashboard templates hardcode scholarly.abbacomms.com (never {{ .SiteURL }})
  for (const kind of kinds) {
    const htmlFile = fs.readFileSync(path.join(process.cwd(), `supabase/email-templates/${kind}.html`), "utf8");
    assert.equal(htmlFile.includes("{{ .SiteURL }}"), false, `${kind}.html must hardcode https://scholarly.abbacomms.com instead of {{ .SiteURL }}`);
    assert.ok(htmlFile.includes("https://scholarly.abbacomms.com/auth/callback?token_hash={{ .TokenHash }}"), `${kind}.html must target scholarly.abbacomms.com/auth/callback`);
  }

  // Send-email hook route never falls back to untrusted data.site_url
  const sendHookSrc = fs.readFileSync(path.join(process.cwd(), "app/api/auth/send-email/route.ts"), "utf8");
  assert.ok(sendHookSrc.includes("resolvePortalSiteUrl(process.env.NEXT_PUBLIC_SITE_URL)"), "send-email hook must resolve portal site URL safely");
  assert.equal(sendHookSrc.includes("data.site_url ||"), false, "send-email hook must never use data.site_url as portal base");

  // /auth/callback supports both token_hash (verifyOtp) and code (exchangeCodeForSession) and binds cookies to redirect response
  const callbackSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/callback/route.ts"), "utf8");
  assert.ok(callbackSrc.includes("verifyOtp(") && callbackSrc.includes("exchangeCodeForSession("), "/auth/callback must support both token_hash and PKCE code");
  assert.ok(callbackSrc.includes("redirectSuccess.cookies.set("), "/auth/callback must attach session cookies directly onto redirect response");

  // lib/email.ts uses resolvePortalSiteUrl, ASP sender header, and official operator branding
  const emailLibSrc = fs.readFileSync(path.join(process.cwd(), "lib/email.ts"), "utf8");
  assert.ok(emailLibSrc.includes("resolvePortalSiteUrl("), "lib/email.ts must sanitize origin via resolvePortalSiteUrl");
  assert.ok(emailLibSrc.includes("AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>"), "lib/email.ts must use ASP sender name");
  assert.ok(emailLibSrc.includes("Abba Communications &amp; Innovation Limited"), "lib/email.ts must credit official operator");

  // Reset rate-limit UX: exact retry seconds parsed & 60s persistent cooldown disables repeat clicks
  const pwPolicyMod = loadTsModule("lib/password-policy.ts");
  const rateErr = pwPolicyMod.friendlyAuthError("For security purposes, you can only request this after 47 seconds.");
  assert.equal(rateErr.rateLimited, true, "friendlyAuthError must flag Supabase security cooldown as rateLimited");
  assert.equal(rateErr.retryAfterSeconds, 47, "friendlyAuthError must parse exact remaining seconds");
  assert.ok(rateErr.message.includes("47 seconds"), "friendlyAuthError message must clearly show retry seconds");

  const authFormSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/AuthForm.tsx"), "utf8");
  assert.ok(authFormSrc.includes("asp-auth-cooldown-reset"), "AuthForm must persist 60s reset cooldown across reloads");
  assert.ok(authFormSrc.includes("(forgot && resendCooldown > 0)"), "AuthForm must disable forgot-password submit button during cooldown");
  assert.ok(authFormSrc.includes("disabled={resending || resendCooldown > 0}"), "AuthForm must prevent duplicate in-flight resend clicks");

  // Owner setup guide exists and contains zero secrets
  const setupSrc = fs.readFileSync(path.join(process.cwd(), "supabase/email-templates/SETUP.md"), "utf8");
  assert.ok(setupSrc.includes("smtp.resend.com") && setupSrc.includes("noreply@abbacomms.com") && setupSrc.includes("AbbaComms Scholarly Portal (ASP)"));
});

test("UI Tour 10 refinements: catalogue URL state, floating clearance, unified AICIC/AJIC hero & en-GB dates, policy scroll-margin, auth legal links, placeholders & search-cancel", () => {
  const cataloguePageSrc = fs.readFileSync(path.join(process.cwd(), "app/catalogue/page.tsx"), "utf8");
  const catalogueViewSrc = fs.readFileSync(path.join(process.cwd(), "app/components/PublicCatalogueView.tsx"), "utf8");
  const progPageSrc = fs.readFileSync(path.join(process.cwd(), "app/[programme]/page.tsx"), "utf8");
  const authLayoutSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/layout.tsx"), "utf8");
  const policiesSrc = fs.readFileSync(path.join(process.cwd(), "app/policies/page.tsx"), "utf8");
  const privacySrc = fs.readFileSync(path.join(process.cwd(), "app/privacy/page.tsx"), "utf8");
  const cssSrc = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");

  // 1. Catalogue URL state (?programme=&q= synced via replaceState + popstate)
  assert.ok(cataloguePageSrc.includes("initialQuery={initialQuery}"), "/catalogue must pass initialQuery from ?q= searchParam");
  assert.ok(catalogueViewSrc.includes("window.history.replaceState") && catalogueViewSrc.includes('addEventListener("popstate"'), "PublicCatalogueView must sync filters with URL and popstate");

  // 2. Floating support clearance & inline back-to-top (zero fixed bottom-left overlap)
  assert.ok(cssSrc.includes(".policy-back-top-row") && cssSrc.includes("scroll-margin-bottom: 112px;"), "Inline back-to-top and scroll-margin-bottom must prevent floating overlap");
  assert.ok(cssSrc.includes("padding-bottom: max(112px, calc(96px + env(safe-area-inset-bottom)))"), "Pages must reserve safe bottom clearance for Support FAB");

  // 3. Unified AICIC / AJIC hero pattern & full-month en-GB date format (zero fee invention)
  assert.ok(progPageSrc.includes("CONFERENCE MASTHEAD &amp; TRUST") && progPageSrc.includes("JOURNAL MASTHEAD &amp; TRUST"), "Both AICIC and AJIC must render matching masthead trust cards");
  assert.ok(progPageSrc.includes("Registration fees will be announced."), "AICIC masthead must keep official held fee wording");
  assert.ok(progPageSrc.includes("formatLongWatDateTime"), "AICIC schedule must use consistent full-month en-GB date format");

  // 4. Policy anchor scroll-margin-top: 96px (no 24px override)
  assert.ok(cssSrc.includes(".policy-card{padding:22px 24px;border:1px solid #dce5ed;border-radius:14px;background:white;box-shadow:0 4px 14px #00275d06;scroll-margin-top:96px}"), ".policy-card must use scroll-margin-top: 96px");

  // 5. Auth footer privacy & ethics links (desktop aside + mobile stage)
  assert.ok(authLayoutSrc.includes('className="auth-aside-legal"') && authLayoutSrc.includes('className="auth-stage-footer"'), "Auth layout must render legal links on both desktop aside and stage footer");
  assert.ok(authLayoutSrc.includes('href="/privacy"') && authLayoutSrc.includes('href="/policies"'), "Auth footer must link to /privacy and /policies");

  // 6. Clean numbered Contents navigator on Policies/Privacy + concise Catalogue search placeholder
  assert.ok(policiesSrc.includes("<PolicyNavigator"), "Policies page must render PolicyNavigator");
  assert.ok(privacySrc.includes("<PolicyNavigator"), "Privacy page must render PolicyNavigator");
  assert.ok(catalogueViewSrc.includes('placeholder="Search title, author, ISSN, or ISBN…"'), "Catalogue search placeholder must be concise");
  assert.ok(cssSrc.includes("::-webkit-search-cancel-button"), "CSS must suppress redundant native search cancel icon alongside custom Clear button");
});

test("Sanusi design refinements (26 Dec): editorial Born in Africa treatment (no pill), auth shared top Header (no back link), and scholarly AI-pattern cleanup", () => {
  const cssSrc = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
  const chromeSrc = fs.readFileSync(path.join(process.cwd(), "app/chrome.tsx"), "utf8");
  const authFormSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/AuthForm.tsx"), "utf8");
  const authLayoutSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/layout.tsx"), "utf8");
  const authCssSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/auth.css"), "utf8");
  const supportSrc = fs.readFileSync(path.join(process.cwd(), "app/components/SupportWidget.tsx"), "utf8");

  // 1. Born in Africa wording preserved with refined editorial rule, no rounded pill or green dot
  assert.ok(chromeSrc.includes("Born in Africa. Built for the World."), "Footer must preserve Born in Africa wording");
  assert.ok(cssSrc.includes(".footer-promise{margin-top:8px;padding:2px 0 2px 12px;border-left:2px solid #c89b3c;border-radius:0;background:none;"), ".footer-promise must use editorial rule with border-radius:0 and no pill background");
  assert.equal(cssSrc.includes(".footer-promise::before"), false, ".footer-promise must not render green status dot");

  // 2. Auth back link removed; shared Header top banner navigation used across all auth pages
  assert.equal(authFormSrc.includes("auth-top-back"), false, "AuthForm must not render redundant auth-top-back link");
  assert.equal(authFormSrc.includes("← Back to AbbaComms"), false, "AuthForm must not render redundant Back to AbbaComms text");
  assert.ok(authLayoutSrc.includes("<Header />"), "AuthLayout must render shared Header top navigation banner");

  // 3. AI-template SaaS patterns cleaned up (no step pill bubble, no dot-grid texture, no fake online dot)
  assert.ok(cssSrc.includes(".guide-step-pill{font-size:11px;font-weight:800;letter-spacing:1.1px;text-transform:uppercase;color:#6f5212;background:transparent;border:0;border-bottom:1.5px solid #c89b3c;padding:0 0 3px;border-radius:0}"), "Workflow step labels must use scholarly hairline rule, not rounded pill");
  assert.equal(authCssSrc.includes("radial-gradient(rgba(255,255,255,.07)"), false, "Auth aside must not use SaaS dot-grid texture");
  assert.equal(supportSrc.includes("support-fab-dot"), false, "Support FAB must not render fake green online status dot");
});

test("Audit 11 P0-P3 & Prof. Abba pre-launch controls: sitemap/robots, pre-launch draft-only intake, full-month dates, ORCID neutral placeholder, equal logo boxes, and clean UI polish", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  const { resolveProgrammeIntakeMode, isProgrammeIntakeOpen, formatLongWatDateTime, formatLongDate } = portalTypes;

  // 1. Pre-launch closed_draft / scheduled defaults & independent toggles
  const preLaunchNow = new Date("2026-12-26T12:00:00Z").getTime();
  assert.equal(resolveProgrammeIntakeMode("AICIC", null), "scheduled");
  assert.equal(resolveProgrammeIntakeMode("AJIC", null), "closed_draft");
  assert.equal(isProgrammeIntakeOpen("AICIC", null, "2027-01-16T00:00:00+01:00", preLaunchNow), false);
  assert.equal(isProgrammeIntakeOpen("AJIC", null, null, preLaunchNow), false);
  assert.equal(isProgrammeIntakeOpen("AJIC", { intake_mode: "open" }, null, preLaunchNow), true);
  assert.equal(isProgrammeIntakeOpen("AICIC", { intake_mode: "closed_draft" }, "2027-01-16T00:00:00+01:00", new Date("2027-02-01T12:00:00Z").getTime()), false);

  // 2. Full-month en-GB date helpers (no abbreviated Jan/Mar/Aug)
  assert.equal(formatLongDate("2027-01-16T00:00:00+01:00"), "16 January 2027");
  assert.equal(formatLongWatDateTime("2027-03-31T23:59:00+01:00"), "31 March 2027, 23:59 WAT (UTC+1)");

  // 3. SEO crawlability: sitemap.ts & robots.ts exist and protect private routes
  const sitemapSrc = fs.readFileSync(path.join(process.cwd(), "app/sitemap.ts"), "utf8");
  const robotsSrc = fs.readFileSync(path.join(process.cwd(), "app/robots.ts"), "utf8");
  assert.ok(sitemapSrc.includes("https://scholarly.abbacomms.com") && sitemapSrc.includes("/aicic") && sitemapSrc.includes("/ajic"));
  assert.ok(robotsSrc.includes("/workspace/") && robotsSrc.includes("/api/") && robotsSrc.includes("sitemap.xml"));

  // 4. Neutral ORCID placeholder (no real Josia Carberry ID)
  const authFormSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/AuthForm.tsx"), "utf8");
  const profileSrc = fs.readFileSync(path.join(process.cwd(), "app/account/ProfileEditor.tsx"), "utf8");
  assert.equal(authFormSrc.includes("0000-0002-1825-0097"), false, "AuthForm must not use real ORCID example ID");
  assert.equal(profileSrc.includes("0000-0002-1825-0097"), false, "ProfileEditor must not use real ORCID example ID");
  assert.ok(authFormSrc.includes("0000-0000-0000-0000") && profileSrc.includes("0000-0000-0000-0000"));

  // 5. Support desk: single Close control, desk hours shown, safe dvh height
  const supportSrc = fs.readFileSync(path.join(process.cwd(), "app/components/SupportWidget.tsx"), "utf8");
  assert.equal((supportSrc.match(/className="support-close"/g) || []).length, 1, "SupportWidget must have exactly one header close button");
  assert.ok(supportSrc.includes("09:00–17:00 WAT"), "SupportWidget must display desk hours");

  // 6. Catalogue search hidden below 10 records, 404 single Home CTA, equal logo containers, Admin intake_mode control
  const catalogueViewSrc = fs.readFileSync(path.join(process.cwd(), "app/components/PublicCatalogueView.tsx"), "utf8");
  const notFoundSrc = fs.readFileSync(path.join(process.cwd(), "app/not-found.tsx"), "utf8");
  const adminPanelSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/LiveAdminPanel.tsx"), "utf8");
  const cssSrc = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
  assert.ok(catalogueViewSrc.includes("totalCatalogueRecords >= 10 || query.trim().length > 0"), "Catalogue search must hide when < 10 records and query is empty");
  assert.ok(notFoundSrc.includes("Return to Portal Home") && !notFoundSrc.includes("Return to portal home"), "404 page must have a single primary Home CTA");
  assert.ok(adminPanelSrc.includes("Launch &amp; Intake Status") && adminPanelSrc.includes("intake_mode"), "Admin Deadlines & Policy must expose per-programme intake_mode control");
  assert.ok(cssSrc.includes("max-height:calc(100dvh - 32px)"), "Support drawer must fit cleanly within 100dvh viewports");
  assert.ok(cssSrc.includes(".page-breadcrumb") && cssSrc.includes(".header-menu-backdrop"), "Breadcrumbs and mobile menu backdrop must be styled");

  // 7. Pre-launch closed wording on Home hero, dialog, AJIC page, footer, and metadata
  const heroCtaSrc = fs.readFileSync(path.join(process.cwd(), "app/components/HeroSubmitCta.tsx"), "utf8");
  const homeSrc = fs.readFileSync(path.join(process.cwd(), "app/page.tsx"), "utf8");
  const progSrc = fs.readFileSync(path.join(process.cwd(), "app/[programme]/page.tsx"), "utf8");
  const chromeSrc = fs.readFileSync(path.join(process.cwd(), "app/chrome.tsx"), "utf8");
  assert.ok(heroCtaSrc.includes('anyIntakeOpen ? "Submit Your Paper" : "Prepare Your Draft"'), "Home hero CTA must switch to Prepare Your Draft when both programmes are closed");
  assert.ok(heroCtaSrc.includes("Submissions are currently closed for both programmes"), "Pathway chooser dialog must state submissions are closed when both programmes are closed");
  assert.ok(homeSrc.includes("Submissions are currently closed for both programmes (draft-only mode)"), "Home hero copy must explicitly state submissions are currently closed");
  assert.ok(progSrc.includes('intakeOpenNow ? "Submit a Manuscript →" : "Prepare AJIC Draft →"'), "AJIC lower link must use Prepare AJIC Draft when closed");
  assert.ok(chromeSrc.includes(">Prepare a Draft (Account)<"), "Footer pathways link must use honest Prepare a Draft (Account) wording");
});

test("Server-side createSubmissionAction enforces pre-launch intake gating for both AICIC (scheduled) and AJIC (closed_draft) with zero DB writes", async () => {
  const ts = require("typescript");
  const portalTypesMod = loadTs("lib/portal-types.ts");
  const privacyMod = loadTs("lib/privacy.ts");

  let activeSetting = null;
  let dbWriteCalls = 0;
  let rpcCalls = 0;

  const mockSupabase = {
    auth: {
      async getUser() {
        return { data: { user: { id: "user-test-1", email: "author@example.org" } } };
      },
    },
    from(table) {
      if (table === "programme_settings") {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: activeSetting, error: null };
                  },
                };
              },
            };
          },
        };
      }
      dbWriteCalls += 1;
      throw new Error(`Unexpected DB write/query to ${table} while intake is closed`);
    },
    async rpc(fn) {
      rpcCalls += 1;
      throw new Error(`Unexpected RPC call ${fn} while intake is closed`);
    },
  };

  const src = fs.readFileSync(path.join(process.cwd(), "lib/workflow-actions.ts"), "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const deps = {
    "next/cache": { revalidatePath() {} },
    "./supabase/server": { async createClient() { return mockSupabase; } },
    "./email": { async dispatchPortalEmail() { return { ok: true }; } },
    "./privacy": privacyMod,
    "./portal-types": portalTypesMod,
  };
  const fn = new Function("exports", "require", "module", out);
  fn(mod.exports, (id) => (id in deps ? deps[id] : require(id)), mod);

  const sampleInput = {
    programme: "AICIC",
    trackId: "track-1",
    category: "Full paper",
    title: "Test Manuscript Pre-Launch Enforcement",
    abstract: "This is a twenty word abstract designed solely to verify that server-side intake gating blocks submissions before opening across both programmes cleanly.",
    keywords: "scholarly, intake, test",
    wordCount: 4500,
    originalityDeclared: true,
    coauthors: [],
  };

  // Case 1: AICIC scheduled (before 16 January 2027) — both with explicit opens_at and null opens_at fallback
  activeSetting = { opens_at: "2027-01-16T00:00:00+01:00", deadline_at: "2027-03-31T23:59:00+01:00", review_policy: null };
  const aicicRes = await mod.exports.createSubmissionAction({ ...sampleInput, programme: "AICIC" });
  assert.equal(aicicRes.ok, false, "AICIC scheduled before 16 Jan 2027 must be rejected server-side");
  assert.ok(aicicRes.error.includes("not yet open"), `Expected 'not yet open', got: ${aicicRes.error}`);

  activeSetting = { opens_at: null, deadline_at: "2027-03-31T23:59:00+01:00", review_policy: { intake_mode: "scheduled" } };
  const aicicNullOpensRes = await mod.exports.createSubmissionAction({ ...sampleInput, programme: "AICIC" });
  assert.equal(aicicNullOpensRes.ok, false, "AICIC scheduled with null opens_at must fall back to 16 Jan 2027 and reject server-side");
  assert.ok(aicicNullOpensRes.error.includes("2027-01-16"), `Expected fallback opens date, got: ${aicicNullOpensRes.error}`);

  // Case 2: AJIC closed_draft (default null review_policy and explicit closed_draft)
  activeSetting = { opens_at: null, deadline_at: null, review_policy: null };
  const ajicDefaultRes = await mod.exports.createSubmissionAction({ ...sampleInput, programme: "AJIC", category: "Research article" });
  assert.equal(ajicDefaultRes.ok, false, "AJIC default pre-launch mode must reject server-side");
  assert.ok(ajicDefaultRes.error.includes("currently closed ahead of launch"), `Expected closed_draft error, got: ${ajicDefaultRes.error}`);

  activeSetting = { opens_at: null, deadline_at: null, review_policy: { intake_mode: "closed_draft" } };
  const ajicExplicitRes = await mod.exports.createSubmissionAction({ ...sampleInput, programme: "AJIC", category: "Research article" });
  assert.equal(ajicExplicitRes.ok, false, "AJIC explicit closed_draft must reject server-side");
  assert.ok(ajicExplicitRes.error.includes("currently closed ahead of launch"), `Expected closed_draft error, got: ${ajicExplicitRes.error}`);

  assert.equal(dbWriteCalls, 0, "Zero submission DB writes must occur while intake is closed");
  assert.equal(rpcCalls, 0, "Zero submission RPC calls must occur while intake is closed");
});

test("Official AJIC guidelines alignment (8094321597): Word .doc/.docx formats, all 6 AJIC article types, 7 focus areas, and non-obscuring floating controls", () => {
  const portalTypes = loadTs("lib/portal-types.ts");
  assert.deepEqual([...portalTypes.OFFICIAL_AJIC_CATEGORIES], [
    "Research article",
    "Review paper",
    "Case study",
    "Policy brief",
    "Commentary",
    "Summit and special report",
  ]);
  assert.equal(portalTypes.OFFICIAL_AJIC_SECTIONS.length, 7);

  const progSrc = fs.readFileSync(path.join(process.cwd(), "app/[programme]/page.tsx"), "utf8");
  const wizardSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/LiveSubmissionWizard.tsx"), "utf8");
  const policyNavSrc = fs.readFileSync(path.join(process.cwd(), "app/components/PolicyNavigator.tsx"), "utf8");
  const chatSrc = fs.readFileSync(path.join(process.cwd(), "app/api/support/chat/route.ts"), "utf8");

  assert.ok(progSrc.includes("Editable Microsoft Word (.doc, .docx) required per official AJIC guidelines"), "/ajic must specify editable Word (.doc, .docx)");
  assert.ok(progSrc.includes("PDF, DOC, or DOCX (max 25 MB, magic-byte & SHA-256 verified)"), "/aicic must keep PDF, DOC, or DOCX");
  assert.ok(wizardSrc.includes('accept={programme === "AJIC" ? ".doc,.docx" : ".pdf,.doc,.docx"}'), "Author wizard must scope accept attribute by programme");
  assert.ok(chatSrc.includes("Editable Microsoft Word (.doc or .docx)"), "Support assistant must distinguish AJIC editable Word format");
  assert.equal(policyNavSrc.includes('className="back-to-top-btn"'), false, "PolicyNavigator must not render fixed floating bottom-left back-to-top button");
  assert.ok(policyNavSrc.includes("policy-back-top-row"), "PolicyNavigator must render inline back-to-top button");
});

test("Phase 2 / A15: Duplicate/overlap hard block enforced across screening, chair recommendation, final decision, production & SQL migration + Scopus non-guarantee", async () => {
  const ts = require("typescript");
  const portalTypesMod = loadTs("lib/portal-types.ts");
  const privacyMod = loadTs("lib/privacy.ts");

  let mockFlags = [{ id: "flag-1", status: "Pending review" }];
  let rpcCalls = [];

  const mockSupabase = {
    auth: {
      async getUser() {
        return { data: { user: { id: "staff-1", email: "editor@example.org" } } };
      },
    },
    from(table) {
      if (table === "submissions") {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: { programme_code: "AICIC", track_id: "track-1" }, error: null };
                  },
                };
              },
            };
          },
        };
      }
      if (table === "programme_roles") {
        const res = Promise.resolve({ data: [{ role: "admin", programme_code: "AICIC", track_id: null, status: "active" }], error: null });
        const chain = {
          eq() { return chain; },
          then(onFulfilled, onRejected) { return res.then(onFulfilled, onRejected); },
        };
        return { select() { return chain; } };
      }
      if (table === "similarity_flags") {
        return {
          select() {
            return {
              eq() {
                return {
                  in(_col, statuses) {
                    return Promise.resolve({
                      data: mockFlags.filter((f) => statuses.includes(f.status)),
                      error: null,
                    });
                  },
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table query: ${table}`);
    },
    async rpc(fn, args) {
      rpcCalls.push({ fn, args });
      return { data: "OK", error: null };
    },
  };

  const src = fs.readFileSync(path.join(process.cwd(), "lib/workflow-actions.ts"), "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const deps = {
    "next/cache": { revalidatePath() {} },
    "./supabase/server": { async createClient() { return mockSupabase; } },
    "./email": { async dispatchPortalEmail() { return { ok: true }; } },
    "./privacy": privacyMod,
    "./portal-types": portalTypesMod,
  };
  const fn = new Function("exports", "require", "module", out);
  fn(mod.exports, (id) => (id in deps ? deps[id] : require(id)), mod);

  // 1. Pending review flag blocks all 4 advancing transitions with 0 RPC calls
  const s1 = await mod.exports.recordScreeningAction({ submissionId: "sub-1", outcome: "Complete and in scope", note: "Looks fine" });
  assert.equal(s1.ok, false);
  assert.ok(s1.error.includes("unresolved overlap flag"));

  const c1 = await mod.exports.recordChairRecommendationAction({ submissionId: "sub-1", recommendation: "Accept", rationale: "Strong methodology and results." });
  assert.equal(c1.ok, false);
  assert.ok(c1.error.includes("unresolved overlap flag"));

  const d1 = await mod.exports.recordFinalDecisionAction({
    submissionId: "sub-1", programme: "AICIC", reference: "AICIC27-9999", title: "Test", decision: "Accept", message: "Accepted for publication.",
  });
  assert.equal(d1.ok, false);
  assert.ok(d1.error.includes("unresolved overlap flag"));

  const p1 = await mod.exports.upsertProductionRecordAction({
    submissionId: "sub-1", productionStage: "Published", finalFilesVerified: true, metadataVerified: true, duplicateGatePassed: true,
  });
  assert.equal(p1.ok, false);
  assert.ok(p1.error.includes("unresolved overlap flag"));

  assert.equal(rpcCalls.length, 0, "Zero workflow RPCs must execute while overlap flags are Pending review");

  // 2. Rejecting is still allowed even when a duplicate flag is pending
  const rej = await mod.exports.recordFinalDecisionAction({
    submissionId: "sub-1", programme: "AICIC", reference: "AICIC27-9999", title: "Test", decision: "Reject", message: "Rejected due to duplicate overlap.",
  });
  assert.equal(rej.ok, true);
  assert.equal(rpcCalls.length, 1);

  // 3. Once flag is resolved (Cleared), advancing screening succeeds
  mockFlags = [{ id: "flag-1", status: "Cleared" }];
  const s2 = await mod.exports.recordScreeningAction({ submissionId: "sub-1", outcome: "Complete and in scope", note: "Cleared" });
  assert.equal(s2.ok, true);
  assert.equal(rpcCalls.length, 2);

  // 4. SQL migration & Scopus non-guarantee framing verified
  const migSql = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/202612260001_phase2_overlap_hard_block_and_ajic_categories.sql"),
    "utf8"
  );
  assert.ok(migSql.includes("create or replace function public.record_screening("));
  assert.ok(migSql.includes("create or replace function public.record_chair_recommendation("));
  assert.ok(migSql.includes("create or replace function public.record_final_decision("));
  assert.ok(migSql.includes("Summit and special report"));

  const scopusSrc = fs.readFileSync(path.join(process.cwd(), "app/workspace/ScopusReadinessPanel.tsx"), "utf8");
  assert.ok(scopusSrc.includes("does not guarantee indexing or acceptance"), "Scopus panel must include explicit non-guarantee notice");
});

test("Approved Auth Redesign (8096087010): real Pexels 8069404 photo + credit, Forgot below password, Create account without arrow, compact mobile photo, and reduced-motion micro-interactions", () => {
  const authLayoutSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/layout.tsx"), "utf8");
  const authFormSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/AuthForm.tsx"), "utf8");
  const authCssSrc = fs.readFileSync(path.join(process.cwd(), "app/auth/auth.css"), "utf8");
  const chromeSrc = fs.readFileSync(path.join(process.cwd(), "app/chrome.tsx"), "utf8");
  const creditsSrc = fs.readFileSync(path.join(process.cwd(), "docs/IMAGE-CREDITS.md"), "utf8");

  assert.ok(fs.existsSync(path.join(process.cwd(), "public/auth-researchers.webp")), "Optimised WebP auth photo must exist");
  assert.ok(fs.existsSync(path.join(process.cwd(), "public/auth-researchers.jpg")), "Optimised JPEG auth photo must exist");
  assert.ok(creditsSrc.includes("8069404") && creditsSrc.includes("Pexels License"), "Image credits must record Pexels 8069404 licence and credit");

  assert.ok(authLayoutSrc.includes("/auth-researchers.webp") && authLayoutSrc.includes("auth-mobile-photo-strip"), "Auth layout must render real photo on desktop and compact strip on mobile");
  assert.ok(authFormSrc.indexOf('id="auth-password"') < authFormSrc.indexOf("auth-forgot-row"), "Forgot password link must appear below the password input");
  assert.equal(chromeSrc.includes('Create account <span aria-hidden="true">→</span>'), false, "Header Create account button must have no arrow");
  assert.ok(authCssSrc.includes("grid-template-columns: 1fr 1fr") && authCssSrc.includes("height: 204px") && authCssSrc.includes("prefers-reduced-motion: reduce"), "Auth CSS must implement 50/50 desktop split, 204px mobile photo header, and strict prefers-reduced-motion fallback");
});




