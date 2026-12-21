"use client";
import { useEffect, useState } from "react";
import { addProgrammeOption, dateLabel, deadlineReference, notificationPreview, type Paper, type Programme, type ProgrammeOptions, type WorkspaceData } from "../../lib/workspace-data";

const programmes:Programme[]=["AICIC","AJIC"];
function OptionsEditor({programme,options,papers,onChange}:{programme:Programme;options:ProgrammeOptions;papers:Paper[];onChange:(options:ProgrammeOptions,message:string)=>void}) {
 const [error,setError]=useState("");
 function add(kind:"topics"|"categories",form:HTMLFormElement) {
  const value=String(new FormData(form).get("value")).trim();
  try {onChange(addProgrammeOption(options,kind,value),programme+" "+kind+" updated");setError("");form.reset();} catch {setError("Enter a unique, non-empty name.");}
 }
 function remove(kind:"topics"|"categories",value:string) {
  if(options[kind].length<=1||papers.some(p=>(kind==="topics"?p.track:p.category)===value)) {setError("This option is in use or is the last option.");return;}
  onChange({...options,[kind]:options[kind].filter(x=>x!==value)},programme+" "+kind+" updated");setError("");
 }
 return <section className="ws-panel"><div className="ws-panel-head"><h2>{programme} options</h2><p>{programme==="AICIC"?"Conference tracks and paper categories":"Journal subject areas and article categories"}</p></div>
  {(["topics","categories"] as const).map(kind=><div className="ws-policy" key={kind}><h3>{kind==="categories"?"Submission categories":programme==="AICIC"?"Tracks":"Subject areas"}</h3>
   {options[kind].map(value=><div className="ws-inline" key={value}><span>{value}</span><button className="ws-link" type="button" disabled={options[kind].length<=1||papers.some(p=>(kind==="topics"?p.track:p.category)===value)} onClick={()=>remove(kind,value)}>Remove</button></div>)}
   <form onSubmit={e=>{e.preventDefault();add(kind,e.currentTarget);}}><label className="ws-field"><span>Add {kind==="categories"?"category":"topic"}</span><input name="value" required/></label><button className="ws-action secondary">Add option</button></form>
  </div>)}
  {error&&<p role="status">{error}</p>}
 </section>;
}
function DeadlineEditor({programme,date,time,onSave}:{programme:Programme;date:string;time:string;onSave:(date:string,time:string)=>void}) {
 const [day,setDay]=useState(date);const [clock,setClock]=useState(time);
 const [zone,setZone]=useState("");
 useEffect(()=>{setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);},[]);
 const valid=!!day&&!!clock;
 const ref=valid?deadlineReference(day,clock):null;
 return <section className="ws-panel"><div className="ws-panel-head"><h2>{programme} deadline</h2><p>Set the submission deadline in West Africa Time.</p></div>
  <form onSubmit={e=>{e.preventDefault();onSave(day,clock);}}><div className="ws-form-grid">
   <label className="ws-field"><span>Date in WAT</span><input type="date" required value={day} onChange={e=>setDay(e.target.value)}/></label>
   <label className="ws-field"><span>Time in WAT (UTC+1)</span><input type="time" required value={clock} onChange={e=>setClock(e.target.value)}/></label>
  </div>{ref&&<p className="ws-muted">{dateLabel(day)} · {ref.wat} WAT / {dateLabel(ref.utcDate)} · {ref.utc} UTC</p>}
  {ref&&zone&&<p className="ws-muted">Local time · {new Date(ref.instant).toLocaleString(undefined,{timeZone:zone})} ({zone})</p>}
  <button className="ws-action">Save {programme} deadline</button></form>
 </section>;
}
function NotificationEditor({programme,data,onSave}:{programme:Programme;data:WorkspaceData;onSave:(template:string)=>void}) {
 const [template,setTemplate]=useState(data.templates[programme]);
 const papers=data.papers.filter(p=>p.programme===programme);
 const [id,setId]=useState(papers[0]?.id||"");
 const paper=papers.find(p=>p.id===id);
 const preview=paper?notificationPreview(paper,template):null;
 return <section className="ws-panel"><div className="ws-panel-head"><h2>{programme} notification</h2><p>Draft a decision message and preview it with a sample record.</p></div>
  <form onSubmit={e=>{e.preventDefault();onSave(template.trim());}}>
   <label className="ws-field"><span>Decision message</span><textarea required value={template} onChange={e=>setTemplate(e.target.value)}/></label>
   <button className="ws-action" disabled={!template.trim()}>Save template</button>
  </form>
  <label className="ws-field"><span>Preview manuscript</span><select value={id} onChange={e=>setId(e.target.value)}>{papers.map(p=><option key={p.id} value={p.id}>{p.id} · {p.title}</option>)}</select></label>
  {preview&&<div className="author-email"><strong>Subject</strong> {preview.subject}<hr/><p className="admin-message">{preview.body}</p></div>}
  <p className="ws-muted">Preview only. No email is sent.</p>
 </section>;
}
export default function AdminOperations({view,data,onOptions,onDeadline,onTemplate,onExport}:{view:string;data:WorkspaceData;onOptions:(programme:Programme,options:ProgrammeOptions,message:string)=>void;onDeadline:(programme:Programme,date:string,time:string)=>void;onTemplate:(programme:Programme,template:string)=>void;onExport:(papers:Paper[])=>void}) {
 const [programme,setProgramme]=useState<Programme|"All">("All");
 const [stage,setStage]=useState("All");
 const stages=[...new Set(data.papers.map(p=>p.stage))];
 const papers=data.papers.filter(p=>(programme==="All"||p.programme===programme)&&(stage==="All"||p.stage===stage));
 if(view==="Programmes")return <>{programmes.map(pr=><OptionsEditor key={pr} programme={pr} options={data.programmeOptions[pr]} papers={data.papers.filter(p=>p.programme===pr)} onChange={(options,message)=>onOptions(pr,options,message)}/>)}</>;
 if(view==="Deadlines")return <>{programmes.map(pr=><DeadlineEditor key={pr} programme={pr} date={data.deadlines[pr]} time={data.deadlineTimes[pr]} onSave={(date,time)=>onDeadline(pr,date,time)}/>)}</>;
 if(view==="Notifications")return <>{programmes.map(pr=><NotificationEditor key={pr} programme={pr} data={data} onSave={template=>onTemplate(pr,template)}/>)}</>;
 if(view==="Reports")return <section className="ws-panel"><div className="ws-panel-head"><h2>Submission report</h2><p>Filter fictional records by programme and stage.</p></div>
  <div className="ws-form-grid"><label className="ws-field"><span>Programme</span><select value={programme} onChange={e=>setProgramme(e.target.value as Programme|"All")}><option>All</option>{programmes.map(pr=><option key={pr}>{pr}</option>)}</select></label>
   <label className="ws-field"><span>Stage</span><select value={stage} onChange={e=>setStage(e.target.value)}><option>All</option>{stages.map(s=><option key={s}>{s}</option>)}</select></label></div>
  <div className="ws-callout"><strong>{papers.length} matching submissions</strong></div>
  {stages.map(s=><div className="ws-inline" key={s}><span>{s}</span><strong>{papers.filter(p=>p.stage===s).length}</strong></div>)}
  <button className="ws-action" onClick={()=>onExport(papers)}>Download filtered CSV</button>
 </section>;
 if(view==="Activity")return <section className="ws-panel"><div className="ws-panel-head"><h2>Administrative activity</h2><p>Changes made in this sample administration workspace.</p></div>
  {!data.adminEvents.length&&<p className="ws-muted">No administrative changes recorded yet.</p>}
  {data.adminEvents.map((event,i)=><div className="ws-inline" key={i}><span>{event.action}{event.reference?" · "+event.reference:""}</span><small>{new Date(event.at).toLocaleString()}</small></div>)}
 </section>;
 return null;
}
