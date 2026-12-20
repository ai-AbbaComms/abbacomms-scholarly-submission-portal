export type Programme = "AICIC" | "AJIC";
export type Role = "author" | "reviewer" | "chair" | "editor" | "admin";
export type Stage = "Screening" | "Corrections requested" | "In review" | "Recommendation" | "Decision recorded" | "Revision requested" | "Accepted" | "Rejected" | "Final files received";
export type Decision = "Accept" | "Minor revision" | "Major revision" | "Reject";
export type Review = { reviewer: string; scores: number[]; authorComments: string; chairComments: string; recommendation: Decision; submitted: string; round?: number; criteriaLabels?: string[] };
export type Assignment = { reviewer: string; response: "Invited" | "Accepted" | "Declined" | "Conflict"; conflictNote?: string };
export type Paper = {
  id: string; title: string; programme: Programme; category: string; track: string;
  abstract: string; keywords: string; author: string; coauthors?: string; stage: Stage; updated: string; deadline: string;
  manuscript: string; versions: string[]; assignments: Assignment[]; reviews: Review[];
  recommendation?: string; rationale?: string; decision?: Decision; decisionMessage?: string; response?: string;
  finalFile?: string; round?: number; decisionHistory?: {decision: Decision; message: string; recorded: string}[]; history: string[];
};
export type Person = { id: string; name: string; role: Role };
export type ReviewPolicy = { target: number; anonymity: string; criteria: string };
export type Profile = { name: string; affiliation: string; country: string; orcid: string };
export type WorkspaceData = { templates: Record<Programme,string>; profiles: Record<Role,Profile>; policies: Record<Programme,ReviewPolicy>; papers: Paper[]; people: Person[]; tracks: string[]; deadlines: Record<Programme,string>; activity: string[] };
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
  templates:{AICIC:"Your AICIC decision is available in your workspace.",AJIC:"Your AJIC editorial decision is available in your workspace."},
  profiles:{
   author:{name:"Sam Adeyemi",affiliation:"Example University",country:"Nigeria",orcid:""},
   reviewer:{name:"Reviewer B",affiliation:"Example University",country:"Nigeria",orcid:""},
   chair:{name:"Sample Track Chair",affiliation:"Example University",country:"Nigeria",orcid:""},
   editor:{name:"Sample Journal Editor",affiliation:"Example University",country:"Nigeria",orcid:""},
   admin:{name:"Sample Administrator",affiliation:"AbbaComms",country:"Nigeria",orcid:""}
  },
  policies:{AICIC:{target:2,anonymity:"Committee to confirm",criteria:criteria.join(", ")},AJIC:{target:2,anonymity:"Double anonymous",criteria:criteria.join(", ")}},
  papers:[
   { id:"AICIC27-0042",title:"Digital Inclusion in Rural Communities",programme:"AICIC",category:"Full paper",track:"Digital Inclusion",abstract:"An examination of digital participation in rural communities.",keywords:"digital inclusion, access",author:"Sam Adeyemi",stage:"In review",updated:"2027-06-12",deadline:"2027-06-18",manuscript:"digital-inclusion.docx",versions:["digital-inclusion.docx"],assignments:[{reviewer:"Reviewer A",response:"Accepted"},{reviewer:"Reviewer B",response:"Invited"}],reviews:[review],history:["Submission received","Initial check completed","Reviewers invited","Reviewer A submitted a review"] },
   { id:"AJIC-0108",title:"Communication and Public Trust",programme:"AJIC",category:"Research article",track:"Strategic Communication",abstract:"A study of communication practices and public trust.",keywords:"communication, trust",author:"Sam Adeyemi",stage:"Revision requested",updated:"2027-06-10",deadline:"2027-06-25",manuscript:"public-trust.docx",versions:["public-trust.docx"],assignments:[{reviewer:"Reviewer C",response:"Accepted"}],reviews:[],decision:"Minor revision",decisionMessage:"Please clarify the discussion and submit a revised manuscript.",history:["Submission received","Editorial assessment completed","Revision requested"] },
   { id:"AICIC27-0021",title:"Innovation for Sustainable Cities",programme:"AICIC",category:"Full paper",track:"Innovation for Development",abstract:"A study of urban innovation initiatives.",keywords:"innovation, cities",author:"Sam Adeyemi",stage:"Accepted",updated:"2027-06-08",deadline:"2027-07-02",manuscript:"sustainable-cities.docx",versions:["sustainable-cities.docx"],assignments:[],reviews:[],decision:"Accept",decisionMessage:"Your conference paper has been accepted. Please provide the final files.",history:["Submission received","Committee decision recorded"] },
   { id:"AJIC-0112",title:"Responsible AI in Public Communication",programme:"AJIC",category:"Review paper",track:"AI and Society",abstract:"A review of responsible AI in communication.",keywords:"AI, communication",author:"Sam Adeyemi",stage:"Screening",updated:"2027-06-13",deadline:"2027-06-30",manuscript:"responsible-ai.docx",versions:["responsible-ai.docx"],assignments:[],reviews:[],history:["Submission received"] }
  ],
  people:[{id:"reviewer-a",name:"Reviewer A",role:"reviewer"},{id:"reviewer-b",name:"Reviewer B",role:"reviewer"},{id:"reviewer-c",name:"Reviewer C",role:"reviewer"},{id:"chair",name:"Track Chair",role:"chair"},{id:"editor",name:"Journal Editor",role:"editor"}],
  tracks:["Digital Inclusion","Innovation for Development","Strategic Communication","AI and Society"],
  deadlines:{AICIC:"2027-06-18",AJIC:"2027-06-30"},activity:["Sample workspace initialized"]
 };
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
 return current.length>=target&&!outstanding?"Recommendation":"In review";
}
