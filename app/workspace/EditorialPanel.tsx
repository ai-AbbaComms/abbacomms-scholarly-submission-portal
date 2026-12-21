"use client";
import { useState } from "react";
import { criteria, dateLabel, decisions, type Decision, type Paper, type Person, type ReviewPolicy } from "../../lib/workspace-data";

type Outcome="Complete and in scope"|"Return for correction"|"Clarify scope with author";
export default function EditorialPanel({paper,chair,people,policy,onScreen,onInvite,onDecision}:{paper:Paper;chair:boolean;people:Person[];policy:ReviewPolicy;onScreen:(outcome:Outcome,note:string)=>void;onInvite:(reviewer:string,reason:string)=>void;onDecision:(decision:Decision,rationale:string)=>void}) {
 const [outcome,setOutcome]=useState<Outcome>("Complete and in scope");
 const [note,setNote]=useState("");
 const [reviewer,setReviewer]=useState("");
 const [reason,setReason]=useState("");
 const [decision,setDecision]=useState<Decision>("Minor revision");
 const [rationale,setRationale]=useState("");
 const round=paper.round||1;
 const current=paper.reviews.filter(r=>(r.round||1)===round);
 const available=people.filter(p=>p.role==="reviewer"&&!paper.assignments.some(a=>a.reviewer===p.name&&["Invited","Accepted"].includes(a.response)));
 const disagreement=new Set(current.map(r=>r.recommendation)).size>1;
 return <>
  <section className="ws-panel"><div className="ws-panel-head"><h2>{chair?"Track review":"Editorial assessment"}</h2><p>Round {round} · {chair?"AICIC conference":"AJIC journal"}</p></div>
   <div className="editorial-stats"><div><strong>{current.length} / {policy.target}</strong><span>Reviews received</span></div><div><strong>{paper.assignments.filter(a=>a.response==="Invited").length}</strong><span>Pending invitations</span></div><div><strong>{paper.assignments.filter(a=>a.response==="Accepted"&&!current.some(r=>r.reviewer===a.reviewer)).length}</strong><span>Awaiting review</span></div></div>
   {disagreement&&<div className="ws-callout"><strong>Recommendations differ</strong><p>Consider whether a further independent review is needed.</p></div>}
   {paper.stage==="Screening"&&<form onSubmit={e=>{e.preventDefault();onScreen(outcome,note);}}>
    <h3>Completeness and scope</h3>
    <label className="ws-field"><span>Screening outcome</span><select value={outcome} onChange={e=>setOutcome(e.target.value as Outcome)}>
     {(["Complete and in scope","Return for correction","Clarify scope with author"] as const).map(o=><option key={o}>{o}</option>)}
    </select></label>
    <label className="ws-field"><span>Screening notes</span><textarea value={note} onChange={e=>setNote(e.target.value)} required={outcome!=="Complete and in scope"}/></label>
    <button className="ws-action" type="submit" disabled={outcome!=="Complete and in scope"&&!note.trim()}>Record screening</button>
   </form>}
   {["In review","Recommendation"].includes(paper.stage)&&<form onSubmit={e=>{e.preventDefault();onInvite(reviewer,reason);}}>
    <h3>{paper.stage==="Recommendation"?"Request an additional review":"Reviewer invitations"}</h3>
    <label className="ws-field"><span>Reviewer</span><select required value={reviewer} onChange={e=>setReviewer(e.target.value)}>
     <option value="">Select a reviewer</option>{available.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
    </select></label>
    <label className="ws-field"><span>{paper.stage==="Recommendation"?"Reason for additional review":"Invitation note (optional)"}</span><textarea value={reason} onChange={e=>setReason(e.target.value)} required={paper.stage==="Recommendation"}/></label>
    <button className="ws-action secondary" type="submit" disabled={!reviewer||(paper.stage==="Recommendation"&&!reason.trim())}>Record invitation</button>
   </form>}
   {!!paper.assignments.length&&<><h3>Assignment progress</h3>{paper.assignments.map((a,i)=><div className="ws-inline" key={i}><span>{a.reviewer}{a.reason&&<small className="editorial-note">{a.reason}</small>}</span><span className="ws-badge blue">{current.some(r=>r.reviewer===a.reviewer)?"Review received":a.response}</span></div>)}</>}
  </section>
  {!!paper.reviews.length&&<section className="ws-panel"><div className="ws-panel-head"><h2>Review reports</h2><p>Reports are grouped by review round.</p></div>
   {paper.reviews.map((r,i)=><div className="ws-callout" key={i}><strong>{r.reviewer} · Round {r.round||1} · {r.recommendation}</strong>
    <p>{dateLabel(r.submitted)}</p><p>{r.authorComments}</p>{r.chairComments&&<p className="ws-muted">Editorial comments · {r.chairComments}</p>}
    <p className="ws-muted">{r.scores.map((v,j)=>(r.criteriaLabels?.[j]||criteria[j]||"Criterion")+" "+v+"/5").join(" · ")}</p>
   </div>)}
  </section>}
  {paper.stage==="Recommendation"&&<section className="ws-panel"><div className="ws-panel-head"><h2>{chair?"Chair recommendation":"Editorial decision"}</h2>
   <p>{chair?"Record a recommendation for the committee.":"Record the journal’s authorised decision."}</p></div>
   <form onSubmit={e=>{e.preventDefault();onDecision(decision,rationale);}}>
    <label className="ws-field"><span>{chair?"Recommendation":"Decision"}</span><select value={decision} onChange={e=>setDecision(e.target.value as Decision)}>{decisions.map(d=><option key={d}>{d}</option>)}</select></label>
    <label className="ws-field"><span>{chair?"Rationale for committee":"Message to author"}</span><textarea required value={rationale} onChange={e=>setRationale(e.target.value)}/></label>
    <button className="ws-action" type="submit" disabled={!rationale.trim()}>{chair?"Record recommendation":"Record editorial decision"}</button>
   </form>
  </section>}
  {!!paper.recommendationHistory?.length&&<section className="ws-panel"><div className="ws-panel-head"><h2>Recommendation history</h2></div>
   {paper.recommendationHistory.map((r,i)=><div className="ws-callout" key={i}><strong>Round {r.round} · {r.recommendation}</strong><p>{r.rationale}</p><small>{dateLabel(r.recorded)}</small></div>)}
  </section>}
 </>;
}
