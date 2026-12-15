"use client";
import {useEffect,useState} from "react";
import {Pencil,Plus,Trash2,Users,X} from "lucide-react";
import {toBanglaDigits} from "../lib/bangla-numbers";

const blank={name:"",designation:""};
export default function PublicStaffManager({request,mutate,working,error}){
 const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 const [modal,setModal]=useState(null),[values,setValues]=useState(blank),[localError,setLocalError]=useState("");
 useEffect(()=>{let live=true;setLoading(true);request("public.staff").then(r=>{if(live)setItems(r.items||[])}).catch(e=>{if(live)setLocalError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[request,revision]);
 function open(item){setModal(item?{kind:"edit",item}:{kind:"create"});setValues(item?{name:item.name||"",designation:item.designation||""}:blank);setLocalError("")}
 function close(){if(!working)setModal(null)}
 async function save(e){e.preventDefault();setLocalError("");if(!values.name.trim()||!values.designation.trim()){setLocalError("নাম ও ডিজিগনেশন দুটোই লিখুন");return}
 const result=modal.kind==="create"?await mutate("publicStaff.create",values):await mutate("publicStaff.update",{id:modal.item.id,...values});
 if(result){setModal(null);setRevision(x=>x+1)}}
 async function remove(item){if(!window.confirm(item.name+" — "+item.designation+"-এর পরিচিতি ওয়েবসাইট থেকে মুছে ফেলবেন?"))return;const result=await mutate("publicStaff.delete",{id:item.id,confirmed:true});if(result)setRevision(x=>x+1)}
 return <section className="hmrs-accounts mt-8">
  <div className="hmrs-accounts-toolbar"><div><h2 className="section-title"><Users size={20} className="inline mr-2"/>লগইনবিহীন স্টাফ পরিচিতি</h2><p className="muted text-xs">শুধু ওয়েবসাইটের শিক্ষক-কর্মচারী তালিকায় নাম ও ডিজিগনেশন দেখাবে। কোনো লগইন, PIN বা হাজিরা অ্যাকাউন্ট তৈরি হবে না।</p></div>
   <button className="btn primary" type="button" onClick={()=>open(null)}><Plus size={16}/> স্টাফ যুক্ত করুন</button></div>
  {(localError||error)&&<p className="alert error">{localError||error}</p>}
  <div className="panel table-wrap"><table><thead><tr><th>ক্রম</th><th>নাম</th><th>ডিজিগনেশন</th><th>কার্যক্রম</th></tr></thead><tbody>
   {items.map((item,i)=><tr key={item.id}><td>{toBanglaDigits(i+1)}</td><td className="font-bold">{item.name}</td><td>{item.designation}</td><td><div className="inline-actions"><button className="btn sm" onClick={()=>open(item)} type="button"><Pencil size={14}/> Edit</button><button className="btn sm danger" onClick={()=>remove(item)} type="button" disabled={working}><Trash2 size={14}/> Delete</button></div></td></tr>)}
  </tbody></table>{loading?<p className="empty">তথ্য লোড হচ্ছে…</p>:!items.length&&<p className="empty">এখনো কোনো লগইনবিহীন স্টাফ যুক্ত করা হয়নি।</p>}</div>
  {modal&&<div className="record-modal-backdrop"><section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="public-staff-title">
   <div className="record-modal-head"><div><h2 id="public-staff-title">{modal.kind==="create"?"নতুন স্টাফ যুক্ত করুন":"স্টাফের পরিচিতি সম্পাদনা"}</h2><p className="muted text-xs">এই তথ্য শুধু ওয়েবসাইটের তালিকায় প্রকাশিত হবে।</p></div><button className="btn sm" type="button" onClick={close}><X size={17}/></button></div>
   <form onSubmit={save}><div className="record-modal-body"><label className="field">স্টাফের নাম<input value={values.name} maxLength={120} onChange={e=>setValues(v=>({...v,name:e.target.value}))} required placeholder="পূর্ণ নাম"/></label>
    <label className="field">ডিজিগনেশন / পদবি<input value={values.designation} maxLength={120} onChange={e=>setValues(v=>({...v,designation:e.target.value}))} required placeholder="যেমন: অফিস সহায়ক / নৈশপ্রহরী"/></label>
    {localError&&<p role="alert" className="alert error">{localError}</p>}
   </div><div className="record-modal-actions"><button className="btn" type="button" onClick={close} disabled={working}>বাতিল</button><button className="btn primary" type="submit" disabled={working}>{working?"সংরক্ষণ হচ্ছে…":"সংরক্ষণ করুন"}</button></div></form>
  </section></div>}
 </section>
}
