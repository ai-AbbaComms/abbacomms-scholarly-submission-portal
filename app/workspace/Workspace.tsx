"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { criteria, dateLabel, decisions, initialData, roles, today, reviewStage, type Decision, type Paper, type Programme, type Role, type WorkspaceData } from "../../lib/workspace-data";
import "./workspace.css";

const navigation: Record<Role,string[]> = {
 author:["Overview","Submissions","New submission","Activity","Profile"],
 reviewer:["Overview","Assignments","Review history","Profile"],
 chair:["Overview","Track submissions","Reviewer assignments","Recommendations","Profile"],
 editor:["Overview","Editorial queue","Reviewer assignments","Decisions","Profile"],
 admin:["Overview","Submissions","People","Programmes","Deadlines","Review policies","Notifications","Reports","Activity","Profile"]
};
const storageKey="abbacomms-workspace-example-v1";
const paths:Record<string,string>={
 Overview:"M3 10 12 3l9 7v11H3z",Submissions:"M6 3h9l5 5v13H6z M14 3v6h6 M9 13h8 M9 17h8",
 "New submission":"M12 4v16 M4 12h16",Activity:"M3 12h4l3-8 4 16 3-8h4",
 Assignments:"M5 5h14v16H5z M9 3v4 M15 3v4 M8 12h8 M8 16h6",
 "Review history":"M4 12a8 8 0 1 0 2-5 M3 4v5h5 M12 8v5l4 2",
 "Track submissions":"M4 5h16v14H4z M4 9h16 M9 9v10",
 "Reviewer assignments":"M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21c0-5 3-8 6-8s6 3 6 8 M16 7h6 M16 12h6",
 Recommendations:"M5 3h14v18H5z M8 9l2 2 5-5 M8 16h8",
 "Editorial queue":"M4 5h16v14H4z M8 9h8 M8 13h8",Decisions:"M4 12l5 5L20 6",
 People:"M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21c0-5 3-8 7-8s7 3 7 8 M17 5a4 4 0 0 1 0 8",
 Programmes:"M3 7h7l2 2h9v11H3z M3 7V4h7l2 3h9v2",
 Deadlines:"M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5",
 Notifications:"M5 17h14l-2-4V9a5 5 0 0 0-10 0v4z M10 20h4",Reports:"M4 20V9h4v11 M10 20V4h4v16 M16 20v-8h4v8"
};
function Icon({name}:{name:string}) {return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]||paths.Submissions}/></svg>;}
function Badge({children}:{children:ReactNode}) {
 const s=typeof children==="string"?children:"";
 const tone=["Accepted","Final files received","Completed"].includes(s)?"green":["Rejected","Declined","Conflict"].includes(s)?"red":["Revision requested","Invited","Recommendation","Screening"].includes(s)?"gold":"blue";
 return <span className={"ws-badge "+tone}>{children}</span>;
}
function Panel({title,subtitle,children}:{title:string;subtitle?:string;children:ReactNode}) {
 return <section className="ws-panel"><div className="ws-panel-head"><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{children}</section>;
}
function Field({label,children}:{label:string;children:ReactNode}) {return <label className="ws-field"><span>{label}</span>{children}</label>;}
function Action({children,onClick,secondary=false,type="button",disabled=false}:{children:ReactNode;onClick?:()=>void;secondary?:boolean;type?:"button"|"submit";disabled?:boolean}) {
 return <button type={type} disabled={disabled} onClick={onClick} className={"ws-action "+(secondary?"secondary":"")}>{children}</button>;
}
export default function Workspace({role}:{role:Role}) {
 const router=useRouter();
 const [data,setData]=useState<WorkspaceData>(initialData);
 const [loaded,setLoaded]=useState(false);
 const [view,setView]=useState("Overview");
 const [selected,setSelected]=useState<string|null>(null);
 const [persona,setPersona]=useState("Reviewer B");
 const [chairTrack,setChairTrack]=useState("Digital Inclusion");
 const [filter,setFilter]=useState("All programmes");
 const [notice,setNotice]=useState("");
 const [search,setSearch]=useState("");
 useEffect(()=>{try {const raw=localStorage.getItem(storageKey);if(raw)setData({...initialData(),...JSON.parse(raw)} as WorkspaceData);}catch{} setLoaded(true);},[]);
 useEffect(()=>{if(loaded) {try{localStorage.setItem(storageKey,JSON.stringify(data));}catch{}}},[data,loaded]);
 const roleInfo=roles.find(r=>r.id===role)!;
 const visible=useMemo(()=>data.papers.filter(p=>{
  if(role==="reviewer") return p.assignments.some(a=>a.reviewer===persona);
  if(role==="chair") return p.programme==="AICIC"&&p.track===chairTrack;
  if(role==="editor") return p.programme==="AJIC";
  return true;
 }),[data.papers,role,persona,chairTrack]);
 const paper=visible.find(p=>p.id===selected);
 const filtered=visible.filter(p=>(filter==="All programmes"||p.programme===filter)&&(p.title+" "+p.id).toLowerCase().includes(search.toLowerCase()));
 function updatePaper(id:string,event:string,change:(p:Paper)=>Paper) {
  setData(d=>({...d,papers:d.papers.map(p=>p.id===id?{...change(p),updated:today(),history:[...p.history,event]}:p),activity:[event+" · "+id,...d.activity]}));
  setNotice(event);
 }
 function go(v:string) {setView(v);setSelected(null);setNotice("");setSearch("");setFilter("All programmes");}
 function open(id:string) {setSelected(id);setNotice("");}
 function createPaper(e:FormEvent<HTMLFormElement>) {
  e.preventDefault();const f=new FormData(e.currentTarget);
  const programme=f.get("programme") as Programme;const file=f.get("file") as File;
  const prefix=programme==="AICIC"?"AICIC27-":"AJIC-";
  let number=50+data.papers.length;
  while(data.papers.some(p=>p.id===prefix+String(number).padStart(4,"0")))number++;
  const id=prefix+String(number).padStart(4,"0");
  const p:Paper={id,title:String(f.get("title")).trim(),programme,category:String(f.get("category")),track:String(f.get("track")),abstract:String(f.get("abstract")),keywords:String(f.get("keywords")),coauthors:String(f.get("coauthors")),author:data.profiles.author.name,stage:"Screening",updated:today(),deadline:data.deadlines[programme],manuscript:file.name,versions:[file.name],assignments:[],reviews:[],history:["Submission received"]};
  setData(d=>({...d,papers:[p,...d.papers],activity:["Submission received · "+id,...d.activity]}));
  setView("Submissions");setSelected(id);setNotice("Submission recorded in the sample workspace.");
 }
 function exportReport() {
  const rows=[["Reference","Programme","Title","Stage"],...data.papers.map(p=>[p.id,p.programme,p.title,p.stage])];
  const csv=rows.map(r=>r.map(v=>'"'+v.replaceAll('"','""')+'"').join(",")).join("\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));const a=document.createElement("a");a.href=url;a.download="sample-submission-report.csv";a.click();URL.revokeObjectURL(url);
 }
 function list(items:Paper[]) {
  return <div className="ws-table-wrap"><table className="ws-table"><thead><tr><th>Manuscript</th><th>Programme</th><th>Status</th><th>Updated</th><th><span className="sr-only">Open</span></th></tr></thead>
   <tbody>{items.map(p=><tr key={p.id}><td><strong>{p.title}</strong><small>{p.id} · {p.category}</small></td><td>{p.programme==="AICIC"?"AICIC 2027":"AJIC"}</td><td><Badge>{p.stage}</Badge></td><td>{dateLabel(p.updated)}</td><td><button className="ws-link" onClick={()=>open(p.id)}>Open →</button></td></tr>)}</tbody></table>{!items.length&&<p className="ws-empty">No matching records.</p>}</div>;
 }
 function detail(p:Paper) {
  const assignment=p.assignments.find(a=>a.reviewer===persona);
  const manage=role==="chair"||role==="editor";
  return <><button className="ws-back" onClick={()=>{setSelected(null);setNotice("");}}>← Back to {view.toLowerCase()}</button>
   <Panel title={p.title} subtitle={p.id+" · "+p.programme+" · "+p.category}>
    <div className="ws-detail-meta"><Badge>{p.stage}</Badge><span>Track · {p.track}</span><span>Updated · {dateLabel(p.updated)}</span><span>Deadline · {dateLabel(p.deadline)} · 17:00 WAT / 16:00 UTC</span></div>
    <h3>Abstract</h3><p>{p.abstract}</p><p className="ws-muted">Keywords · {p.keywords}</p>
    <div className="ws-file"><Icon name="Submissions"/><div><strong>{p.manuscript}</strong><small>Sample file record · {p.versions.length} version(s)</small></div></div>
    {p.decisionMessage&&role==="author"&&<div className="ws-callout"><strong>{p.stage==="Corrections requested"?"Screening feedback":"Decision"} · {p.decision||p.stage}</strong><p>{p.decisionMessage}</p></div>}
   </Panel>
   {role==="author"&&p.decision&&<Panel title="Decision response" subtitle="Record a response to the latest decision.">
    <form onSubmit={e=>{e.preventDefault();const response=String(new FormData(e.currentTarget).get("response"));updatePaper(p.id,"Author response recorded",q=>({...q,response}));}}>
     <Field label="Your response"><textarea name="response" required defaultValue={p.response||""}/></Field><Action type="submit" secondary>Save response</Action>
    </form>
   </Panel>}
   {role==="author"&&["Corrections requested","Revision requested","Accepted"].includes(p.stage)&&<Panel title={p.stage==="Accepted"?"Submit final files":p.stage==="Corrections requested"?"Correct submission":"Respond to decision"} subtitle="Record a response and select a file for the sample record.">
    <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const file=(f.get("file") as File).name;updatePaper(p.id,p.stage==="Accepted"?"Final file recorded":"Revision submitted",q=>({...q,response:String(f.get("response")),stage:p.stage==="Accepted"?"Final files received":p.stage==="Corrections requested"?"Screening":"In review",finalFile:p.stage==="Accepted"?file:q.finalFile,manuscript:p.stage==="Accepted"?q.manuscript:file,versions:p.stage==="Accepted"?q.versions:[...q.versions,file],round:p.stage==="Revision requested"?(q.round||1)+1:q.round,decision:p.stage==="Accepted"?q.decision:undefined,decisionMessage:p.stage==="Accepted"?q.decisionMessage:undefined}));}}>
     <Field label="Response"><textarea name="response" required placeholder="Describe the changes or final materials."/></Field>
     <Field label="Manuscript file"><input name="file" type="file" required accept=".doc,.docx,.pdf"/></Field>
     <Action type="submit">{p.stage==="Accepted"?"Record final file":"Submit revision"}</Action>
    </form>
   </Panel>}
   {role==="reviewer"&&assignment&&<Panel title="Assignment response" subtitle={"Responding as "+persona}>
    <Badge>{assignment.response}</Badge>
    {assignment.response==="Invited"&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const response=f.get("response") as "Accepted"|"Declined"|"Conflict";updatePaper(p.id,"Assignment "+response.toLowerCase(),q=>{const next={...q,assignments:q.assignments.map(a=>a.reviewer===persona?{...a,response,conflictNote:String(f.get("note"))}:a)};return {...next,stage:q.stage==="In review"?reviewStage(next,data.policies[q.programme].target):q.stage};});}}>
     <Field label="Declaration"><select name="response" defaultValue="Accepted"><option value="Accepted">Accept · no known conflict</option><option value="Declined">Decline assignment</option><option value="Conflict">Declare a conflict</option></select></Field>
     <Field label="Note to Chair or Editor"><textarea name="note" placeholder="Add context if needed."/></Field><Action type="submit">Record response</Action>
    </form>}
    {assignment.response==="Accepted"&&!p.reviews.some(r=>r.reviewer===persona&&(r.round||1)===(p.round||1))&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const review={reviewer:persona,scores:data.policies[p.programme].criteria.split(",").map(c=>Number(f.get(c.trim()))),authorComments:String(f.get("authorComments")),chairComments:String(f.get("chairComments")),recommendation:f.get("recommendation") as Decision,submitted:today(),round:p.round||1,criteriaLabels:data.policies[p.programme].criteria.split(",").map(x=>x.trim()).filter(Boolean)};updatePaper(p.id,"Review submitted by "+persona,q=>{const next={...q,reviews:[...q.reviews,review]};return {...next,stage:reviewStage(next,data.policies[q.programme].target)};});}}>
     <h3>Structured review</h3><div className="ws-score-grid">{data.policies[p.programme].criteria.split(",").map(x=>x.trim()).filter(Boolean).map(c=><Field key={c} label={c}><select name={c} defaultValue="3">{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></Field>)}</div>
     <Field label="Comments for author"><textarea name="authorComments" required/></Field><Field label="Confidential comments for Chair or Editor"><textarea name="chairComments"/></Field>
     <Field label="Recommendation"><select name="recommendation">{decisions.map(d=><option key={d}>{d}</option>)}</select></Field><Action type="submit">Submit review</Action>
    </form>}
    {p.reviews.filter(r=>r.reviewer===persona).map(r=><div className="ws-callout" key={r.reviewer}><strong>Round {r.round||1} · {r.recommendation}</strong><p>{r.authorComments}</p></div>)}
   </Panel>}
   {manage&&<Panel title={role==="chair"?"Track review actions":"Editorial actions"} subtitle="Record the next academic step for this manuscript.">
    {p.stage==="Screening"&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const outcome=String(f.get("outcome"));const note=String(f.get("note"));updatePaper(p.id,"Screening: "+outcome+(note?" · "+note:""),q=>({...q,stage:outcome==="Complete and in scope"?"In review":"Corrections requested",decisionMessage:note}));}}>
     <Field label="Completeness and scope"><select name="outcome"><option>Complete and in scope</option><option>Return for correction</option><option>Clarify scope with author</option></select></Field>
     <Field label="Screening notes"><textarea name="note" placeholder="Explain any corrections required."/></Field><Action type="submit">Record screening</Action>
    </form>}
    {["In review","Recommendation"].includes(p.stage)&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const reviewer=String(f.get("reviewer"));updatePaper(p.id,"Reviewer invited: "+reviewer,q=>({...q,stage:q.stage==="Recommendation"?"In review":q.stage,assignments:[...q.assignments.filter(a=>a.reviewer!==reviewer),{reviewer,response:"Invited"}]}));}}>
     <Field label="Assign reviewer"><select name="reviewer" required defaultValue=""><option value="" disabled>Select a reviewer</option>{data.people.filter(person=>person.role==="reviewer"&&!p.assignments.some(a=>a.reviewer===person.name&&["Invited","Accepted"].includes(a.response))).map(person=><option key={person.id}>{person.name}</option>)}</select></Field>
     <Action type="submit" secondary>Record invitation</Action>
    </form>}
    {p.assignments.length>0&&<><h3>Assignments</h3>{p.assignments.map((a,i)=><div className="ws-inline" key={i}><span>{a.reviewer}</span><Badge>{a.response}</Badge></div>)}</>}
    {p.reviews.length>0&&<><h3>Review summaries</h3>{p.reviews.map(r=><div className="ws-callout" key={r.reviewer}><strong>{r.reviewer} · Round {r.round||1} · {r.recommendation}</strong><p>{r.authorComments}</p>{r.chairComments&&<p className="ws-muted">Editorial note · {r.chairComments}</p>}
     <p className="ws-muted">{r.scores.map((v,i)=>(r.criteriaLabels?.[i]||criteria[i]||"Criterion")+" "+v+"/5").join(" · ")}</p></div>)}</>}
    {p.stage==="Recommendation"&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const rec=String(f.get("recommendation"));updatePaper(p.id,role==="chair"?"Chair recommendation recorded":"Editorial decision recorded",q=>role==="chair"?{...q,recommendation:rec,rationale:String(f.get("rationale")),stage:"Decision recorded"}:{...q,decision:rec as Decision,decisionMessage:String(f.get("rationale")),decisionHistory:[...(q.decisionHistory||[]),{decision:rec as Decision,message:String(f.get("rationale")),recorded:today()}],stage:rec==="Accept"?"Accepted":rec==="Reject"?"Rejected":"Revision requested"});}}>
     <Field label={role==="chair"?"Chair recommendation":"Editorial decision"}><select name="recommendation">{decisions.map(d=><option key={d}>{d}</option>)}</select></Field>
     <Field label="Rationale"><textarea name="rationale" required/></Field><Action type="submit">{role==="chair"?"Record recommendation":"Record editorial decision"}</Action>
    </form>}
   </Panel>}
   {role==="admin"&&p.programme==="AICIC"&&p.stage==="Decision recorded"&&<Panel title="Record committee decision" subtitle={p.recommendation+" · "+p.rationale}>
    <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const decision=f.get("decision") as Decision;updatePaper(p.id,"Committee decision recorded",q=>({...q,decision,decisionMessage:String(f.get("message")),decisionHistory:[...(q.decisionHistory||[]),{decision,message:String(f.get("message")),recorded:today()}],stage:decision==="Accept"?"Accepted":decision==="Reject"?"Rejected":"Revision requested"}));}}>
     <Field label="Committee decision"><select name="decision">{decisions.map(d=><option key={d}>{d}</option>)}</select></Field><Field label="Message to author"><textarea name="message" required/></Field><Action type="submit">Record decision</Action>
    </form>
   </Panel>}
   {role!=="reviewer"&&(p.decisionHistory?.length||0)>0&&<Panel title="Decision history">{p.decisionHistory?.map((d,i)=><div className="ws-callout" key={i}><strong>{d.decision} · {dateLabel(d.recorded)}</strong><p>{d.message}</p></div>)}</Panel>}
   <Panel title="Activity history"><ol className="ws-timeline">{p.history.map((h,i)=><li key={i}>{h}</li>)}</ol></Panel>
  </>;
 }
 const [newProgramme,setNewProgramme]=useState<Programme>("AICIC");
 const [trackName,setTrackName]=useState("");
 function addActivity(message:string,change:(d:WorkspaceData)=>WorkspaceData) {
  setData(d=>({...change(d),activity:[message,...d.activity]}));setNotice(message);
 }
 function newForm() {
  return <Panel title="New submission" subtitle="Enter fictional manuscript details to explore the submission journey.">
   <form onSubmit={createPaper} className="ws-form">
    <div className="ws-form-grid">
     <Field label="Programme"><select name="programme" value={newProgramme} onChange={e=>setNewProgramme(e.target.value as Programme)}><option>AICIC</option><option>AJIC</option></select></Field>
     <Field label="Category"><select name="category" key={newProgramme}>{(newProgramme==="AICIC"?["Full paper","Short paper"]:["Research article","Review paper","Case study","Policy brief"]).map(x=><option key={x}>{x}</option>)}</select></Field>
    </div>
    <Field label={newProgramme==="AICIC"?"Conference track":"Subject area"}><select name="track">{data.tracks.map(t=><option key={t}>{t}</option>)}</select></Field>
    <div className="ws-form-grid"><Field label="Author"><input value={data.profiles.author.name} readOnly/></Field><Field label="Co-authors (optional)"><input name="coauthors" placeholder="Names of contributing authors"/></Field></div>
    <Field label="Manuscript title"><input name="title" required maxLength={200}/></Field>
    <Field label="Abstract"><textarea name="abstract" required rows={5}/></Field>
    <Field label="Keywords"><input name="keywords" required placeholder="Separate keywords with commas"/></Field>
    <Field label="Manuscript file"><input name="file" type="file" required accept=".doc,.docx,.pdf"/></Field>
    <label className="ws-check"><input type="checkbox" required/> I confirm this sample manuscript is original.</label>
    <Action type="submit">Record sample submission</Action>
   </form>
  </Panel>;
 }
 function profileView() {
  const profile=data.profiles[role];
  return <Panel title="Workspace profile" subtitle="Edit the fictional profile used in this design workspace.">
   <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const profile={name:String(f.get("name")).trim(),affiliation:String(f.get("affiliation")),country:String(f.get("country")),orcid:String(f.get("orcid"))};addActivity("Sample profile updated",d=>({...d,profiles:{...d.profiles,[role]:profile}}));}}>
    <Field label="Display name"><input name="name" required defaultValue={profile.name}/></Field>
    <div className="ws-form-grid"><Field label="Affiliation"><input name="affiliation" required defaultValue={profile.affiliation}/></Field><Field label="Country"><input name="country" required defaultValue={profile.country}/></Field></div>
    <Field label="ORCID (optional)"><input name="orcid" defaultValue={profile.orcid}/></Field>
    <Action type="submit">Save profile</Action>
   </form>
  </Panel>;
 }
 function adminView() {
  if(view==="People")return <Panel title="People" subtitle="Manage sample programme participants.">
   {data.people.map(p=><div className="ws-inline" key={p.id}><strong>{p.name}</strong><Badge>{roles.find(r=>r.id===p.role)?.label||p.role}</Badge></div>)}
   <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const name=String(f.get("name")).trim();const r=f.get("role") as Role;if(!name||data.people.some(p=>p.name===name)){setNotice("Use a unique sample name.");return;}addActivity("Sample participant added: "+name,d=>({...d,people:[...d.people,{id:"person-"+Date.now(),name,role:r}]}));e.currentTarget.reset();}}>
    <div className="ws-form-grid"><Field label="Sample name"><input name="name" required/></Field><Field label="Role"><select name="role">{roles.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></Field></div>
    <Action type="submit">Add participant</Action>
   </form>
  </Panel>;
  if(view==="Programmes")return <Panel title="Programmes and tracks" subtitle="Maintain the sample subject and track list.">
   <div className="ws-inline"><strong>AICIC 2027</strong><Badge>Conference</Badge></div><div className="ws-inline"><strong>AJIC</strong><Badge>Journal</Badge></div>
   <h3>Tracks and subject areas</h3>{data.tracks.map(t=><div className="ws-inline" key={t}>{t}</div>)}
   <form onSubmit={e=>{e.preventDefault();const name=String(new FormData(e.currentTarget).get("track")).trim();if(!name||data.tracks.includes(name)){setNotice("Enter a new track name.");return;}addActivity("Track added: "+name,d=>({...d,tracks:[...d.tracks,name]}));e.currentTarget.reset();}}>
    <Field label="New track or subject area"><input name="track" required/></Field><Action type="submit">Add to list</Action>
   </form>
  </Panel>;
  if(view==="Review policies")return <Panel title="Review policies" subtitle="Record the proposed settings for each programme.">
   {(["AICIC","AJIC"] as const).map(pr=><form key={pr} className="ws-policy" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const target=Number(f.get("target"));const names=String(f.get("criteria")).split(",").map(x=>x.trim()).filter(Boolean);if(!names.length){setNotice("Enter at least one criterion.");return;}addActivity(pr+" review policy updated",d=>({...d,policies:{...d.policies,[pr]:{target,anonymity:String(f.get("anonymity")),criteria:names.join(", ")}}}));}}>
    <h3>{pr}</h3><div className="ws-form-grid"><Field label="Review target"><input type="number" name="target" min="1" max="5" required defaultValue={data.policies[pr].target}/></Field>
    <Field label="Anonymity model"><select name="anonymity" defaultValue={data.policies[pr].anonymity}><option>Committee to confirm</option><option>Double anonymous</option><option>Single anonymous</option><option>Open</option></select></Field></div>
    <Field label="Review criteria"><input name="criteria" required defaultValue={data.policies[pr].criteria}/></Field><Action type="submit">Save {pr} policy</Action>
   </form>)}
  </Panel>;
  if(view==="Deadlines")return <Panel title="Programme deadlines" subtitle="Dates are shown in WAT (UTC+1). Sample time is 17:00 WAT / 16:00 UTC.">
   <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);addActivity("Programme deadlines updated",d=>({...d,deadlines:{AICIC:String(f.get("AICIC")),AJIC:String(f.get("AJIC"))}}));}}>
    {(["AICIC","AJIC"] as const).map(p=><Field label={p+" deadline"} key={p}><input type="date" name={p} defaultValue={data.deadlines[p]} required/></Field>)}
    <Action type="submit">Save deadlines</Action>
   </form>
  </Panel>;
  if(view==="Notifications")return <Panel title="Notifications" subtitle="Edit sample decision templates and review activity. No email is sent from this workspace.">
   {(["AICIC","AJIC"] as const).map(pr=><form key={pr} className="ws-policy" onSubmit={e=>{e.preventDefault();const message=String(new FormData(e.currentTarget).get("template"));addActivity(pr+" notification template updated",d=>({...d,templates:{...d.templates,[pr]:message}}));}}>
    <Field label={pr+" decision notification"}><textarea name="template" required defaultValue={data.templates[pr]}/></Field><Action type="submit" secondary>Save template</Action>
   </form>)}
   <h3>Activity</h3><ol className="ws-timeline">{data.activity.map((a,i)=><li key={i}>{a}</li>)}</ol>
  </Panel>;
  if(view==="Reports")return <Panel title="Submission report" subtitle="Current sample records by programme and stage.">
   {(["AICIC","AJIC"] as const).map(pr=><div className="ws-inline" key={pr}><strong>{pr}</strong><span>{data.papers.filter(p=>p.programme===pr).length} submissions</span></div>)}
   <h3>By status</h3>{[...new Set(data.papers.map(p=>p.stage))].map(stage=><div className="ws-inline" key={stage}><Badge>{stage}</Badge><strong>{data.papers.filter(p=>p.stage===stage).length}</strong></div>)}
   <div className="ws-actions"><Action onClick={exportReport}>Download CSV report</Action></div>
  </Panel>;
  if(view==="Activity")return <Panel title="Administrative activity" subtitle="Changes recorded in this sample workspace."><ol className="ws-timeline">{data.activity.map((a,i)=><li key={i}>{a}</li>)}</ol></Panel>;
  return null;
 }
 const count=(fn:(p:Paper)=>boolean)=>visible.filter(fn).length;
 const metrics=role==="reviewer"?[
  ["Invitations",String(count(p=>p.assignments.some(a=>a.reviewer===persona&&a.response==="Invited"))),"Awaiting response"],
  ["Reviews due",String(count(p=>p.assignments.some(a=>a.reviewer===persona&&a.response==="Accepted")&&!p.reviews.some(r=>r.reviewer===persona&&(r.round||1)===(p.round||1)))),"Accepted assignments"],
  ["Completed",String(count(p=>p.reviews.some(r=>r.reviewer===persona&&(r.round||1)===(p.round||1)))),"Submitted reviews"]
 ]:role==="chair"||role==="editor"?[
  ["Manuscripts",String(visible.length),"In this workspace"],
  ["Screening",String(count(p=>p.stage==="Screening")),"Initial assessment"],
  ["Ready for consideration",String(count(p=>p.stage==="Recommendation")),"Reviews available"]
 ]:[
  ["Submissions",String(visible.length),"In this workspace"],
  ["In review",String(count(p=>p.stage==="In review")),"Awaiting assessments"],
  ["Action required",String(count(p=>["Screening","Corrections requested","Recommendation","Revision requested","Accepted","Decision recorded"].includes(p.stage))),"Items to consider"]
 ];
 const overview=view==="Overview";
 const lists=["Submissions","Assignments","Review history","Track submissions","Reviewer assignments","Recommendations","Editorial queue","Decisions"];
 let listItems=filtered;
 if(view==="Review history")listItems=filtered.filter(p=>p.reviews.some(r=>r.reviewer===persona));
 if(view==="Recommendations")listItems=filtered.filter(p=>["Recommendation","Decision recorded"].includes(p.stage));
 if(view==="Decisions")listItems=filtered.filter(p=>!!p.decision||p.stage==="Recommendation");
 const title=paper?"Manuscript details":overview?(role==="author"?"My submissions":role==="reviewer"?"Review workspace":role==="chair"?"Track workspace":role==="editor"?"Editorial workspace":"Platform administration"):view;
 return <div className="ws">
  <aside className="ws-sidebar">
   <Link href="/" className="ws-logo"><img src="/abbacomms.jpeg" alt="AbbaComms"/></Link>
   <div className="ws-sidebar-label">SCHOLARLY PORTAL</div>
   <nav aria-label="Workspace navigation">{navigation[role].map(v=><button key={v} className={view===v?"selected":""} onClick={()=>go(v)}><Icon name={v}/>{v}</button>)}</nav>
   <div className="ws-person"><div className="ws-avatar">SA</div><div><strong>{data.profiles[role].name}</strong><small>{roleInfo.label} · Sample</small></div></div>
  </aside>
  <div className="ws-main">
   <header className="ws-top"><Link href="/">← Portal home</Link><div className="ws-role-select"><label htmlFor="role-switch">Workspace</label><select id="role-switch" value={role} onChange={e=>router.push("/workspace/"+e.target.value)}>{roles.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></div></header>
   <main className="ws-content">
    <div className="ws-heading"><div><div className="ws-overline">{roleInfo.label} workspace</div><h1>{title}</h1><p>{paper?paper.id+" · "+paper.programme:roleInfo.description}</p></div>
     {role==="author"&&overview&&<Action onClick={()=>go("New submission")}>+ New submission</Action>}
    </div>
    <div className="ws-demo">Design workspace · Fictional records only. File selections record names locally and do not upload files.</div>
    {notice&&<div className="ws-notice" role="status">{notice}</div>}
    {role==="chair"&&<div className="ws-persona"><label htmlFor="track-persona">Sample track</label><select id="track-persona" value={chairTrack} onChange={e=>{setChairTrack(e.target.value);setSelected(null);setNotice("");}}>{data.tracks.map(t=><option key={t}>{t}</option>)}</select></div>}
    {role==="reviewer"&&<div className="ws-persona"><label htmlFor="persona">Sample reviewer</label><select id="persona" value={persona} onChange={e=>{setPersona(e.target.value);setSelected(null);setNotice("");}}>{data.people.filter(p=>p.role==="reviewer").map(p=><option key={p.id}>{p.name}</option>)}</select></div>}
    {paper?detail(paper):<>
     {overview&&<>
      <div className="ws-metrics">{metrics.map(([l,v,c])=><div className="ws-metric" key={l}><span>{l}</span><strong>{v}</strong><small>{c}</small></div>)}</div>
      <Panel title={role==="reviewer"?"Assigned manuscripts":role==="chair"?chairTrack+" track":role==="editor"?"Editorial queue":"Recent submissions"} subtitle="Open a manuscript to view its details and available actions.">{list(visible.slice(0,5))}</Panel>
      {role==="admin"&&<Panel title="Operations"><div className="ws-shortcuts">{navigation.admin.slice(2).map(v=><Action key={v} secondary onClick={()=>go(v)}>{v} →</Action>)}</div></Panel>}
     </>}
     {view==="New submission"&&newForm()}
     {view==="Profile"&&profileView()}
     {lists.includes(view)&&<Panel title={view} subtitle="Filter the sample records by programme or reference.">
      <div className="ws-filters"><input aria-label="Search manuscripts" placeholder="Search title or reference" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Filter by programme" value={filter} onChange={e=>setFilter(e.target.value)}><option>All programmes</option><option>AICIC</option><option>AJIC</option></select></div>{list(listItems)}
     </Panel>}
     {role==="admin"&&adminView()}
     {role==="author"&&view==="Activity"&&<Panel title="Submission activity"><ol className="ws-timeline">{visible.flatMap(p=>p.history.map(h=>p.id+" · "+h)).map((a,i)=><li key={i}>{a}</li>)}</ol></Panel>}
    </>}
   </main>
  </div>
 </div>;
}
