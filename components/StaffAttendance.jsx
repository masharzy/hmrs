"use client";
import {useMemo,useState} from "react";
import {CalendarClock,Clock,MapPin,Navigation,RefreshCw} from "lucide-react";

const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const clockTime=value=>value?new Date(value).toLocaleTimeString("bn-BD",{timeZone:"Asia/Dhaka",hour:"numeric",minute:"2-digit",second:"2-digit"}):"—";
const dateLabel=value=>value?new Date(value+"T00:00:00+06:00").toLocaleDateString("bn-BD",{timeZone:"Asia/Dhaka",day:"numeric",month:"long",year:"numeric"}):"";

export default function StaffAttendance({actor,records=[],staffUsers=[],geofence={enabled:false},working,mutate}){
 const [locating,setLocating]=useState(false),[message,setMessage]=useState("");
 const manager=["principal","assistant_principal"].includes(actor?.role);
 const currentDate=today();
 const ownRecord=records.find(item=>item.uid===actor?.uid&&item.date===currentDate)||null;
 const history=useMemo(()=>[...records].sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))),[records]);
 const byUid=useMemo(()=>new Map(records.map(item=>[item.uid,item])),[records]);
 async function punch(kind){
  if(!navigator.geolocation){setMessage("এই ডিভাইসে লোকেশন সুবিধা পাওয়া যাচ্ছে না।");return;}
  setLocating(true);setMessage("লোকেশন সংগ্রহ করা হচ্ছে…");
  navigator.geolocation.getCurrentPosition(async position=>{
   try{
    const result=await mutate("staff.attendance."+kind,{location:{
     latitude:position.coords.latitude,longitude:position.coords.longitude,accuracyMeters:position.coords.accuracy
    }});
    setMessage(result?(kind==="clockIn"?"আগমনের সময় ও লোকেশন সংরক্ষিত হয়েছে।":"প্রস্থানের সময় ও লোকেশন সংরক্ষিত হয়েছে।"):"তথ্য সংরক্ষণ করা যায়নি।");
   }catch(error){setMessage(error.message||"হাজিরা সংরক্ষণ করা যায়নি।");}
   finally{setLocating(false);}
  },error=>{
   const text=error.code===1?"লোকেশন অনুমতি দিন, তারপর আবার চেষ্টা করুন।":error.code===2?"বর্তমান লোকেশন পাওয়া যাচ্ছে না।": "লোকেশন পেতে সময় শেষ হয়েছে; আবার চেষ্টা করুন।";
   setMessage(text);setLocating(false);
  },{enableHighAccuracy:true,timeout:20000,maximumAge:0});
 }
 return <div className="grid gap-5">
  <header className="panel p-5 flex flex-wrap items-center justify-between gap-3">
   <div><span className="muted text-xs font-bold">STAFF ATTENDANCE</span><h2 className="section-title mb-1">{manager?"শিক্ষকদের হাজিরা":"আমার হাজিরা"}</h2><p className="muted text-sm mb-0">{dateLabel(currentDate)} · লোকেশন চালু করে আগমন ও প্রস্থান রেকর্ড করুন</p></div>
   <span className="chip"><CalendarClock size={15}/> বাংলাদেশ সময়</span>
  </header>
  {!manager&&<section className="panel p-5 grid gap-4">
   <div className={"alert "+(geofence.enabled?"":"warning")}>{geofence.enabled?("বিদ্যালয়ের GPS সীমানা সক্রিয় · অনুমোদিত ব্যাসার্ধ "+geofence.radiusMeters+" মিটার। অবস্থান শুধু হাজিরা দেওয়ার সময় নেওয়া হয়।"):"বিদ্যালয়ের GPS সীমানা এখনো নির্ধারণ করা হয়নি। প্রধান শিক্ষককে সেটিংসে এটি নির্ধারণ করতে হবে।"}</div>
   <div className="flex flex-wrap items-center justify-between gap-3"><div><b>আজকের হাজিরা</b><p className="muted text-sm mb-0">প্রতিবার সময় দেওয়ার সময় ডিভাইসের GPS লোকেশন লাগবে।</p></div>
    <span className={"chip "+(ownRecord?.clockOutAt?"green":ownRecord?.clockInAt?"":"red")}>{ownRecord?.clockOutAt?"দিন সম্পন্ন":ownRecord?.clockInAt?"আগমন সম্পন্ন":"হাজিরা দেওয়া হয়নি"}</span>
   </div>
   <div className="grid grid-cols-2 gap-3">
    <div className="rounded-xl bg-slate-50 p-4"><span className="muted text-xs">আগমনের সময়</span><strong className="block text-xl mt-1">{clockTime(ownRecord?.clockInAt)}</strong></div>
    <div className="rounded-xl bg-slate-50 p-4"><span className="muted text-xs">প্রস্থানের সময়</span><strong className="block text-xl mt-1">{clockTime(ownRecord?.clockOutAt)}</strong></div>
   </div>
   <div className="flex flex-wrap gap-2">
    {!ownRecord?.clockInAt&&<button type="button" className="btn primary" disabled={working||locating||!geofence.enabled} onClick={()=>punch("clockIn")}><MapPin size={16}/>{locating?"লোকেশন নেওয়া হচ্ছে…":"আগমন সময় দিন"}</button>}
    {!!ownRecord?.clockInAt&&!ownRecord?.clockOutAt&&<button type="button" className="btn primary" disabled={working||locating||!geofence.enabled} onClick={()=>punch("clockOut")}><Navigation size={16}/>{locating?"লোকেশন নেওয়া হচ্ছে…":"প্রস্থান সময় দিন"}</button>}
    {!!ownRecord?.clockOutAt&&<span className="chip green">আজকের হাজিরা সম্পন্ন</span>}
   </div>
   {message&&<p role="status" className="muted text-sm mb-0">{message}</p>}
   <p className="muted text-xs mb-0">সময় সার্ভার থেকে নেওয়া হয়। লোকেশন রেকর্ডে GPS-এর নির্ভুলতার তথ্যও সংরক্ষিত থাকবে।</p>
  </section>}
  {manager?<section className="panel p-4">
   <h3 className="font-bold mb-3">আজকের শিক্ষক তালিকা</h3>
   <div className="table-wrap"><table><thead><tr><th>শিক্ষক</th><th>পদবি</th><th>আগমন</th><th>প্রস্থান</th><th>লোকেশন</th></tr></thead><tbody>
    {staffUsers.map(user=>{const row=byUid.get(user.id);const point=row?.clockInLocation;return <tr key={user.id}>
     <td className="font-bold">{user.name||"নাম নেই"}</td><td>{user.role==="class_teacher"?"শ্রেণি শিক্ষক":"বিষয় শিক্ষক"}</td>
     <td>{clockTime(row?.clockInAt)}</td><td>{clockTime(row?.clockOutAt)}</td>
     <td>{point?<a className="btn sm" href={"https://www.google.com/maps?q="+point.latitude+","+point.longitude} target="_blank" rel="noopener noreferrer"><MapPin size={14}/> অবস্থান</a>:"—"}</td>
    </tr>})}
   </tbody></table></div>
   {!staffUsers.length&&<p className="empty">সক্রিয় শিক্ষক অ্যাকাউন্ট পাওয়া যায়নি।</p>}
  </section>:<section className="panel p-4">
   <div className="flex items-center justify-between gap-2 mb-3"><h3 className="font-bold">আমার হাজিরার ইতিহাস</h3><span className="muted text-xs">{history.length}টি রেকর্ড</span></div>
   <div className="table-wrap"><table><thead><tr><th>তারিখ</th><th>আগমন</th><th>প্রস্থান</th></tr></thead><tbody>
    {history.map(row=><tr key={row.id}><td>{dateLabel(row.date)}</td><td>{clockTime(row.clockInAt)}</td><td>{clockTime(row.clockOutAt)}</td></tr>)}
   </tbody></table></div>
   {!history.length&&<p className="empty">এখনো কোনো হাজিরার রেকর্ড নেই।</p>}
  </section>}
 </div>;
}
