import "server-only";
import { db } from "./firebase-admin";
import { canAccessClass } from "./server-auth";
import { evaluateTranscript } from "./academic";
import {getPublishedStudentResults} from "./published-student-results.js";
import {findApplicantRosterMatch} from "./admission-match.js";
import { gradeValues } from "./ttl-cache.js";
import { allStaffGrades, canManageHomeroom, canViewGrade, studentVisibleForTeaching, canManageSubject } from "./staff-permissions.js";

const allowed={
 student:["overview","records","results","profile"],
 guardian:["overview","records","results","profile"],
 teacher:["overview","students","attendance","staff-attendance","staff-leave","marks","profile"],
 class_teacher:["overview","students","admissions","attendance","staff-attendance","staff-leave","exams","marks","finance","profile"],
 assistant_principal:["overview","students","admissions","attendance","staff-attendance","staff-leave","exams","marks","finance","notices","accounts","security","settings","certificates","profile"],
 staff_manager:["overview","students","admissions","attendance","staff-attendance","staff-leave","exams","marks","finance","notices","accounts","security","settings","certificates","donors","profile"],
 principal:["overview","students","admissions","attendance","staff-attendance","staff-leave","exams","marks","finance","notices","accounts","security","settings","certificates","profile"]
};
const visible=(actor,item)=>canViewGrade(actor,item.grade);
const asDocs=snap=>snap.docs.map(d=>{const {section,editTokenHash,studentPinCredential,...value}=d.data();return {id:d.id,...value,...(studentPinCredential?{pinConfigured:!!studentPinCredential.hash}:{})}});
export const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());

export async function getDashboardSummary(actor,store=db()){
 const date=today();
 // A class teacher's overview is limited to active students in their own homeroom classes.
 if(actor.role==="class_teacher"){
  const grades=[...new Set((actor.classTeacherClasses||[]).map(Number).filter(Number.isInteger))];
  if(!grades.length)return {students:0,applications:0,present:0,absent:0};
  const roster=await store.collection("students").where("grade","in",grades).get();
  const students=roster.docs.filter(doc=>{
   const item=doc.data();
   return !item.deleting && item.active!==false && item.status!=="inactive" &&
    canManageHomeroom(actor,item.grade);
  }).length;
  return {students,applications:0,present:0,absent:0};
 }
 const scoped=!["principal","staff_manager"].includes(actor.role)&&allStaffGrades(actor).length>0;
 const grades=scoped?allStaffGrades(actor):[];
 if(scoped&&!grades.length)return {students:0,applications:0,present:0,absent:0};
 const [studentsSnap,appsSnap,attSnap]=await Promise.all([
  scoped?store.collection("students").where("grade","in",grades).select("grade").get()
   :store.collection("students").count().get(),
  actor.role==="teacher"?Promise.resolve(null)
   :scoped?store.collection("admissions").where("grade","in",grades).select("grade","status").get()
   :store.collection("admissions").where("status","==","pending").count().get(),
  // Aggregation queries bill one read per 1,000 matches instead of one per document.
  scoped?store.collection("attendance").where("date","==",date).where("grade","in",gradeValues(grades)).select("grade","status").get()
   :Promise.all([
    store.collection("attendance").where("date","==",date).count().get(),
    store.collection("attendance").where("date","==",date).where("status","==","present").count().get()
   ])
 ]);
 const students=scoped?studentsSnap.size:studentsSnap.data().count;
 const applications=actor.role==="teacher"?0:scoped?appsSnap.docs.filter(d=>d.data().status==="pending"&&canManageHomeroom(actor,d.data().grade)).length:appsSnap.data().count;
 if(!scoped){
  const [total,presentCount]=attSnap;
  const present=presentCount.data().count;
  return {students,applications,present,absent:total.data().count-present};
 }
 const attended=attSnap.docs.map(d=>d.data()).filter(x=>grades.includes(Number(x.grade)));
 const present=attended.filter(x=>x.status==="present").length;
 return {students,applications,present,absent:attended.length-present};
}

export async function getDashboardData(actor,{section="overview",date=today(),examId="",includeMarks=false}={}){
 if(!(allowed[actor.role]||[]).includes(section))
  throw Object.assign(Error("এই পৃষ্ঠা দেখার অনুমতি নেই"),{status:403});
 const store=db();
 // PIN settings uses the already verified identity without fetching student records.
 if(section==="profile")return {data:{}};
 if(["student","guardian"].includes(actor.role)){
  const snap=await store.collection("students").doc(actor.studentId).get();
  if(!snap.exists||snap.data()?.deleting)throw Object.assign(Error("শিক্ষার্থী পাওয়া যায়নি"),{status:404});
  const {section:oldSection,...data}=snap.data();
  const student={id:snap.id,...data},profile={actor,student,dues:student.due||0};
  if(section==="overview"){
   const published=await store.collection("exams").where("published","==",true).count().get();
   profile.publishedExams=published.data().count;
  }
  if(section==="records"){
   const attendance=await store.collection("attendance").where("studentId","==",student.id).limit(250).get();
   profile.attendance=asDocs(attendance);
  }
  if(section==="results"){
   profile.results=await getPublishedStudentResults(student,store);
  }
  return {profile};
 }
 if(section==="security")return {data:{}};
 if(section==="overview")return {data:{overview:await getDashboardSummary(actor,store)}};
 const students=()=>{
  const grades=["principal","assistant_principal","staff_manager"].includes(actor.role)?[]:allStaffGrades(actor);
  if(!["principal","staff_manager"].includes(actor.role)&&actor.roles?.length&& !grades.length)return Promise.resolve({docs:[]});
  const base=store.collection("students");
  const query=(grades.length?base.where("grade","in",grades):base).limit(900);
  return section==="students"?query.get():query.select(
   "name","grade","roll","group","fatherPhone","motherPhone","due","elective","fourthSubject","optionalId"
  ).get();
 };
 if(section==="students"){
  const roster=asDocs(await students()).filter(s=>studentVisibleForTeaching(actor,s));
  if(actor.role==="teacher")return {data:{students:roster,pendingApplications:[]}};
  const [submissions,examSnap]=await Promise.all([
   store.collection("admissions").where("status","==","pending").limit(450).get(),
   // The Class-7 merit-roll tool is opened from the Students screen, so its
   // exam selector must receive the same exam list used by the Results screen.
   ["principal","staff_manager"].includes(actor.role)
    ?store.collection("exams").orderBy("createdAt","desc").limit(100).get()
    :Promise.resolve(null)
  ]);
  const pendingApplications=asDocs(submissions).filter(a=>canManageHomeroom(actor,a.grade)&&a.requestedRoll)
    .map(a=>({application:a,match:findApplicantRosterMatch(a,roster,a.requestedRoll)}))
    .filter(x=>x.match.match&&!x.match.match.uid)
    .map(x=>({...x.application,matchedStudentId:x.match.match.id}));
  const exams=examSnap?asDocs(examSnap).filter(x=>!x.deleted):[];
  return {data:{students:roster,pendingApplications,exams}};
 }
 if(section==="admissions"){
  const snap=await store.collection("admissions").orderBy("createdAt","desc").limit(350).get();
  return {data:{admissions:asDocs(snap).filter(a=>canManageHomeroom(actor,a.grade))}};
 }
 if(section==="attendance"){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Object.assign(Error("সঠিক তারিখ দিন"),{status:400});
  // Scoped staff only read their own classes' attendance rows.
  const grades=["principal","assistant_principal","staff_manager"].includes(actor.role)?[]:allStaffGrades(actor);
  const attendanceQuery=store.collection("attendance").where("date","==",date);
  const [s,a]=await Promise.all([
   students(),(grades.length?attendanceQuery.where("grade","in",gradeValues(grades)):attendanceQuery).limit(900).get()
  ]);
  return {data:{students:asDocs(s).filter(x=>studentVisibleForTeaching(actor,x)),attendance:asDocs(a).filter(x=>visible(actor,x))}};
 }
 if(section==="exams"){
  const snap=await store.collection("exams").orderBy("createdAt","desc").limit(100).get();
  const items=asDocs(snap).filter(x=>!x.deleted);
  const rosterSnap=await store.collection("students").limit(1200).get();
  let roster=asDocs(rosterSnap).filter(s=>!s.deleting&&s.active!==false&&s.status!=="inactive");
  if(actor.role==="class_teacher")roster=roster.filter(s=>canManageHomeroom(actor,s.grade));
  let marks=[];
  if(examId&&examId.length<=150){
   const markSnap=await store.collection("marks").where("examId","==",examId).limit(5000).get();
   const ids=new Set(roster.map(s=>s.id));
   marks=asDocs(markSnap).filter(m=>ids.has(m.studentId));
  }
  return {data:{exams:items,students:roster,marks}};
 }
 if(section==="marks"){
  const jobs=[
   students(),
   store.collection("exams").orderBy("createdAt","desc").limit(60).get()
  ];
  // The class grid fetches its own class-scoped marks; whole-exam marks are only
  // sent when the Individual Result view asks for them.
  if(includeMarks&&examId&&examId.length<=150)jobs.push(store.collection("marks").where("examId","==",examId).limit(3000).get());
  const [s,e,m]=await Promise.all(jobs);
  const permittedStudents=asDocs(s).filter(x=>studentVisibleForTeaching(actor,x));
  const byId=new Map(permittedStudents.map(student=>[student.id,student]));
  return {data:{students:permittedStudents,exams:asDocs(e).filter(ex=>!ex.deleted),
    marks:m?asDocs(m).filter(x=>{const student=byId.get(x.studentId);return student&&canManageSubject(actor,student,x.subjectId)}):[]}};
 }
 if(section==="staff-attendance"){
  const isManager=["principal","assistant_principal","staff_manager"].includes(actor.role);
  const recordsQuery=isManager
   ?store.collection("staffAttendance").where("date","==",date).limit(400).get()
   :store.collection("staffAttendance").where("uid","==",actor.uid).limit(90).get();
  const usersQuery=isManager
   ?store.collection("users").where("role","in",["teacher","class_teacher"]).limit(1000).get()
   :Promise.resolve(null);
  const [records,users,schoolSettings]=await Promise.all([recordsQuery,usersQuery,store.collection("settings").doc("school").get()]);
  const settings=schoolSettings.exists?schoolSettings.data():{};
  const geofenceEnabled=settings.staffGeofenceLatitude!==null&&settings.staffGeofenceLatitude!==undefined&&settings.staffGeofenceLongitude!==null&&settings.staffGeofenceLongitude!==undefined&&Number.isFinite(Number(settings.staffGeofenceLatitude))&&Number.isFinite(Number(settings.staffGeofenceLongitude))&&Number.isFinite(Number(settings.staffGeofenceRadiusMeters))&&Number(settings.staffGeofenceRadiusMeters)>=50;
  return {data:{staffAttendance:asDocs(records).sort((a,b)=>String(b.clockInAt||"").localeCompare(String(a.clockInAt||""))),
   staffUsers:users?asDocs(users).filter(u=>u.active&&!u.deleting).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"bn")):[],
   staffGeofence:{enabled:geofenceEnabled,radiusMeters:geofenceEnabled?Number(settings.staffGeofenceRadiusMeters):null}}};
 }
 if(section==="staff-leave"){
  const year=Number(String(date).slice(0,4));
  if(!Number.isInteger(year)||year<2020||year>2100)throw Object.assign(Error("সঠিক বছর নির্বাচন করুন"),{status:400});
  const isManager=["principal","assistant_principal"].includes(actor.role);
  const requestsQuery=isManager
   ?store.collection("staffLeaveRequests").where("year","==",year).limit(700).get()
   :store.collection("staffLeaveRequests").where("uid","==",actor.uid).limit(250).get();
  const balancesQuery=isManager
   ?store.collection("staffLeaveBalances").where("year","==",year).limit(1000).get()
   :store.collection("staffLeaveBalances").doc(year+"_"+actor.uid).get();
  const usersQuery=isManager
   ?store.collection("users").where("role","in",["teacher","class_teacher"]).limit(1000).get()
   :Promise.resolve(null);
  const [requests,balances,users]=await Promise.all([requestsQuery,balancesQuery,usersQuery]);
  const balanceItems=isManager?asDocs(balances):balances.exists?[{id:balances.id,...balances.data()}]:[];
  return {data:{staffLeaveRequests:asDocs(requests).filter(item=>item.year===year).sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||""))),
   staffLeaveBalances:balanceItems,
   staffUsers:users?asDocs(users).filter(u=>u.active&&!u.deleting).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"bn")):[]}};
 }
 if(section==="finance"){
  const [s,l]=await Promise.all([students(),store.collection("ledger").orderBy("createdAt","desc").limit(600).get()]);
  return {data:{students:asDocs(s).filter(x=>canManageHomeroom(actor,x.grade)),ledger:asDocs(l).filter(x=>canManageHomeroom(actor,x.grade))}};
 }
 if(section==="notices"){
  const snap=await store.collection("notices").orderBy("createdAt","desc").limit(100).get();
  return {data:{notices:asDocs(snap)}};
 }
 if(section==="routines"){
  const snap=await store.collection("routines").orderBy("updatedAt","desc").limit(100).get();
  return {data:{routines:asDocs(snap)}};
 }
 if(section==="accounts")return {data:{}};
 if(section==="settings"){
  const snap=await store.collection("settings").doc("school").get();
  return {data:{settings:snap.exists?snap.data():{}}};
 }
 return {data:{}};
}
