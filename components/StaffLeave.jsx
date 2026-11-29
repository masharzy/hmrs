"use client";
import {useEffect,useMemo,useState} from "react";
import {CalendarDays,Check,Clock,Plus,Save,X} from "lucide-react";

const yearNow=()=>Number(new Intl.DateTimeFormat("en",{timeZone:"Asia/Dhaka",year:"numeric"}).format(new Date()));
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const dayCount=(start,end)=>{if(!start||!end||end<start)return 0;const n=(Date.parse(end+"T00:00:00Z")-Date.parse(start+"T00:00:00Z"))/86400000+1;return Number.isInteger(n)&&n<=366?n:0};
const leaveTypes=[["casual","নৈমিত্তিক"],["sick","অসুস্থতাজনিত"],["earned","অর্জিত"],["unpaid","বিনা বেতনে"]];
const statusLabel={pending:"অনুমোদনের অপেক্ষায়",approved:"অনুমোদিত",rejected:"নাকচ",cancelled:"বাতিল"};
const dateLabel=value=>value?new Date(value+"T00:00:00+06:00").toLocaleDateString("bn-BD",{timeZone:"Asia/Dhaka",day:"numeric",month:"short",year:"numeric"}):"—";

export default function StaffLeave({actor,requests=[],balances=[],staffUsers=[],working,mutate}){
 const manager=["principal","assistant_principal"].includes(actor?.role),year=yearNow();
 const [startDate,setStartDate]=useState(today()),[endDate,setEndDate]=useState(today());
 const [type,setType]=useState("casual"),[reason,setReason]=useState("");
 const [quota,setQuota]=useState({}),[message,setMessage]=useState("");
 const balanceByUid=useMemo(()=>new Map(balances.map(item=>[item.uid,item])),[balances]);
 useEffect(()=>{setQuota(Object.fromEntries(balances.map(item=>[item.uid,String(item.entitlementDays??0)])))},[balances]);
 const ownBalance=balanceByUid.get(actor?.uid);
 const ownApproved=requests.filter(item=>item.uid===actor?.uid&&item.status==="approved"&&item.type!=="unpaid").reduce((sum,item)=>sum+Number(item.days||0),0);
 const ownPending=requests.filter(item=>item.uid===actor?.uid&&item.status==="pending");
 const ownRemaining=Math.max(0,Number(ownBalance?.entitlementDays||0)-ownApproved);
 const days=dayCount(startDate,endDate);
 async function submitLeave(event){
  event.preventDefault();setMessage("");
  if(!days){setMessage("সঠিক তারিখ নির্বাচন করুন। একই ক্যালেন্ডার বছরের তারিখ নির্বাচন করুন।");return;}
  if(Number(startDate.slice(0,4))!==year||Number(endDate.slice(0,4))!==year){setMessage("একটি আবেদন একই ক্যালেন্ডার বছরের মধ্যে হতে হবে।");return;}
  const result=await mutate("staff.leave.request",{startDate,endDate,type,reason});
  if(result){setReason("");setStartDate(today());setEndDate(today());setMessage("ছুটির আবেদন জমা হয়েছে।");}
 }
 async function saveQuota(uid){
  const value=Number(quota[uid]);
  if(!Number.isInteger(value)||value<0||value>365){setMessage("ছুটির বরাদ্দ ০ থেকে ৩৬৫ দিনের মধ্যে দিন।");return;}
  const result=await mutate("staff.leave.balance.set",{uid,year,entitlementDays:value});
  if(result)setMessage("বার্ষিক ছুটির বরাদ্দ সংরক্ষিত হয়েছে।");
 }
 async function review(id,status){const result=await mutate("staff.leave.review",{id,status});if(result)setMessage(status==="approved"?"ছুটির আবেদন অনুমোদিত হয়েছে।":"ছুটির আবেদন নাকচ করা হয়েছে।");}
 return <div className="grid gap-5">
  <header className="panel p-5 flex flex-wrap items-center justify-between gap-3"><div><span className="muted text-xs font-bold">STAFF LEAVE</span><h2 className="section-title mb-1">{manager?"শিক্ষকদের ছুটির হিসাব":"আমার ছুটির হিসাব"}</h2><p className="muted text-sm mb-0">{year} সালের ছুটি · অনুমোদিত নৈমিত্তিক, অসুস্থতাজনিত ও অর্জিত ছুটি বরাদ্দ থেকে বাদ যাবে; বিনা বেতনের ছুটি আলাদা</p></div><span className="chip"><CalendarDays size={15}/> {year}</span></header>
  {message&&<p role="status" className="alert mb-0">{message}</p>}
  {!manager&&<>
   <section className="grid grid-cols-3 gap-3">
    <div className="panel stat"><span className="muted text-xs">বরাদ্দ</span><strong>{Number(ownBalance?.entitlementDays||0).toLocaleString("bn-BD")}</strong><small>দিন</small></div>
    <div className="panel stat"><span className="muted text-xs">ব্যবহৃত</span><strong>{ownApproved.toLocaleString("bn-BD")}</strong><small>দিন</small></div>
    <div className="panel stat"><span className="muted text-xs">অবশিষ্ট</span><strong>{ownRemaining.toLocaleString("bn-BD")}</strong><small>দিন</small></div>
   </section>
   {!ownBalance&&<p className="alert">প্রধান শিক্ষক বা সহকারী প্রধান শিক্ষক এখনো আপনার বার্ষিক ছুটির বরাদ্দ নির্ধারণ করেননি।</p>}
   <form className="panel p-5 grid gap-3" onSubmit={submitLeave}>
    <h3 className="font-bold">নতুন ছুটির আবেদন</h3>
    <div className="form-grid">
     <label className="field">ছুটির ধরন<select value={type} onChange={e=>setType(e.target.value)}>{leaveTypes.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
     <label className="field">শুরুর তারিখ<input type="date" value={startDate} min={year+"-01-01"} max={year+"-12-31"} onChange={e=>setStartDate(e.target.value)}/></label>
     <label className="field">শেষ তারিখ<input type="date" value={endDate} min={startDate} max={year+"-12-31"} onChange={e=>setEndDate(e.target.value)}/></label>
    </div>
    <p className="muted text-sm mb-0">আবেদনের মোট দিন: <b>{days.toLocaleString("bn-BD")}</b> (শুরু ও শেষের দিনসহ; সর্বোচ্চ ৯০ দিন)।</p>
    <label className="field">কারণ / মন্তব্য<textarea rows={3} maxLength={500} required value={reason} onChange={e=>setReason(e.target.value)} placeholder="ছুটির কারণ লিখুন"/></label>
    <button className="btn primary justify-self-start" type="submit" disabled={working||!days}><Plus size={16}/> আবেদন জমা দিন</button>
   </form>
   <section className="panel p-4"><h3 className="font-bold mb-3">আমার ছুটির আবেদনসমূহ</h3><div className="table-wrap"><table><thead><tr><th>ধরন</th><th>তারিখ</th><th>দিন</th><th>অবস্থা</th><th>মন্তব্য</th></tr></thead><tbody>
    {requests.map(item=><tr key={item.id}><td>{leaveTypes.find(x=>x[0]===item.type)?.[1]||item.type}</td><td>{dateLabel(item.startDate)} – {dateLabel(item.endDate)}</td><td>{item.days}</td><td>{statusLabel[item.status]||item.status}</td><td>{item.reviewNote||item.reason}{item.status==="pending"&&<button type="button" className="btn sm ml-2" disabled={working} onClick={()=>mutate("staff.leave.cancel",{id:item.id})}>বাতিল</button>}</td></tr>)}
   </tbody></table></div>{!requests.length&&<p className="empty">এখনো কোনো আবেদন নেই।</p>}</section>
  </>}
  {manager&&<>
   <section className="panel p-4"><h3 className="font-bold mb-3">শিক্ষকভিত্তিক বার্ষিক ছুটির বরাদ্দ</h3><p className="muted text-xs">প্রতিটি শিক্ষকের জন্য মোট বার্ষিক ছুটির দিন নির্ধারণ করুন। অনুমোদিত ছুটি এই বরাদ্দ থেকে বাদ যাবে।</p>
    <div className="table-wrap"><table><thead><tr><th>শিক্ষক</th><th>বরাদ্দ (দিন)</th><th>ব্যবহৃত</th><th>অবশিষ্ট</th><th>সংরক্ষণ</th></tr></thead><tbody>
     {staffUsers.map(user=>{const balance=balanceByUid.get(user.id),used=requests.filter(item=>item.uid===user.id&&item.status==="approved"&&item.type!=="unpaid").reduce((sum,item)=>sum+Number(item.days||0),0),entitled=Number(balance?.entitlementDays||0);return <tr key={user.id}>
      <td className="font-bold">{user.name||"নাম নেই"}<small className="block muted">{user.role==="class_teacher"?"শ্রেণি শিক্ষক":"বিষয় শিক্ষক"}</small></td>
      <td><input className="w-24" type="number" min="0" max="365" value={quota[user.id]??String(entitled)} onChange={e=>setQuota(old=>({...old,[user.id]:e.target.value}))}/></td>
      <td>{used.toLocaleString("bn-BD")}</td><td>{Math.max(0,entitled-used).toLocaleString("bn-BD")}</td>
      <td><button type="button" className="btn sm" disabled={working} onClick={()=>saveQuota(user.id)}><Save size={14}/> সংরক্ষণ</button></td>
     </tr>})}
    </tbody></table></div>{!staffUsers.length&&<p className="empty">সক্রিয় শিক্ষক অ্যাকাউন্ট পাওয়া যায়নি।</p>}
   </section>
   <section className="panel p-4"><h3 className="font-bold mb-3">ছুটির আবেদন পর্যালোচনা</h3><div className="grid gap-3">
    {requests.map(item=><article className="rounded-xl border p-4" key={item.id}>
     <div className="flex flex-wrap justify-between gap-2"><b>{item.staffName||"শিক্ষক"}</b><span className="chip">{statusLabel[item.status]||item.status}</span></div>
     <p className="text-sm mt-2 mb-1">{leaveTypes.find(x=>x[0]===item.type)?.[1]||item.type} · {dateLabel(item.startDate)} – {dateLabel(item.endDate)} · <b>{item.days} দিন</b></p>
     <p className="muted text-sm mb-2">{item.reason}</p>
     {item.status==="pending"&&<div className="flex gap-2"><button type="button" className="btn sm primary" disabled={working} onClick={()=>review(item.id,"approved")}><Check size={14}/> অনুমোদন</button><button type="button" className="btn sm" disabled={working} onClick={()=>review(item.id,"rejected")}><X size={14}/> নাকচ</button></div>}
    </article>)}
   </div>{!requests.length&&<p className="empty">কোনো ছুটির আবেদন পাওয়া যায়নি।</p>}</section>
  </>}
 </div>;
}
