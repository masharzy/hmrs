"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { BookOpen, GraduationCap, LayoutDashboard, Menu, X, ShieldCheck, UserCog, UsersRound, UserRound } from "lucide-react";
import { firebaseAuth } from "../lib/firebase-client";

const items=[["হোম","/"],["নোটিশ","/notices"],["ফলাফল","/login/student"]];
const loginItems=[["প্রধান শিক্ষক","/login/principal",ShieldCheck],["সহকারী প্রধান শিক্ষক","/login/assistant_principal",UserCog],["স্টাফ ম্যানেজার","/login/staff_manager",ShieldCheck],["শ্রেণি শিক্ষক","/login/class_teacher",UsersRound],["বিষয় শিক্ষক","/login/teacher",UserRound],["অভিভাবক","/login/guardian",UsersRound],["শিক্ষার্থী","/login/student",GraduationCap]];
export default function SiteHeader(){
 const [open,setOpen]=useState(false);
 const [signedIn,setSignedIn]=useState(null);
 useEffect(()=>{
  let unsubscribe=()=>{};
  let checkSequence=0;
  try{
   unsubscribe=onAuthStateChanged(firebaseAuth(),async user=>{
    const sequence=++checkSequence;
    setSignedIn(null);
    if(!user){setSignedIn(false);return;}
    // The header only needs to know whether the account is a valid portal user. Remember
    // the answer for this browser tab for 10 minutes instead of asking on every page.
    const memoKey="hmrs-identity:"+user.uid;
    try{
     const memo=JSON.parse(sessionStorage.getItem(memoKey)||"null");
     if(memo&&Date.now()-memo.at<10*60*1000){setSignedIn(memo.ok);return;}
    }catch{}
    try{
     const token=await user.getIdToken();
     const response=await fetch("/api/portal?resource=identity",{
      headers:{Authorization:"Bearer "+token},
      cache:"no-store"
     });
     const payload=await response.json();
     if(sequence!==checkSequence)return;
     const allowedRoles=["principal","assistant_principal","staff_manager","class_teacher","teacher","student","guardian"];
     const ok=response.ok&&allowedRoles.includes(payload?.actor?.role);
     try{sessionStorage.setItem(memoKey,JSON.stringify({ok,at:Date.now()}))}catch{}
     setSignedIn(ok);
    }catch{
     if(sequence===checkSequence)setSignedIn(false);
    }
   },()=>setSignedIn(false));
  }catch{setSignedIn(false)}
  return ()=>{checkSequence++;unsubscribe()};
 },[]);
 const menuItems=[...items.filter(([label])=>signedIn!==true||label!=="ফলাফল")];
 return <header className="site-header" style={{background:"white",borderBottom:"1px solid #e7eceb",position:"sticky",top:0,zIndex:30}}>
  <div className="container flex items-center justify-between" style={{height:72,gap:20}}>
   <Link href="/" className="flex items-center gap-3" aria-label="বিদ্যালয়ের হোম পেজ">
    <div style={{height:43,width:43,borderRadius:8,background:"#176b61",color:"white"}} className="flex items-center justify-center"><GraduationCap size={24}/></div>
    <div className="hmrs-site-brand-text"><strong>হাজী মতিউর রহমান সরকার উচ্চ বিদ্যালয়</strong><small>EIIN ১১২৩৫৯</small></div>
   </Link>
   <nav className="desktop-only flex items-center gap-6" aria-label="মূল নেভিগেশন">
    {items.filter(([label])=>signedIn!==true||label!=="ফলাফল").map(([label,href])=><Link key={href} className="text-sm font-semibold hover:text-primary" href={href}>{label}</Link>)}
   </nav>
   <button aria-label={open?"মেনু বন্ধ করুন":"সব লগইন ও নেভিগেশন খুলুন"} aria-expanded={open} aria-controls="hmrs-site-menu" className="btn sm site-menu-trigger" onClick={()=>setOpen(v=>!v)}>{open?<X size={19}/>:<Menu size={19}/>}<span>মেনু</span></button>
  </div>
  {open&&<div id="hmrs-site-menu" className="site-menu-panel">
   <nav className="site-menu-main" aria-label="মূল নেভিগেশন">{menuItems.map(([name,href])=><Link key={href} href={href} onClick={()=>setOpen(false)}>{name}</Link>)}{signedIn===true&&<Link href="/dashboard/overview" onClick={()=>setOpen(false)}><LayoutDashboard size={15}/> ড্যাশবোর্ড</Link>}</nav>
   <div className="site-menu-login-title"><BookOpen size={16}/> সকল লগইন</div>
   <nav className="site-menu-login-grid" aria-label="সকল পোর্টাল লগইন">{loginItems.map(([name,href,Icon])=><Link key={href} href={href} onClick={()=>setOpen(false)}><Icon size={17}/><span>{name}</span></Link>)}</nav>
  </div>}
 </header>;
}
