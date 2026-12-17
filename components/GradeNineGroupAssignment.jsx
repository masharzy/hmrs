"use client";
import {useMemo,useState} from "react";
import {X,Save,Users} from "lucide-react";
import {toAsciiDigits} from "../lib/bangla-numbers";

const groups=[
 {id:"science",label:"বিজ্ঞান",options:[["agriculture","কৃষি শিক্ষা"],["higher-math","উচ্চতর গণিত"]]},
 {id:"business",label:"ব্যবসায় শিক্ষা",options:[["agriculture","কৃষি শিক্ষা"],["home-science","গার্হস্থ্য বিজ্ঞান"]]},
 {id:"humanities",label:"মানবিক",options:[["agriculture","কৃষি শিক্ষা"],["home-science","গার্হস্থ্য বিজ্ঞান"]]}
];
const groupLabel=id=>groups.find(g=>g.id===id)?.label||"বিভাগ নির্ধারিত নয়";
const defaultOptional=group=>group==="science"?"agriculture":group==="business"?"agriculture":"agriculture";

export default function GradeNineGroupAssignment({students,working,mutate,onClose}){
 const cohort=useMemo(()=>students.filter(s=>Number(s.grade)===9&&Number(s.promotedFrom)===8&&!s.deleting).sort((a,b)=>Number(a.roll||0)-Number(b.roll||0)),[students]);
 const [drafts,setDrafts]=useState(()=>Object.fromEntries(cohort.map(s=>[s.id,{
  group:s.group||"",
  optionalId:s.optionalId||s.fourthSubject||(s.group==="science"&&s.elective==="higher-math"?"higher-math":"agriculture")
 }])));
 const [saving,setSaving]=useState("");
 const [saved,setSaved]=useState({});
 const update=(id,patch)=>setDrafts(old=>({...old,[id]:{...old[id],...patch}}));
 async function save(student){
  const value=drafts[student.id],group=groups.find(g=>g.id===value?.group);
  if(!group||!group.options.some(x=>x[0]===value.optionalId))return;
  setSaving(student.id);
  const result=await mutate("student.subjects",{studentId:student.id,group:group.id,optionalId:value.optionalId,
   elective:group.id==="humanities"?(student.elective==="economics"?"economics":"civics"):value.optionalId});
  if(result)setSaved(old=>({...old,[student.id]:true}));
  setSaving("");
 }
 return <div className="record-modal-backdrop" role="dialog" aria-modal="true"><div className="record-modal" style={{maxWidth:900,maxHeight:"90vh",overflowY:"auto"}}>
  <div className="flex justify-between items-center gap-3 mb-3"><h3 className="font-bold flex items-center gap-2"><Users size={18}/> ৮ম থেকে ৯ম শ্রেণি: বিভাগ নির্ধারণ</h3>
   <button type="button" className="btn sm" onClick={onClose} aria-label="Close"><X size={15}/></button></div>
  <p className="muted text-sm">শুধু ৮ম থেকে ৯ম শ্রেণিতে উন্নীত শিক্ষার্থীদের তালিকা। প্রত্যেক শিক্ষার্থীর বিভাগ ও ৪র্থ বিষয় আলাদাভাবে নির্বাচন করে সংরক্ষণ করুন।</p>
  {!cohort.length?<div className="alert">promotedFrom = 8 তথ্যসহ ৯ম শ্রেণির কোনো শিক্ষার্থী পাওয়া যায়নি। শিক্ষার্থী তালিকা যাচাই না করে অন্য শিক্ষার্থীদের বিভাগ পরিবর্তন করা হবে না।</div>:
   <div className="grid gap-3">{cohort.map((s,i)=>{
    const value=drafts[s.id]||{group:"",optionalId:""};
    const selected=groups.find(g=>g.id===value.group);
    return <section key={s.id} className="panel p-3 grid gap-2">
     <div className="flex flex-wrap justify-between gap-2"><b>{toAsciiDigits(i+1)}. {s.name}</b><span className="muted text-xs">রোল {toAsciiDigits(s.roll)} · বর্তমান বিভাগ: {groupLabel(s.group)}</span></div>
     <div className="form-grid">
      <label className="field">নতুন বিভাগ<select value={value.group} onChange={e=>update(s.id,{group:e.target.value,optionalId:defaultOptional(e.target.value)})}>
       <option value="">বিভাগ নির্বাচন করুন</option>{groups.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}
      </select></label>
      <label className="field">৪র্থ বিষয়<select value={value.optionalId} disabled={!selected} onChange={e=>update(s.id,{optionalId:e.target.value})}>
       <option value="">বিষয় নির্বাচন করুন</option>{(selected?.options||[]).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
     </div>
     <div className="flex flex-wrap items-center justify-between gap-2"><span className="muted text-xs">{saved[s.id]?"সংরক্ষিত":"এখনো সংরক্ষণ করা হয়নি"}</span>
      <button type="button" className="btn sm primary" disabled={working||saving===s.id||!selected||!selected.options.some(x=>x[0]===value.optionalId)} onClick={()=>save(s)}>
       <Save size={14}/>{saving===s.id?"সংরক্ষণ হচ্ছে…":saved[s.id]?"পরিবর্তন সংরক্ষণ":"বিভাগ সংরক্ষণ"}
      </button></div>
    </section>;
   })}</div>}
  <div className="alert mt-3">এই কাজ শুধু বিভাগ ও ৪র্থ বিষয়ের তথ্য পরিবর্তন করবে। শিক্ষার্থীর নাম, রোল, অভিভাবক, পূর্বের নম্বর, ফলাফল, হাজিরা ও ফি পরিবর্তন করবে না।</div>
  <div className="inline-actions mt-3"><button type="button" className="btn" onClick={onClose}>বন্ধ করুন</button></div>
 </div></div>;
}
