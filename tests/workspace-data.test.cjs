const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = fs.readFileSync("lib/workspace-data.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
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
