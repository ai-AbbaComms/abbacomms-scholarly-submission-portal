import { OFFICIAL_AICIC_TRACKS, OFFICIAL_AJIC_SECTIONS } from "./portal-types";

export type Programme = "AICIC" | "AJIC";
export type Role = "author" | "reviewer" | "chair" | "editor" | "admin";
export type Stage = "Screening" | "Corrections requested" | "In review" | "Recommendation" | "Decision recorded" | "Revision requested" | "Accepted" | "Rejected" | "Final files received";
export type Decision = "Accept" | "Minor revision" | "Major revision" | "Reject";
export type Review = { reviewer: string; scores: number[]; authorComments: string; chairComments: string; recommendation: Decision; submitted: string; round?: number; criteriaLabels?: string[] };
export type Assignment = { reviewer: string; response: "Invited" | "Accepted" | "Declined" | "Conflict"; conflictNote?: string; reason?: string };
export type ReviewDraft = { scores: number[]; authorComments: string; chairComments: string; recommendation: Decision };

export type Paper = {
  id: string; title: string; programme: Programme; category: string; track: string;
  abstract: string; keywords: string; author: string; coauthors?: string; stage: Stage; updated: string; deadline: string;
  sampleText?: string; reviewDrafts?: Record<string,ReviewDraft>; contactEmail?: string; wordCount?: number; manuscript: string; versions: string[]; assignments: Assignment[]; reviews: Review[];
  screeningNote?: string; recommendationHistory?: { recommendation: Decision; rationale: string; recorded: string; round: number }[]; recommendation?: string; rationale?: string; decision?: Decision; decisionMessage?: string; response?: string;
  authorResponses?: { kind: "Correction" | "Revision" | "Final files"; message: string; file: string; recorded: string }[];
  finalFile?: string; round?: number; decisionHistory?: {decision: Decision; message: string; recorded: string}[]; history: string[];
};
export type Person = { id: string; name: string; role: Role };
export type ReviewPolicy = { target: number; anonymity: string; criteria: string };
export type Profile = { name: string; affiliation: string; country: string; orcid: string };
export type ProgrammeOptions = { topics:string[]; categories:string[] };
export type AdminEvent = { at:string; action:string; reference?:string };
export type WorkspaceData = { seedRevision?: number; programmeOptions:Record<Programme,ProgrammeOptions>; deadlineTimes:Record<Programme,string>; adminEvents:AdminEvent[]; templates: Record<Programme,string>; profiles: Record<Role,Profile>; policies: Record<Programme,ReviewPolicy>; papers: Paper[]; people: Person[]; tracks: string[]; deadlines: Record<Programme,string>; activity: string[] };
export const roles: { id: Role; label: string; description: string }[] = [
  { id:"author", label:"Author", description:"Submissions and revisions" },
  { id:"reviewer", label:"Reviewer", description:"Assignments and reviews" },
  { id:"chair", label:"Track Chair", description:"AICIC track management" },
  { id:"editor", label:"Journal Editor", description:"AJIC editorial work" },
  { id:"admin", label:"Administrator", description:"Platform operations" }
];
export const criteria = ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"];
export const decisions: Decision[] = ["Accept", "Minor revision", "Major revision", "Reject"];
export function initialData(): WorkspaceData {
 const review: Review = { reviewer:"Reviewer A", scores:[4,4,3,4,4], authorComments:"A useful contribution. Clarify the sampling approach.", chairComments:"The scope is appropriate for the track.", recommendation:"Minor revision", submitted:"2027-06-10" };
 return {
  seedRevision:4,
  programmeOptions:{
   AICIC:{topics:[...OFFICIAL_AICIC_TRACKS],categories:["Full paper","Short paper","Extended abstract"]},
   AJIC:{topics:[...OFFICIAL_AJIC_SECTIONS],categories:["Research article","Review paper","Case study","Policy brief","Commentary","Summit and special report"]}
  },
  deadlineTimes:{AICIC:"17:00",AJIC:"17:00"},adminEvents:[],
  templates:{AICIC:"Your AICIC decision is available in your workspace.",AJIC:"Your AJIC editorial decision is available in your workspace."},
  profiles:{
   author:{name:"Sam Adeyemi",affiliation:"Example University",country:"Nigeria",orcid:""},
   reviewer:{name:"Reviewer B",affiliation:"Example University",country:"Nigeria",orcid:""},
   chair:{name:"Sample Track Chair",affiliation:"Example University",country:"Nigeria",orcid:""},
   editor:{name:"Sample Journal Editor",affiliation:"Example University",country:"Nigeria",orcid:""},
   admin:{name:"Sample Administrator",affiliation:"AbbaComms",country:"Nigeria",orcid:""}
  },
  policies:{AICIC:{target:2,anonymity:"Double-anonymous",criteria:criteria.join(", ")},AJIC:{target:2,anonymity:"Double-anonymous",criteria:criteria.join(", ")}},
  papers:[
   { id:"AICIC27-0042",title:"Digital Inclusion in Rural Communities",programme:"AICIC",category:"Full paper",track:"Digital Inclusion",abstract:"An examination of digital participation in rural communities.",keywords:"digital inclusion, access",author:"Sam Adeyemi",stage:"In review",updated:"2027-06-12",deadline:"2027-06-18",manuscript:"digital-inclusion.docx",sampleText:"This fictional paper examines access to digital learning resources in rural communities. It outlines a small interview study and discusses limitations in connectivity and participation.",versions:["digital-inclusion.docx"],assignments:[{reviewer:"Reviewer A",response:"Accepted"},{reviewer:"Reviewer B",response:"Invited"}],reviews:[review],history:["Submission received","Initial check completed","Reviewers invited","Reviewer A submitted a review"] },
   { id:"AJIC-0108",title:"Communication and Public Trust",programme:"AJIC",category:"Research article",track:"Strategic Communication",abstract:"A study of communication practices and public trust.",keywords:"communication, trust",author:"Sam Adeyemi",stage:"Revision requested",updated:"2027-06-10",deadline:"2027-06-25",manuscript:"public-trust.docx",versions:["public-trust.docx"],assignments:[{reviewer:"Reviewer C",response:"Accepted"}],reviews:[],decision:"Minor revision",decisionMessage:"Please clarify the discussion and submit a revised manuscript.",history:["Submission received","Editorial assessment completed","Revision requested"] },
   { id:"AICIC27-0021",title:"Innovation for Sustainable Cities",programme:"AICIC",category:"Full paper",track:"Innovation for Development",abstract:"A study of urban innovation initiatives.",keywords:"innovation, cities",author:"Sam Adeyemi",stage:"Accepted",updated:"2027-06-08",deadline:"2027-07-02",manuscript:"sustainable-cities.docx",versions:["sustainable-cities.docx"],assignments:[],reviews:[],decision:"Accept",decisionMessage:"Your conference paper has been accepted. Please provide the final files.",history:["Submission received","Committee decision recorded"] },
   { id:"AJIC-0112",title:"Responsible AI in Public Communication",programme:"AJIC",category:"Review paper",track:"AI and Society",abstract:"A review of responsible AI in communication.",keywords:"AI, communication",author:"Sam Adeyemi",stage:"Screening",updated:"2027-06-13",deadline:"2027-06-30",manuscript:"responsible-ai.docx",versions:["responsible-ai.docx"],assignments:[],reviews:[],history:["Submission received"] }
   ,{ id:"AJIC-0113",title:"Community Media and Public Dialogue",programme:"AJIC",category:"Research article",track:"Strategic Communication",abstract:"A fictional study of community media and public dialogue.",keywords:"community media, dialogue",author:"Sample Author",stage:"In review",updated:"2027-06-14",deadline:"2027-07-01",manuscript:"community-dialogue.pdf",versions:["community-dialogue.pdf"],sampleText:"This fictional manuscript explores how community radio discussions can support local dialogue. The study describes a proposed interview approach and considers its limitations.",assignments:[{reviewer:"Reviewer B",response:"Invited"}],reviews:[],history:["Submission received","Editorial assessment completed","Reviewer invited"] }
   ,...editorialExamples()
  ],
  people:[{id:"reviewer-a",name:"Reviewer A",role:"reviewer"},{id:"reviewer-b",name:"Reviewer B",role:"reviewer"},{id:"reviewer-c",name:"Reviewer C",role:"reviewer"},{id:"chair",name:"Track Chair",role:"chair"},{id:"editor",name:"Journal Editor",role:"editor"}],
  tracks:[...OFFICIAL_AICIC_TRACKS, ...OFFICIAL_AJIC_SECTIONS],
  deadlines:{AICIC:"2027-06-18",AJIC:"2027-06-30"},activity:["Sample workspace initialized"]
 };
}
export function editorialExamples(): Paper[] {
 const base:Paper={id:"",title:"",programme:"AICIC",category:"Full paper",track:"Digital Inclusion",abstract:"A fictional manuscript for editorial workflow testing.",keywords:"fictional research",author:"Sample Author",stage:"Screening",updated:"2027-06-15",deadline:"2027-07-01",manuscript:"sample-paper.pdf",versions:["sample-paper.pdf"],assignments:[],reviews:[],history:["Submission received"]};
 const reviews:Review[]=[
  {reviewer:"Reviewer A",scores:[4,4,3,4,4],authorComments:"Clarify the proposed method.",chairComments:"The topic fits the programme.",recommendation:"Minor revision",submitted:"2027-06-14",round:1},
  {reviewer:"Reviewer B",scores:[4,4,4,4,4],authorComments:"The argument is clear.",chairComments:"The contribution is relevant.",recommendation:"Accept",submitted:"2027-06-15",round:1}
 ];
 return [
  {...base,id:"AICIC27-0061",title:"Learning Access in Regional Communities"},
  {...base,id:"AICIC27-0062",title:"Participation in Digital Learning",stage:"Recommendation",assignments:reviews.map(r=>({reviewer:r.reviewer,response:"Accepted" as const})),reviews,history:["Submission received","Initial check completed","Two reviews submitted"]},
  {...base,id:"AJIC-0114",title:"Public Communication and Community Voice",programme:"AJIC",category:"Research article",track:"Strategic Communication",stage:"Recommendation",assignments:reviews.map(r=>({reviewer:r.reviewer,response:"Accepted" as const})),reviews,history:["Submission received","Editorial assessment completed","Two reviews submitted"]}
 ];
}
export function dateLabel(value: string) {
 if (!value) return "—";
 return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));
}
export function today() { return new Date().toISOString().slice(0,10); }

export function reviewStage(p: Paper, target: number): Stage {
 const round=p.round||1;
 const current=p.reviews.filter(r=>(r.round||1)===round);
 const outstanding=p.assignments.some(a=>["Invited","Accepted"].includes(a.response)&&!current.some(r=>r.reviewer===a.reviewer));
 return new Set(current.map(r=>r.reviewer)).size>=target&&!outstanding?"Recommendation":"In review";
}

export function recordAuthorFollowUp(p: Paper, message: string, file: string, recorded: string): Paper {
 const kind = p.stage === "Corrections requested" ? "Correction" : p.stage === "Revision requested" ? "Revision" : p.stage === "Accepted" ? "Final files" : null;
 if (!kind || !message.trim() || !file.trim()) throw new Error("A requested follow-up, response and filename are required.");
 const history = [...(p.decisionHistory || [])];
 if (p.decision && p.decisionMessage && !history.some(d => d.decision === p.decision && d.message === p.decisionMessage)) {
  history.push({decision:p.decision, message:p.decisionMessage, recorded:p.updated});
 }
 return {
  ...p, response:message.trim(), decisionHistory:history,
  authorResponses:[...(p.authorResponses || []), {kind, message:message.trim(), file, recorded}],
  stage:kind === "Final files" ? "Final files received" : kind === "Correction" ? "Screening" : "In review",
  finalFile:kind === "Final files" ? file : p.finalFile,
  manuscript:kind === "Final files" ? p.manuscript : file,
  versions:kind === "Final files" ? p.versions : [...p.versions,file],
  round:kind === "Revision" ? (p.round || 1) + 1 : p.round,
  decision:kind === "Final files" ? p.decision : undefined,
  decisionMessage:kind === "Final files" ? p.decisionMessage : undefined
 };
}

export function authorProgress(stage: Stage): {label:string; state:"done"|"current"|"upcoming"}[] {
 const labels = ["Submitted","Initial assessment","Peer review","Decision","Follow-up"];
 const current = stage === "Screening" || stage === "Corrections requested" ? 1
  : stage === "In review" ? 2
  : stage === "Recommendation" || stage === "Decision recorded" || stage === "Rejected" ? 3
  : 4;
 return labels.map((label,i)=>({label,state:i<current?"done":i===current?"current":"upcoming"}));
}

export function reviewDraftKey(reviewer:string, round=1) { return reviewer + ":" + round; }

export function respondToInvitation(p:Paper, reviewer:string, response:Assignment["response"], note:string, target:number): Paper {
 const assignment=p.assignments.find(a=>a.reviewer===reviewer);
 if (!assignment || assignment.response!=="Invited" || response==="Invited" || (response==="Conflict" && !note.trim())) throw new Error("Choose a response and explain any conflict.");
 const next={...p,assignments:p.assignments.map(a=>a.reviewer===reviewer?{...a,response,conflictNote:note.trim()}:a)};
 return {...next,stage:p.stage==="In review"?reviewStage(next,target):p.stage};
}

export function recordReview(p:Paper, reviewer:string, draft:ReviewDraft, labels:string[], recorded:string, target:number): Paper {
 const round=p.round||1;
 if (p.stage!=="In review" || !p.assignments.some(a=>a.reviewer===reviewer&&a.response==="Accepted") ||
  p.reviews.some(r=>r.reviewer===reviewer&&(r.round||1)===round) || !draft.authorComments.trim() ||
  draft.scores.length!==labels.length || draft.scores.some(s=>s<1||s>5)) throw new Error("Complete the assigned review before submitting.");
 const drafts={...(p.reviewDrafts||{})};
 delete drafts[reviewDraftKey(reviewer,round)];
 const next={...p,reviewDrafts:drafts,reviews:[...p.reviews,{...draft,authorComments:draft.authorComments.trim(),chairComments:draft.chairComments.trim(),reviewer,round,submitted:recorded,criteriaLabels:labels}]};
 return {...next,stage:reviewStage(next,target)};
}


export function restoreWorkspace(saved:Partial<WorkspaceData>): WorkspaceData {
 const defaults=initialData();
 const restored={...defaults,...saved};
 if ((saved.seedRevision||1)<2) {
  const example=defaults.papers.find(p=>p.id==="AJIC-0113");
  if (example&&!restored.papers.some(p=>p.id===example.id)) restored.papers=[...restored.papers,example];
 }
 if ((saved.seedRevision||1)<3) {
  const examples=editorialExamples().filter(example=>!restored.papers.some(p=>p.id===example.id));
  restored.papers=[...restored.papers,...examples];
  restored.seedRevision=3;
 }
 if ((saved.seedRevision||1)<4) {
  const legacy=saved.tracks||defaults.tracks;
  const journal=[...new Set(restored.papers.filter(p=>p.programme==="AJIC").map(p=>p.track).filter(Boolean))];
  restored.programmeOptions={
   AICIC:{...defaults.programmeOptions.AICIC,topics:[...new Set([...legacy,...restored.papers.filter(p=>p.programme==="AICIC").map(p=>p.track)])]},
   AJIC:{...defaults.programmeOptions.AJIC,topics:[...new Set([...defaults.programmeOptions.AJIC.topics,...journal])]}
  };
  restored.seedRevision=4;
 }
 return restored;
}

export function recordScreening(p:Paper, outcome:"Complete and in scope"|"Return for correction"|"Clarify scope with author", note:string):Paper {
 if(p.stage!=="Screening" || (outcome!=="Complete and in scope"&&!note.trim())) throw new Error("Add screening notes for a correction.");
 return {...p,stage:outcome==="Complete and in scope"?"In review":"Corrections requested",screeningNote:note.trim(),decisionMessage:outcome==="Complete and in scope"?undefined:note.trim()};
}

export function inviteReviewer(p:Paper, reviewer:string, reason:string, target:number):Paper {
 if (!["In review","Recommendation"].includes(p.stage)||!reviewer.trim()||p.assignments.some(a=>a.reviewer===reviewer&&["Invited","Accepted"].includes(a.response))) throw new Error("Choose an available reviewer.");
 if(p.stage==="Recommendation"&&!reason.trim()) throw new Error("Explain the additional review request.");
 return {...p,stage:"In review",assignments:[...p.assignments.filter(a=>a.reviewer!==reviewer),{reviewer,response:"Invited",reason:reason.trim()}]};
}

export function recordAcademicDecision(p:Paper, decision:Decision, rationale:string, recorded:string, asChair:boolean):Paper {
 if(p.stage!=="Recommendation"||!rationale.trim()||(asChair&&p.programme!=="AICIC")||(!asChair&&p.programme!=="AJIC")) throw new Error("A ready manuscript and rationale are required.");
 if(asChair) return {...p,recommendation:decision,rationale:rationale.trim(),stage:"Decision recorded",
  recommendationHistory:[...(p.recommendationHistory||[]),{recommendation:decision,rationale:rationale.trim(),recorded,round:p.round||1}]};
 return {...p,decision,decisionMessage:rationale.trim(),decisionHistory:[...(p.decisionHistory||[]),{decision,message:rationale.trim(),recorded}],
  stage:decision==="Accept"?"Accepted":decision==="Reject"?"Rejected":"Revision requested"};
}

export function deadlineReference(date:string, wat:string) {
 const [hour,minute]=wat.split(":").map(Number);
 const utcMinutes=(hour*60+minute+1440-60)%1440;
 const utcDate=new Date(date+"T12:00:00Z");
 if(hour===0)utcDate.setUTCDate(utcDate.getUTCDate()-1);
 const utc=String(Math.floor(utcMinutes/60)).padStart(2,"0")+":"+String(utcMinutes%60).padStart(2,"0");
 const day=utcDate.toISOString().slice(0,10);
 return {wat,utc,utcDate:day,instant:date+"T"+wat+":00+01:00"};
}
export function addProgrammeOption(options:ProgrammeOptions, kind:"topics"|"categories", value:string):ProgrammeOptions {
 const name=value.trim();
 if(!name||options[kind].some(x=>x.toLowerCase()===name.toLowerCase()))throw new Error("Enter a unique name.");
 return {...options,[kind]:[...options[kind],name]};
}
export function recordCommitteeDecision(p:Paper, decision:Decision, message:string, recorded:string):Paper {
 if(p.programme!=="AICIC"||p.stage!=="Decision recorded"||!message.trim())throw new Error("A chair recommendation and committee message are required.");
 return {...p,decision,decisionMessage:message.trim(),decisionHistory:[...(p.decisionHistory||[]),{decision,message:message.trim(),recorded}],
  stage:decision==="Accept"?"Accepted":decision==="Reject"?"Rejected":"Revision requested"};
}
export function notificationPreview(p:Paper, template:string) {
 return {subject:(p.programme==="AICIC"?"AICIC 2027":"AJIC")+" submission update — "+p.id,
  body:"Dear "+p.author+",\n\n"+template+"\n\nReference: "+p.id+"\nTitle: "+p.title+"\nStatus: "+p.stage+"\n\nAbbaComms"};
}
