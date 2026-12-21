"use client";
import { useState } from "react";
import type { Profile, Programme, ProgrammeOptions } from "../../lib/workspace-data";

function Field({label,children}:{label:string;children:React.ReactNode}) {
 return <label className="ws-field"><span>{label}</span>{children}</label>;
}
export default function AuthorSubmission({profile,options,onConfirm,onCancel}:{profile:Profile;options:Record<Programme,ProgrammeOptions>;onConfirm:(form:FormData)=>void;onCancel:()=>void}) {
 const [programme,setProgramme]=useState<Programme>("AICIC");
 const [review,setReview]=useState<FormData|null>(null);
 function prepare(e:React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  setReview(new FormData(e.currentTarget));
 }
 const file=review?.get("file") as File|undefined;
 return <section className="ws-panel">
  <div className="ws-panel-head"><div className="ws-overline">Author submission</div><h2>{review?"Review your submission":"Manuscript details"}</h2>
   <p>{review?"Check the details before recording this sample submission.":"Choose a programme and enter the details of your fictional manuscript."}</p></div>
  <div className="author-steps" aria-label="Submission progress"><span className={!review?"current":"complete"}>1. Details</span><span className={review?"current":""}>2. Review</span><span>3. Receipt</span></div>
  <div hidden={!!review}>
   <form onSubmit={prepare}>
    <div className="ws-form-grid">
     <Field label="Programme"><select name="programme" value={programme} onChange={e=>setProgramme(e.target.value as Programme)}><option value="AICIC">AICIC 2027 Conference</option><option value="AJIC">AJIC Journal</option></select></Field>
     <Field label="Category"><select name="category" key={programme}>{options[programme].categories.map(x=><option key={x}>{x}</option>)}</select></Field>
    </div>
    <Field label={programme==="AICIC"?"Conference track":"Journal subject area"}><select name="track" key={programme} required>{options[programme].topics.map(t=><option key={t}>{t}</option>)}</select></Field>
    <div className="ws-form-grid"><Field label="Author"><input value={profile.name} readOnly/></Field><Field label="Contact email (fictional)"><input name="email" type="email" required placeholder="author@example.org"/></Field></div>
    <Field label="Co-authors (optional)"><input name="coauthors" placeholder="Names of contributing authors"/></Field>
    <Field label="Manuscript title"><input name="title" required maxLength={200}/></Field>
    <Field label="Abstract"><textarea name="abstract" required rows={5}/></Field>
    <div className="ws-form-grid"><Field label="Keywords"><input name="keywords" required placeholder="Separate with commas"/></Field><Field label="Word count"><input name="wordCount" type="number" min="1" required/></Field></div>
    <Field label="Manuscript file"><input name="file" type="file" required accept=".doc,.docx,.pdf"/></Field>
    <p className="ws-muted">This demonstration records the filename only.</p>
    <label className="ws-check"><input type="checkbox" required/> I confirm this sample manuscript is original.</label>
    <div className="ws-actions"><button className="ws-action" type="submit">Review details</button><button className="ws-action secondary" type="button" onClick={onCancel}>Cancel</button></div>
   </form>
  </div>
  {review&&<><dl className="author-summary">
   {[["Programme",review.get("programme")],["Category",review.get("category")],["Track or subject",review.get("track")],["Author",profile.name],["Contact email",review.get("email")],["Co-authors",review.get("coauthors")],["Title",review.get("title")],["Abstract",review.get("abstract")],["Keywords",review.get("keywords")],["Word count",review.get("wordCount")],["File",file?.name]].filter(([,v])=>!!v).map(([k,v])=><div key={String(k)}><dt>{String(k)}</dt><dd>{String(v)}</dd></div>)}
  </dl><div className="ws-actions"><button className="ws-action" onClick={()=>onConfirm(review)}>Record sample submission</button><button className="ws-action secondary" onClick={()=>setReview(null)}>Back to details</button></div></>}
 </section>;
}
