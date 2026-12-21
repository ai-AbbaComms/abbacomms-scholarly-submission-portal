const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = fs.readFileSync("lib/workspace-data.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const exportsObject = {};
new Function("exports", compiled)(exportsObject);
const { initialData, reviewStage, dateLabel } = exportsObject;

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
