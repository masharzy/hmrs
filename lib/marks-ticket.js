// Edit tickets for marks autosave.
//
// When a teacher opens a class sheet, the server (which has just read the class) signs
// a short-lived ticket: who may edit, which exam and class, and for each student the
// subjects they may enter plus the profile fields that decide the subject list. A save
// then needs no student, publication or user reads: it checks the signature and one
// small "gate" document whose tokens change whenever accounts, students, exams or this
// exam's publications change. A changed gate or an expired ticket makes the browser
// fetch a new one; marks stay saved in the browser meanwhile. The "gate" is the feed
// document's token map (dataVersions/feed), read once per save.
import {createHmac,timingSafeEqual} from "node:crypto";
import {getStudentSubjects,validatePartialMarkForStudent} from "./academic.js";
import {canManageSubject} from "./staff-permissions.js";
import {examAppliesToStudent} from "./exam-scope.js";
import {publishedStudentIds} from "./result-publication.js";

export const TICKET_TTL_MS=15*60*1000;
const PROFILE=["group","elective","fourthSubject","optionalId","optionalSubject"];
// Fields that decide what an account may edit (see lib/staff-permissions.js).
const PERMISSION=["uid","role","roles","assignedClasses","teachingSubjects","subjectAssignments","classTeacherClasses"];
const permissionsOf=actor=>Object.fromEntries(PERMISSION.filter(k=>actor?.[k]!==undefined).map(k=>[k,actor[k]]));
const fail=(message,status=400,code)=>Object.assign(Error(message),{status,...(code?{code}:{})});

/** Tokens relevant to one exam's edit permissions, from the feed's token map. */
export function gateTokens(feed={},examId){
 return {users:String(feed.users||"0"),students:String(feed.students||"0"),exams:String(feed.exams||"0"),
  pub:String(feed["pub~"+examId]||"0")};
}

/** What this actor may enter in this class, from the class roster and publication state. */
export function ticketPayload({actor,examId,grade,exam,roster,publications,gate,now=Date.now()}){
 const students={};
 if(exam&&!exam.deleted){
  const ids=roster.map(s=>s.id);
  const locked=publishedStudentIds(exam,publications||[],ids);
  for(const student of roster){
   if(student.deleting||Number(student.grade)!==Number(grade)||locked.has(student.id)||!examAppliesToStudent(exam,student))continue;
   let any=false;
   try{any=getStudentSubjects(student).some(s=>canManageSubject(actor,student,s.id))}catch{}
   if(!any)continue;
   students[student.id]=Object.fromEntries(PROFILE.filter(k=>typeof student[k]==="string"&&student[k]).map(k=>[k,student[k]]));
  }
 }
 return {uid:actor.uid,actor:permissionsOf(actor),examId,grade:Number(grade),exp:now+TICKET_TTL_MS,gate:gateTokens(gate,examId),students};
}

const mac=(secret,body)=>createHmac("sha256",secret).update("hmrs-marks-ticket\n"+body).digest("base64url");
export function signTicket(payload,secret){
 if(!secret)throw Error("Ticket secret missing");
 const body=Buffer.from(JSON.stringify(payload)).toString("base64url");
 return body+"."+mac(secret,body);
}
export function verifyTicket(ticket,secret,{uid,now=Date.now()}={}){
 if(typeof ticket!=="string"||ticket.length>200000||!secret)throw fail("Ticket missing",409,"ticket-stale");
 const [body,signature]=ticket.split(".");
 const expected=mac(secret,body||"");
 const a=Buffer.from(String(signature||"")),b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))throw fail("Ticket invalid",409,"ticket-stale");
 let payload;
 try{payload=JSON.parse(Buffer.from(body,"base64url").toString("utf8"))}catch{throw fail("Ticket invalid",409,"ticket-stale")}
 if(payload.uid!==uid)throw fail("Ticket belongs to another account",409,"ticket-stale");
 if(!(payload.exp>now))throw fail("Ticket expired",409,"ticket-stale");
 return payload;
}

/** Validate typed cells against a verified ticket. Returns the marks documents to write. */
export function ticketWrites(payload,entries){
 if(!Array.isArray(entries)||!entries.length||entries.length>50)throw fail("সর্বোচ্চ ৫০টি নম্বর রেকর্ড একবারে সংরক্ষণ করা যাবে");
 const used=new Set(),writes=[];
 for(const entry of entries){
  const studentId=typeof entry?.studentId==="string"?entry.studentId:"";
  const subjectId=typeof entry?.subjectId==="string"?entry.subjectId:"";
  const allowed=payload.students?.[studentId];
  const student={id:studentId,grade:payload.grade,...Object.fromEntries(PROFILE.map(k=>[k,allowed?.[k]||""]))};
  let permitted=false;
  try{permitted=!!allowed&&getStudentSubjects(student).some(s=>s.id===subjectId)&&canManageSubject(payload.actor,student,subjectId)}catch{}
  if(!permitted)throw fail("এই শিক্ষার্থী বা বিষয়ে নম্বর দেওয়ার অনুমতি নেই, অথবা রেজাল্ট প্রকাশিত",403);
  const key=payload.examId+"_"+studentId+"_"+subjectId;
  if(used.has(key))throw fail("একই বিষয়ের নম্বর একাধিকবার পাঠানো হয়েছে");
  used.add(key);
  let scores;
  try{scores=validatePartialMarkForStudent(student,subjectId,entry.scores)}catch(e){throw fail(e.message)}
  writes.push({id:key,data:{examId:payload.examId,studentId,subjectId,scores,grade:payload.grade}});
 }
 return writes;
}

export function sameGate(payload,gate){
 const now=gateTokens(gate,payload.examId);
 return ["users","students","exams","pub"].every(k=>payload.gate?.[k]===now[k]);
}
