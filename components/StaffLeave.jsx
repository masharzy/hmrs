"use client";
import {useMemo,useState} from "react";
import {CalendarDays,Download,Plus,Trash2} from "lucide-react";

const yearNow=()=>Number(new Intl.DateTimeFormat("en",{timeZone:"Asia/Dhaka",year:"numeric"}).format(new Date()));
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const dayCount=(start,end)=>{if(!start||!end||end<start)return 0;const n=(Date.parse(end+"T00:00:00Z")-Date.parse(start+"T00:00:00Z"))/86400000+1;return Number.isInteger(n)&&n<=366?n:0};
const dateLabel=value=>value?new Date(value+"T00:00:00+06:00").toLocaleDateString("en-GB",{timeZone:"Asia/Dhaka",day:"2-digit",month:"2-digit",year:"numeric"}):"—";
const escapeCsv=value=>'"'+String(value??"").replace(/"/g,'""')+'"';

export default function StaffLeave({actor,requests=[],balances=[],staffUsers=[],working,mutate}){
 const manager=["principal","assistant_principal"].includes(actor?.role),year=yearNow();
 const [teacherUid,setTeacherUid]=useState(actor?.uid||"");
 const [startDate,setStartDate]=useState(today()),[endDate,setEndDate]=useState(today()),[reason,setReason]=useState("");
 const [message,setMessage]=useState("");
 const days=dayCount(startDate,endDate);
 const selectedTeacher=staffUsers.find(user=>user.id===teacherUid);
 const visibleRecords=useMemo(()=>requests.filter(item=>manager?(!teacherUid||item.uid===teacherUid):item.uid===actor?.uid)
  .filter(item=>item.status==="approved").sort((a,b)=>String(b.startDate||"").localeCompare(String(a.startDate||""))),[requests,manager,teacherUid,actor?.uid]);
 const totalDays=visibleRecords.reduce((sum,item)=>sum+Number(item.days||0),0);
 async function addRecord(event){
  event.preventDefault();setMessage("");
  if(!teacherUid||!days||!reason.trim()){setMessage("শিক্ষক, সঠিক তারিখ ও ছুটির কারণ লিখুন।");return;}
  const result=await mutate("staff.leave.record",{uid:teacherUid,startDate,endDate,reason:reason.trim()});
  if(result){setReason("");setStartDate(today());setEndDate(today());setMessage("ছুটির হিসাব সংরক্ষণ হয়েছে।");}
 }
 async function submitLeave(event){
  event.preventDefault();setMessage("");
  if(!days||!reason.trim()){setMessage("সঠিক তারিখ ও ছুটির কারণ লিখুন।");return;}
  const result=await mutate("staff.leave.request",{startDate,endDate,type:"casual",reason:reason.trim()});
  if(result){setReason("");setStartDate(today());setEndDate(today());setMessage("ছুটির আবেদন জমা হয়েছে।");}
 }
 async function deleteRecord(item){
  if(!window.confirm(`${item.staffName||"শিক্ষক"}-এর ${dateLabel(item.startDate)} থেকে ${dateLabel(item.endDate)} পর্যন্ত ছুটির রেকর্ডটি মুছে ফেলবেন?`))return;
  setMessage("");
  const result=await mutate("staff.leave.delete",{id:item.id});
  if(result)setMessage("ছুটির রেকর্ড মুছে ফেলা হয়েছে।");
 }
 function exportExcel(){
  const rows=[["শিক্ষক","শুরুর তারিখ","শেষ তারিখ","দিন","কারণ"],...visibleRecords.map(item=>[item.staffName,dateLabel(item.startDate),dateLabel(item.endDate),item.days,item.reason])];
  const csv="\uFEFF"+rows.map(row=>row.map(escapeCsv).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="teacher-leave-records-"+year+".csv";link.click();URL.revokeObjectURL(url);
 }
 return <div className="grid gap-5">
  <header className="panel p-5 flex flex-wrap items-center justify-between gap-3"><div><span className="muted text-xs font-bold">STAFF LEAVE</span><h2 className="section-title mb-1">{manager?"শিক্ষকদের ছুটির হিসাব":"আমার ছুটির হিসাব"}</h2><p className="muted text-sm mb-0">{year} সালের ছুটির রেকর্ড</p></div><span className="chip"><CalendarDays size={15}/> {year}</span></header>
  {message&&<p role="status" className="alert mb-0">{message}</p>}
  {manager?<section className="panel p-5 grid gap-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold mb-0">শিক্ষকের ছুটি যোগ করুন</h3><button type="button" className="btn sm" onClick={exportExcel}><Download size={15}/> Excel</button></div>
   <form className="grid gap-3" onSubmit={addRecord}>
    <label className="field">শিক্ষকের নাম<select value={teacherUid} onChange={e=>setTeacherUid(e.target.value)} required><option value="">শিক্ষক নির্বাচন করুন</option>{staffUsers.map(user=><option key={user.id} value={user.id}>{user.name||"নাম নেই"}</option>)}</select></label>
    <div className="form-grid">
     <label className="field">শুরুর তারিখ<input type="date" value={startDate} min={year+"-01-01"} max={year+"-12-31"} onChange={e=>setStartDate(e.target.value)} required/></label>
     <label className="field">শেষ তারিখ<input type="date" value={endDate} min={startDate} max={year+"-12-31"} onChange={e=>setEndDate(e.target.value)} required/></label>
    </div>
    <p className="muted text-sm mb-0">মোট ছুটি: <b>{days.toLocaleString("bn-BD")} দিন</b> (শুরুর ও শেষের দিনসহ)</p>
    <label className="field">ছুটির কারণ<textarea rows={2} maxLength={500} required value={reason} onChange={e=>setReason(e.target.value)} placeholder="ছুটির কারণ লিখুন"/></label>
    <button className="btn primary justify-self-start" type="submit" disabled={working||!days||!teacherUid}><Plus size={16}/> Add Leave</button>
   </form>
  </section>:<form className="panel p-5 grid gap-3" onSubmit={submitLeave}>
   <h3 className="font-bold">নতুন ছুটির আবেদন</h3>
   <div className="form-grid"><label className="field">শুরুর তারিখ<input type="date" value={startDate} min={year+"-01-01"} max={year+"-12-31"} onChange={e=>setStartDate(e.target.value)}/></label><label className="field">শেষ তারিখ<input type="date" value={endDate} min={startDate} max={year+"-12-31"} onChange={e=>setEndDate(e.target.value)}/></label></div>
   <p className="muted text-sm mb-0">মোট ছুটি: <b>{days.toLocaleString("bn-BD")} দিন</b></p>
   <label className="field">ছুটির কারণ<textarea rows={2} maxLength={500} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <button className="btn primary justify-self-start" type="submit" disabled={working||!days}><Plus size={16}/> আবেদন জমা দিন</button>
  </form>}
  <section className="panel p-4 grid gap-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold mb-0">Teacher Leave Records</h3>{manager&&<label className="field min-w-[220px]"><span>শিক্ষক নির্বাচন</span><select value={teacherUid} onChange={e=>setTeacherUid(e.target.value)}><option value="">সকল শিক্ষক</option>{staffUsers.map(user=><option key={user.id} value={user.id}>{user.name||"নাম নেই"}</option>)}</select></label>}</div>
   <div className="table-wrap"><table><thead><tr><th>Teacher</th><th>Start</th><th>End</th><th>Days</th><th>Reason</th>{manager&&<th>Action</th>}</tr></thead><tbody>
    {visibleRecords.map(item=><tr key={item.id}><td>{item.staffName||"শিক্ষক"}</td><td>{dateLabel(item.startDate)}</td><td>{dateLabel(item.endDate)}</td><td>{Number(item.days||0)}</td><td>{item.reason||"—"}</td>{manager&&<td><button type="button" className="btn danger sm" disabled={working} onClick={()=>deleteRecord(item)} aria-label="ছুটির রেকর্ড মুছুন"><Trash2 size={15}/> Delete</button></td>}</tr>)}
   </tbody></table></div>
   {!visibleRecords.length&&<p className="empty">এখনো কোনো অনুমোদিত ছুটির রেকর্ড নেই।</p>}
   <div className="border-t pt-3"><h3 className="font-bold mb-2">Total Leave (days)</h3><p className="text-lg mb-0">{manager?(selectedTeacher?.name?selectedTeacher.name+": ":"সকল শিক্ষক: "):((actor?.name||"আপনি")+": ")}<b>{totalDays.toLocaleString("bn-BD")}</b></p></div>
  </section>
 </div>;
}
