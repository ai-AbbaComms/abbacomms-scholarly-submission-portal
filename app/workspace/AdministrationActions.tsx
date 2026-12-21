"use client";
import { useState } from "react";
import { decisions, type Decision, type Paper, type Person } from "../../lib/workspace-data";

export function AdministrationAssignments({paper,people,onInvite}:{paper:Paper;people:Person[];onInvite:(name:string,reason:string)=>void}) {
 const [name,setName]=useState("");const [reason,setReason]=useState("");
 const available=people.filter(p=>p.role==="reviewer"&&!paper.assignments.some(a=>a.reviewer===p.name&&["Invited","Accepted"].includes(a.response)));
 return <section className="ws-panel"><div className="ws-panel-head"><h2>Reviewer assignments</h2><p>Record an invitation for this sample manuscript.</p></div>
  {paper.assignments.map((a,i)=><div className="ws-inline" key={i}><span>{a.reviewer}</span><span className="ws-badge blue">{a.response}</span></div>)}
  {["In review","Recommendation"].includes(paper.stage)&&<form onSubmit={e=>{e.preventDefault();onInvite(name,reason);setName("");setReason("");}}>
   <label className="ws-field"><span>Reviewer</span><select required value={name} onChange={e=>setName(e.target.value)}><option value="">Select reviewer</option>{available.map(p=><option key={p.id}>{p.name}</option>)}</select></label>
   <label className="ws-field"><span>{paper.stage==="Recommendation"?"Reason for additional review":"Invitation note (optional)"}</span><textarea value={reason} onChange={e=>setReason(e.target.value)} required={paper.stage==="Recommendation"}/></label>
   <button className="ws-action" disabled={!name||(paper.stage==="Recommendation"&&!reason.trim())}>Record invitation</button>
  </form>}
 </section>;
}

export function CommitteeDecision({paper,onDecision}:{paper:Paper;onDecision:(decision:Decision,message:string)=>void}) {
 const [decision,setDecision]=useState<Decision>("Minor revision");const [message,setMessage]=useState("");
 return <section className="ws-panel"><div className="ws-panel-head"><h2>Record committee decision</h2><p>Chair recommendation · {paper.recommendation||"Not recorded"}</p></div>
  {paper.rationale&&<div className="ws-callout"><strong>Chair rationale</strong><p>{paper.rationale}</p></div>}
  <form onSubmit={e=>{e.preventDefault();onDecision(decision,message);}}>
   <label className="ws-field"><span>Committee decision</span><select value={decision} onChange={e=>setDecision(e.target.value as Decision)}>{decisions.map(d=><option key={d}>{d}</option>)}</select></label>
   <label className="ws-field"><span>Message to author</span><textarea required value={message} onChange={e=>setMessage(e.target.value)}/></label>
   <button className="ws-action" disabled={!message.trim()}>Record decision</button>
  </form>
 </section>;
}
