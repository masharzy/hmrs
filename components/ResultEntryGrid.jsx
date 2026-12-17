"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, RefreshCw, Table2 } from "lucide-react";
import ResultSummary from "./ResultSummary.jsx";
import { getStudentSubjects,evaluateTranscript,failedPartKeys } from "../lib/academic";
import {buildCohortRankings} from "../lib/result-metrics.js";
import {formatResultGpa} from "../lib/result-display.js";
import {examScopeGrade,examAppliesToStudent,examScopeLabel,examStudents} from "../lib/exam-scope.js";
import { allowedSubjects } from "../lib/staff-permissions.js";
import { toAsciiDigits } from "../lib/bangla-numbers";
import { cacheGet, cachePeek, cacheSet, isFresh, versionParam, sinceParam, kvGet, kvSet, kvDelete } from "../lib/client-cache.js";
import { subscribeFeed, changedKeys } from "../lib/realtime-feed.js";
import { firestoreClient } from "../lib/firebase-client.js";
import {enGrade,enStream,enNumber,enPart} from "../lib/result-english.js";
import {pendingMarkBatch,clearSavedMarkEdits} from "../lib/marks-autosave.js";

const grades=[6,7,8,9,10],groupOptions=[["","All groups"],["science","Science"],["business","Business Studies"],["humanities","Humanities"]];
const keyFor=(studentId,subjectId)=>studentId+"|"+subjectId;
const getList=student=>{try{return getStudentSubjects(student)}catch{return []}};
const sortStudents=(a,b)=>Number(a.roll)-Number(b.roll)||String(a.name).localeCompare(String(b.name),"bn");
// Present papers as separate Excel column groups; retain one subject ID in Firestore/GPA.
function displayGroups(specs){
 const map=new Map();
 for(const subjects of specs.values())for(const subject of subjects){
  for(const part of subject.parts){
   const paper=part.paper||(part.key==="first"?"১ম পত্র":part.key==="second"?"২য় পত্র":"");
   const name=paper?(paper.startsWith(subject.name)?paper:subject.name+" "+paper):subject.name;
   const id=subject.id+"::"+(paper||"all");
   if(!map.has(id))map.set(id,{id,subjectId:subject.id,name,parts:new Map()});
   const shortLabel=enPart(part.label,part.key);
   map.get(id).parts.set(part.key,{...part,label:shortLabel});
  }
 }
 return [...map.values()].map(group=>({...group,parts:[...group.parts.values()]}));
}
const AUTOSAVE_IDLE_MS=2000,AUTOSAVE_MAX_WAIT_MS=8000;
// The server signs tickets for 15 minutes; renew a little earlier.
const TICKET_RENEW_MS=12*60*1000,GPA_REFRESH_MS=15000;

export default function ResultEntryGrid({exams,examId,onExamChange,students,actor,request,mutate,working,publicationTick=0}){
 const [grade,setGrade]=useState("6"),[group,setGroup]=useState(""),[subjectId,setSubjectId]=useState("");
 const [sheet,setSheet]=useState([]),[edits,setEdits]=useState({}),[serverGpa,setServerGpa]=useState({});
 const [loading,setLoading]=useState(false),[sending,setSending]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState("");
 const [attempt,setAttempt]=useState(0),[publishedIds,setPublishedIds]=useState(()=>new Set());
 const savingRef=useRef(false),tableRef=useRef(null),examIdRef=useRef(""),sheetKeyRef=useRef("");
 examIdRef.current=examId+"|"+grade;
 const exam=exams.find(e=>e.id===examId);
 const scopedGrade=examScopeGrade(exam);
 const examRoster=useMemo(()=>exam?examStudents(exam,students,sheet):[],[exam,students,sheet]);
 useEffect(()=>{if(scopedGrade&&Number(grade)!==scopedGrade){setGrade(String(scopedGrade));setGroup("");}},[scopedGrade,grade]);
 const rows=useMemo(()=>examRoster.filter(s=>Number(s.grade)===Number(grade)&&(!group||s.group===group)).sort(sortStudents),[examRoster,grade,group]);
 const subjectsByStudent=useMemo(()=>new Map(rows.map(s=>[s.id,allowedSubjects(actor,s)])),[rows,actor]);
 const groups=useMemo(()=>displayGroups(subjectsByStudent),[subjectsByStudent]);
 const displayed=subjectId?groups.filter(s=>s.id===subjectId):groups;
 const [showSummary,setShowSummary]=useState(false);
 // With "All classes" there is no sheet; offer whole subjects for the summary.
 const subjectChoices=useMemo(()=>{
  if(grade!=="all")return groups;
  const seen=new Map();
  for(const st of examRoster.filter(x=>!group||(Number(x.grade)>=9&&x.group===group))){
   try{for(const sub of getStudentSubjects(st))if(!seen.has(sub.id))seen.set(sub.id,{id:sub.id,subjectId:sub.id,name:sub.name})}catch{}
  }
  return [...seen.values()];
 },[grade,group,groups,examRoster]);
 const summarySubjectId=subjectChoices.find(x=>x.id===subjectId)?.subjectId||"";
 const byKey=useMemo(()=>new Map(sheet.map(m=>[keyFor(m.studentId,m.subjectId),m.scores||{}])),[sheet]);
 const studentGpas=useMemo(()=>new Map(rows.map(student=>{
  const markMap={};
  for(const mark of sheet.filter(m=>m.studentId===student.id))markMap[mark.subjectId]={...(mark.scores||{})};
  for(const [key,scores] of Object.entries(edits)){
   const i=key.indexOf("|");if(key.slice(0,i)!==student.id)continue;
   const subjectId=key.slice(i+1);
   markMap[subjectId]={...(markMap[subjectId]||{}),...scores};
  }
  try{return [student.id,evaluateTranscript(student,markMap)]}
  catch{return [student.id,null]}
 })),[rows,sheet,edits]);
 const studentRanks=useMemo(()=>buildCohortRankings(rows.map(student=>({student,report:studentGpas.get(student.id)}))),[rows,studentGpas]);
 useEffect(()=>{setSubjectId("");setEdits({});setError("");setSaved("")},[grade,group]);
 // Class sheets are kept in the browser (IndexedDB) with the server's version tokens
 // and the time of the last sync. Opening a class shows the cached sheet and asks the
 // server only for marks changed since then. The response also renews the signed edit
 // ticket that autosave needs.
 const sheetCacheKey=(exam,g)=>(actor?.uid||"")+"|sheet|"+exam+"|"+g;
 function applySheet(entry,key){
  sheetKeyRef.current=key;
  setSheet(entry.data.items);setServerGpa(entry.data.gpa);setPublishedIds(new Set(entry.data.publishedIds));
 }
 async function loadSheet(exam,g,{force=false,renew=false}={}){
  const key=sheetCacheKey(exam,g),cached=force?null:await cacheGet(key);
  if(cached&&isFresh(cached)&&!renew&&cached.ticket)return {entry:cached,key};
  const result=await request("marks",{params:"examId="+encodeURIComponent(exam)+"&grade="+encodeURIComponent(g)+versionParam(cached)+sinceParam(cached)});
  const now=Date.now();
  let entry;
  if(cached&&(result.notModified||Array.isArray(result.delta))){
   // Merge marks changed since the last sync into the cached sheet.
   const items=[...cached.data.items];
   for(const mark of result.delta||[]){
    const i=items.findIndex(x=>x.studentId===mark.studentId&&x.subjectId===mark.subjectId);
    if(i>=0)items[i]=mark;else items.push(mark);
   }
   entry={...cached,validatedAt:now,since:result.since||cached.since,ticket:result.ticket||cached.ticket,ticketAt:result.ticket?now:cached.ticketAt,
    data:{items,gpa:result.gpaByStudent||cached.data.gpa,publishedIds:result.publishedIds||cached.data.publishedIds}};
  }else entry={data:{items:result.items||[],gpa:result.gpaByStudent||{},publishedIds:result.publishedIds||[]},
   versions:result.versions,since:result.since,ticket:result.ticket,ticketAt:now,fetchedAt:now,validatedAt:now};
  cacheSet(key,entry);
  return {entry,key,cached};
 }
 useEffect(()=>{
  let live=true;setLoading(!!examId&&grade!=="all");setError("");setSaved("");
  if(!examId||grade==="all"){setLoading(false);setSheet([]);return;}
  const key=sheetCacheKey(examId,grade);
  // Show the cached copy at once (if any) while it is confirmed.
  cacheGet(key).then(cached=>{if(live&&cached){applySheet(cached,key);setLoading(false)}});
  loadSheet(examId,grade)
   .then(async({entry})=>{
    if(!live)return;
    applySheet(entry,key);
    // Bring back marks typed earlier that were not saved yet; autosave sends them.
    const pending=await kvGet(pendingKey(examId,grade));
    if(live&&pending&&typeof pending==="object"&&Object.keys(pending).length)setEdits(old=>({...pending,...old}));
   })
   .catch(e=>{if(live)setError(e.message)})
   .finally(()=>{if(live)setLoading(false)});
  return ()=>{live=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[examId,grade]);
 // Realtime. (1) The feed says when students, exams or publications behind this sheet
 // changed: renew the sheet and ticket. (2) Leadership roles, who may read every mark,
 // also listen to the class's marks and see other teachers' entries as they are saved.
 useEffect(()=>{
  if(!examId||grade==="all")return;
  let timer=null;
  const off=subscribeFeed(feed=>{
   const entry=cachePeek(sheetCacheKey(examId,grade));
   if(!entry?.versions||!changedKeys(entry.versions,feed).length)return;
   clearTimeout(timer);
   timer=setTimeout(()=>refreshServerGpa(),300);
  });
  return ()=>{off();clearTimeout(timer)};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[examId,grade]);
 useEffect(()=>{
  if(!examId||grade==="all"||!["principal","assistant_principal","staff_manager"].includes(actor?.role))return;
  let stop=()=>{},cancelled=false;
  (async()=>{
   const entry=cachePeek(sheetCacheKey(examId,grade))||await cacheGet(sheetCacheKey(examId,grade));
   const since=entry?.since||new Date(Date.now()-60000).toISOString();
   const db=await firestoreClient();
   const {collection,query,where,onSnapshot}=await import("firebase/firestore");
   if(cancelled)return;
   stop=onSnapshot(query(collection(db,"marks"),where("examId","==",examId),where("grade","==",Number(grade)),where("updatedAt",">",since)),snap=>{
    const changed=snap.docChanges().filter(c=>c.type!=="removed").map(c=>({id:c.doc.id,...c.doc.data()}));
    if(!changed.length)return;
    setSheet(old=>{
     const next=[...old];
     for(const mark of changed){
      const i=next.findIndex(x=>x.studentId===mark.studentId&&x.subjectId===mark.subjectId);
      if(i>=0)next[i]={...next[i],...mark};else next.push(mark);
     }
     return next;
    });
    clearTimeout(gpaTimer.current);
    gpaTimer.current=setTimeout(()=>refreshServerGpa(),GPA_REFRESH_MS);
   },error=>console.warn("Realtime marks unavailable:",error?.code||error?.message));
  })().catch(e=>console.warn("Realtime marks:",e?.message));
  return ()=>{cancelled=true;stop()};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[examId,grade,actor?.role]);
 // Keep the cached sheet in step with saves and GPA updates (same versions).
 useEffect(()=>{
  const key=sheetCacheKey(examId,grade),hit=cachePeek(key);
  if(loading||sheetKeyRef.current!==key||!hit)return;
  cacheSet(key,{...hit,data:{items:sheet,gpa:serverGpa,publishedIds:[...publishedIds]}});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[sheet,serverGpa,publishedIds]);
 const entries=useMemo(()=>Object.entries(edits).map(([key,scores])=>{
  const i=key.indexOf("|");return {studentId:key.slice(0,i),subjectId:key.slice(i+1),scores};
 }),[edits]);
 // A published result (whole exam or individual) is locked for everyone.
 const isLocked=student=>publishedIds.has(student.id);
 const locked=rows.length>0&&rows.every(isLocked);
 const someLocked=!locked&&rows.some(isLocked);
 const printColumns=displayed.reduce((total,g)=>total+g.parts.length,4);
 useEffect(()=>{
  if(!entries.length&&!sending)return;
  const warn=event=>{event.preventDefault();event.returnValue=""};
  window.addEventListener("beforeunload",warn);
  return()=>window.removeEventListener("beforeunload",warn);
 },[entries.length,sending]);
 const changeGuard=()=>{
  if(savingRef.current)return false;
  if(!entries.length)return true;
  if(!window.confirm("Some marks are still pending auto-save. Discard them and switch?"))return false;
  kvDelete(pendingKey(examId,grade));
  return true;
 };
 function scoreFor(student,subject,part){
  const key=keyFor(student.id,subject.subjectId);
  return edits[key]?.[part.key]??byKey.get(key)?.[part.key]??"";
 }
 function put(student,subject,part,value){
  const key=keyFor(student.id,subject.subjectId);
  setEdits(old=>({...old,[key]:{...old[key],[part.key]:toAsciiDigits(value)}}));
  setError("");setSaved("");
 }
 function printCompactSheet(){
  if(!rows.length||!examId||loading)return;
  if((entries.length||savingRef.current)&&!window.confirm("Some recent changes have not finished auto-saving. Continue printing?"))return;
  document.body.classList.add("hmrs-print-sheet");
  // Force landscape for the whole-class register (named pages are ignored for
  // the absolutely positioned sheet, so the browser fell back to portrait).
  const orientation=document.createElement("style");
  orientation.id="hmrs-print-landscape";
  orientation.textContent="@page{size:landscape;margin:5mm}";
  document.getElementById("hmrs-print-landscape")?.remove();
  document.head.appendChild(orientation);
  const restore=()=>{document.body.classList.remove("hmrs-print-sheet");orientation.remove();window.removeEventListener("afterprint",restore)};
  window.addEventListener("afterprint",restore);
  requestAnimationFrame(()=>requestAnimationFrame(()=>window.print()));
 }
 function moveCell(event,row,col){
  if(!["Enter","ArrowDown","ArrowUp"].includes(event.key))return;
  if(event.key==="Enter"||event.key==="ArrowDown")row++;
  else row--;
  const input=tableRef.current?.querySelector('input[data-sheet-row="'+row+'"][data-sheet-col="'+col+'"]');
  if(input){event.preventDefault();input.focus();input.select()}
 }
 function refreshServerGpa(){
  if(!examId||grade==="all")return;
  const requested=examId+"|"+grade;
  loadSheet(examId,grade,{renew:true})
   .then(({entry})=>{if(requested===examIdRef.current)applySheet(entry,sheetCacheKey(examId,grade))})
   .catch(()=>{});
 }
 // Re-check locks whenever a result is published or unpublished.
 useEffect(()=>{if(examId&&publicationTick)refreshServerGpa();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[publicationTick]);
 async function save(){
  if(!examId||loading||working||locked||savingRef.current)return;
  const valid=pendingMarkBatch(edits,new Map(rows.map(s=>[s.id,s])),subjectsByStudent);
  // Never send marks for a student whose result was published meanwhile.
  valid.ready=valid.ready.filter(entry=>!publishedIds.has(entry.studentId));
  if(!valid.ready.length){
   if(valid.invalid.length)setError(valid.invalid[0].reason);
   return;
  }
  savingRef.current=true;setSending(true);setSaved("");setError("");
  firstPendingAt.current=0;
  const requestedSheet=examIdRef.current;
  let savedCount=0;
  try{
   for(let i=0;i<valid.ready.length;i+=50){
    const batch=valid.ready.slice(i,i+50);
    // One write per cell. The signed ticket from the sheet load carries permissions;
    // if it expired or permissions/publication changed, get a new one and retry once.
    const result=await sendMarks(batch);
    if(!result)throw Error("Network or validation error. Your edits are still here.");
    savedCount+=batch.length;
    setSheet(old=>{
     const next=[...old];
     for(const item of batch){
      const index=next.findIndex(x=>x.studentId===item.studentId&&x.subjectId===item.subjectId);
      const previous=index>=0?next[index]:null;
      const updated={...(previous||{}),studentId:item.studentId,subjectId:item.subjectId,
       scores:{...(previous?.scores||{}),...item.scores}};
      if(index>=0)next[index]=updated;else next.push(updated);
     }
     return next;
    });
    setEdits(old=>clearSavedMarkEdits(old,batch));
   }
   if(valid.invalid.length)setError(valid.invalid[0].reason);
   else setSaved("All changes saved");
  }catch(e){setError("Auto-save failed: "+e.message+" · Changes kept locally. Retry when ready.")}
  finally{
   savingRef.current=false;setSending(false);
   if(savedCount){
    setAttempt(a=>a+1); // pick up edits typed while the request was in flight
    // GPA and rank need other subjects' marks, so they come from the next sync,
    // shortly after typing stops, not from every save.
    clearTimeout(gpaTimer.current);
    gpaTimer.current=setTimeout(()=>{if(requestedSheet===examIdRef.current)refreshServerGpa()},GPA_REFRESH_MS);
   }
  }
 }
 async function sendMarks(batch,retried=false){
  const key=sheetCacheKey(examId,grade);
  let entry=cachePeek(key);
  if(!entry?.ticket||Date.now()-(entry.ticketAt||0)>TICKET_RENEW_MS)entry=(await loadSheet(examId,grade,{renew:true})).entry;
  try{
   return await request("",{body:{action:"marks.save",ticket:entry.ticket,entries:batch}});
  }catch(e){
   if(e.code!=="ticket-stale"||retried)throw e;
   const renewed=(await loadSheet(examId,grade,{renew:true})).entry;
   applySheet(renewed,key);
   // Students locked meanwhile (published) are no longer in the ticket; drop them.
   const allowed=batch.filter(x=>!(renewed.data.publishedIds||[]).includes(x.studentId));
   if(!allowed.length)throw Error("Result was published; these marks are locked");
   return sendMarks(allowed,true);
  }
 }
 // Autosave: edits show at once and are sent together once typing pauses for
 // AUTOSAVE_IDLE_MS, and at least every AUTOSAVE_MAX_WAIT_MS while typing goes on.
 // One request carries many cells, and each request costs the same few reads.
 const firstPendingAt=useRef(0),editsRef=useRef(edits),gpaTimer=useRef(null);editsRef.current=edits;
 useEffect(()=>()=>clearTimeout(gpaTimer.current),[]);
 useEffect(()=>{
  if(!Object.keys(edits).length){firstPendingAt.current=0;return;}
  if(!firstPendingAt.current)firstPendingAt.current=Date.now();
  if(!examId||loading||locked||savingRef.current)return;
  const waited=Date.now()-firstPendingAt.current;
  const timer=setTimeout(()=>{save()},Math.max(0,Math.min(AUTOSAVE_IDLE_MS,AUTOSAVE_MAX_WAIT_MS-waited)));
  return()=>clearTimeout(timer);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[edits,examId,grade,group,locked,loading,attempt]);
 // Save right away when the page is hidden (tab switch, phone locked, app closed).
 useEffect(()=>{
  const flush=()=>{if(document.visibilityState==="hidden"&&Object.keys(editsRef.current).length)save()};
  document.addEventListener("visibilitychange",flush);
  return()=>document.removeEventListener("visibilitychange",flush);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[examId,grade,loading,locked]);
 // Unsaved edits are kept in the browser, so a reload or a closed app does not lose them.
 const pendingKey=(exam,g)=>(actor?.uid||"")+"|pending|"+exam+"|"+g;
 useEffect(()=>{
  if(!examId||grade==="all"||loading||sheetKeyRef.current!==sheetCacheKey(examId,grade))return;
  if(Object.keys(edits).length)kvSet(pendingKey(examId,grade),edits);else kvDelete(pendingKey(examId,grade));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[edits]);
 return <section className="hmrs-sheet panel" aria-label="Excel score entry"
  style={{"--hmrs-print-font":Math.max(5.5,Math.min(9.5,Math.floor(235/Math.max(1,printColumns)) ))+"px"}}>
  <div className="hmrs-sheet-heading"><strong>Marks Entry Sheet</strong>
   <span className="hmrs-autosave-status" role="status" aria-live="polite">
    {sending?"Saving…":error&&entries.length?"Auto-save needs attention":entries.length?"Unsaved changes · saving automatically…":saved||"Auto-save enabled"}
   </span>
   <button className="btn sm" type="button" disabled={!rows.length||!examId||loading} onClick={printCompactSheet}>Print / Save PDF</button>
   {error&&entries.length&&<button className="btn sm" type="button" onClick={()=>{setError("");setAttempt(v=>v+1)}}><RefreshCw size={14}/> Retry</button>}</div>
  <div className="hmrs-sheet-filters">
   <label className="field">Exam<select value={examId} onChange={e=>{if(changeGuard())onExamChange(e.target.value)}}>
    <option value="">Select exam</option>{exams.map(e=><option key={e.id} value={e.id}>{e.name} · {examScopeLabel(e)}{e.published?" (Published)":""}</option>)}</select></label>
   <label className="field">Class<select value={grade} disabled={!!scopedGrade} onChange={e=>{if(changeGuard()){setGrade(e.target.value);setGroup("")}}}>
    {!scopedGrade&&<option value="all">All classes</option>}
    {grades.filter(n=>!scopedGrade||n===scopedGrade).map(n=><option key={n} value={n}>{enGrade(n)}</option>)}</select></label>
   {(grade==="all"||Number(grade)>=9)&&<label className="field">Group<select value={group} onChange={e=>{if(changeGuard())setGroup(e.target.value)}}>
    {groupOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}
   <label className="field">Subject / Paper<select value={subjectId} onChange={e=>setSubjectId(e.target.value)}>
    <option value="">All subjects</option>{subjectChoices.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   {actor?.role==="principal"&&<button type="button" className="btn sm primary hmrs-summary-btn" disabled={!examId}
    onClick={()=>setShowSummary(true)}><Table2 size={14}/> Summary</button>}
  </div>
  {showSummary&&exam&&<ResultSummary exam={exam} grade={grade} group={group}
   groupLabel={(groupOptions.find(([v])=>v===group)||[])[1]} subjectId={summarySubjectId}
   subjectLabel={subjectChoices.find(x=>x.id===subjectId)?.name} request={request} onClose={()=>setShowSummary(false)}/>}
  {locked&&<p className="alert">This result is published, so marks are locked. Unpublish it first to make changes.</p>}
  {someLocked&&<p className="alert">Students marked 🔒 have a published result; their marks are locked until unpublished.</p>}
  {error&&<p className="alert error" role="alert">{error}</p>}
  {saved&&<p className="alert" role="status"><Check size={14}/> {saved}</p>}
  
  {!examId?<p className="empty">Select an exam</p>:grade==="all"?<p className="empty">Select a class to enter marks.</p>:!rows.length?<p className="empty">No students in this class or group.</p>:<>
   <div className="hmrs-sheet-scroll" role="region" tabIndex={0} aria-label="Marks spreadsheet" aria-busy={loading} ref={tableRef}>
    {loading&&<div className="hmrs-grid-refresh" role="status">Loading marks for selected exam…</div>}
    <table className="hmrs-sheet-table"><thead><tr>
      <th rowSpan={2} className="hmrs-sheet-sticky hmrs-sheet-roll">Roll</th>
      <th rowSpan={2} className="hmrs-sheet-sticky hmrs-sheet-name">Student</th>
      {displayed.map(g=><th colSpan={g.parts.length} key={g.id}>{g.name}</th>)}
      <th rowSpan={2} className="hmrs-sheet-gpa">GPA</th>
      <th rowSpan={2} className="hmrs-sheet-rank">Ranking</th>
     </tr><tr>{displayed.flatMap(g=>g.parts.map(part=><th key={g.id+":"+part.key}>{part.label}</th>))}</tr></thead>
     <tbody>{rows.map((student,index)=>{
       const own=subjectsByStudent.get(student.id)||[];
       const failCache=new Map();
       const failsFor=subject=>{
        if(!failCache.has(subject.id)){const key=keyFor(student.id,subject.id);
         failCache.set(subject.id,failedPartKeys(subject,{...(byKey.get(key)||{}),...(edits[key]||{})}));}
        return failCache.get(subject.id);
       };
       const localReport=studentGpas.get(student.id);
       const shownReport=actor?.role==="principal"?localReport:(serverGpa[student.id]||localReport);
       const ranking=actor?.role==="principal"?studentRanks[student.id]:serverGpa[student.id];
       let col=-1;
       return <tr key={student.id}>
        <td className="hmrs-sheet-sticky hmrs-sheet-roll">{enNumber(student.roll)}</td>
        <td className="hmrs-sheet-sticky hmrs-sheet-name" title={isLocked(student)?student.name+" — result published (locked)":student.name}>{isLocked(student)?"🔒 ":""}{student.name}</td>
        {displayed.flatMap(g=>g.parts.map(part=>{
         const column=++col,subject=own.find(s=>s.id===g.subjectId);
         const valid=subject?.parts.find(p=>p.key===part.key);
         if(!valid)return <td className="hmrs-sheet-na" key={g.id+":"+part.key}>—</td>;
         const touched=Object.prototype.hasOwnProperty.call(edits[keyFor(student.id,g.subjectId)]||{},part.key);
         const failed=failsFor(subject).has(part.key);
         return <td key={g.id+":"+part.key} className={[touched?"hmrs-sheet-changed":"",failed?"hmrs-cell-fail":""].filter(Boolean).join(" ")}
          title={failed?"Fail — below pass mark":undefined}>
          <input data-sheet-row={index} data-sheet-col={column} aria-label={student.name+" — "+g.name+" — "+part.label}
           value={scoreFor(student,g,part)} onChange={e=>put(student,g,part,e.target.value)}
           onKeyDown={e=>moveCell(e,index,column)} inputMode="decimal" disabled={locked||loading||isLocked(student)}
           maxLength={6} title={"Maximum "+enNumber(valid.max)} placeholder="—"/>
         </td>;
        }))}
        <td className="hmrs-sheet-gpa" title={"GPA (without 4th): "+Number(shownReport?.withoutFourthGpa??0).toFixed(2)}>
         <strong>{formatResultGpa(shownReport)}</strong>
         {!shownReport?.complete&&<span className="hmrs-gpa-provisional" title="Some marks are missing; counted as fail">!</span>}
        </td>
        <td className="hmrs-sheet-rank" title="Overall position by total marks, within class/group; complete results only">
         <strong>{ranking?.rank?enNumber(ranking.rank)+" / "+enNumber(ranking.rankOf):"—"}</strong>
        </td></tr>;
     })}</tbody></table>
   </div>
   <div className="hmrs-sheet-bottom"><span>{enNumber(displayed.length)} subject/paper groups · All valid changes auto-save</span></div>
  </>}
 </section>;
}
