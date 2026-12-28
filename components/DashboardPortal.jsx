"use client";
import { subscribeFeed, changedKeys } from "../lib/realtime-feed.js";
import { cacheGet, cachePeek, cacheSet, cacheClear, isFresh, versionParam, sinceParam } from "../lib/client-cache.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { useRouter } from "next/navigation";
import { ArrowUpCircle, ArrowDownCircle, Bell, BookOpen, CalendarCheck2, CalendarDays, ClipboardCheck, CreditCard, FilePenLine, FileText, GraduationCap, LayoutDashboard, LogOut, MessageCircle, Printer, RefreshCw, School, Settings, ShieldCheck, Users, Wallet, Check, X, Plus, Send, Search, UserPlus, LockKeyhole, Pencil, Trash2, Menu, ChevronLeft, ChevronRight, AlertTriangle, MapPin, Phone, Smartphone } from "lucide-react";
import { firebaseAuth } from "../lib/firebase-client";
import { evaluateTranscript, getSubjects,FOURTH_SUBJECT_OPTIONS,fourthSubjectSelection,selectedFourthSubject } from "../lib/academic";
import dynamic from "next/dynamic";

import Marksheet from "./Marksheet";
const CertificateManager=dynamic(()=>import("./CertificateManager"),{ssr:false});
const SecurityCenter=dynamic(()=>import("./SecurityCenter"),{ssr:false});
import DashboardShell, { DashboardSkeleton } from "./DashboardShell";
const SmartClassroom=dynamic(()=>import("./SmartClassroom"),{ssr:false});
import DashboardOverview from "./DashboardOverview";
import DashboardStudentHome from "./DashboardStudentHome";
const ExamManager=dynamic(()=>import("./ExamManager"),{ssr:false});
const NoticeManager=dynamic(()=>import("./NoticeManager"),{ssr:false});
const ChangePinForm=dynamic(()=>import("./ChangePinForm"),{ssr:false});
const ResultEntryGrid=dynamic(()=>import("./ResultEntryGrid"),{ssr:false});
const AccountManager=dynamic(()=>import("./AccountManager"),{ssr:false});
const AccountPinReset=dynamic(()=>import("./AccountPinReset"),{ssr:false});
const GuardianRequestManager=dynamic(()=>import("./GuardianRequestManager"),{ssr:false});

import { Pager, PrincipalRecordEditor, DeleteStudentModal } from "./PrincipalRecordEditor";
const PublicStaffManager=dynamic(()=>import("./PublicStaffManager"),{ssr:false});
const StaffAttendance=dynamic(()=>import("./StaffAttendance"),{ssr:false});
const StaffLeave=dynamic(()=>import("./StaffLeave"),{ssr:false});
import { toBanglaDigits, toAsciiDigits, gradeLabel } from "../lib/bangla-numbers";
import {enNumber,enGrade,enStream,enSubject,enPart} from "../lib/result-english.js";
const formatClassEnglish=(grade,group)=>enGrade(grade)+(group?" · "+enStream(group):"");
import { formatClass, groupNames } from "../lib/student-admin";
import {storedAdmissionSession} from "../lib/admission-session.js";
import { allowedSubjects } from "../lib/staff-permissions.js";
import StudentResultCard from "./StudentResultCard";
import StudentPromotion from "./StudentPromotion";
import StudentDemotion from "./StudentDemotion";
import ClassSevenMeritRolls from "./ClassSevenMeritRolls";
import SchoolSwitches from "./SchoolSwitches";
import {buildClassResultMetrics} from "../lib/result-metrics.js";
import AttendanceWhatsAppBatch from "./AttendanceWhatsAppBatch";
import {examAppliesToStudent,examScopeGrade,examScopeLabel,examStudents} from "../lib/exam-scope.js";
const ExamCreateModal=dynamic(()=>import("./ExamCreateModal"),{ssr:false});
const ResultPublishControls=dynamic(()=>import("./ResultPublishControls"),{ssr:false});
const AttendanceReport=dynamic(()=>import("./AttendanceReport"),{ssr:false});

// Parameter-scoped keys keep attendance dates and exam results separate.
const routeKey=(section,date,examId)=>["attendance","staff-attendance","staff-leave"].includes(section)?section+":"+date:section;
const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const roleNames={principal:"প্রধান শিক্ষক",assistant_principal:"সহকারী প্রধান শিক্ষক",staff_manager:"স্টাফ ম্যানেজার",class_teacher:"শ্রেণি শিক্ষক",teacher:"বিষয় শিক্ষক",student:"শিক্ষার্থী",guardian:"অভিভাবক"};
const statusNames={present:"Present",absent:"Absent",left_early:"Left Early"};
const roles={
 student: [["overview","My Dashboard",LayoutDashboard],["records","Attendance & Dues",CalendarCheck2],["results","Results & Marksheet",GraduationCap],["profile","নিজের PIN পরিবর্তন",LockKeyhole]],
 guardian: [["overview","সন্তানের তথ্য",LayoutDashboard],["records","হাজিরা ও বকেয়া",CalendarCheck2],["results","ফলাফল ও মার্কশিট",GraduationCap],["profile","নিজের PIN পরিবর্তন",LockKeyhole]],
 teacher: [["overview","Overview",LayoutDashboard],["students","Student",Users],["attendance","Attendance",CalendarCheck2],["staff-attendance","শিক্ষক হাজিরা",CalendarCheck2],["staff-leave","ছুটির আবেদন ও হিসাব",CalendarDays],["marks","Input Results",FilePenLine],["profile","নিজের PIN পরিবর্তন",LockKeyhole],["classroom","স্মার্ট ক্লাসরুম",BookOpen]],
 class_teacher: [["overview","Overview",LayoutDashboard],["students","Student",Users],["admissions","Admission Approvals",ClipboardCheck],["attendance","Attendance",CalendarCheck2],["staff-attendance","শিক্ষক হাজিরা",CalendarCheck2],["staff-leave","ছুটির আবেদন ও হিসাব",CalendarDays],["exams","Results",GraduationCap],["marks","Input Results",FilePenLine],["finance","Class Accounts",Wallet],["profile","নিজের PIN পরিবর্তন",LockKeyhole],["classroom","স্মার্ট ক্লাসরুম",BookOpen]],
 assistant_principal: [["overview","Overview",LayoutDashboard],["students","Student",Users],["admissions","Admission Approvals",ClipboardCheck],["attendance","Attendance",CalendarCheck2],["staff-attendance","শিক্ষক হাজিরা",CalendarCheck2],["staff-leave","ছুটির হিসাব",CalendarDays],["exams","Results",GraduationCap],["marks","Input Results",FilePenLine],["finance","Finance",Wallet],["notices","Notices",Bell],["accounts","Staff Accounts & PIN Reset",ShieldCheck],["security","Login Security",LockKeyhole],["profile","নিজের PIN পরিবর্তন",LockKeyhole],["classroom","স্মার্ট ক্লাসরুম",BookOpen]],
 staff_manager: [["overview","Overview",LayoutDashboard],["students","Student",Users],["admissions","Admission Approvals",ClipboardCheck],["attendance","Attendance",CalendarCheck2],["staff-attendance","শিক্ষক হাজিরা",CalendarCheck2],["staff-leave","ছুটির হিসাব",CalendarDays],["exams","Results",GraduationCap],["marks","Input Results",FilePenLine],["finance","Finance",Wallet],["notices","Notices",Bell],["accounts","Staff Accounts & PIN Reset",ShieldCheck],["security","Login Security",LockKeyhole],["settings","Website Settings",Settings],["donors","দাতা সদস্য",UserPlus],["certificates","ছাড়পত্র ও প্রশংসাপত্র",FileText],["profile","নিজের PIN পরিবর্তন",LockKeyhole],["classroom","স্মার্ট ক্লাসরুম",BookOpen]],
 principal: [["overview","Overview",LayoutDashboard],["students","Student",Users],["admissions","Admission Approvals",ClipboardCheck],["attendance","Attendance",CalendarCheck2],["staff-attendance","শিক্ষক হাজিরা",CalendarCheck2],["staff-leave","ছুটির হিসাব",CalendarDays],["exams","Results",GraduationCap],["marks","Input Results",FilePenLine],["finance","Finance",Wallet],["notices","Notices",Bell],["accounts","Staff Accounts",ShieldCheck],["security","Login Security",LockKeyhole],["settings","Website Settings",Settings],["donors","দাতা সদস্য",UserPlus],["certificates","ছাড়পত্র ও প্রশংসাপত্র",FileText],["profile","নিজের PIN পরিবর্তন",LockKeyhole],["classroom","স্মার্ট ক্লাসরুম",BookOpen]]
};
const Field=({label,children})=><label className="field">{label}{children}</label>;
const Input=({value,onChange,placeholder="",type="text",min,step,required=true,...rest})=><input type={type==="number"?"text":type} inputMode={type==="number"?"decimal":undefined} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} min={min} step={step} required={required} {...rest}/>;
const Select=({value,onChange,choices})=><select value={value} onChange={e=>onChange(e.target.value)}>{choices.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>;
const gradeChoices=[6,7,8,9,10].map(g=>[String(g),enGrade(g)]);
const studentContactMobile=student=>{
 for(const value of [student?.studentPhone,student?.fatherPhone,student?.motherPhone]){
  const raw=toAsciiDigits(String(value||"")).replace(/[^0-9]/g,"");
  if(/^01[3-9][0-9]{8}$/.test(raw))return raw;
  if(/^8801[3-9][0-9]{8}$/.test(raw))return "0"+raw.slice(3);
  if(/^1[3-9][0-9]{8}$/.test(raw))return "0"+raw;
 }
 return "";
};
const studentContactLabel=student=>studentContactMobile(student)===guardianMobile(student)?"অভিভাবকের নম্বর":"শিক্ষার্থীর নম্বর";
const guardianMobile=student=>{
 for(const value of [student?.fatherPhone,student?.motherPhone]){
  const raw=toAsciiDigits(String(value||"")).replace(/[^0-9]/g,"");
  if(/^01[3-9][0-9]{8}$/.test(raw))return raw;
  if(/^8801[3-9][0-9]{8}$/.test(raw))return "0"+raw.slice(3);
  if(/^1[3-9][0-9]{8}$/.test(raw))return "0"+raw;
 }
 return "";
};
const contactMessage=(student,status)=>{
 const situation=status==="absent"?"আজ বিদ্যালয়ে অনুপস্থিত":status==="left_early"?"আজ অনুমতি ছাড়া বিদ্যালয় ত্যাগ করেছে":"হাজিরা সংক্রান্ত বিষয়ে";
 return "সম্মানিত অভিভাবক, "+student.name+" (শ্রেণি "+toAsciiDigits(student.grade)+", রোল "+toAsciiDigits(student.roll)+") "+situation+"। অনুগ্রহ করে বিদ্যালয়ের সঙ্গে যোগাযোগ করুন। — হাজী মতিউর রহমান সরকার উচ্চ বিদ্যালয়";
};
const phoneLink=(student,status)=>{
 const phone=guardianMobile(student).replace(/^0/,"880");
 return phone?"https://wa.me/"+phone+"?text="+encodeURIComponent(contactMessage(student,status)):"#";
};
const smsLink=(student,status)=>{
 const phone=guardianMobile(student);
 return phone?"sms:"+phone+"?body="+encodeURIComponent(contactMessage(student,status)):"#";
};
function AttendanceContactActions({student,status}){
 const [operator,setOperator]=useState("");
 const phone=guardianMobile(student);
 if(!phone)return <span className="muted text-xs">অভিভাবকের নম্বর নেই</span>;
 return <div className="grid gap-2 min-w-[150px]">
  {status==="absent"&&<label className="text-xs muted">SMS পাঠানোর SIM/অপারেটর
   <select className="mt-1 w-full" value={operator} onChange={e=>setOperator(e.target.value)}>
    <option value="">ফোনে SIM নির্বাচন করুন</option>
    {["গ্রামীণফোন","রবি","বাংলালিংক","এয়ারটেল","টেলিটক"].map(name=><option key={name} value={name}>{name}</option>)}
   </select>
  </label>}
  <div className="inline-actions">
   <a className="btn sm" href={phoneLink(student,status)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/> WhatsApp</a>
   {status==="absent"&&<button type="button" className="btn sm" disabled={!operator} onClick={()=>{window.location.href=smsLink(student,status)}}><Smartphone size={14}/> SMS</button>}
   <a className="btn sm" href={"tel:"+phone}><Phone size={14}/> Call</a>
  </div>
  {status==="absent"&&<p className="muted text-xs mb-0">{operator?operator+" SIM নির্বাচিত":"SMS পাঠানোর SIM নির্বাচন করুন"}। SMS অ্যাপে Send চাপুন; প্রয়োজনে ফোনের SIM chooser থেকে SIM বেছে নিন।</p>}
 </div>;
}

function TeacherStudentContactActions({student}){
 const phone=studentContactMobile(student);
 if(!phone)return <span className="muted text-xs">শিক্ষার্থী/অভিভাবকের নম্বর নেই</span>;
 const whatsapp="880"+phone.replace(/^0/,"");
 const message="আসসালামু আলাইকুম, "+student.name+"। (শ্রেণি "+toAsciiDigits(student.grade)+", রোল "+toAsciiDigits(student.roll)+") — হাজী মতিউর রহমান সরকার উচ্চ বিদ্যালয় থেকে যোগাযোগ করছি।";
 return <div className="grid gap-1 min-w-[150px]">
  <div className="inline-actions">
   <a className="btn sm" href={"https://wa.me/"+whatsapp+"?text="+encodeURIComponent(message)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/> WhatsApp মেসেজ</a>
   <a className="btn sm" href={"https://wa.me/"+whatsapp} target="_blank" rel="noopener noreferrer" title="WhatsApp chat খুলবে; এরপর WhatsApp-এর Call আইকনে চাপুন"><Phone size={14}/> WhatsApp কল</a>
   <a className="btn sm" href={"tel:"+phone}><Phone size={14}/> সাধারণ কল</a>
  </div>
  <p className="muted text-xs mb-0">{studentContactLabel(student)} · WhatsApp কলের জন্য চ্যাট খুলে Call আইকনে চাপুন।</p>
 </div>;
}

function PrincipalGuardianActions({student,request}){
 const [operator,setOperator]=useState("");
 const [sending,setSending]=useState(false),[sendResult,setSendResult]=useState("");
 const phone=guardianMobile(student);
 if(!phone)return <span className="muted text-xs">অভিভাবকের নম্বর নেই</span>;
 const openSms=()=>{
  if(!operator)return;
  window.location.href="sms:"+phone+"?body="+encodeURIComponent(contactMessage(student,"contact"));
 };
 const sendViaApi=async()=>{
  const message=window.prompt("অভিভাবককে WhatsApp-এ পাঠানোর বার্তা লিখুন (সর্বোচ্চ ৯০০ অক্ষর):","");
  if(!message||!message.trim())return;
  if(!window.confirm("অভিভাবক এই নম্বরে বিদ্যালয়ের WhatsApp বার্তা পেতে সম্মতি দিয়েছেন—নিশ্চিত করে পাঠাবেন?"))return;
  setSending(true);setSendResult("");
  try{
   const requestId=window.crypto?.randomUUID?.();
   if(!requestId)throw new Error("এই ব্রাউজারে নিরাপদ Request ID তৈরি করা যাচ্ছে না।");
   const result=await request("whatsapp.send",{body:{action:"whatsapp.principal.send",studentId:student.id,message:message.trim(),requestId}});
   setSendResult(result.message||"WhatsApp API-তে পাঠানোর অনুরোধ গ্রহণ করা হয়েছে।");
  }catch(error){setSendResult(error.message||"বার্তা পাঠানো যায়নি।")}
  finally{setSending(false)}
 };
 return <div className="grid gap-2 min-w-[150px]">
  <div className="inline-actions">
   <a className="btn sm" href={phoneLink(student,"contact")} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/> WhatsApp খুলুন</a>
   <button type="button" className="btn sm primary" disabled={sending} onClick={sendViaApi}><Send size={14}/> {sending?"পাঠানো হচ্ছে…":"API দিয়ে পাঠান"}</button>
   <a className="btn sm" href={"tel:"+phone}><Phone size={14}/> Call</a>
  </div>
  {sendResult&&<p role="status" className="muted text-xs mb-0">{sendResult}</p>}
  <label className="text-xs muted">SMS-এর জন্য SIM/অপারেটর
   <select className="mt-1 w-full" value={operator} onChange={e=>setOperator(e.target.value)}>
    <option value="">অপারেটর নির্বাচন করুন</option>
    {["গ্রামীণফোন","রবি","বাংলালিংক","এয়ারটেল","টেলিটক"].map(name=><option key={name} value={name}>{name}</option>)}
   </select>
  </label>
  <button type="button" className="btn sm" disabled={!operator} onClick={openSms}><Smartphone size={14}/> SMS লিখুন</button>
  <p className="muted text-xs mb-0">{operator?operator+" নির্বাচিত": "SMS পাঠাতে SIM/অপারেটর নির্বাচন করুন"}। ফোনের SMS অ্যাপে SIM নিশ্চিত করে শিক্ষক Send করবেন।</p>
 </div>;
}
export default function DashboardPortal() {
 const router=useRouter(),pathname=usePathname();
 const tab=pathname?.split("/")[2]||"overview";
 const [actor,setActor]=useState(null),[profile,setProfile]=useState(null);
 const [loadingSection,setLoadingSection]=useState(false);
 const loadedRoutes=useRef(new Set()),routeCache=useRef(new Map()),loadSequence=useRef(0);
 const activeUid=useRef(""),activeRouteRequest=useRef(null);
 const dateSequence=useRef(0),examSequence=useRef(0);
 const [changingDate,setChangingDate]=useState(false),[changingExam,setChangingExam]=useState(false);
 const [editing,setEditing]=useState(null),[deleting,setDeleting]=useState(null);
 const [activeApplicationId,setActiveApplicationId]=useState("");
 const [page,setPage]=useState(1),[admissionsPage,setAdmissionsPage]=useState(1);
 const [studentGrade,setStudentGrade]=useState(""),[studentGroup,setStudentGroup]=useState(""),[studentSession,setStudentSession]=useState(""),[promoting,setPromoting]=useState(null),[demoting,setDemoting]=useState(null),[classSevenRanking,setClassSevenRanking]=useState(false);
 const [attendanceGrade,setAttendanceGrade]=useState(""),[attendanceGroup,setAttendanceGroup]=useState("");
 const [admissionGrade,setAdmissionGrade]=useState(""),[admissionGroup,setAdmissionGroup]=useState("");
 const [data,setData]=useState({students:[],admissions:[],attendance:[],exams:[],marks:[],ledger:[],notices:[],routines:[],users:[],staffAttendance:[],staffUsers:[],staffLeaveRequests:[],staffLeaveBalances:[],settings:{}});
 const [busy,setBusy]=useState(true),[working,setWorking]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const [date,setDate]=useState(today()),[query,setQuery]=useState(""),[selectedStudent,setSelectedStudent]=useState(""),[examId,setExamId]=useState("");
 const [markSubject,setMarkSubject]=useState(""),[markScores,setMarkScores]=useState({});
 // Published results are locked; the principal must unpublish before editing.
 const [publicationTick,setPublicationTick]=useState(0),[individualPublished,setIndividualPublished]=useState(null);
 const [markMode,setMarkMode]=useState("grid");
 const markModeRef=useRef("grid");markModeRef.current=markMode;
 const [creatingExam,setCreatingExam]=useState(false),[editingExam,setEditingExam]=useState(null);
 const [selectedPublishedExam,setSelectedPublishedExam]=useState("");
 const [individualGrade,setIndividualGrade]=useState(""),[individualGroup,setIndividualGroup]=useState("");
 const [resultsView,setResultsView]=useState("summary"),[resultsGrade,setResultsGrade]=useState(""),[resultsGroup,setResultsGroup]=useState(""),[selectedResultsStudent,setSelectedResultsStudent]=useState("");
 const [printingAllMarksheets,setPrintingAllMarksheets]=useState(false);
 const [ledgerForm,setLedgerForm]=useState({type:"income",amount:"",grade:"6",description:""});
 const [photo,setPhoto]=useState(""),[photo2,setPhoto2]=useState(""),[subtitle,setSubtitle]=useState(""),[uploadFile,setUploadFile]=useState(null),[uploadFile2,setUploadFile2]=useState(null);
 const [staffGeofenceForm,setStaffGeofenceForm]=useState({latitude:"",longitude:"",radiusMeters:"150"});
 const schoolProfileValue=(settings,key,fallback)=>{const value=settings?.[key]||fallback;if(key==="principalName"&&value==="MAHDY ABRAR SHARZY")return "MAHMUDUR RAHMAN SARKER";return value};
 const [schoolProfiles,setSchoolProfiles]=useState({principalName:"MAHMUDUR RAHMAN SARKER",principalDesignation:"প্রধান শিক্ষক",principalPhotoUrl:"",assistantPrincipalName:"",assistantPrincipalDesignation:"সহকারী প্রধান শিক্ষক",assistantPrincipalPhotoUrl:"",staffManagerName:"MAHDY ABRAR SHARZY",staffManagerDesignation:"স্টাফ ম্যানেজার",staffManagerPhotoUrl:"",founderName:"",founderDesignation:"প্রতিষ্ঠাতা",founderPhotoUrl:""});
 const photoUploadInput=useRef(null),photo2UploadInput=useRef(null),founderPhotoUploadInput=useRef(null);
 const [founderUploadFile,setFounderUploadFile]=useState(null);
 const [donors,setDonors]=useState([]);
 const [founderLocalPreview,setFounderLocalPreview]=useState("");
 useEffect(()=>{if(!founderUploadFile){setFounderLocalPreview("");return;}const url=URL.createObjectURL(founderUploadFile);setFounderLocalPreview(url);return()=>URL.revokeObjectURL(url);},[founderUploadFile]);
 const [studentSubject,setStudentSubject]=useState({group:"science",elective:"agriculture",fourthSubject:"agriculture",optionalId:"agriculture"});

 async function request(resource,opts){
  const auth=firebaseAuth(),u=auth.currentUser;if(!u)throw Error("Sign in required");
  const token=await u.getIdToken();
  const r=await fetch("/api/portal"+(opts?.body?"":"?resource="+encodeURIComponent(resource)+(opts?.params?"&"+opts.params:"")),{
   method:opts?.body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
   body:opts?.body?JSON.stringify(opts.body):undefined,cache:"no-store",signal:opts?.signal
  });
  const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||"Server request failed"),{code:d.code,status:r.status});return d;
 }
 // Apply a route's data to the screen (from the server or from the browser cache).
 function applyRoute(entry){
  if(entry?.profile)setProfile(entry.profile);
  if(!entry?.data)return;
  setData(old=>({...old,...entry.data}));
  const settings=entry.data.settings;
  if(settings){setPhoto(settings.photoUrl||"");setPhoto2(settings.photoUrl2||"");setSubtitle(settings.subtitle||"");setStaffGeofenceForm({latitude:settings.staffGeofenceLatitude??"",longitude:settings.staffGeofenceLongitude??"",radiusMeters:String(settings.staffGeofenceRadiusMeters||150)});setSchoolProfiles(old=>({...old,...Object.fromEntries(Object.keys(old).map(k=>[k,schoolProfileValue(settings,k,old[k])]))}));setDonors(Array.isArray(settings.donors)?settings.donors:[])}
 }
 // Store a route in memory and, when the server gave version tokens, in IndexedDB.
 function putRoute(key,entry,uid=actor?.uid||activeUid.current){
  routeCache.current.set(key,entry);
  if(uid&&entry?.versions)cacheSet(uid+"|route|"+key,entry);
 }
 // Records changed since the last sync replace their cached copies (by id).
 function mergeDelta(cached,r,now){
  const data={...cached.data};
  for(const [name,items] of Object.entries(r.delta||{})){
   const byId=new Map((data[name]||[]).map(x=>[x.id,x]));
   for(const item of items)byId.set(item.id,item);
   data[name]=[...byId.values()];
  }
  return {...cached,data,versions:r.versions,since:r.since||cached.since,validatedAt:now};
 }
 // Load a dashboard section. Cached data is shown at once and confirmed with the
 // server's version tokens: when nothing changed the server reads only a few small
 // version documents instead of students and marks.
 async function refresh(who=actor,chosenDate=date,chosenExam=examId,section=tab,force=false){
  if(!who)return;
  // The classroom is a self-contained client-side teaching workspace; it must not request a server data section.
  if(section==="classroom"){setLoadingSection(false);return;}
  const key=routeKey(section,chosenDate,chosenExam);
  if(section==="profile"||section==="security"){
   activeRouteRequest.current?.abort();
   ++loadSequence.current;routeCache.current.set(key,{data:{}});setLoadingSection(false);return;
  }
  activeRouteRequest.current?.abort();
  const seq=++loadSequence.current;
  const memoryEntry=routeCache.current.get(key);
  // Entries without versions (sections that are not cached server-side) stay in memory as before.
  if(!force&&memoryEntry&&(!memoryEntry.versions||isFresh(memoryEntry))){
   setLoadingSection(false);applyRoute(memoryEntry);return;
  }
  const cached=force?null:(memoryEntry?.versions?memoryEntry:await cacheGet(who.uid+"|route|"+key));
  if(loadSequence.current!==seq)return;
  if(cached)applyRoute(cached);
  const controller=new AbortController();
  activeRouteRequest.current=controller;
  setLoadingSection(!cached);
  try{
   const wantMarks=section==="marks"&&markModeRef.current==="individual";
   const r=await request("dashboard.data",{params:"section="+encodeURIComponent(section)+"&date="+encodeURIComponent(chosenDate)+"&examId="+encodeURIComponent(chosenExam)+(wantMarks?"&marks=1":"")+versionParam(cached)+sinceParam(cached),signal:controller.signal});
   if(loadSequence.current===seq){
    const now=Date.now();
    const entry=r.notModified&&cached?{...cached,validatedAt:now,since:r.since||cached.since}
     :r.delta&&cached?mergeDelta(cached,r,now)
     :{profile:r.profile,data:r.data,versions:r.versions,since:r.since,fetchedAt:now,validatedAt:now};
    putRoute(key,entry,who.uid);
    loadedRoutes.current.add(key);
    if(!r.notModified)applyRoute(entry);
   }
  }finally{if(loadSequence.current===seq)setLoadingSection(false);if(activeRouteRequest.current===controller)activeRouteRequest.current=null}
 }
 useEffect(()=>{
  let alive=true,unsubscribe=()=>{};
  try{unsubscribe=onAuthStateChanged(firebaseAuth(),async user=>{
   if(!user){activeUid.current="";activeRouteRequest.current?.abort();routeCache.current.clear();cacheClear();router.replace("/login/student");return;}
   if(activeUid.current&&activeUid.current!==user.uid){
    activeRouteRequest.current?.abort();routeCache.current.clear();loadedRoutes.current.clear();cacheClear();
    ++loadSequence.current;setActor(null);setProfile(null);setBusy(true);
    setData({students:[],admissions:[],attendance:[],exams:[],marks:[],ledger:[],notices:[],routines:[],users:[],staffAttendance:[],staffUsers:[],staffLeaveRequests:[],staffLeaveBalances:[],settings:{}});
   }
   const initialSection=tab==="classroom"?"overview":tab;
   if(activeUid.current===user.uid&&routeCache.current.has(routeKey(initialSection,date,examId)))return;
   activeUid.current=user.uid;
   try{
    const key=routeKey(initialSection,date,examId);
    const cached=["profile","security"].includes(initialSection)?null:await cacheGet(user.uid+"|route|"+key);
    if(cached&&alive)applyRoute(cached);
    const p=await request("dashboard.data",{params:"section="+encodeURIComponent(initialSection)+"&date="+encodeURIComponent(date)+"&examId="+encodeURIComponent(examId)+versionParam(cached)+sinceParam(cached)});
    if(!alive||firebaseAuth().currentUser?.uid!==user.uid)return;
    const now=Date.now();
    const entry=p.notModified&&cached?{...cached,validatedAt:now,since:p.since||cached.since}:{profile:p.profile,data:p.data,versions:p.versions,since:p.since,fetchedAt:now,validatedAt:now};
    if(!p.notModified)applyRoute(entry);
    putRoute(key,entry,user.uid);
    loadedRoutes.current.add(key);
    setActor(p.actor);setBusy(false);
   }catch(e){if(alive){setError(e.message);setBusy(false)}}
  })}catch(e){setError(e.message);setBusy(false)}
  return ()=>{alive=false;unsubscribe()};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{
  if(!actor)return;
  if(!(roles[actor.role]||[]).some(([key])=>key===tab)){
   router.replace("/dashboard/overview");return;
  }
  refresh(actor,date,examId,tab).catch(e=>{if(e?.name!=="AbortError")setError(e.message)});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[actor?.uid,tab]);
 const examCacheKey=v=>(actor?.uid||activeUid.current)+"|exam|"+v;
 // Realtime: when the feed says data behind the open section changed, revalidate it
 // (only that data is fetched again). Sections opened later revalidate on open.
 const screenRef=useRef({});screenRef.current={tab,date,examId};
 const revalidateTimer=useRef(null);
 function revalidateCurrent(){
  clearTimeout(revalidateTimer.current);
  revalidateTimer.current=setTimeout(()=>{
   const {tab:t,date:d,examId:e}=screenRef.current;
   const key=routeKey(t,d,e),entry=routeCache.current.get(key);
   if(!entry?.versions||!actor)return;
   putRoute(key,{...entry,validatedAt:0});
   refresh(actor,d,e,t).catch(()=>{});
  },300);
 }
 // Mark cached sections whose data changed; revalidate the open one now.
 function onFeedChange(feed,attendanceDoc){
  let current=false;
  const {tab:t,date:d,examId:e}=screenRef.current,currentKey=routeKey(t,d,e);
  for(const [key,entry] of routeCache.current){
   // Compare only the keys this feed document carries.
   const keys=changedKeys(entry?.versions,feed).filter(k=>attendanceDoc===k.startsWith("att~"));
   if(!entry?.versions||!keys.length)continue;
   routeCache.current.set(key,{...entry,validatedAt:0});
   if(key===currentKey)current=true;
  }
  if(current)revalidateCurrent();
 }
 useEffect(()=>{
  if(!actor?.uid)return;
  const off=subscribeFeed(feed=>onFeedChange(feed,false),"feed");
  const onVisible=()=>{if(document.visibilityState==="visible")revalidateCurrent()};
  document.addEventListener("visibilitychange",onVisible);
  return ()=>{off();clearTimeout(revalidateTimer.current);document.removeEventListener("visibilitychange",onVisible)};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[actor?.uid]);
 // Attendance changes with every mark, so only screens showing attendance listen to it.
 const showsAttendance=tab==="attendance"||tab==="overview";
 useEffect(()=>{
  if(!actor?.uid||!showsAttendance)return;
  return subscribeFeed(feed=>onFeedChange(feed,true),"attendance");
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[actor?.uid,showsAttendance]);
 async function mutate(action,params={}){
  // Spreadsheet auto-save is quiet: don't block navigation or flash a global banner each time.
  const quiet=action==="marks.batch"||action==="marks.save";
  if(!quiet){setWorking(true);setError("");setSuccess("")}
  try{
   const r=await request("",{body:{action,...params}});
   if(!quiet)setSuccess(r.notification?.message || "Changes saved successfully");
   if(action==="attendance.set"){
    const key=routeKey("attendance",params.date,examId);
    const current=routeCache.current.get(key);
    const record={studentId:params.studentId,date:params.date,status:params.status};
    const items=[...(current?.data?.attendance||data.attendance||[]).filter(v=>v.studentId!==params.studentId),record];
    setData(old=>({...old,attendance:items}));
    if(current)putRoute(key,{...current,data:{...current.data,attendance:items}});
    routeCache.current.delete("overview");
    return r;
   }
   if(action==="marks.set"){
    const key=routeKey("marks",date,params.examId);
    const current=routeCache.current.get(key);
    const record={studentId:params.studentId,subjectId:params.subjectId,examId:params.examId,scores:params.scores};
    const items=[...(current?.data?.marks||data.marks||[]).filter(v=>!(v.studentId===params.studentId&&v.subjectId===params.subjectId)),record];
    setData(old=>({...old,marks:items}));
    if(current)putRoute(key,{...current,data:{...current.data,marks:items}});
    const examEntry=cachePeek(examCacheKey(params.examId));
    if(examEntry){
     cacheSet(examCacheKey(params.examId),{...examEntry,data:{...examEntry.data,items}});
    }
    return r;
   }
   if(action==="marks.batch"){
    const key=routeKey("marks",date,params.examId);
    const current=routeCache.current.get(key);
    const existing=[...(current?.data?.marks||data.marks||[])];
    for(const entry of params.entries||[]){
     const index=existing.findIndex(x=>x.studentId===entry.studentId&&x.subjectId===entry.subjectId);
     const row={studentId:entry.studentId,subjectId:entry.subjectId,examId:params.examId,scores:{...(existing[index]?.scores||{}),...entry.scores}};
     if(index>=0)existing[index]=row;else existing.push(row);
    }
    setData(old=>({...old,marks:existing}));
    if(current)putRoute(key,{...current,data:{...current.data,marks:existing}});
    return r;
   }
   if(action==="account.update"&&r.relogin){await signOut(firebaseAuth());router.replace("/login/principal");return r;}
   if(action==="pin.change"||action==="student.pin.reset"||action.startsWith("account."))return r;
   if(action==="routine.save"||action==="routine.delete"||action==="notice.save"||action==="notice.delete"){
    const section=action.startsWith("routine.")?"routines":"notices";
    const current=routeCache.current.get(section);
    const previous=current?.data?.[section]||data[section]||[];
    const item=section==="routines"?r.routine:r.notice;
    const updated=action.endsWith(".delete")
     ?previous.filter(row=>row.id!==(r.id||params.id))
     :[item,...previous.filter(row=>row.id!==item.id)];
    setData(old=>({...old,[section]:updated}));
    putRoute(section,{...current,data:{...current?.data,[section]:updated}});
    return r;
   }
   // An individual publish changes no list on screen: the publish controls and the
   // marks grid (via publicationTick) update their own state.
   if(action==="result.publish")return r;
   const affected=action.startsWith("student.")?["students","attendance","marks","finance","overview","admissions"]
    :action.startsWith("application.")?["admissions","students","overview","attendance","marks"]
    :action.startsWith("payment.")?["admissions","finance"]
    :action.startsWith("ledger.")?["finance"]
    :action.startsWith("notice.")?["notices"]
    :action.startsWith("routine.")?["routines"]
    :action.startsWith("account.")?["accounts","students","attendance","marks","overview"]
    :action.startsWith("settings.")?["settings"]
    :action.startsWith("exam.")||action.startsWith("result.")?["exams","marks"]
    :[];
   for(const key of [...routeCache.current.keys()])
    if(affected.some(section=>key===section||key.startsWith(section+":"))&&key!==routeKey(tab,date,examId))
     routeCache.current.delete(key);
   await refresh(actor,date,examId,tab,true);
   return r;
  }catch(e){if(!quiet)setError(e.message);return null}finally{if(!quiet)setWorking(false)}
 }
 const students=data.students||[],exams=data.exams||[];
 // Older imported student profiles may not have a normalized missingFields array.
 // Keep the entire roster renderable even if an individual legacy field is malformed.
 const missingFieldsFor=s=>Array.isArray(s?.missingFields)?s.missingFields:[];
 const incompleteStudents=students.filter(s=>s.importIncomplete||s.loginPending||missingFieldsFor(s).length>0);
 const pendingByStudent=useMemo(()=>new Map((data.pendingApplications||[]).map(a=>[a.matchedStudentId,a])),[data.pendingApplications]);
 const activeApplication=(data.pendingApplications||[]).find(a=>a.id===activeApplicationId);
 const attendanceByStudent=useMemo(()=>new Map((data.attendance||[]).map(a=>[a.studentId,a])),[data.attendance]);
 const filtered=useMemo(()=>[...students].sort((a,b)=>Number(a.grade)-Number(b.grade)||String(a.group||"").localeCompare(String(b.group||""))||Number(a.roll)-Number(b.roll)).filter(s=>
   (tab!=="students"||(!studentGrade||Number(s.grade)===Number(studentGrade))&&(!studentGroup||s.group===studentGroup)&&(!studentSession||String(s.session||"2026")===studentSession))&&
    (tab!=="attendance"||(!attendanceGrade||Number(s.grade)===Number(attendanceGrade))&&(!attendanceGroup||s.group===attendanceGroup))&&
   (s.name+" "+s.roll+" "+s.grade+" "+formatClassEnglish(s.grade,s.group)+" "+toAsciiDigits(s.roll)+" "+toAsciiDigits(s.grade)).toLowerCase().includes(query.toLowerCase())
 ),[students,query,tab,studentGrade,studentGroup,studentSession,attendanceGrade,attendanceGroup]);
 const visiblePage=Math.min(page,Math.max(1,Math.ceil(filtered.length/25)));
 const pageItems=filtered.slice((visiblePage-1)*25,visiblePage*25);
 const admissions=data.admissions||[];
 const filteredAdmissions=useMemo(()=>admissions
  .filter(a=>(!admissionGrade||Number(a.grade)===Number(admissionGrade))&&(!admissionGroup||a.group===admissionGroup))
  // Keep every pending application ahead of approved/rejected applications.
  .sort((a,b)=>(a.status==="pending"?0:1)-(b.status==="pending"?0:1)),
 [admissions,admissionGrade,admissionGroup]);
 const pendingAdmissionCount=filteredAdmissions.filter(a=>a.status==="pending").length;
 const admissionsCurrentPage=Math.min(admissionsPage,Math.max(1,Math.ceil(filteredAdmissions.length/20)));
 const exam=exams.find(e=>e.id===examId);
 const examRoster=useMemo(()=>exam?examStudents(exam,students,data.marks):[],[exam,students,data.marks]);
 const individualStudents=examRoster.filter(s=>!!individualGrade&&Number(s.grade)===Number(individualGrade)&&
   (Number(individualGrade)<9||!!individualGroup&&s.group===individualGroup))
   .sort((a,b)=>Number(a.roll)-Number(b.roll)||a.name.localeCompare(b.name,"bn"));
 const chosen=individualStudents.find(s=>s.id===selectedStudent);
 const subjects=chosen?allowedSubjects(actor,chosen):[];
 const subject=subjects.find(s=>s.id===markSubject);
 const resultMap=useMemo(()=>Object.fromEntries((data.marks||[]).filter(m=>m.studentId===selectedStudent).map(m=>[m.subjectId,m.scores])),[data.marks,selectedStudent]);
 const individualReport=useMemo(()=>{
  if(!chosen)return null;
  try{return evaluateTranscript(chosen,resultMap)}catch{return null}
 },[chosen,resultMap]);
 const resultRows=useMemo(()=>examRoster.filter(s=>!!resultsGrade&&Number(s.grade)===Number(resultsGrade)&&(Number(resultsGrade)<9||!!resultsGroup&&s.group===resultsGroup)).map(student=>{const scores=Object.fromEntries((data.marks||[]).filter(m=>m.studentId===student.id).map(m=>[m.subjectId,m.scores]));let report=null;try{report=evaluateTranscript(student,scores)}catch{}return {student,report,scores}}).sort((a,b)=>Number(a.student.roll)-Number(b.student.roll)),[examRoster,resultsGrade,resultsGroup,data.marks]);
 const resultStats=useMemo(()=>({total:resultRows.length,passed:resultRows.filter(x=>x.report?.passed).length,failed:resultRows.filter(x=>x.report&&!x.report.passed).length,complete:resultRows.filter(x=>x.report?.complete).length}),[resultRows]);
 const rankedResults=useMemo(()=>{
  // Merit position is awarded only to students who passed every subject.
  // Rank within the selected class/group by total marks; admission roll breaks ties.
  const sorted=[...resultRows].sort((a,b)=>(b.report?.total??-1)-(a.report?.total??-1)||Number(a.student.roll)-Number(b.student.roll));
  let meritPosition=0;
  return sorted.map(item=>{
   const failed=(item.report?.rows||[]).filter(row=>row.status==="complete"&&!row.passed).length;
   const eligible=!!item.report?.complete&&!!item.report?.passed;
   if(eligible)meritPosition++;
   return {...item,meritPosition:eligible?meritPosition:"—",failCode:failed>0?"F"+failed:"Pass",failedSubjects:failed};
  });
 },[resultRows]);

 // Share subject-wise cohort highest marks with every printed marksheet.
 // Bulk-print previously passed only rank fields, leaving Highest as an em dash.
 const resultSubjectHighest=useMemo(()=>{
  const highest={};
  for(const item of resultRows){
   for(const row of item.report?.rows||[]){
    if(row.status!=="complete")continue;
    const value=Number(row.received);
    if(!Number.isFinite(value))continue;
    highest[row.subjectId]=Math.max(highest[row.subjectId]??0,value);
   }
  }
  return highest;
 },[resultRows]);

 const selectedResultsRow=resultRows.find(x=>x.student.id===selectedResultsStudent);
 const selectedResultsMetrics=useMemo(()=>{if(!selectedResultsRow)return null;try{return buildClassResultMetrics(selectedResultsRow.student,students,data.marks||[])}catch{return null}},[selectedResultsRow,students,data.marks]);
 const individualMetrics=useMemo(()=>{
  if(!chosen)return null;
  try{return buildClassResultMetrics(chosen,students,data.marks||[])}catch{return null}
 },[chosen,students,data.marks]);
 const summary=data.overview||{students:0,applications:0,present:0,absent:0};
 async function changeDate(v){
  setDate(v);
  const seq=++dateSequence.current;
  setChangingDate(true);
  try{
   const att=await request("attendance",{params:"date="+encodeURIComponent(v)});
   if(seq!==dateSequence.current)return;
   setData(o=>({...o,attendance:att.items}));
   const key=routeKey("attendance",v,examId);
   const current=routeCache.current.get(key);
   putRoute(key,{...current,data:{...current?.data,students,attendance:att.items}});
  }catch(e){if(seq===dateSequence.current)setError(e.message)}
  finally{if(seq===dateSequence.current)setChangingDate(false)}
 }
 async function loadExamMarks(v){
  const seq=++examSequence.current;
  setChangingExam(true);
  setData(o=>({...o,marks:[]}));
  try{
   // Whole-exam marks: browser cache confirmed with version tokens (see refresh()).
   const ckey=examCacheKey(v),cached=v?await cacheGet(ckey):null;
   let m={items:[]};
   if(v&&cached&&isFresh(cached))m=cached.data;
   else if(v){
    const r=await request("marks",{params:"examId="+encodeURIComponent(v)+versionParam(cached)+sinceParam(cached)});
    const now=Date.now();
    if(r.notModified&&cached){m=cached.data;cacheSet(ckey,{...cached,validatedAt:now,since:r.since||cached.since})}
    else{m={items:r.items||[]};cacheSet(ckey,{data:m,versions:r.versions,since:r.since,fetchedAt:now,validatedAt:now})}
   }
   if(seq!==examSequence.current)return;
   setData(o=>({...o,marks:m.items}));
   const key=routeKey("marks",date,v);
   const current=routeCache.current.get(key);
   putRoute(key,{...current,data:{...current?.data,students,exams,marks:m.items}});
  }catch(e){if(seq===examSequence.current)setError(e.message)}
  finally{if(seq===examSequence.current)setChangingExam(false)}
 }
 async function changeExam(v){
  setExamId(v);
  setSelectedStudent("");setMarkSubject("");setMarkScores({});
  const scope=examScopeGrade(exams.find(e=>e.id===v));
  setIndividualGrade(scope?String(scope):"");setIndividualGroup("");
  // On the Marks tab the class grid loads its own class-scoped marks; fetching the
  // whole exam here as well doubled the reads. The Exams tab and Individual view still need it.
  if(tab==="marks"&&markMode==="grid"){examSequence.current++;setData(o=>({...o,marks:[]}));return}
  await loadExamMarks(v);
 }
 function switchMarkMode(mode){
  setMarkMode(mode);
  if(mode==="individual"&&examId)loadExamMarks(examId);
 }
 function chooseStudent(id){
  setSelectedStudent(id);setMarkSubject("");setMarkScores({});
  const s=students.find(t=>t.id===id);
  if(s&&Number(s.grade)>=9)setStudentSubject({group:s.group, ...fourthSubjectSelection(s.group,selectedFourthSubject(s),s.elective)});
 }
 function chooseSubject(id){
  setMarkSubject(id);setMarkScores(resultMap[id]||{});
 }
 async function uploadSchoolPhoto(slot="photoUrl"){
  const selectedFile=slot==="photoUrl2"?uploadFile2:slot==="founderPhotoUrl"?founderUploadFile:uploadFile;
  if(!selectedFile)return;
  setWorking(true);setError("");setSuccess("");
  try{
   const formData=new FormData();formData.append("file",selectedFile);formData.append("slot",slot);
   const token=await firebaseAuth().currentUser.getIdToken();
   const response=await fetch("/api/school-photo",{method:"POST",headers:{Authorization:"Bearer "+token},body:formData});
   const output=await response.json();
   if(!response.ok)throw Error(output.error||"Image upload failed");
   if(slot==="photoUrl2"){setPhoto2(output.photoUrl);setUploadFile2(null);if(photo2UploadInput.current)photo2UploadInput.current.value="";}
   else if(slot==="founderPhotoUrl"){setSchoolProfiles(v=>({...v,founderPhotoUrl:output.photoUrl}));setFounderUploadFile(null);if(founderPhotoUploadInput.current)founderPhotoUploadInput.current.value="";}
   else{setPhoto(output.photoUrl);setUploadFile(null);if(photoUploadInput.current)photoUploadInput.current.value="";}
   setSuccess(slot==="founderPhotoUrl"?"প্রতিষ্ঠাতার ছবি আপলোড করে সংরক্ষণ করা হয়েছে।":slot==="photoUrl2"?"দ্বিতীয় ছবি আপলোড করে হোমপেজে প্রকাশ করা হয়েছে।":"প্রথম ছবি আপলোড করে হোমপেজে প্রকাশ করা হয়েছে।");
   await refresh(actor,date,examId,"settings",true);
  }catch(e){setError(e.message)}finally{setWorking(false)}
 }
 async function uploadDonorPhoto(donorId,file){
  if(!file)return;
  setWorking(true);setError("");setSuccess("");
  try{
   const formData=new FormData();formData.append("file",file);formData.append("slot","donorPhoto_"+donorId);
   const token=await firebaseAuth().currentUser.getIdToken();
   const response=await fetch("/api/school-photo",{method:"POST",headers:{Authorization:"Bearer "+token},body:formData});
   const output=await response.json();
   if(!response.ok)throw Error(output.error||"দাতার ছবি আপলোড করা যায়নি");
   setDonors(old=>old.map(item=>item.id===donorId?{...item,photoUrl:output.photoUrl,_file:null,_preview:""}:item));
   setSuccess("দাতা সদস্যের ছবি আপলোড হয়েছে। শেষে দাতা সদস্যের তথ্য সংরক্ষণ করুন।");
  }catch(e){setError(e.message)}finally{setWorking(false)}
 }
 function printMarksheet(id){
  const sheet=document.getElementById("mark-print-"+id);
  if(!sheet){setError("Printable marksheet is not ready. Please try again.");return}
  document.querySelectorAll(".hmrs-mark-report.hmrs-print-target").forEach(el=>el.classList.remove("hmrs-print-target"));
  sheet.classList.add("hmrs-print-target");
  document.body.classList.add("hmrs-print-mark");
  const clear=()=>{document.body.classList.remove("hmrs-print-mark");sheet.classList.remove("hmrs-print-target")};
  window.addEventListener("afterprint",clear,{once:true});
  window.print();
 }
 function printConsolidatedResults(){document.body.classList.add("hmrs-print-consolidated-results");const clear=()=>document.body.classList.remove("hmrs-print-consolidated-results");window.addEventListener("afterprint",clear,{once:true});window.print();}
 useEffect(()=>{if(!printingAllMarksheets)return;document.body.classList.add("hmrs-print-all-marksheets");const clear=()=>{document.body.classList.remove("hmrs-print-all-marksheets");setPrintingAllMarksheets(false)};window.addEventListener("afterprint",clear,{once:true});const timer=window.setTimeout(()=>window.print(),400);return()=>window.clearTimeout(timer)},[printingAllMarksheets]);
 function downloadConsolidatedExcel(){
  if(!rankedResults.length){setError("ডাউনলোড করার মতো ফলাফল নেই।");return}
  const subjectRows=rankedResults[0]?.report?.rows||[];
  const columns=[{label:"মেধাস্থান",value:x=>x.meritPosition},{label:"রোল",value:x=>x.student.roll},{label:"শিক্ষার্থীর নাম",value:x=>x.student.name}];
  subjectRows.forEach(subject=>{
   columns.push({label:subject.name+" - নম্বর",value:x=>x.report?.rows?.find(r=>r.subjectId===subject.subjectId)?.received??""});
   columns.push({label:subject.name+" - গ্রেড",value:x=>x.report?.rows?.find(r=>r.subjectId===subject.subjectId)?.letter??""});
  });
  columns.push({label:"মোট নম্বর",value:x=>x.report?.total??""},{label:"GPA",value:x=>x.report?.gpa??""},{label:"সামগ্রিক গ্রেড",value:x=>x.report?.letter??""},{label:"F বিষয় / Grade Point",value:x=>x.failCode},{label:"ফলাফলের অবস্থা",value:x=>!x.report?"তথ্য নেই":x.report.complete?(x.report.passed?"উত্তীর্ণ":"অনুত্তীর্ণ"):"অসম্পূর্ণ"});
  const esc=value=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
  const cell=value=>{const numeric=typeof value==="number"&&Number.isFinite(value);return "<Cell><Data ss:Type=\""+(numeric?"Number":"String")+"\">"+esc(value)+"</Data></Cell>"};
  const xml='<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>'+
   '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="সমন্বিত রেজাল্ট"><Table>'+
   '<Row>'+cell("পরীক্ষা: "+(exam?.name||""))+cell("শ্রেণি: "+resultsGrade)+cell("বিভাগ: "+(resultsGroup||"সকল"))+'</Row>'+
   '<Row>'+columns.map(c=>cell(c.label)).join("")+'</Row>'+
   rankedResults.map(item=>'<Row>'+columns.map(c=>cell(c.value(item))).join("")+'</Row>').join("")+
   '</Table></Worksheet></Workbook>';
  const blob=new Blob(["\\uFEFF",xml],{type:"application/vnd.ms-excel;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="HMRS-Consolidated-Result-"+resultsGrade+".xls";
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
 }
 if(busy)return <div className="hmrs-auth-loading" aria-busy="true" aria-label="Checking Account"><div className="hmrs-auth-icon"><School size={24}/></div><div className="hmrs-auth-lines"><span/><span/></div><div className="hmrs-auth-layout"><span/><span/><span/><span/></div></div>;
 if(!actor)return <main className="container py-16"><div className="panel p-8"><h1 className="section-title">Dashboard Unavailable</h1><p className="alert error">{error||"Account not found"}</p><Link className="btn primary mt-4" href="/login/student">Sign In Again</Link></div></main>;
 const options=(arr,place="Select")=>[["",place],...arr];
 const showPlaceholder=tab!=="security" && tab!=="profile" && tab!=="classroom" && !routeCache.current.has(routeKey(tab,date,examId));
 return <>
  <DashboardShell
   actor={actor}
   roleName={roleNames[actor.role]}
   routes={roles[actor.role]||[]}
   active={tab}
   loading={loadingSection||changingDate}
   onNavigate={()=>{setError("");setSuccess("");setEditing(null);setDeleting(null);setActiveApplicationId("")}}
   onRefresh={()=>refresh(actor,date,examId,tab,true).catch(e=>{if(e?.name!=="AbortError")setError(e.message)})}
   onLogout={async()=>{await signOut(firebaseAuth());router.replace("/")}}
  >
   {actor&&!actor.pinEnabled&&<div className="alert mb-4">This account does not have a phone number and PIN yet. <Link href="/migrate" className="font-bold underline">Set up account</Link></div>}
   {(error||success)&&<div className="hmrs-toast-stack" aria-live="polite">{error&&<div role="alert" className="hmrs-toast hmrs-toast-error"><div className="hmrs-toast-copy"><strong>কাজটি সম্পন্ন হয়নি</strong><span>{error}</span></div><button type="button" onClick={()=>setError("")} aria-label="বার্তা বন্ধ করুন">×</button></div>}{success&&<div role="status" className="hmrs-toast hmrs-toast-success"><div className="hmrs-toast-copy"><strong>সফল</strong><span>{success}</span></div><button type="button" onClick={()=>setSuccess("")} aria-label="বার্তা বন্ধ করুন">×</button></div>}</div>}
   <section className="hmrs-main-content dashboard-section-content">
    {showPlaceholder?<DashboardSkeleton kind={tab}/>:<>
     {tab==="security"&&["principal","assistant_principal","staff_manager"].includes(actor.role)&&<SecurityCenter/>}
     {tab==="profile"&&<ChangePinForm actor={actor} mutate={mutate} working={working}/>}
     {["student","guardian"].includes(actor.role)?<>
       {tab==="overview"&&<DashboardStudentHome profile={profile}/>}
       {tab==="records"&&<><h2 className="section-title">Attendance & Outstanding Dues</h2><div className="panel stat"><div className="muted">Outstanding Balance</div><strong>BDT  {toAsciiDigits(profile?.dues||0)}</strong><p className="muted text-xs mb-0">Contact your class teacher if you notice any incorrect dues.</p></div>
        <div className="panel table-wrap"><table><thead><tr><th>Date</th><th>Attendance</th><th>Notes</th></tr></thead><tbody>{(profile?.attendance||[]).sort((a,b)=>b.date.localeCompare(a.date)).map(a=><tr key={a.id}><td>{toAsciiDigits(a.date)}</td><td>{statusNames[a.status]}</td><td>{a.note||"—"}</td></tr>)}</tbody></table>{!profile?.attendance?.length&&<p className="empty">No attendance records found.</p>}</div></>}
       {tab==="results"&&<>
        <h2 className="section-title">My Exam Results</h2>
        {!profile?.results?.length?<div className="panel empty">No published results for your class yet.</div>:
         !selectedPublishedExam?<div className="hmrs-student-exam-list">
          {profile.results.map(({exam:ex})=><button key={ex.id} type="button" className="hmrs-student-exam-option panel"
           onClick={()=>setSelectedPublishedExam(ex.id)}>
            <GraduationCap size={19}/><span><b>{ex.name}</b><small>{ex.scopeGrade?enGrade(ex.scopeGrade):enGrade(profile.student?.grade)} · View Result</small></span><ChevronRight size={19}/>
           </button>)}
         </div>:<>
          <button type="button" className="btn sm hmrs-exam-back" onClick={()=>setSelectedPublishedExam("")}>
           <ChevronLeft size={15}/> All Exams</button>
          {profile.results.filter(x=>x.exam.id===selectedPublishedExam).map(({exam:ex,result,metrics,marks})=>
           <React.Fragment key={ex.id}>
            <StudentResultCard boardPromoted={!!profile.student?.boardPromoted} exam={ex} result={result} metrics={metrics} marks={marks}
             onPrint={()=>printMarksheet(ex.id)}/>
            <Marksheet printId={"mark-print-"+ex.id} student={profile.student}
             exam={ex} report={result} metrics={metrics} marks={marks}/>
           </React.Fragment>)}
         </>}
       </>}
      </>:
      <>
        {tab==="classroom"&&<SmartClassroom/>}
        {tab==="overview"&&<>
         <DashboardOverview actor={actor} summary={summary} routes={roles[actor.role]||[]}/>
         {actor.role==="principal"&&<AttendanceReport students={students} request={request}/>}
        </>}
       {tab==="students"&&<>
        {!!incompleteStudents.length&&<section className="hmrs-student-warning" role="status">
          <div className="hmrs-student-warning-head"><AlertTriangle size={18}/><div><b>{toAsciiDigits(incompleteStudents.length)} students have incomplete profiles</b>
           <p>Phone, birth registration, guardian details or PIN are missing. A warning appears beside these students.</p></div></div>
          <details><summary>View students with incomplete information</summary><div className="hmrs-student-warning-list">
           {incompleteStudents.map(s=><div key={s.id} className="hmrs-warning-student">
             <button type="button" className="btn sm" onClick={()=>setEditing({type:"student",item:s})}>
              <AlertTriangle size={13}/> {s.name} · {formatClassEnglish(toAsciiDigits(s.grade),s.group)} · Roll {toAsciiDigits(s.roll)}
             </button>
             {pendingByStudent.get(s.id)?<button type="button" className="btn sm" onClick={()=>setActiveApplicationId(pendingByStudent.get(s.id).id)}>
              Application received · Pending · View
             </button>:<span className="muted text-xs">No matching application yet</span>}
            </div>)}
          </div></details>
         </section>}
        {activeApplication&&<section className="hmrs-student-application">
          <div className="flex justify-between items-center gap-3"><h3>Pending Admission Application</h3>
           <button type="button" className="btn sm" onClick={()=>setActiveApplicationId("")}>Close</button></div>
          <p><b>Roster Name:</b> {students.find(s=>s.id===activeApplication.matchedStudentId)?.name}
           <span className="hmrs-application-status">The existing roster name will be preserved</span></p>
          <p><b>Applicant's Name:</b> {activeApplication.studentName} · Roll {toAsciiDigits(activeApplication.requestedRoll)}</p>
          <p>Session: {storedAdmissionSession(activeApplication)} · Father: {activeApplication.fatherName} · Mother: {activeApplication.motherName}</p>
          <p>Phone: {toAsciiDigits(activeApplication.studentPhone)} · 4th Subject: {activeApplication.optionalSubject||"Not selected yet"}</p>
          <AdmissionApproval key={activeApplication.id} item={activeApplication} mutate={async(action,params)=>{
            const result=await mutate(action,params);if(result&&action==="application.approve")setActiveApplicationId("");return result;
           }} busy={working} principal={["principal","staff_manager"].includes(actor.role)}/>
         </section>}
        <div className="dashboard-toolbar"><div><h2 className="section-title">Student Records</h2><p className="muted text-xs">{toAsciiDigits(filtered.length)} students</p></div>
         {["principal","staff_manager"].includes(actor.role)&&<><button className="btn" onClick={()=>setPromoting({})}><ArrowUpCircle size={15}/> Promote Students</button><button className="btn" onClick={()=>setClassSevenRanking(true)}><GraduationCap size={15}/> ৭ম শ্রেণির মেধাক্রমে রোল</button></>}
         <div className="hmrs-student-filters">
           <label className="field">Academic year<select value={studentSession} onChange={e=>{setStudentSession(e.target.value);setPage(1)}}><option value="">All years</option><option value="2026">2026</option><option value="2027">2027</option></select></label>
           <label className="field">Class<select value={studentGrade} onChange={e=>{setStudentGrade(e.target.value);setStudentGroup("");setPage(1)}}>
            <option value="">All Classes</option>{gradeChoices.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
           {Number(studentGrade)>=9&&<label className="field">Group<select value={studentGroup} onChange={e=>{setStudentGroup(e.target.value);setPage(1)}}>
            <option value="">All Groups</option><option value="science">Science</option><option value="business">Business Studies</option><option value="humanities">Humanities</option></select></label>}
           <label className="field dashboard-search">Search <Input value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Name, class or roll"/></label>
          </div></div>
        <div className="panel table-wrap dashboard-desktop-table"><table><thead><tr><th>No.</th><th>Name</th><th>Class / Group</th><th>Roll</th><th>Dues</th><th>Actions</th></tr></thead><tbody>{pageItems.map((s,i)=><tr key={s.id}><td>{toAsciiDigits((visiblePage-1)*25+i+1)}</td>
         <td className="font-bold">{s.name}{s.boardPromoted&&<span className="hmrs-board-chip">Promoted to Board Exam</span>}{pendingByStudent.get(s.id)&&<span className="hmrs-application-status">Application Pending</span>}{(s.importIncomplete||s.loginPending||missingFieldsFor(s).length>0)&&
           <button type="button" title={"Missing information: "+missingFieldsFor(s).join(", ")} className="hmrs-student-incomplete-icon" onClick={()=>setEditing({type:"student",item:s})}>
            <AlertTriangle size={15}/><span className="sr-only">Incomplete information · Edit</span></button>}</td>
         <td>{formatClassEnglish(toAsciiDigits(s.grade),s.group)}</td>
         <td>{toAsciiDigits(s.roll)}</td><td>BDT  {toAsciiDigits(s.due||0)}</td>
         <td><div className="inline-actions"><button className="btn sm" onClick={()=>{chooseStudent(s.id);window.history.pushState(null,"","/dashboard/marks")}}><FilePenLine size={14}/> Marks</button>
          <>{["principal","staff_manager"].includes(actor.role)&&<PrincipalGuardianActions student={s} request={request}/>}{["teacher","class_teacher"].includes(actor.role)&&<TeacherStudentContactActions student={s}/>}
           <button className="btn sm" onClick={()=>setEditing({type:"student",item:s})}><Pencil size={14}/> Edit</button>
           {pendingByStudent.get(s.id)&&<button className="btn sm" onClick={()=>setActiveApplicationId(pendingByStudent.get(s.id).id)}>Application</button>}
           {["principal","assistant_principal","staff_manager","class_teacher"].includes(actor.role)&&<button className="btn sm" disabled={Number(s.grade)>9 || (Number(s.grade)===10 && s.boardPromoted)} onClick={()=>setPromoting({student:s})}><ArrowUpCircle size={14}/> {Number(s.grade)===9?"দশমে প্রমোশন":Number(s.grade)>=10?(s.boardPromoted?"বোর্ড ✓":"বোর্ডে প্রমোশন"):"প্রমোশন"}</button>}{["principal","assistant_principal","staff_manager"].includes(actor.role)&&<button className="btn sm" onClick={()=>setDemoting(s)}><ArrowDownCircle size={14}/> Demote</button>}
           {["principal","staff_manager"].includes(actor.role)&&<button className="btn sm danger" onClick={()=>setDeleting(s)}><Trash2 size={14}/> Delete</button>}</></div></td>
        </tr>)}</tbody></table>{!filtered.length&&<p className="empty">No students found</p>}</div>
        <div className="dashboard-mobile-records">{pageItems.map(s=><div className="panel dashboard-mobile-record" key={s.id}>
         <b>{s.name}</b>{pendingByStudent.get(s.id)&&<span className="hmrs-application-status">Application Pending</span>}{(s.importIncomplete||s.loginPending||missingFieldsFor(s).length>0)&&
           <button type="button" className="hmrs-student-incomplete-icon" title={missingFieldsFor(s).join(", ")}
            onClick={()=>setEditing({type:"student",item:s})}><AlertTriangle size={15}/> Incomplete Information</button>}
           <p className="muted text-xs mt-1">{formatClassEnglish(toAsciiDigits(s.grade),s.group)} · Roll {toAsciiDigits(s.roll)} · Dues BDT  {toAsciiDigits(s.due||0)}</p>
         <div className="inline-actions mt-3"><button className="btn sm" onClick={()=>{chooseStudent(s.id);window.history.pushState(null,"","/dashboard/marks")}}><FilePenLine size={14}/> Marks</button>
          <>{["principal","staff_manager"].includes(actor.role)&&<PrincipalGuardianActions student={s} request={request}/>}{["teacher","class_teacher"].includes(actor.role)&&<TeacherStudentContactActions student={s}/>}
           <button className="btn sm" onClick={()=>setEditing({type:"student",item:s})}><Pencil size={14}/> Edit</button>
           {["principal","staff_manager"].includes(actor.role)&&<button className="btn sm" disabled={Number(s.grade)>9 || (Number(s.grade)===10 && s.boardPromoted)} onClick={()=>setPromoting({student:s})}><ArrowUpCircle size={14}/> {Number(s.grade)===9?"দশমে প্রমোশন":Number(s.grade)>=10?(s.boardPromoted?"বোর্ড ✓":"বোর্ডে প্রমোশন"):"প্রমোশন"}</button>}{["principal","assistant_principal","staff_manager"].includes(actor.role)&&<button className="btn sm" onClick={()=>setDemoting(s)}><ArrowDownCircle size={14}/> Demote</button>}
           {["principal","staff_manager"].includes(actor.role)&&<button className="btn sm danger" onClick={()=>setDeleting(s)}><Trash2 size={14}/> Delete</button>}</></div>
        </div>)}{!filtered.length&&<div className="panel empty">No students found</div>}</div>
        <Pager total={filtered.length} page={visiblePage} size={25} onChange={setPage}/>
       </>}
       {tab==="admissions"&&<>
        <div className="hmrs-admission-head">
         <div><h2 className="section-title">Approve Admission</h2><p className="muted text-xs">{toAsciiDigits(pendingAdmissionCount)} Pending · {toAsciiDigits(filteredAdmissions.length-pendingAdmissionCount)} অন্যান্য · মোট {toAsciiDigits(filteredAdmissions.length)}টি আবেদন</p>
          {["principal","staff_manager"].includes(actor.role)&&<button type="button" className="btn sm danger mt-2" disabled={working} onClick={async()=>{
            if(!confirm("স্থায়ীভাবে সব Reject করা আবেদন এবং যেসব শিক্ষার্থীর রেকর্ড মুছে ফেলা হয়েছে তাদের সংশ্লিষ্ট আবেদনও মুছে যাবে। এই কাজ ফিরিয়ে আনা যাবে না। চালিয়ে যাবেন?"))return;
            const result=await mutate("application.cleanup",{});
            if(result)setSuccess(toAsciiDigits(result.removed||0)+"টি বাতিল/মুছে-ফেলা শিক্ষার্থীর আবেদন স্থায়ীভাবে মুছে ফেলা হয়েছে।");
          }}>বাতিল ও মুছে-ফেলা আবেদন পরিষ্কার করুন</button>}
         </div>
         <div className="hmrs-admission-filters">
          <label className="field">Class<select value={admissionGrade} onChange={e=>{setAdmissionGrade(e.target.value);setAdmissionGroup("");setAdmissionsPage(1)}}>
           <option value="">All Classes</option>{gradeChoices.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
          {Number(admissionGrade)>=9&&<label className="field">Group<select value={admissionGroup} onChange={e=>{setAdmissionGroup(e.target.value);setAdmissionsPage(1)}}>
           <option value="">All Groups</option><option value="science">Science</option><option value="business">Business Studies</option><option value="humanities">Humanities</option></select></label>}
         </div></div>
        <div className="hmrs-admission-list">
         {filteredAdmissions.slice((admissionsCurrentPage-1)*20,admissionsCurrentPage*20).map((a,i)=><article key={a.id} className="hmrs-admission-card panel">
          <div className="hmrs-admission-card-head">
           <span className="hmrs-admission-number">{toAsciiDigits((admissionsCurrentPage-1)*20+i+1)}</span>
           <div className="hmrs-admission-card-info"><h3>{a.studentName}</h3>
            <div className="hmrs-admission-meta"><span>{formatClassEnglish(toAsciiDigits(a.grade),a.group)}</span><span>Session: {storedAdmissionSession(a)}</span><span>Father: {a.fatherName}</span><span>Phone: {toAsciiDigits(a.fatherPhone)}</span></div>
            <p>Previous School: {a.previousSchool||"—"}</p>
           </div>
           <span className={"chip "+(a.status==="pending"?"":"gray")}>{({pending:"Pending",approved:"Approved",rejected:"Rejected"})[a.status]||a.status}</span>
          </div>
          {a.status!=="approved"&&<button className="btn sm hmrs-admission-edit" type="button" onClick={()=>setEditing({type:"application",item:a})}><Pencil size={14}/> Edit Application</button>}
          {a.status==="pending"&&<div className="hmrs-admission-actions"><AdmissionApproval item={a} busy={working} mutate={mutate} principal={["principal","assistant_principal"].includes(actor.role)}/></div>}
         </article>)}
         {!filteredAdmissions.length&&<p className="panel empty">No applications match these filters.</p>}
        </div>
        <Pager total={filteredAdmissions.length} page={admissionsCurrentPage} size={20} onChange={setAdmissionsPage}/>
       </>}
       {tab==="staff-attendance"&&<StaffAttendance actor={actor} records={data.staffAttendance||[]} staffUsers={data.staffUsers||[]} geofence={data.staffGeofence||{enabled:false}} working={working} mutate={mutate}/>}
       {tab==="staff-leave"&&<StaffLeave actor={actor} requests={data.staffLeaveRequests||[]} balances={data.staffLeaveBalances||[]} staffUsers={data.staffUsers||[]} working={working} mutate={mutate}/>}
       {tab==="attendance"&&<>
        <div className="dashboard-toolbar"><h2 className="section-title">শ্রেণিভিত্তিক হাজিরা</h2><label className="field">তারিখ <Input type="date" value={date} onChange={changeDate}/></label></div>
        {["principal","class_teacher"].includes(actor.role)&&<AttendanceReport students={students} request={request}/>}
        <div className="form-grid">
         <Field label="শ্রেণি নির্বাচন"><Select value={attendanceGrade} onChange={v=>{setAttendanceGrade(v);setAttendanceGroup("");setPage(1)}} choices={options(gradeChoices,"সকল শ্রেণি")}/></Field>
         {Number(attendanceGrade)>=9&&<Field label="বিভাগ নির্বাচন"><Select value={attendanceGroup} onChange={v=>{setAttendanceGroup(v);setPage(1)}} choices={options([["science","বিজ্ঞান"],["business","ব্যবসায় শিক্ষা"],["humanities","মানবিক"]],"সকল বিভাগ")}/></Field>}
        </div>
        <label className="field dashboard-search">শিক্ষার্থী খুঁজুন <Input value={query} onChange={v=>{setQuery(v);setPage(1)}} placeholder="Name, class or roll"/></label>
        <AttendanceWhatsAppBatch students={filtered.filter(s=>attendanceByStudent.get(s.id)?.status==="absent")} date={date}/>
        <div className="panel table-wrap dashboard-desktop-table"><table><thead><tr><th>No.</th><th>Student</th><th>Class / Roll</th><th>Status</th><th>Attendance</th><th>Guardian</th></tr></thead><tbody>{pageItems.map((s,i)=>{
         const record=attendanceByStudent.get(s.id);
         return <tr key={s.id}><td>{toAsciiDigits((visiblePage-1)*25+i+1)}</td><td className="font-bold">{s.name}</td><td>{toAsciiDigits(s.grade)} / {toAsciiDigits(s.roll)}</td>
          <td><span className={"chip "+(record?.status==="absent"||record?.status==="left_early"?"red":"")}>{statusNames[record?.status]||"Not Marked"}</span></td>
          <td><div className="inline-actions">{[["present","Present"],["absent","Absent"],["left_early","Left Early"]].map(([v,l])=><button disabled={working||changingDate} key={v} className={"btn sm "+(record?.status===v?"primary":"")} onClick={()=>mutate("attendance.set",{studentId:s.id,date,status:v})}>{l}</button>)}</div></td>
          <td><AttendanceContactActions student={s} status={record?.status}/></td>
         </tr>})}</tbody></table>{!filtered.length&&<p className="empty">No students found.</p>}</div>
        <div className="dashboard-mobile-records">{pageItems.map(s=>{
          const record=attendanceByStudent.get(s.id);
          return <div key={s.id} className="panel dashboard-mobile-record">
           <div className="flex justify-between items-center gap-2"><div><b>{s.name}</b><p className="muted text-xs mt-1">{formatClassEnglish(toAsciiDigits(s.grade),s.group)} · Roll {toAsciiDigits(s.roll)}</p></div>
            <span className={"chip "+(record?.status==="absent"||record?.status==="left_early"?"red":"")}>{statusNames[record?.status]||"Not Marked"}</span></div>
           <div className="inline-actions mt-3">{[["present","Present"],["absent","Absent"],["left_early","Left Early"]].map(([v,l])=><button disabled={working||changingDate} key={v} className={"btn sm "+(record?.status===v?"primary":"")} onClick={()=>mutate("attendance.set",{studentId:s.id,date,status:v})}>{l}</button>)}
            <AttendanceContactActions student={s} status={record?.status}/></div>
          </div>;
        })}</div>
        <Pager total={filtered.length} page={visiblePage} size={25} onChange={setPage}/>
       </>}
       {tab==="exams"&&!["student","guardian"].includes(actor.role)&&<>
        <ExamManager actor={actor} exams={exams} working={working} onCreate={()=>{if(["principal","assistant_principal","staff_manager"].includes(actor.role))setCreatingExam(true)}}
         onEdit={item=>{if(["principal","assistant_principal","staff_manager"].includes(actor.role))setEditingExam(item)}}
         onSelect={id=>{changeExam(id)}}
         onDelete={async item=>{
          if(!window.confirm("Delete '"+item.name+"' from the site? Existing marks will be archived, not erased."))return;
          const result=await mutate("exam.delete",{examId:item.id,confirmed:true});
          if(result&&examId===item.id)await changeExam("");
         }}/>
        <section className="panel mt-4 hmrs-results-print-target">
         <h2 className="section-title">পরীক্ষার ফলাফল</h2>
         <Field label="পরীক্ষা নির্বাচন"><Select value={examId} onChange={changeExam} choices={options(exams.map(e=>[e.id,e.name+" · "+(examScopeGrade(e)?enGrade(examScopeGrade(e)):"সকল শ্রেণি")]),"পরীক্ষা নির্বাচন করুন")}/></Field>
         <div className="form-grid mt-3">
          <Field label="শ্রেণি"><Select value={resultsGrade} onChange={v=>{setResultsGrade(v);setResultsGroup("");setSelectedResultsStudent("");}} choices={[["","শ্রেণি নির্বাচন"],...gradeChoices.filter(([g])=>!exam||examAppliesToStudent(exam,{grade:Number(g)}))]}/></Field>
          {Number(resultsGrade)>=9&&<Field label="বিভাগ"><Select value={resultsGroup} onChange={v=>{setResultsGroup(v);setSelectedResultsStudent("");}} choices={[["","বিভাগ নির্বাচন"],["science","বিজ্ঞান"],["business","ব্যবসায় শিক্ষা"],["humanities","মানবিক"]]}/></Field>}
         </div>
         <div className="inline-actions mt-3" role="group" aria-label="ফলাফল দেখার ধরন">
          <button type="button" className={"btn "+(resultsView==="summary"?"primary":"")} onClick={()=>setResultsView("summary")}>সামারি</button>
          <button type="button" className={"btn "+(resultsView==="consolidated"?"primary":"")} onClick={()=>setResultsView("consolidated")}>সমন্বিত রেজাল্ট</button>
          <button type="button" className={"btn "+(resultsView==="individual"?"primary":"")} onClick={()=>setResultsView("individual")}>একক রেজাল্ট</button>
         </div>
         {!examId||!resultsGrade||Number(resultsGrade)>=9&&!resultsGroup?<p className="muted mt-3">পরীক্ষা, শ্রেণি এবং প্রয়োজন হলে বিভাগ নির্বাচন করুন।</p>:<>
          {resultsView==="summary"&&<div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
           {[["মোট শিক্ষার্থী",resultStats.total],["উত্তীর্ণ",resultStats.passed],["অনুত্তীর্ণ",resultStats.failed],["সম্পূর্ণ নম্বর",resultStats.complete]].map(([label,value])=><div className="stat panel" key={label}><span>{label}</span><strong>{enNumber(value)}</strong></div>)}
          </div>}
          {resultsView==="consolidated"&&<><div className="inline-actions mt-3"><button type="button" className="btn primary" onClick={downloadConsolidatedExcel}>Excel Sheet ডাউনলোড</button><button type="button" className="btn" onClick={printConsolidatedResults}><Printer size={14}/> সমন্বিত রেজাল্ট প্রিন্ট</button></div><div className="table-wrap mt-4"><table><thead><tr><th>মেধাস্থান</th><th>রোল</th><th>শিক্ষার্থীর নাম</th>{(rankedResults[0]?.report?.rows||[]).map(row=><React.Fragment key={row.subjectId}><th>{row.name} নম্বর</th><th>{row.name} গ্রেড</th></React.Fragment>)}<th>মোট নম্বর</th><th>GPA</th><th>গ্রেড</th><th>F বিষয় / Grade Point</th></tr></thead><tbody>
           {rankedResults.map(({student,report,meritPosition,failCode})=><tr key={student.id}><td>{meritPosition}</td><td>{enNumber(student.roll)}</td><td>{student.name}</td>{(report?.rows||[]).map(row=><React.Fragment key={row.subjectId}><td>{row.status==="complete"?enNumber(row.received):"—"}</td><td>{row.status==="complete"?row.letter:"—"}</td></React.Fragment>)}<td>{report?enNumber(report.total):"—"}</td><td>{report?enNumber(report.gpa.toFixed(2)):"—"}</td><td>{report?.letter||"—"}</td><td>{failCode}</td></tr>)}
          </tbody></table></div></>}
          {resultsView==="individual"&&<><div className="inline-actions mb-3"><button type="button" className="btn primary" disabled={!rankedResults.length||rankedResults.some(x=>!x.report)} onClick={()=>setPrintingAllMarksheets(true)}><Printer size={14}/> এই শ্রেণি/বিভাগের সবার মার্কশিট A4-এ প্রিন্ট</button></div><Field label="শিক্ষার্থী নির্বাচন"><Select value={selectedResultsStudent} onChange={setSelectedResultsStudent} choices={options(resultRows.map(({student})=>[student.id,student.name+" · রোল "+enNumber(student.roll)]),"শিক্ষার্থী নির্বাচন করুন")}/></Field>
           {selectedResultsRow?.report&&<><StudentResultCard isAdmin boardPromoted={!!selectedResultsRow.student.boardPromoted} exam={exam} result={selectedResultsRow.report} marks={selectedResultsRow.scores} metrics={selectedResultsMetrics} onPrint={()=>printMarksheet(exam.id)}/><Marksheet printId={"mark-print-"+exam.id} student={selectedResultsRow.student} exam={exam} report={selectedResultsRow.report} marks={selectedResultsRow.scores} metrics={selectedResultsMetrics}/></>}
          </>}
         </>}
        </section>
       </>}
       {printingAllMarksheets&&<div className="hmrs-print-all-container">{rankedResults.map((item,index)=><div className="hmrs-print-a4-page" key={item.student.id}><Marksheet printId={"all-mark-print-"+item.student.id} student={item.student} exam={exam} report={item.report} marks={item.scores} metrics={{highest:resultSubjectHighest,rank:index+1,rankOf:rankedResults.length,meritRank:item.report?.passed?item.meritPosition:null,meritOf:rankedResults.filter(x=>x.report?.passed).length}}/></div>)}</div>}
        {tab==="marks"&&<>
        <div className="hmrs-marks-toolbar"><div className="hmrs-marks-mode" role="group" aria-label="Marks entry mode">
         <button className={"btn "+(markMode==="grid"?"primary":"")} type="button" onClick={()=>switchMarkMode("grid")}>Class Marks (Excel)</button>
         <button className={"btn "+(markMode==="individual"?"primary":"")} type="button" onClick={()=>switchMarkMode("individual")}>Individual Result</button>
        </div>
        {["principal","staff_manager"].includes(actor.role)&&<ResultPublishControls exams={exams} examId={examId}
         students={students} marks={data.marks} selectedStudent={selectedStudent} mode={markMode} request={request} mutate={mutate} working={working}
           onDelete={undefined} onPublicationChange={()=>setPublicationTick(t=>t+1)} onStatusChange={setIndividualPublished}/> }</div>
        {markMode==="grid"?<ResultEntryGrid exams={exams} examId={examId} onExamChange={changeExam}
          students={students} actor={actor} request={request} mutate={mutate} working={working} publicationTick={publicationTick}/>:
         <>
          <div className="hmrs-individual-lookup panel">
           <div className="hmrs-individual-lookup-head"><h3>Individual Student Result</h3>
            <p>Exam → Class → Group (Class 9–10) → Student</p></div>
           <div className="hmrs-individual-lookup-grid">
            <Field label="Exam"><Select value={examId} onChange={changeExam}
             choices={options(exams.map(e=>[e.id,e.name+" · "+(examScopeGrade(e)?enGrade(examScopeGrade(e)):"All Classes")]),"Select exam")}/></Field>
            <Field label="Class"><Select value={individualGrade}
             onChange={v=>{setIndividualGrade(v);setIndividualGroup("");chooseStudent("");}}
             choices={[["","Select class"],...gradeChoices.filter(([n])=>!examId||examAppliesToStudent(exam,{grade:Number(n)})).map(([n])=>[n,enGrade(n)])]}/></Field>
            {Number(individualGrade)>=9&&<Field label="Group"><Select value={individualGroup}
             onChange={v=>{setIndividualGroup(v);chooseStudent("")}}
             choices={[["","Select group"],["science","Science"],["business","Business Studies"],["humanities","Humanities"]]}/></Field>}
            <Field label="Student"><Select value={selectedStudent} onChange={chooseStudent}
             choices={options(individualStudents.map(s=>[s.id,s.name+" · Roll "+enNumber(s.roll)]),
              !individualGrade||Number(individualGrade)>=9&&!individualGroup?"Select class and group":"Select student")}/></Field>
           </div>
           {exam&&<p className="hmrs-individual-context">{examScopeGrade(exam)?enGrade(examScopeGrade(exam)):"All Classes"} · {enNumber(individualStudents.length)} students</p>}
          </div>
          {chosen&&exam&&individualReport&&<StudentResultCard isAdmin boardPromoted={!!chosen.boardPromoted} exam={exam}
           result={individualReport} marks={resultMap} metrics={individualMetrics} onPrint={()=>printMarksheet(exam.id)}/>}
         {chosen&&exam&&<>
          <div className="hmrs-individual-entry panel">
           <h3>Update Subject Marks</h3>
           <p>Edit CQ, MCQ and practical marks for this student.</p>
           <Field label="Subject"><Select value={markSubject} onChange={chooseSubject}
            choices={options(subjects.map(x=>[x.id,enSubject(x.id,x.name)+" ("+enNumber(x.max)+")"]),"Select subject")}/></Field>
           {subject&&<><div className="form-grid hmrs-individual-score-fields">
            {subject.parts.map(part=><Field key={part.key} label={enPart(part.label,part.key)+" / "+enNumber(part.max)}>
             <Input type="number" min="0" step="0.01" value={markScores[part.key]??""}
              onChange={v=>setMarkScores(o=>({...o,[part.key]:v===""?"":v}))}/></Field>)}
           </div>
           {(["principal","staff_manager"].includes(actor.role)?individualPublished===true:!!exam.published)&&
            <p className="alert">This result is published, so marks are locked. Unpublish it first to make changes.</p>}
           <button disabled={working||changingExam||(["principal","staff_manager"].includes(actor.role)?individualPublished!==false:!!exam.published)}
            className="btn primary mt-4" onClick={()=>mutate("marks.set",
            {studentId:chosen.id,examId,subjectId:markSubject,scores:markScores})}><Check size={15}/> Save Marks</button></>}
          </div>
          <Marksheet printId={"mark-print-"+exam.id} student={chosen} marks={resultMap} exam={exam} report={individualReport} metrics={individualMetrics}/>
         </>}
       </>}</>}
       {tab==="finance"&&<><h2 className="section-title">Financial Overview</h2><div className="grid grid-cols-2 gap-4">{[["income","Income"],["expense","Expense"]].map(([key,label])=><div className="panel stat" key={key}><div className="muted text-xs">{label}</div><strong>BDT  {(data.ledger||[]).filter(a=>a.type===key).reduce((t,a)=>t+Number(a.amount),0).toLocaleString("en-US")}</strong></div>)}</div>
        <div className="panel p-5"><h3 className="font-bold mb-4">Add Financial Entry</h3><div className="form-grid">
         <Field label="Type"><Select value={ledgerForm.type} onChange={v=>setLedgerForm(o=>({...o,type:v}))} choices={[["income","Income"],["expense","Expense"]]}/></Field>
         <Field label="Amount (BDT)"><Input type="number" min="1" value={ledgerForm.amount} onChange={v=>setLedgerForm(o=>({...o,amount:v}))}/></Field>
         <Field label="Class"><Select value={ledgerForm.grade} onChange={v=>setLedgerForm(o=>({...o,grade:v}))} choices={gradeChoices}/></Field>
         <Field label="Description"><Input value={ledgerForm.description} onChange={v=>setLedgerForm(o=>({...o,description:v}))}/></Field>
        </div><button disabled={working} className="btn primary mt-4" onClick={async()=>{const r=await mutate("ledger.add",ledgerForm);if(r)setLedgerForm(o=>({...o,amount:"",description:""}))}}>Save Entry</button>
        </div>
        <div className="panel p-5"><h3 className="font-bold mb-3">Update Student Dues</h3><DuesEditor students={students} working={working} mutate={mutate}/></div>
        <div className="panel table-wrap"><table><thead><tr><th>Date</th><th>Class</th><th>Type</th><th>Description</th><th>Amount</th></tr></thead><tbody>{(data.ledger||[]).map(l=><tr key={l.id}><td>{toAsciiDigits(l.createdAt?.slice(0,10))}</td><td>{toAsciiDigits(l.grade)}</td><td>{l.type==="income"?"Income":"Expense"}</td><td>{l.description}</td><td>BDT  {toAsciiDigits(l.amount)}</td></tr>)}</tbody></table></div></>}
       {tab==="notices"&&["principal","staff_manager"].includes(actor.role)&&<NoticeManager items={data.notices||[]} working={working} mutate={mutate}/>}
       {tab==="certificates"&&["principal","staff_manager"].includes(actor.role)&&<CertificateManager students={students}/>}
       {tab==="donors"&&["principal","staff_manager"].includes(actor.role)&&<><h2 className="section-title">স্থায়ী দাতা ও প্রতিষ্ঠাকালীন দাতা সদস্য</h2><p className="muted">দাতার নাম, পরিচিতি ও ছবি যোগ করুন। ছবি আপলোডের পর তথ্য সংরক্ষণ করুন।</p><div className="panel p-5 grid gap-4">
         <div className="flex flex-wrap gap-2"><button type="button" className="btn" disabled={working} onClick={()=>setDonors(old=>[...old,{id:crypto.randomUUID(),category:"স্থায়ী দাতা",name:"",description:"",photoUrl:""}])}><Plus size={16}/> স্থায়ী দাতা যোগ করুন</button><button type="button" className="btn" disabled={working} onClick={()=>setDonors(old=>[...old,{id:crypto.randomUUID(),category:"প্রতিষ্ঠাকালীন দাতা সদস্য",name:"",description:"",photoUrl:""}])}><Plus size={16}/> প্রতিষ্ঠাকালীন দাতা সদস্য যোগ করুন</button></div>
         {donors.map((donor,index)=><section className="rounded-xl border p-4 grid gap-3" key={donor.id||index}>
          <div className="flex items-center justify-between gap-2"><b>দাতা সদস্য {index+1}</b><button type="button" className="btn sm danger" disabled={working} onClick={()=>setDonors(old=>old.filter(item=>item.id!==donor.id))}><Trash2 size={14}/> বাদ দিন</button></div>
          <Field label="ধরন"><select value={donor.category||"স্থায়ী দাতা"} onChange={e=>setDonors(old=>old.map(item=>item.id===donor.id?{...item,category:e.target.value}:item))}><option>স্থায়ী দাতা</option><option>প্রতিষ্ঠাকালীন দাতা সদস্য</option></select></Field>
          <Field label="নাম"><input value={donor.name||""} onChange={e=>setDonors(old=>old.map(item=>item.id===donor.id?{...item,name:e.target.value}:item))} placeholder="দাতার পূর্ণ নাম"/></Field>
          <Field label="পরিচিতি"><textarea rows={3} maxLength={1200} value={donor.description||""} onChange={e=>setDonors(old=>old.map(item=>item.id===donor.id?{...item,description:e.target.value}:item))} placeholder="দাতার পরিচিতি বা অবদান লিখুন"/></Field>
          <Field label="ছবি নির্বাচন"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)setDonors(old=>old.map(item=>item.id===donor.id?{...item,_file:file,_preview:URL.createObjectURL(file)}:item));}}/></Field>
          {donor._preview&&<img src={donor._preview} alt="নির্বাচিত দাতার ছবি" className="max-w-xs w-full max-h-56 rounded-xl object-contain border"/>}
          {donor.photoUrl&&<img src={donor.photoUrl} alt={donor.name||"দাতা সদস্য"} className="w-36 h-36 rounded-xl object-cover border"/>}
          <button type="button" className="btn justify-self-start" disabled={working||!donor._file} onClick={()=>uploadDonorPhoto(donor.id,donor._file)}><School size={15}/> ছবি আপলোড করুন</button>
         </section>)}
         {!donors.length&&<p className="muted mb-0">এখনো কোনো দাতা সদস্য যোগ করা হয়নি।</p>}
         <button type="button" className="btn primary justify-self-start" disabled={working} onClick={()=>mutate("settings.update",{photoUrl:photo,photoUrl2:photo2,subtitle,...schoolProfiles,staffGeofenceLatitude:staffGeofenceForm.latitude,staffGeofenceLongitude:staffGeofenceForm.longitude,staffGeofenceRadiusMeters:staffGeofenceForm.radiusMeters,donors:donors.map(({id,category,name,description,photoUrl})=>({id,category,name,description,photoUrl}))})}>দাতা সদস্যদের তথ্য সংরক্ষণ</button>
        </div></>}
        
       {tab==="accounts"&&<>{["principal","assistant_principal","staff_manager"].includes(actor.role)&&<AccountManager actor={actor} request={request} working={working} mutate={mutate} error={error}/>}<AccountPinReset/>{actor.role==="principal"&&<PublicStaffManager request={request} mutate={mutate} working={working} error={error}/>}</>}
       {tab==="settings"&&<><h2 className="section-title">Home Page Settings</h2>{["principal","staff_manager"].includes(actor.role)&&<SchoolSwitches key={JSON.stringify([data.settings?.admissionOpen,data.settings?.bannerEnabled,data.settings?.bannerText,data.settings?.bannerLinkText])} settings={data.settings} working={working} mutate={mutate}/>}<div className="panel p-6 grid gap-4">
        <div className="alert">Upload a school photo to ImgBB and it will appear on the home page. Use only your school's own images.</div>
        <Field label="প্রথম ছবি আপলোড (JPG, PNG, WebP; সর্বোচ্চ ৩ MB)"><input ref={photoUploadInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setUploadFile(e.target.files?.[0]||null)}/></Field>
        <button className="btn justify-self-start" disabled={working||!uploadFile} onClick={()=>uploadSchoolPhoto("photoUrl")}><School size={15}/> প্রথম ছবি আপলোড</button>
        <Field label="দ্বিতীয় ছবি আপলোড (JPG, PNG, WebP; সর্বোচ্চ ৩ MB)"><input ref={photo2UploadInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setUploadFile2(e.target.files?.[0]||null)}/></Field>
        <button className="btn justify-self-start" disabled={working||!uploadFile2} onClick={()=>uploadSchoolPhoto("photoUrl2")}><School size={15}/> দ্বিতীয় ছবি আপলোড</button>
        <Field label="প্রথম ছবির HTTPS লিংক"><Input value={photo} onChange={setPhoto} placeholder="https://example.com/actual-school.jpg"/></Field>
        <Field label="বিদ্যালয়ের প্রথম ছবির HTTPS লিংক"><Input value={photo} onChange={setPhoto} placeholder="https://..."/></Field>
        <Field label="বিদ্যালয়ের দ্বিতীয় ছবির HTTPS লিংক"><Input value={photo2} onChange={setPhoto2} placeholder="https://..."/></Field>
        {photo&&<img key={photo} src={photo} alt="প্রথম ছবি" className="max-w-sm w-full rounded" onError={e=>e.currentTarget.style.display="none"}/>}
        {photo2&&<img key={photo2} src={photo2} alt="দ্বিতীয় ছবি" className="max-w-sm w-full rounded" onError={e=>e.currentTarget.style.display="none"}/>}
        <h3 className="font-bold mt-3">হোমপেজের দায়িত্বপ্রাপ্ত ব্যক্তিদের পরিচিতি</h3>
        {["principal","assistantPrincipal","staffManager"].map((key,i)=><div key={key} className="panel p-4 grid gap-3">
         <b>{["প্রধান শিক্ষক","সহকারী প্রধান শিক্ষক","স্টাফ ম্যানেজার"][i]}</b>
         <Field label="নাম"><input value={schoolProfiles[key+"Name"]} onChange={e=>setSchoolProfiles(v=>({...v,[key+"Name"]:e.target.value}))} placeholder="নাম লিখুন"/></Field>
         <Field label="পদবি"><input value={schoolProfiles[key+"Designation"]} onChange={e=>setSchoolProfiles(v=>({...v,[key+"Designation"]:e.target.value}))}/></Field>
         <Field label="ছবির HTTPS লিংক"><input value={schoolProfiles[key+"PhotoUrl"]} onChange={e=>setSchoolProfiles(v=>({...v,[key+"PhotoUrl"]:e.target.value}))} placeholder="https://..."/></Field>
        </div>)}
        <section className="panel p-4 grid gap-3">
         <h3 className="font-bold">প্রতিষ্ঠাতার পরিচিতি</h3>
         <p className="muted text-sm mb-0">প্রতিষ্ঠাতার নাম ও ছবি এখানে সংরক্ষণ করলে হোমপেজের প্রতিষ্ঠানের পরিচিতি অংশে প্রদর্শিত হবে।</p>
         <Field label="প্রতিষ্ঠাতার নাম"><input value={schoolProfiles.founderName} onChange={e=>setSchoolProfiles(v=>({...v,founderName:e.target.value}))} placeholder="প্রতিষ্ঠাতার পূর্ণ নাম লিখুন"/></Field>
         <Field label="পদবি"><input value={schoolProfiles.founderDesignation} onChange={e=>setSchoolProfiles(v=>({...v,founderDesignation:e.target.value}))} placeholder="প্রতিষ্ঠাতা"/></Field>
         <Field label="প্রতিষ্ঠাতার ছবি আপলোড (JPG, PNG, WebP; সর্বোচ্চ ৩ MB)"><input ref={founderPhotoUploadInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFounderUploadFile(e.target.files?.[0]||null)}/></Field>
         {founderUploadFile&&<p className="muted text-sm mb-0">নির্বাচিত ছবি: {founderUploadFile.name} · {(founderUploadFile.size/1024).toFixed(0)} KB</p>}
         {founderLocalPreview&&<div className="grid gap-2"><span className="text-sm font-semibold">নির্বাচিত ছবির প্রিভিউ</span><img src={founderLocalPreview} alt="নির্বাচিত প্রতিষ্ঠাতার ছবি" className="max-w-xs w-full max-h-64 rounded-xl object-contain border"/></div>}
         <button type="button" className="btn justify-self-start" disabled={working||!founderUploadFile} onClick={()=>uploadSchoolPhoto("founderPhotoUrl")}><School size={15}/> প্রতিষ্ঠাতার ছবি আপলোড</button>
         <Field label="অথবা ছবির HTTPS লিংক"><input value={schoolProfiles.founderPhotoUrl} onChange={e=>setSchoolProfiles(v=>({...v,founderPhotoUrl:e.target.value}))} placeholder="https://..."/></Field>
         {schoolProfiles.founderPhotoUrl&&<img key={schoolProfiles.founderPhotoUrl} src={schoolProfiles.founderPhotoUrl} alt="প্রতিষ্ঠাতার ছবি" className="max-w-xs w-full rounded-xl object-cover" onError={e=>e.currentTarget.style.display="none"}/>}
        </section>
        <section className="rounded-xl border p-4 grid gap-3">
         <h3 className="font-bold">শিক্ষক হাজিরার জন্য বিদ্যালয়ের GPS সীমানা</h3>
         <p className="muted text-sm mb-1">প্রধান শিক্ষক বিদ্যালয়ে অবস্থান করে নিচের বাটনে চাপুন। বর্তমান GPS স্থানটি বিদ্যালয়ের কেন্দ্র হিসেবে সংরক্ষিত হবে। এরপর নির্ধারিত ব্যাসার্ধের বাইরে থেকে আগমন/প্রস্থান হাজিরা গ্রহণ করা হবে না।</p>
         <button type="button" className="btn justify-self-start" onClick={()=>{if(!navigator.geolocation){setError("এই ডিভাইসে GPS পাওয়া যাচ্ছে না।");return;}setError("");navigator.geolocation.getCurrentPosition(pos=>setStaffGeofenceForm(old=>({...old,latitude:String(pos.coords.latitude.toFixed(6)),longitude:String(pos.coords.longitude.toFixed(6))})),()=>setError("বিদ্যালয়ের GPS অবস্থান পাওয়া যায়নি। Location চালু করে আবার চেষ্টা করুন।"),{enableHighAccuracy:true,timeout:20000,maximumAge:0});}}><MapPin size={15}/> বর্তমান অবস্থানকে বিদ্যালয়ের কেন্দ্র করুন</button>
         <div className="form-grid">
          <Field label="Latitude"><Input value={staffGeofenceForm.latitude} onChange={v=>setStaffGeofenceForm(old=>({...old,latitude:v}))}/></Field>
          <Field label="Longitude"><Input value={staffGeofenceForm.longitude} onChange={v=>setStaffGeofenceForm(old=>({...old,longitude:v}))}/></Field>
          <Field label="হাজিরার ব্যাসার্ধ (মিটার)"><Input type="number" value={staffGeofenceForm.radiusMeters} onChange={v=>setStaffGeofenceForm(old=>({...old,radiusMeters:v}))} min="50" max="1000"/></Field>
         </div>
         <p className="muted text-xs mb-0">{staffGeofenceForm.latitude&&staffGeofenceForm.longitude?("কেন্দ্র নির্ধারিত · ব্যাসার্ধ "+staffGeofenceForm.radiusMeters+" মিটার"):"এখনো কেন্দ্র নির্ধারণ করা হয়নি; কেন্দ্র না দেওয়া পর্যন্ত শিক্ষকরা হাজিরা দিতে পারবেন না।"}</p>
        </section>
        <Field label="বিদ্যালয়ের সংক্ষিপ্ত বর্ণনা (সর্বোচ্চ ৩০০০ অক্ষর)"><textarea rows={8} maxLength={3000} value={subtitle} onChange={e=>setSubtitle(e.target.value)} placeholder="বিদ্যালয়ের পরিচিতি, ইতিহাস ও শিক্ষার লক্ষ্য লিখুন..."/></Field>
        <button className="btn primary justify-self-start" disabled={working} onClick={()=>mutate("settings.update",{photoUrl:photo,photoUrl2:photo2,subtitle,...schoolProfiles,staffGeofenceLatitude:staffGeofenceForm.latitude,staffGeofenceLongitude:staffGeofenceForm.longitude,staffGeofenceRadiusMeters:staffGeofenceForm.radiusMeters})}>সব সেটিংস সংরক্ষণ</button>
       </div></>}
      </>}
    </>}
   </section>
  </DashboardShell>
  {promoting&&<StudentPromotion key={promoting.student?.id||"bulk"} students={students} exams={exams} target={promoting} working={working} mutate={mutate} onClose={()=>setPromoting(null)}/>}
  {demoting&&<StudentDemotion student={demoting} working={working} mutate={mutate} onClose={()=>setDemoting(null)}/>}
  {classSevenRanking&&<ClassSevenMeritRolls exams={exams} students={students} working={working} mutate={mutate} onClose={()=>setClassSevenRanking(false)}/>}
  {(creatingExam||editingExam)&&<ExamCreateModal key={editingExam?.id||"new"} actor={actor}
    exam={editingExam} working={working} onClose={()=>{setCreatingExam(false);setEditingExam(null)}}
    onCreate={async values=>{
     const update=!!values.examId;
     const result=await mutate(update?"exam.update":"exam.create",values);
     if(!result)return false;
     setEditingExam(null);setCreatingExam(false);
     return true;
    }}/>}
  {editing&&(editing.type==="student"||["principal","assistant_principal","staff_manager","class_teacher"].includes(actor.role))&&<PrincipalRecordEditor
   key={editing.type+":"+editing.item.id} type={editing.type} item={editing.item}
   working={working} error={error} onClose={()=>{setEditing(null);setError("")}}
   canResetPin={["principal","staff_manager"].includes(actor.role)}
   onSave={async (values,loginPin,resetPin,secondaryPin,removeSecondary)=>{
    const action=editing.type==="student"?"student.update":"application.update";
    const payload=editing.type==="student"?{studentId:editing.item.id,values}:{id:editing.item.id,values};
    if(!await mutate(action,payload))return;
    if(editing.type==="student"&&!editing.item.uid&&loginPin){
     if(!await mutate("student.activate",{studentId:editing.item.id,pin:loginPin}))return;
    }
    if(editing.type==="student"&&editing.item.uid&&resetPin){
     if(!/^[0-9]{5}$/.test(toAsciiDigits(resetPin))){setError("Main PIN must have 5 digits");return}
     if(!await mutate("student.pin.reset",{studentId:editing.item.id,pin:resetPin}))return;
    }
    if(editing.type==="student"&&editing.item.uid&&removeSecondary){
     if(!await mutate("student.secondaryPin.clear",{studentId:editing.item.id}))return;
    }else if(editing.type==="student"&&editing.item.uid&&secondaryPin){
     if(!/^[0-9]{5}$/.test(toAsciiDigits(secondaryPin))){setError("Secondary PIN must have 5 digits");return}
     if(!await mutate("student.secondaryPin.set",{studentId:editing.item.id,pin:secondaryPin}))return;
    }
    setEditing(null);
   }}/>}
  {["principal","staff_manager"].includes(actor.role)&&deleting&&<DeleteStudentModal key={deleting.id} student={deleting} working={working} error={error} onClose={()=>{setDeleting(null);setError("")}} onDelete={async()=>{
   if(await mutate("student.delete",{studentId:deleting.id,confirmed:true})){
    if(selectedStudent===deleting.id)chooseStudent("");
    setDeleting(null);
   }
  }}/>}
 </>;
}

function AdmissionApproval({item,mutate,busy,principal}){
 const [roll,setRoll]=useState(String(item.requestedRoll||"")),[phone,setPhone]=useState(item.studentPhone||item.fatherPhone||""),[pin,setPin]=useState("");
 const pinReady=item.pinConfigured||/^\d{5}$/.test(pin);
 return <div className="flex flex-wrap gap-3 mt-4 items-end">
  <label className="field" style={{maxWidth:150}}>সঠিক রোল নম্বর <input value={roll} onChange={e=>setRoll(toAsciiDigits(e.target.value).replace(/\D/g,"").slice(0,4))} inputMode="numeric" placeholder="না থাকলে দিন" required/><small className="muted">আবেদনের রোল ভুল হলে সংশোধন করুন; না থাকলে নতুন রোল দিন।</small></label>
  <label className="field" style={{maxWidth:230}}>Login Phone <input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+8801712345678" required/></label>
  <label className="field" style={{maxWidth:190}}> {item.pinConfigured?"নতুন PIN (ঐচ্ছিক)":"শিক্ষার্থীর নতুন ৫ সংখ্যার PIN"}
   <input type="password" autoComplete="new-password" inputMode="numeric" maxLength={5} value={pin}
    onChange={e=>setPin(toAsciiDigits(e.target.value).replace(/\D/g,"").slice(0,5))}
    placeholder={item.pinConfigured?"পরিবর্তন না করলে ফাঁকা রাখুন":"৫ সংখ্যার PIN"} required={!item.pinConfigured}/>
  </label>
  <div className="hmrs-approval-pin-state"><ShieldCheck size={17}/>
   <span>{item.pinConfigured?"আবেদনে PIN আগে থেকেই আছে; চাইলে এখানে নতুন PIN দিন।":"PIN না থাকায় অনুমোদনের সময় নতুন PIN নির্ধারণ করুন।"}</span>
  </div>
  <button className="btn sm primary" disabled={busy||!pinReady||(pin.length>0&&pin.length!==5)||!roll||!phone}
   onClick={()=>mutate("application.approve",{id:item.id,roll,phone,...(pin?{pin}:{})})}><Check size={14}/> Approve Admission</button>
  <button className="btn sm danger" disabled={busy} onClick={()=>{if(confirm("Reject this application?"))mutate("application.reject",{id:item.id})}}><X size={14}/> Rejected</button>
  {principal&&item.paymentStatus!=="verified_manually"&&<button className="btn sm" disabled={busy} onClick={()=>{if(confirm("Have you verified the payment?"))mutate("payment.verify",{id:item.id})}}><CreditCard size={14}/> Payment Verified</button>}
 </div>;
}
function DuesEditor({students,mutate,working}){
 const [id,setId]=useState(""),[amount,setAmount]=useState("");
 return <div className="flex flex-wrap gap-3 items-end">
  <Field label="Student"><Select value={id} onChange={v=>{setId(v);setAmount(String(students.find(s=>s.id===v)?.due||0))}} choices={[["","Select"],...students.map(s=>[s.id,s.name+" ("+s.grade+" / "+s.roll+")"])]}/></Field>
  <Field label="Dues (BDT )"><Input type="number" min="0" value={amount} onChange={setAmount}/></Field>
  <button disabled={working||!id||amount===""} className="btn primary" onClick={()=>mutate("student.dues",{studentId:id,amount})}>Save</button>
 </div>;
}
