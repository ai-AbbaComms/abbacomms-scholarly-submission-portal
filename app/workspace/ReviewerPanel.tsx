"use client";
import { useState } from "react";
import { dateLabel, decisions, reviewDraftKey, type Assignment, type Decision, type Paper, type ReviewDraft, type ReviewPolicy } from "../../lib/workspace-data";

export default function ReviewerPanel({paper,reviewer,policy,onRespond,onDraft,onReview}:{paper:Paper;reviewer:string;policy:ReviewPolicy;onRespond:(response:Assignment["response"],note:string)=>void;onDraft:(draft:ReviewDraft)=>void;onReview:(draft:ReviewDraft,labels:string[])=>void}) {
 const assignment=paper.assignments.find(a=>a.reviewer===reviewer);
 const labels=policy.criteria.split(",").map(s=>s.trim()).filter(Boolean);
 const round=paper.round||1;
 const key=reviewDraftKey(reviewer,round);
 const [response,setResponse]=useState<Assignment["response"]>("Accepted");
 const [note,setNote]=useState("");
 const [draft,setDraft]=useState<ReviewDraft>(()=>paper.reviewDrafts?.[key]||{scores:labels.map(()=>0),authorComments:"",chairComments:"",recommendation:"Minor revision"});
 if(!assignment)return null;
 const reviews=paper.reviews.filter(r=>r.reviewer===reviewer);
 const submitted=reviews.some(r=>(r.round||1)===round);
 return <>
  <section className="ws-panel"><div className="ws-panel-head"><h2>Assignment</h2><p>{reviewer} · Review round {round}</p></div>
   <span className="ws-badge blue">{assignment.response}</span>
   {assignment.response==="Invited"&&<form onSubmit={e=>{e.preventDefault();onRespond(response,note);}}>
    <label className="ws-field"><span>Invitation response</span><select value={response} onChange={e=>setResponse(e.target.value as Assignment["response"])}>
     <option value="Accepted">Accept · no known conflict</option><option value="Declined">Decline invitation</option><option value="Conflict">Declare a conflict</option>
    </select></label>
    <label className="ws-field"><span>{response==="Conflict"?"Describe the conflict":"Note to Chair or Editor (optional)"}</span><textarea value={note} onChange={e=>setNote(e.target.value)} required={response==="Conflict"}/></label>
    <button className="ws-action" type="submit" disabled={response==="Conflict"&&!note.trim()}>Record response</button>
   </form>}
   {assignment.response==="Conflict"&&<p className="ws-muted">Conflict recorded · {assignment.conflictNote}</p>}
   {assignment.response==="Declined"&&<p className="ws-muted">This invitation was declined.</p>}
  </section>
  {assignment.response==="Accepted"&&!submitted&&paper.stage==="In review"&&<section className="ws-panel">
   <div className="ws-panel-head"><h2>Structured review</h2><p>Score each criterion from 1 to 5 and provide constructive feedback.</p></div>
   <form onSubmit={e=>{e.preventDefault();onReview(draft,labels);}}>
    <div className="ws-score-grid">{labels.map((label,i)=><label className="ws-field" key={label}><span>{label}</span>
     <select required value={draft.scores[i]||0} onChange={e=>setDraft({...draft,scores:labels.map((_,j)=>j===i?Number(e.target.value):draft.scores[j]||0)})}>
      <option value="0" disabled>Select score</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}
     </select></label>)}</div>
    <label className="ws-field"><span>Comments for author</span><textarea required value={draft.authorComments} onChange={e=>setDraft({...draft,authorComments:e.target.value})}/></label>
    <label className="ws-field"><span>Confidential comments for Chair or Editor</span><textarea value={draft.chairComments} onChange={e=>setDraft({...draft,chairComments:e.target.value})}/></label>
    <label className="ws-field"><span>Recommendation</span><select value={draft.recommendation} onChange={e=>setDraft({...draft,recommendation:e.target.value as Decision})}>{decisions.map(d=><option key={d}>{d}</option>)}</select></label>
    <p className="ws-muted">Your recommendation informs the academic decision.</p>
    <div className="ws-actions"><button className="ws-action secondary" type="button" onClick={()=>onDraft(draft)}>Save draft</button><button className="ws-action" type="submit">Submit review</button></div>
   </form>
  </section>}
  {!!reviews.length&&<section className="ws-panel"><div className="ws-panel-head"><h2>Review history</h2><p>Your submitted assessments for this manuscript.</p></div>
   {reviews.map(r=><div className="ws-callout" key={r.round||1}><strong>Round {r.round||1} · {r.recommendation}</strong><p>{dateLabel(r.submitted)}</p><p>{r.authorComments}</p>
    {r.chairComments&&<p className="ws-muted">Editorial comments · {r.chairComments}</p>}
   </div>)}
  </section>}
 </>;
}
