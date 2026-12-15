"use client";
import {useState} from "react";
import {ArrowDownCircle,X} from "lucide-react";
import {toAsciiDigits} from "../lib/bangla-numbers";
import {enGrade} from "../lib/result-english.js";
export default function StudentDemotion({student,working,mutate,onClose}){
 const [grade,setGrade]=useState(String(Math.max(6,Number(student.grade)-1)));
 const [group,setGroup]=useState(Number(grade)>=9?(student.group||""):"");
 const [roll,setRoll]=useState(String(student.roll||""));
 const [done,setDone]=useState(false);
 const gradeNumber=Number(grade),needsGroup=gradeNumber>=9;
 async function run(){
  const result=await mutate("student.demote",{studentId:student.id,grade,group:needsGroup?group:"",roll});
  if(result)setDone(true);
 }
 return <div className="record-modal-backdrop" role="dialog" aria-modal="true"><div className="record-modal">
  <div className="flex justify-between items-center gap-3 mb-3"><h3 className="font-bold flex items-center gap-2"><ArrowDownCircle size={18}/> শিক্ষার্থীকে Demote করুন</h3>
   <button type="button" className="btn sm" onClick={onClose} aria-label="Close"><X size={15}/></button></div>
  {done?<div className="grid gap-3"><div className="alert">{student.name}-কে {enGrade(gradeNumber)} শ্রেণিতে পাঠানো হয়েছে। শ্রেণির ফলাফলের ভিত্তিতে মেধাক্রম স্বয়ংক্রিয়ভাবে পুনর্গণনা হবে।</div><button className="btn primary justify-self-start" onClick={onClose}>Done</button></div>
  :<div className="grid gap-3">
   <p><b>{student.name}</b> · বর্তমান শ্রেণি {enGrade(student.grade)} · রোল {toAsciiDigits(student.roll)}</p>
   <label className="field">কোন শ্রেণিতে পাঠাবেন?
    <select value={grade} onChange={e=>{setGrade(e.target.value);setGroup(Number(e.target.value)>=9?(student.group||""):"");}}>
     {[6,7,8,9,10].filter(g=>g!==Number(student.grade)).map(g=><option key={g} value={g}>{enGrade(g)}</option>)}
    </select>
   </label>
   {needsGroup&&<label className="field">বিভাগ
    <select value={group} onChange={e=>setGroup(e.target.value)}>
     <option value="">বিভাগ নির্বাচন করুন</option><option value="science">বিজ্ঞান</option><option value="business">ব্যবসায় শিক্ষা</option><option value="humanities">মানবিক</option>
    </select>
   </label>}
   <label className="field">নতুন রোল
    <input inputMode="numeric" value={roll} onChange={e=>setRoll(toAsciiDigits(e.target.value).replace(/[^0-9]/g,"").slice(0,4))}/>
   </label>
   <div className="alert">শুধু শ্রেণি, বিভাগ ও রোল পরিবর্তন হবে। নাম, অভিভাবকের তথ্য, নম্বর, হাজিরা, বকেয়া ও অন্যান্য তথ্য অপরিবর্তিত থাকবে। শ্রেণি পরিবর্তনের পর সংশ্লিষ্ট শ্রেণির ফলাফলের ভিত্তিতে মেধাক্রম স্বয়ংক্রিয়ভাবে পুনর্গণনা হবে।</div>
   <div className="inline-actions"><button className="btn primary" disabled={working||!grade||!roll||Number(roll)<1||(needsGroup&&!group)} onClick={run}>{working?"সংরক্ষণ হচ্ছে…":"Demote ও সংরক্ষণ"}</button><button className="btn" onClick={onClose}>বাতিল</button></div>
  </div>}
 </div></div>;
}
