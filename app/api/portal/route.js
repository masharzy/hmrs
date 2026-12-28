import { adminAuth, db } from "../../../lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import {randomInt} from "node:crypto";
import { normalizeAdmissionData, validateAdmission, firstInvalidStep } from "../../../lib/admission-validation";
import { admissionSchema } from "../../../lib/admission-schema";
import {storedAdmissionSession} from "../../../lib/admission-session.js";
import { normalizeStudentEdit } from "../../../lib/student-admin";
import { sendAbsenceNotification } from "../../../lib/absence-notifications.js";
import { sendPrincipalWhatsApp } from "../../../lib/whatsapp-messaging.js";
import { getSubjects, getStudentSubjects, fourthSubjectSelection, selectedFourthSubject } from "../../../lib/academic";
import { today as dashboardToday, getDashboardData, getDashboardSummary } from "../../../lib/dashboard-data";
import { normalizeRoutine } from "../../../lib/routines.js";
import { gradeValues } from "../../../lib/ttl-cache.js";
import { summaryId, summaryEntry, gpaFromSummary, applyScoreChanges, summaryStudent } from "../../../lib/mark-summary.js";
import { K, sectionKeys, marksKeys, actionKeys, sameVersions, parseKnownVersions } from "../../../lib/data-version-keys.js";
import { ticketPayload, signTicket, verifyTicket, ticketWrites, sameGate } from "../../../lib/marks-ticket.js";
import { readVersions, readFeed, bumpVersions } from "../../../lib/data-versions.js";
import { uidFrom, actorFrom, canAccessClass, classKey, cleanText, fail, handleError, json, needRole, studentKey, validGrade, verifyOrigin } from "../../../lib/server-auth";
import { sameStudentRoll } from "../../../lib/school-identity.js";
import {incompleteStudentFields} from "../../../lib/selection-import.js";
import {getPublishedStudentResults} from "../../../lib/published-student-results.js";
import {publicationKey,resultIsPublished,publishedStudentIds,PUBLISHED_LOCK_MESSAGE} from "../../../lib/result-publication.js";
import {examAppliesToStudent,examAppliesToGrade,examStudents} from "../../../lib/exam-scope.js";
import {findApplicantRosterMatch,admissionSubjects} from "../../../lib/admission-match.js";
import {auditExamScores} from "../../../lib/result-audit.js";
import {buildResultSummary} from "../../../lib/result-summary.js";
import {buildCohortRankings} from "../../../lib/result-metrics.js";
import {failedSubjectCount} from "../../../lib/result-display.js";
import { evaluateTranscript, validateMarkForStudent, validatePartialMarkForStudent } from "../../../lib/academic";
import { toAsciiDigits, parseBanglaNumber } from "../../../lib/bangla-numbers";
import { normalizePhone, normalizePin, makePinCredential, verifyPin } from "../../../lib/phone-pin";
import { registerPhoneCredential } from "../../../lib/phone-accounts";
import {studentPhoneOwners,addStudentPhoneOwner,removeStudentPhoneOwner} from "../../../lib/student-phone-sharing.js";
import { cleanAssignedClasses, cleanTeachingSubjects } from "../../../lib/teacher-subjects";
import { leaveDayCount, normalizeStaffLocation, checkStaffGeofence } from "../../../lib/staff-workflow.js";
import { teacherAssignments, canManageSubject, canManageHomeroom, canViewGrade, studentVisibleForTeaching } from "../../../lib/staff-permissions.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const iso = () => new Date().toISOString();
const dhakaDate = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const allowedStaff = ["teacher", "class_teacher", "principal", "assistant_principal", "staff_manager"];
const asDocs = snap => snap.docs.map(d => { const { section, editTokenHash, studentPinCredential, ...data } = d.data(); return { id: d.id, ...data, ...(studentPinCredential ? { pinConfigured: !!studentPinCredential.hash } : {}) }; });
const visible = (actor, item) => canAccessClass(actor, item.grade);
// After marks are saved, re-evaluate only the changed students and update the class
// summary document. Returns GPA and rank for the students the actor may see.
// Reads: 1 summary document per class. Students missing from the summary (it was not
// built yet) fall back to one query for their own marks.
async function refreshMarkSummaries(store,actor,examId,students,changes=[]){
  const byGrade=new Map();
  for(const student of students){
    if(!student||student.deleting)continue;
    const grade=Number(student.grade);
    if(!byGrade.has(grade))byGrade.set(grade,[]);
    byGrade.get(grade).push(student);
  }
  const gpaByStudent={};
  for(const [grade,group] of byGrade){
    const ref=store.collection("markSummaries").doc(summaryId(examId,grade));
    const snap=await ref.get();
    const summary=snap.exists?snap.data():{};
    const known=summary.built&&summary.students&&typeof summary.students==="object"?summary.students:{};
    const fromMarks=new Map();
    const missing=group.filter(s=>!known[s.id]?.scores);
    for(let i=0;i<missing.length;i+=30){
      const ids=missing.slice(i,i+30).map(s=>s.id);
      const marks=await store.collection("marks").where("examId","==",examId).where("studentId","in",ids).get();
      for(const doc of marks.docs){
        const m=doc.data();
        if(!fromMarks.has(m.studentId))fromMarks.set(m.studentId,{});
        fromMarks.get(m.studentId)[m.subjectId]=m.scores||{};
      }
    }
    const patch={},next={...known};
    for(const student of group){
      const own=changes.filter(c=>c.studentId===student.id);
      const scores=known[student.id]?.scores?applyScoreChanges(known[student.id].scores,own):(fromMarks.get(student.id)||{});
      let report=null;
      try{report=evaluateTranscript(student,scores)}catch{}
      const entry=summaryEntry(student,report,scores);
      next[student.id]=entry;
      if(!entry){patch[student.id]=null;continue}
      // Write only the changed subjects' scores. merge:true then leaves other
      // subjects (possibly saved by another teacher meanwhile) untouched.
      const changedScores=known[student.id]?.scores?Object.fromEntries(own.map(c=>[c.subjectId,scores[c.subjectId]])):scores;
      patch[student.id]={...entry,scores:changedScores};
    }
    await ref.set({examId,grade,students:patch,updatedAt:iso()},{merge:true});
    const result=gpaFromSummary(actor,summary.built?next:Object.fromEntries(group.map(s=>[s.id,next[s.id]])));
    for(const [id,value] of Object.entries(result)){
      // Ranks need the whole class; only trust them once the grid has built the summary.
      gpaByStudent[id]=summary.built?value:{...value,rank:null,rankOf:null,meritRank:null,meritOf:null};
    }
  }
  return gpaByStudent;
}

const audit = (actor, action, target) => db().collection("audit").add({ actorUid: actor.uid, action, target: String(target || ""), at: iso() });

async function studentForMarks(actor,id){
  needRole(actor,allowedStaff);
  const snap=await db().collection("students").doc(id).get();
  if(!snap.exists||snap.data()?.deleting)throw Object.assign(Error("শিক্ষার্থী পাওয়া যায়নি"),{status:404});
  const {section,...value}=snap.data();
  const student={id:snap.id,...value};
  if(!["principal","staff_manager"].includes(actor.role)&&!studentVisibleForTeaching(actor,student))
    throw Object.assign(Error("এই শ্রেণিতে পাঠদান করার অনুমতি নেই"),{status:403});
  return student;
}

async function studentFor(actor, id) {
  const snap = await db().collection("students").doc(id).get();
  if (!snap.exists) throw Error("শিক্ষার্থী পাওয়া যায়নি");
  const { section, ...data } = snap.data();
  const student = { id: snap.id, ...data };
  if (student.deleting && actor.role !== "principal") throw Object.assign(Error("শিক্ষার্থী মুছে ফেলা হচ্ছে"), { status: 409 });
  if (["student","guardian"].includes(actor.role) ? actor.studentId !== id : !visible(actor, student))
    throw Object.assign(Error("এই শিক্ষার্থী দেখার অনুমতি নেই"), { status: 403 });
  return student;
}

// Firestore retries quota and network errors for a long time. Answer within 8 s so the
// dashboard can keep showing its cached data and say what happened.
const GET_DEADLINE_MS=8000;
export async function GET(req) {
  let timer;
  const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(
    fail("ডাটাবেস এই মুহূর্তে সাড়া দিচ্ছে না। কিছুক্ষণ পরে আবার চেষ্টা করুন।",503)),GET_DEADLINE_MS)});
  try{return await Promise.race([handleGet(req),deadline])}
  finally{clearTimeout(timer)}
}
async function handleGet(req) {
  try {
    const actor = await actorFrom(req);
    const u = new URL(req.url);
    const resource = u.searchParams.get("resource") || "profile";
    const store = db();
    // Fast identity-only endpoint. Never load marks, attendance or exams during sign-in.
    if(resource==="identity")return json({actor});
    if(["student","guardian"].includes(actor.role)&&resource.startsWith("student.")){
      const student=await studentFor(actor,actor.studentId);
      const base={actor,student,dues:student.due||0};
      if(resource==="student.profile")return json(base);
      if(resource==="student.records"){
        const snap=await store.collection("attendance").where("studentId","==",student.id).limit(250).get();
        return json({...base,attendance:asDocs(snap)});
      }
      if(resource==="student.results"){
        return json({...base,results:await getPublishedStudentResults(student,store)});
      }
    }
    if (resource === "profile") {
      if (!["student","guardian"].includes(actor.role)) return json({ actor });
      const student = await studentFor(actor, actor.studentId);
      const attendance = await store.collection("attendance").where("studentId", "==", student.id).limit(250).get();
      const dues = student.due || 0;
      const results=await getPublishedStudentResults(student,store);
      return json({ actor, student, dues, attendance: asDocs(attendance), results });
    }
    if (resource === "dashboard.data") {
      const options={
        section:u.searchParams.get("section")||"overview",
        date:u.searchParams.get("date")||undefined,
        examId:u.searchParams.get("examId")||"",
        includeMarks:u.searchParams.get("marks")==="1"
      };
      // Read the version tokens first: data read afterwards is never older than them.
      const keys=sectionKeys(options.section,{...options,date:options.date||dashboardToday(),today:dashboardToday()});
      const versions=keys?await readVersions(store,actor,keys):null;
      const syncFrom=new Date(Date.now()-60000).toISOString();
      const known=parseKnownVersions(u.searchParams.get("v"));
      // Attendance changes all day: when only that date's attendance changed, send just
      // the records updated since the browser's last sync.
      const attendanceKey="att~"+(options.date||"");
      const since=isoSince(u.searchParams.get("since"));
      if(versions&&known&&since&&options.section==="attendance"&&
         Object.keys(versions).every(k=>k===attendanceKey||known[k]===versions[k])&&known[attendanceKey]!==undefined){
        const changed=await store.collection("attendance").where("date","==",options.date).where("updatedAt",">",since).get()
          .catch(e=>{console.error("Attendance delta (index?):",e?.message);return null});
        if(changed)return json({actor,delta:{attendance:asDocs(changed).filter(a=>canViewGrade(actor,a.grade))},versions,since:syncFrom});
      }
      if(versions&&sameVersions(known,versions)){
        // Sections that include a whole exam's marks also ask whether any mark changed
        // (autosave does not change version tokens; it only writes marks).
        const withExamMarks=options.examId&&!options.examId.includes("/")&&
          (options.section==="exams"||(options.section==="marks"&&options.includeMarks));
        const changed=withExamMarks?(since?await marksChangedSince(store,options.examId,since):null):false;
        if(changed===false)return json({actor,notModified:true,versions,since:syncFrom});
      }
      const result = await getDashboardData(actor,options);
      return json({actor,...result,...(versions?{versions,since:syncFrom}:{})});
    }
    if(resource==="admissions") needRole(actor,["class_teacher","principal","assistant_principal","staff_manager"]);
    else needRole(actor, allowedStaff);
    if (resource === "overview.summary") {
      needRole(actor, allowedStaff);
      return json({summary:await getDashboardSummary(actor,store)});
    }
    if (resource === "students") {
      const snap = await store.collection("students").limit(900).get();
      return json({ items: asDocs(snap).filter(s => studentVisibleForTeaching(actor,s)) });
    }
    if (resource === "admissions") {
      needRole(actor, ["class_teacher", "principal", "assistant_principal", "staff_manager"]);
      const snap = await store.collection("admissions").orderBy("createdAt", "desc").limit(250).get();
      return json({ items: asDocs(snap).filter(a => canManageHomeroom(actor,a.grade)) });
    }
    if (resource === "notices") {
      const snap = await store.collection("notices").orderBy("createdAt", "desc").limit(100).get();
      return json({ items: asDocs(snap) });
    }
    if(resource==="result.publication"){
      needRole(actor,["principal","staff_manager"]);
      const examId=cleanText(u.searchParams.get("examId"),150);
      const studentId=cleanText(u.searchParams.get("studentId"),150);
      if(!examId||!studentId||examId.includes("/")||studentId.includes("/"))return fail("Select exam and student",400);
      const [ex,publication]=await Promise.all([
       store.collection("exams").doc(examId).get(),
       store.collection("resultPublications").doc(publicationKey(examId,studentId)).get()
      ]);
      if(!ex.exists||ex.data()?.deleted)return fail("Exam not found",404);
      return json({published:resultIsPublished(ex.data(),publication.exists?publication.data():null)});
    }
    if(resource==="result.summary"){
      needRole(actor,["principal","staff_manager"]);
      const examId=cleanText(u.searchParams.get("examId"),150);
      if(!examId||examId.includes("/"))return fail("পরীক্ষা নির্বাচন করুন");
      const gradeParam=cleanText(u.searchParams.get("grade")||"all",10);
      if(gradeParam!=="all"&&!validGrade(gradeParam))return fail("সঠিক শ্রেণি নির্বাচন করুন");
      const group=cleanText(u.searchParams.get("group")||"",20);
      if(group&&!["science","business","humanities"].includes(group))return fail("সঠিক বিভাগ নির্বাচন করুন");
      const subjectId=cleanText(u.searchParams.get("subjectId")||"",60);
      const [ex,studentsSnap,marksSnap]=await Promise.all([
       store.collection("exams").doc(examId).get(),
       store.collection("students").limit(950).get(),
       store.collection("marks").where("examId","==",examId).limit(5000).get()
      ]);
      if(!ex.exists||ex.data()?.deleted)return fail("Exam not found",404);
      const summary=buildResultSummary({students:examStudents(ex.data(),asDocs(studentsSnap),asDocs(marksSnap)),marks:asDocs(marksSnap),
       grade:gradeParam==="all"?"all":parseBanglaNumber(gradeParam),group,subjectId});
      return json({summary});
    }
    if(resource==="result.audit"){
      needRole(actor,["principal","staff_manager"]);
      const examId=cleanText(u.searchParams.get("examId"),150);
      if(!examId||examId.includes("/"))return fail("পরীক্ষা নির্বাচন করুন");
      // Checking one student before an individual publish reads only that student.
      const studentId=cleanText(u.searchParams.get("studentId")||"",120);
      if(studentId.includes("/"))return fail("শিক্ষার্থী সঠিক নয়");
      const [ex,studentsSnap,marksSnap]=await Promise.all([
       store.collection("exams").doc(examId).get(),
       studentId?store.collection("students").doc(studentId).get():store.collection("students").limit(950).get(),
       (studentId?store.collection("marks").where("examId","==",examId).where("studentId","==",studentId)
        :store.collection("marks").where("examId","==",examId)).limit(5000).get()
      ]);
      if(!ex.exists||ex.data()?.deleted)return fail("Exam not found",404);
      const roster=studentId?(studentsSnap.exists?[{id:studentsSnap.id,...studentsSnap.data()}]:[]):asDocs(studentsSnap);
      return json({examId,audit:auditExamScores(examStudents(ex.data(),roster,asDocs(marksSnap)),asDocs(marksSnap))});
    }
    if(resource==="guardian.requests"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const snap=await store.collection("guardianRequests").where("status","==","pending").limit(250).get();
      return json({items:snap.docs.map(d=>{const {pinCredential,guardianPhone,...safe}=d.data();return {id:d.id,...safe,guardianPhoneMasked:guardianPhone?guardianPhone.slice(0,3)+"****"+guardianPhone.slice(-4):""}})});
    }
    if (resource === "staff.accounts") {
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const pageRaw=Number(toAsciiDigits(u.searchParams.get("page")||"1"));
      const page=Number.isSafeInteger(pageRaw)?Math.min(100,Math.max(1,pageRaw)):1;
      const q=cleanText(u.searchParams.get("q"),80).toLowerCase();
      // Only teacher roles are read; student accounts never leave the server.
      const snap=await store.collection("users").where("role","in",["teacher","class_teacher","assistant_principal","staff_manager"]).limit(1000).get();
      const users=asDocs(snap).filter(item=>!item.deleting && (!q ||
        (String(item.name||"")+" "+String(item.phone||"")+" "+item.role).toLowerCase().includes(q)))
       .sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"bn")||a.id.localeCompare(b.id));
      const size=20;
      return json({items:users.slice((page-1)*size,page*size),total:users.length,page,size});
    }
    if (resource === "public.staff") {
      needRole(actor,["principal"]);
      const snap=await store.collection("publicStaff").orderBy("createdAt","desc").limit(250).get();
      return json({items:snap.docs.map(d=>({id:d.id,...d.data()}))});
    }
    if (resource === "users") {
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const snap=await store.collection("users").where("role","in",["teacher","class_teacher"]).limit(1000).get();
      return json({items:asDocs(snap)});
    }
    if (resource === "attendance.report") {
      needRole(actor,["principal","class_teacher"]);
      const month=cleanText(u.searchParams.get("month"),7);
      if(!/^\\d{4}-\\d{2}$/.test(month))return fail("সঠিক মাস নির্বাচন করুন");
      const [year,mm]=month.split("-").map(Number);
      if(mm<1||mm>12)return fail("সঠিক মাস নির্বাচন করুন");
      const start=month+"-01";
      const end=new Date(Date.UTC(year,mm,0)).toISOString().slice(0,10);
      const snap=await store.collection("attendance").where("date",">=",start).where("date","<=",end).limit(12000).get();
      return json({items:asDocs(snap).filter(record=>canViewGrade(actor,record.grade))});
    }
    if (resource === "attendance") {
      const date = toAsciiDigits(u.searchParams.get("date"));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return fail("সঠিক তারিখ দিন");
      const snap = await store.collection("attendance").where("date", "==", date).limit(900).get();
      return json({ items: asDocs(snap).filter(a => visible(actor, a)) });
    }
    if (resource === "exams") {
      const snap = await store.collection("exams").orderBy("createdAt", "desc").limit(60).get();
      return json({ items: asDocs(snap).filter(e=>!e.deleted) });
    }
    if (resource === "marks") {
      const examId = u.searchParams.get("examId");
      if (!examId || examId.length > 150 || examId.includes("/")) return fail("পরীক্ষা নির্বাচন করুন");
      const gradeValue=u.searchParams.get("grade");
      if(gradeValue && !validGrade(gradeValue))return fail("সঠিক শ্রেণি নির্বাচন করুন");
      const scoped=!!gradeValue;
      const grade=scoped?parseBanglaNumber(gradeValue):null;
      // Changes are fetched as "marks updated since"; overlap a minute so a write that
      // was in flight at the previous sync is not missed.
      const syncFrom=new Date(Date.now()-60000).toISOString();
      const since=isoSince(u.searchParams.get("since"));
      const [feed,examDoc]=await Promise.all([readFeed(store),store.collection("exams").doc(examId).get()]);
      const versions=await readVersions(store,actor,marksKeys(examId,grade),feed);
      const exam=examDoc.exists?examDoc.data():null;
      const unchanged=sameVersions(parseKnownVersions(u.searchParams.get("v")),versions);
      const canSee=m=>canViewGrade(actor,m.grade)&&
       (actor.subjectAssignments&&typeof actor.subjectAssignments==="object"&&!Array.isArray(actor.subjectAssignments)
        ?Array.isArray(actor.subjectAssignments[String(m.grade)])&&actor.subjectAssignments[String(m.grade)].includes(m.subjectId)
        :!Array.isArray(actor.teachingSubjects)||actor.teachingSubjects.includes(m.subjectId));
      const issueTicket=(roster,publications)=>signTicket(ticketPayload({actor,examId,grade,exam,roster,publications,
        gate:feed}),ticketSecret());

      if(!scoped&&unchanged&&since){
        // Whole exam (Individual view): one small query tells whether anything changed.
        const changed=await marksChangedSince(store,examId,since);
        if(changed===false)return json({notModified:true,versions,since:syncFrom});
      }
      if(scoped&&unchanged&&since){
        // Class sheet: read only the marks changed since the last sync, update the class
        // summary from them, and renew the edit ticket. Falls back to a full load below.
        const summaryRef=store.collection("markSummaries").doc(summaryId(examId,grade));
        const [changedSnap,summarySnap]=await Promise.all([
         store.collection("marks").where("examId","==",examId).where("grade","==",grade).where("updatedAt",">",since).get()
          .catch(e=>{console.error("Marks delta (index?):",e?.message);return null}),
         summaryRef.get()
        ]);
        const summary=summarySnap.exists?summarySnap.data():{};
        const trusted=changedSnap&&summary.built&&summary.builtFor?.students===versions[K.students]&&
         summary.builtFor?.publications===versions[K.publications(examId)]&&summary.builtFor?.exams===versions[K.exams];
        if(trusted){
          const stored=summary.students&&typeof summary.students==="object"?summary.students:{};
          const changed=asDocs(changedSnap);
          const next={...stored},patch={};
          for(const studentId of new Set(changed.map(m=>m.studentId))){
            const entry=stored[studentId];
            if(!entry)continue;
            const scores={...(entry.scores||{})};
            for(const m of changed.filter(x=>x.studentId===studentId))scores[m.subjectId]=m.scores||{};
            const student=summaryStudent(studentId,entry);
            let report=null;
            try{report=evaluateTranscript(student,scores)}catch{}
            const updated=summaryEntry(student,report,scores);
            if(updated){next[studentId]={...updated,name:entry.name||""};patch[studentId]=next[studentId]}
          }
          if(Object.keys(patch).length)
            await summaryRef.set({students:patch,updatedAt:iso()},{merge:true}).catch(e=>console.error("Mark summary:",e?.message));
          const publications=Object.values(summary.publications||{});
          const roster=Object.entries(next).filter(([,e])=>e).map(([id,e])=>summaryStudent(id,e));
          const publishedIds=exam?[...publishedStudentIds(exam,publications,Object.keys(next))]:[];
          return json({notModified:!changed.length,delta:changed.filter(canSee),gpaByStudent:gpaFromSummary(actor,next),
            publishedIds,versions,since:syncFrom,ticket:issueTicket(roster,publications)});
        }
      }

      // Full load.
      let query=store.collection("marks").where("examId","==",examId);
      if(scoped)query=query.where("grade","in",gradeValues(grade));
      const [snap,pubSnap]=await Promise.all([
       query.limit(5000).get(),
       store.collection("resultPublications").where("examId","==",examId).limit(2000).get()
      ]);
      const publicationRecords=asDocs(pubSnap);
      const allMarks=asDocs(snap).filter(m=>!scoped||Number(m.grade)===grade);
      const permitted=allMarks.filter(canSee);
      // GPA is computed using all actual subject marks, even when a teacher only
      // has permission to edit some subjects; no other subject scores are exposed.
      let gpaByStudent={},ticket;
      if(scoped){
       const roster=examStudents(exam,asDocs(await store.collection("students").limit(950).get()),allMarks).filter(x=>Number(x.grade)===grade);
       const subjectMap=new Map();
       for(const mark of allMarks){
        if(!subjectMap.has(mark.studentId))subjectMap.set(mark.studentId,{});
        subjectMap.get(mark.studentId)[mark.subjectId]=mark.scores||{};
       }
       // Use the full cohort, including students hidden from this teacher.
       // Expose ranks and aggregates only, never other students' marks.
       const reports=[];
       for(const student of roster){
        try{reports.push({student,report:evaluateTranscript(student,subjectMap.get(student.id)||{})})}
        catch{}
       }
       const rankings=buildCohortRankings(reports);
       // Store the class summary used by later syncs: scores, the student fields that
       // decide subjects, and publication records. builtFor records which versions it
       // reflects; a sync trusts it only while those are unchanged.
       const classIds=new Set(roster.map(s=>s.id));
       const classPublications=publicationRecords.filter(p=>classIds.has(p.studentId));
       await store.collection("markSummaries").doc(summaryId(examId,grade)).set({
        examId,grade,built:true,updatedAt:iso(),
        builtFor:{students:versions[K.students],publications:versions[K.publications(examId)],exams:versions[K.exams]},
        publications:Object.fromEntries(classPublications.map(p=>[p.studentId,p])),
        students:Object.fromEntries(reports.map(({student,report})=>{
         const entry=summaryEntry(student,report,subjectMap.get(student.id)||{});
         return [student.id,entry?{...entry,name:student.name||""}:entry];
        }))
       }).catch(e=>console.error("Mark summary:",e?.message));
       for(const {student,report} of reports){
        if(!studentVisibleForTeaching(actor,student))continue;
        gpaByStudent[student.id]={
         gpa:report.gpa,withoutFourthGpa:report.withoutFourthGpa,
         complete:report.complete,failedSubjectCount:failedSubjectCount(report),
         ...rankings[student.id]
        };
       }
       ticket=issueTicket(roster,classPublications);
      }
      // Students whose result is published are locked in the marks register.
      const studentIds=[...new Set([...allMarks.map(m=>m.studentId),...Object.keys(gpaByStudent)])];
      const publishedIds=exam?[...publishedStudentIds(exam,publicationRecords,studentIds)]:[];
      return json({items:permitted,gpaByStudent,publishedIds,versions,since:syncFrom,...(ticket?{ticket}:{})});
    }
    if (resource === "ledger") {
      needRole(actor,["principal", "assistant_principal", "class_teacher","staff_manager"]);
      const snap = await store.collection("ledger").orderBy("createdAt", "desc").limit(600).get();
      return json({ items: asDocs(snap).filter(l => actor.role === "principal" || visible(actor, l)) });
    }
    if (resource === "settings") {
      const snap = await store.collection("settings").doc("school").get();
      return json({ settings: snap.exists ? snap.data() : {} });
    }
    return fail("অজানা রিসোর্স");
  } catch (e) { return handleError(e); }
}

// Shared student removal path for student records and principal account management.
async function removeStudentRecords(actor,id,store,action){
 const student=await studentFor(actor,id);
      const studentRef=store.collection("students").doc(id);
      // Revoking access before deleting school records prevents further account sign-in.
      await store.runTransaction(async tx=>{
        const userRef=student.uid?store.collection("users").doc(student.uid):null;
        const [current,account]=await Promise.all([tx.get(studentRef),userRef?tx.get(userRef):null]);
        if(!current.exists)throw Object.assign(Error("শিক্ষার্থী পাওয়া যায়নি"),{status:404});
        tx.update(studentRef,{deleting:true});
        if(account?.exists)tx.update(userRef,{active:false});
      });
      if(student.uid) {
        try {await adminAuth().deleteUser(student.uid);}
        catch(e){if(e.code!=="auth/user-not-found")throw e;}
      }
      const [marks,attendance,recognitions]=await Promise.all([
        store.collection("marks").where("studentId","==",id).get(),
        store.collection("attendance").where("studentId","==",id).get(),
        student.uid?store.collection("deviceRecognitions").where("uid","==",student.uid).get():Promise.resolve({docs:[]})
      ]);
      // Delete linked records first; keep the disabled student record until cleanup finishes,
      // so an interrupted deletion can be retried by the principal.
      const refs=[...marks.docs,...attendance.docs,...recognitions.docs].map(d=>d.ref);
      if(student.uid){
        refs.push(store.collection("users").doc(student.uid),
          store.collection("loginCredentials").doc(student.uid),
          store.collection("loginSecurity").doc(student.uid));
      }
      const phone=normalizePhone(student.phone||"");
      // A family phone may belong to several student accounts; never delete siblings' index.
      // Update its ownership atomically after school records are removed.
      const rollRef=store.collection("studentRolls").doc(studentKey(student.grade,student.roll,student.group));
      const oldRollRef=store.collection("studentRolls").doc(studentKey(student.grade,student.roll));
      const [ownedRoll,ownedLegacy]=await Promise.all([rollRef.get(),oldRollRef.get()]);
      if(ownedRoll.exists&&ownedRoll.data()?.studentId===id)refs.push(rollRef);
      if(oldRollRef.id!==rollRef.id&&ownedLegacy.exists&&ownedLegacy.data()?.studentId===id)refs.push(oldRollRef);
      const unique=[...new Map(refs.map(ref=>[ref.path,ref])).values()];
      for(let i=0;i<unique.length;i+=400){
        const batch=store.batch();
        for(const ref of unique.slice(i,i+400))batch.delete(ref);
        await batch.commit();
      }
      if(phone&&student.uid){
        const phoneRef=store.collection("loginPhones").doc(phone);
        await store.runTransaction(async tx=>{
          const mapping=await tx.get(phoneRef);
          if(!mapping.exists||!studentPhoneOwners(mapping.data()).includes(student.uid))return;
          const remaining=removeStudentPhoneOwner(mapping.data(),student.uid);
          if(remaining)tx.set(phoneRef,remaining);else tx.delete(phoneRef);
        });
      }
      if(student.applicationId){
        const linked=store.collection("admissions").doc(student.applicationId);
        if((await linked.get()).exists)await linked.update({status:"student_deleted",studentId:FieldValue.delete(),deletedAt:iso(),deletedBy:actor.uid});
      }
      await studentRef.delete();
      await audit(actor,action,id);return json({ok:true});

}

// true/false: whether any mark of this exam changed since the given time (1 read).
// null when the needed index is missing; callers then load in full.
async function marksChangedSince(store,examId,since){
  try{
    const snap=await store.collection("marks").where("examId","==",examId).where("updatedAt",">",since).limit(1).get();
    return !snap.empty;
  }catch(e){console.error("Marks delta (index?):",e?.message);return null}
}
const ticketSecret=()=>process.env.MARKS_TICKET_SECRET||process.env.DEVICE_COOKIE_SECRET||process.env.FIREBASE_PRIVATE_KEY||"";
const isoSince=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value)?value:"";
const staleTicket=message=>Response.json({error:message,code:"ticket-stale"},{status:409,headers:{"Cache-Control":"no-store"}});

// Marks autosave. One write per changed cell and one small read (the edit gate):
// permissions, subjects and publication locks come from the signed edit ticket the
// server issued with the class sheet (lib/marks-ticket.js). No audit document, summary
// or version token is written here; the marks documents carry updatedBy/updatedAt and
// sheets pick changes up by querying marks updated since their last sync.
async function saveMarksWithTicket(req,body){
  try{
    verifyOrigin(req);
    if(Number(req.headers.get("content-length")||0)>150000)return fail("অনুরোধটি অনেক বড়",413);
    const uid=await uidFrom(req);
    const payload=verifyTicket(body.ticket,ticketSecret(),{uid});
    const store=db();
    const feed=await readFeed(store);
    if(!sameGate(payload,feed))return staleTicket("Sheet permissions changed; refreshing");
    const writes=ticketWrites(payload,body.entries);
    const now=iso(),batch=store.batch();
    for(const write of writes)batch.set(store.collection("marks").doc(write.id),{...write.data,updatedBy:uid,updatedAt:now},{merge:true});
    await batch.commit();
    return json({ok:true,count:writes.length,savedAt:now});
  }catch(e){
    if(e?.code==="ticket-stale")return staleTicket(e.message);
    return handleError(e);
  }
}

// Every successful action changes the feed tokens of the data it touched (one write).
// Browsers listening to the feed then fetch just that data again.
export async function POST(req) {
  let peek=null;
  try{peek=await req.clone().json()}catch{}
  if(peek?.action==="marks.save")return saveMarksWithTicket(req,peek);
  const ctx={};
  const response=await handlePost(req,ctx);
  if(!response.ok||!ctx.action||!ctx.store)return response;
  try{await bumpVersions(ctx.store,actionKeys(ctx.action,ctx.body,ctx))}
  catch(e){console.error("Data versions:",e?.message)}
  return response;
}

async function handlePost(req,ctx) {
  let createdUid = null;
  try {
    verifyOrigin(req);
    const actor = await actorFrom(req);
    if (Number(req.headers.get("content-length") || 0) > 20000) return fail("অনুরোধটি অনেক বড়", 413);
    const body = await req.json();
    const action = cleanText(body.action, 60);
    const store = db();
    Object.assign(ctx,{action,body,store});
    if(action==="whatsapp.principal.send"){
      needRole(actor,["principal","staff_manager"]);
      const studentId=cleanText(body.studentId,100);
      const message=String(body.message||"").replace(/\u0000/g,"").trim();
      const requestId=cleanText(body.requestId,80);
      if(!studentId||studentId.includes("/")||!message||message.length>900)
        return fail("শিক্ষার্থী নির্বাচন করুন এবং ৯০০ অক্ষরের মধ্যে বার্তা লিখুন");
      if(!/^[A-Za-z0-9_-]{12,80}$/.test(requestId))
        return fail("বার্তার অনুরোধ আইডি সঠিক নয়");
      const student=await studentFor(actor,studentId);
      const phoneValues=[student.fatherPhone,student.motherPhone];
      let phone="";
      for(const value of phoneValues){
        const digits=String(value||"").replace(/\D/g,"");
        if(/^01[3-9]\d{8}$/.test(digits)){phone="88"+digits;break;}
        if(/^8801[3-9]\d{8}$/.test(digits)){phone=digits;break;}
        if(/^1[3-9]\d{8}$/.test(digits)){phone="880"+digits;break;}
      }
      if(!phone)return fail("অভিভাবকের বৈধ বাংলাদেশি মোবাইল নম্বর পাওয়া যায়নি",409);
      const logRef=store.collection("whatsappMessageLogs").doc(requestId);
      const claim=await store.runTransaction(async tx=>{
        const old=await tx.get(logRef);
        if(old.exists)return false;
        tx.create(logRef,{
          studentId,studentName:String(student.name||""),grade:String(student.grade||""),
          roll:String(student.roll||""),phoneLast4:phone.slice(-4),message,
          status:"sending",sentBy:actor.uid,createdAt:iso()
        });
        return true;
      });
      if(!claim)return fail("এই বার্তার অনুরোধটি আগেই প্রক্রিয়া করা হয়েছে। নতুন করে পাঠাতে আবার বাটনে চাপুন।",409);
      try{
        const sent=await sendPrincipalWhatsApp({phone,student,message});
        await logRef.set({status:"submitted",providerMessageId:sent.messageId||null,submittedAt:iso()},{merge:true});
        await audit(actor,action,requestId);
        return json({ok:true,status:"submitted",message:"Meta WhatsApp API বার্তাটি গ্রহণ করেছে। ডেলিভারি নিশ্চিত হতে কিছু সময় লাগতে পারে।"});
      }catch(error){
        await logRef.set({status:"failed",error:String(error?.message||"WhatsApp API request failed").slice(0,400),failedAt:iso()},{merge:true});
        throw Object.assign(Error(error?.message||"WhatsApp বার্তা পাঠানো যায়নি"),{status:error?.status||502});
      }
    }
    if(action==="account.pin.reset"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const uid=cleanText(body.uid,128),pin=normalizePin(body.pin);
      if(!uid||uid.includes("/")||!pin)return fail("অ্যাকাউন্ট ও নতুন ৫ সংখ্যার PIN দিন");
      const userRef=store.collection("users").doc(uid),credentialRef=store.collection("loginCredentials").doc(uid);
      const [user,credential]=await Promise.all([userRef.get(),credentialRef.get()]);
      if(!user.exists||user.data()?.active!==true)return fail("সক্রিয় অ্যাকাউন্ট পাওয়া যায়নি",404);
      if(!credential.exists)return fail("এই অ্যাকাউন্টে PIN সেট করা নেই",409);
      const phone=normalizePhone(user.data()?.phone||"");
      if(!phone)return fail("অ্যাকাউন্টে লগইন মোবাইল নম্বর নেই",409);
      await credentialRef.set({...makePinCredential(pin),phone,updatedAt:iso(),updatedBy:actor.uid},{merge:true});
      await store.collection("loginSecurity").doc(uid).set({locked:false,failures:0,history:[],lockReason:"",lockedAt:null,updatedAt:iso(),updatedBy:actor.uid},{merge:true});
      await adminAuth().revokeRefreshTokens(uid);
      await audit(actor,action,uid);
      return json({ok:true});
    }
    if (action === "pin.change") {
      const oldPin=normalizePin(body.oldPin),newPin=normalizePin(body.newPin);
      if(!oldPin||!newPin)return fail("বর্তমান এবং নতুন PIN পাঁচ সংখ্যার হতে হবে");
      if(oldPin===newPin)return fail("নতুন PIN আগের PIN থেকে আলাদা হতে হবে");
      const credentialRef=store.collection("loginCredentials").doc(actor.uid);
      const securityRef=store.collection("loginSecurity").doc(actor.uid);
      const credential=makePinCredential(newPin);
      const now=Date.now();
      // Limit PIN guessing through an authenticated (possibly stolen) session.
      // Failed attempts are recorded within the transaction, then returned without throwing.
      const result=await store.runTransaction(async tx=>{
        const [oldSnap,securitySnap]=await Promise.all([tx.get(credentialRef),tx.get(securityRef)]);
        const security=securitySnap.data()||{};
        if(security.locked)return {ok:false,status:423,error:"অ্যাকাউন্ট লক রয়েছে; প্রধান শিক্ষকের সঙ্গে যোগাযোগ করুন"};
        if(Number(security.pinChangeBlockedUntil||0)>now)
          return {ok:false,status:429,error:"ভুল PIN-এর কারণে কিছুক্ষণ পর আবার চেষ্টা করুন"};
        if(!oldSnap.exists||!verifyPin(oldPin,oldSnap.data())){
          const failures=Number(security.pinChangeFailures||0)+1;
          tx.set(securityRef,{
            pinChangeFailures:failures>=5?0:failures,
            pinChangeBlockedUntil:failures>=5?now+15*60*1000:0
          },{merge:true});
          return {ok:false,status:403,error:"বর্তমান PIN সঠিক নয়"};
        }
        tx.update(credentialRef,{...credential,updatedAt:iso()});
        tx.set(securityRef,{pinChangeFailures:0,pinChangeBlockedUntil:0},{merge:true});
        return {ok:true};
      });
      if(!result.ok)return fail(result.error,result.status);
      await adminAuth().revokeRefreshTokens(actor.uid);
      await audit(actor,action,actor.uid);
      return json({ok:true,relogin:true});
    }
    if (action === "application.update") {
      needRole(actor, ["principal","assistant_principal","staff_manager","class_teacher"]);
      const id = cleanText(body.id, 150), ref = store.collection("admissions").doc(id);
      const snap = await ref.get();
      if (!snap.exists || !canManageHomeroom(actor,snap.data()?.grade)) return fail("আবেদন পাওয়া যায়নি বা সম্পাদনার অনুমতি নেই", 404);
      if (!["pending","rejected"].includes(snap.data().status)) return fail("শুধু অনিষ্পন্ন/বাতিল আবেদন সম্পাদনা করা যাবে", 409);
      const existingSession=storedAdmissionSession(snap.data());
      const values = normalizeAdmissionData({ ...snap.data(),session:existingSession, ...(body.values || {}) });
      const errors = validateAdmission(values,{existingSession});
      if (Object.keys(errors).length) return json({ error:"আবেদনের তথ্য সঠিক নয়", fieldErrors: errors, step:firstInvalidStep(errors) }, 422);
      const parsed = admissionSchema.safeParse(values);
      if (!parsed.success) return fail("আবেদনের তথ্য যাচাই করুন");
      const { website, ...record } = parsed.data;
      await ref.update({ ...record, section:FieldValue.delete(), updatedAt:iso(), editedBy:actor.uid });
      await audit(actor, action, id); return json({ok:true});
    }
    if (action === "student.update") {
      needRole(actor,["principal","teacher","class_teacher","staff_manager"]);
      const id = cleanText(body.studentId, 120);
      const old = await studentFor(actor, id);
      if (old.deleting) return fail("শিক্ষার্থী মুছে ফেলা হচ্ছে",409);
      const next = normalizeStudentEdit({ ...old, ...(body.values || {}) },{allowMissingPhone:!old.uid||old.importIncomplete===true});
      if(!["principal","staff_manager"].includes(actor.role)&&!visible(actor,{grade:next.grade}))
        return fail("এই শ্রেণির শিক্ষার্থীর তথ্য পরিবর্তনের অনুমতি নেই",403);
      if (next.grade >= 9) {
        let derived;
        try{derived=fourthSubjectSelection(next.group,selectedFourthSubject(next),next.elective)}
        catch{return fail("শ্রেণি ও বিভাগের ৪র্থ বিষয় সঠিক নয়");}
        Object.assign(next,derived);
      }
      const isNewRoll = Number(old.grade) !== next.grade || Number(old.roll) !== next.roll || (Number(next.grade)>=9 && old.group!==next.group);
      if (isNewRoll) {
        const sameGrade = await store.collection("students").where("grade", "==", next.grade).limit(950).get();
        if (sameGrade.docs.some(d => d.id !== id && sameStudentRoll(d.data(),next)))
          return fail("এই শ্রেণি ও বিভাগে রোলটি অন্য শিক্ষার্থীর", 409);
      }
      const studentRef=store.collection("students").doc(id);
      const newRollRef=store.collection("studentRolls").doc(studentKey(next.grade,next.roll,next.group));
      const oldRollRef=store.collection("studentRolls").doc(studentKey(old.grade,old.roll,old.group));
      const legacyRollRef=Number(old.grade)>=9?store.collection("studentRolls").doc(studentKey(old.grade,old.roll)):null;
      const newPhoneRef=next.phone?store.collection("loginPhones").doc(next.phone):null;
      const prevPhone=normalizePhone(old.phone || "");
      const oldPhoneRef=prevPhone ? store.collection("loginPhones").doc(prevPhone) : null;
      const phoneChanged=next.phone!==prevPhone, rollChanged=newRollRef.id!==oldRollRef.id;
      const userRef=old.uid ? store.collection("users").doc(old.uid) : null;
      const credRef=old.uid ? store.collection("loginCredentials").doc(old.uid) : null;
      const applicationRef=old.applicationId ? store.collection("admissions").doc(old.applicationId) : null;
      // Keep cached grade and student name on existing attendance/marks in sync with edits.
      const historyChanged=Number(old.grade)!==next.grade || old.name!==next.name;
      const [historicMarks,historicAttendance]=historyChanged?await Promise.all([
        store.collection("marks").where("studentId","==",id).get(),
        store.collection("attendance").where("studentId","==",id).get()
      ]):[{docs:[]},{docs:[]}];
      if(historicMarks.size+historicAttendance.size>380)return fail("অনেক পুরোনো রেকর্ড আছে; নিরাপদভাবে পরিবর্তনের জন্য প্রশাসকের সহায়তা প্রয়োজন",409);
      await store.runTransaction(async tx=>{
        const [current,newRoll,oldRoll,newPhone,oldPhone,credential,application,legacyRoll]=await Promise.all([
          tx.get(studentRef),tx.get(newRollRef),rollChanged?tx.get(oldRollRef):null,
          phoneChanged && old.uid ? tx.get(newPhoneRef):null,
          phoneChanged && oldPhoneRef ? tx.get(oldPhoneRef):null,
          phoneChanged && credRef ? tx.get(credRef):null,
          applicationRef ? tx.get(applicationRef):null,
          legacyRollRef?tx.get(legacyRollRef):null
        ]);
        if(!current.exists||current.data()?.deleting)throw Object.assign(Error("শিক্ষার্থী পাওয়া যায়নি"),{status:404});
        if(isNewRoll && newRoll.exists && newRoll.data()?.studentId!==id)throw Object.assign(Error("এই শ্রেণিতে রোলটি অন্য শিক্ষার্থীর"),{status:409});
        const ownerUid=newPhone?.exists?studentPhoneOwners(newPhone.data())[0]:null;
        const ownerAccount=ownerUid&&ownerUid!==old.uid
          ?await tx.get(store.collection("users").doc(ownerUid)):null;
        if(newPhone?.exists&&ownerUid!==old.uid&&ownerAccount?.data()?.role!=="student")
          throw Object.assign(Error("এই নম্বরটি শিক্ষার্থী ছাড়া অন্য ধরনের অ্যাকাউন্টে ব্যবহৃত হচ্ছে"),{status:409});
        const missingFields=incompleteStudentFields({...next,uid:old.uid});
        tx.update(studentRef,{...next,importIncomplete:missingFields.length>0,
         missingFields,loginPending:!old.uid,section:FieldValue.delete(),updatedAt:iso(),updatedBy:actor.uid});
        if(isNewRoll || !newRoll.exists)tx.set(newRollRef,{studentId:id,grade:next.grade,group:next.group,roll:next.roll},{merge:true});
        if(rollChanged&&oldRoll?.exists&&oldRoll.data()?.studentId===id)tx.delete(oldRollRef);
        if(legacyRoll?.exists&&legacyRoll.data()?.studentId===id&&legacyRollRef.id!==newRollRef.id)tx.delete(legacyRollRef);
        if(userRef)tx.set(userRef,{name:next.name,phone:next.phone},{merge:true});
        if(phoneChanged&&old.uid) {
          tx.set(newPhoneRef,addStudentPhoneOwner(newPhone?.data(),old.uid));
          if(oldPhone?.exists&&studentPhoneOwners(oldPhone.data()).includes(old.uid)){
            const remaining=removeStudentPhoneOwner(oldPhone.data(),old.uid);
            if(remaining)tx.set(oldPhoneRef,remaining);else tx.delete(oldPhoneRef);
          }
          if(credential?.exists)tx.update(credRef,{phone:next.phone});
        }
        for(const record of historicMarks.docs)tx.update(record.ref,{grade:next.grade,section:FieldValue.delete()});
        for(const record of historicAttendance.docs)tx.update(record.ref,{
          grade:next.grade,studentName:next.name,section:FieldValue.delete()
        });
        if(application?.exists)tx.update(applicationRef,{
          studentName:next.name,grade:next.grade,group:next.group,
          dob:next.dob,gender:next.gender,birthRegistration:next.birthRegistration,
          fatherName:next.fatherName,fatherPhone:next.fatherPhone,
          motherName:next.motherName,motherPhone:next.motherPhone,
          guardianAddress:next.guardianAddress,previousSchool:next.previousSchool,
          studentPhone:next.phone,section:FieldValue.delete(),updatedAt:iso()
        });
      });
      await audit(actor, action, id); return json({ok:true});
    }
    if (action === "settings.switches") {
      needRole(actor,["principal","staff_manager"]);
      const values = {};
      for (const key of ["admissionOpen", "bannerEnabled"]) if (typeof body[key] === "boolean") values[key] = body[key];
      for (const key of ["bannerText", "bannerLinkText"]) if (typeof body[key] === "string") values[key] = cleanText(body[key], 200);
      if (!Object.keys(values).length) return fail("পরিবর্তনের তথ্য নেই");
      await store.collection("settings").doc("school").set({ ...values, updatedAt: iso() }, { merge: true });
      await audit(actor, action, Object.keys(values).join(","));
      return json({ ok: true, settings: values });
    }
    if (action === "student.promote") {
      needRole(actor,["principal","assistant_principal","staff_manager","class_teacher"]);
      const all = body.all === true;
      if(all&&actor.role==="class_teacher")return fail("শ্রেণি শিক্ষক শুধু নিজের শ্রেণির শিক্ষার্থীকে পৃথকভাবে প্রমোট করতে পারবেন",403);
      const ids = Array.isArray(body.studentIds) ? [...new Set(body.studentIds.map(v => cleanText(v, 120)).filter(Boolean))].slice(0, 950) : [];
      if (!all && !ids.length) return fail("প্রমোশনের জন্য শিক্ষার্থী নির্বাচন করুন");
      const fromGrade = all ? parseBanglaNumber(body.grade) : null;
      if (all && !validGrade(fromGrade)) return fail("প্রথমে নির্দিষ্ট শ্রেণি নির্বাচন করুন");
      const fromGroup = all && fromGrade >= 9 ? cleanText(body.group,20) : "";
      if (all && fromGrade >= 9 && !["science","business","humanities"].includes(fromGroup))
        return fail("নবম–দশম শ্রেণির জন্য বিভাগ নির্বাচন করুন");
      const groupFor9 = ["science","business","humanities"].includes(body.groupFor9) ? body.groupFor9 : "";
      const targetGroup = ["science","business","humanities"].includes(body.targetGroup) ? body.targetGroup : "";
      const snap = await store.collection("students").limit(950).get();
      const everyone = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => !x.deleting);
      const wanted = new Set(ids);
      // The 2027 Class-10 cohort must come only from the 2026 Class-9 batch.
      // Existing Class-10 students (2026 session) are never selected or modified.
      const chosen = everyone.filter(x => all
        ? Number(x.grade) === fromGrade && (fromGrade < 9 || String(x.group||"") === fromGroup)
        : wanted.has(x.id)).filter(x => Number(x.grade) !== 9 || String(x.session || "2026") === "2026");
      if(actor.role==="class_teacher"&&chosen.some(x=>!canManageHomeroom(actor,x.grade)))
        return fail("শুধু নিজের শ্রেণির শিক্ষার্থীকে প্রমোট করার অনুমতি আছে",403);
      if ((all && fromGrade === 9 || !all && chosen.some(x => Number(x.grade) === 9)) &&
          chosen.some(x => Number(x.grade) === 9 && String(x.session || "2026") !== "2026"))
        return fail("শুধু ২০২৬ শিক্ষাবর্ষের নবম শ্রেণির শিক্ষার্থীদের ২০২৭ সালের দশম শ্রেণিতে প্রমোট করা যাবে");
      const taken = new Map(everyone.map(x => [studentKey(x.grade, x.roll, x.group), x.id]));
      const revoke = body.revoke === true;
      // Optional: give new rolls by merit in the chosen exam (complete results ranked by total marks;
      // anyone without a complete result follows, in old-roll order).
      const rankExamId = cleanText(body.rankExamId, 150);
      const needsMeritRoll = !revoke && chosen.some(st => Number(st.grade) < 10);
      if (needsMeritRoll && !rankExamId)
        return fail("পরবর্তী শ্রেণির রোল দিতে সংশ্লিষ্ট শ্রেণির বার্ষিক পরীক্ষা নির্বাচন করুন");
      if (needsMeritRoll) {
        if (rankExamId.includes("/")) return fail("সঠিক বার্ষিক পরীক্ষা নির্বাচন করুন");
        const selectedExam = await store.collection("exams").doc(rankExamId).get();
        if (!selectedExam.exists || selectedExam.data()?.deleted)
          return fail("নির্বাচিত বার্ষিক পরীক্ষা পাওয়া যায়নি", 404);
        const exam = { ...selectedExam.data(), id: rankExamId };
        const sourceGrade = Number(chosen.find(st => Number(st.grade) < 10)?.grade);
        if (!examAppliesToGrade(exam, sourceGrade) || !/বার্ষিক|annual/i.test(String(exam.name || "")))
          return fail("শিক্ষার্থীদের বর্তমান শ্রেণির সঠিক বার্ষিক পরীক্ষা নির্বাচন করুন");
      }
      const rankOf = new Map();
      const completeRanked = new Set();
      if (rankExamId && !rankExamId.includes("/") && !revoke) {
        const examSnap = await store.collection("exams").doc(rankExamId).get();
        if (!examSnap.exists || examSnap.data()?.deleted) return fail("র‍্যাঙ্কিংয়ের পরীক্ষা পাওয়া যায়নি", 404);
        const marksSnap = await store.collection("marks").where("examId", "==", rankExamId).limit(5000).get();
        const subjectMap = new Map();
        for (const m of asDocs(marksSnap)) {
          if (!subjectMap.has(m.studentId)) subjectMap.set(m.studentId, {});
          subjectMap.get(m.studentId)[m.subjectId] = m.scores || {};
        }
        const reports = [];
        for (const st of everyone) { try { reports.push({ student: st, report: evaluateTranscript(st, subjectMap.get(st.id) || {}) }); } catch {} }
        const rankings = buildCohortRankings(reports);
        for (const [id, r] of Object.entries(rankings)) if (r.rank) { rankOf.set(id, r.rank); completeRanked.add(id); }
        // An incomplete result has no merit position; place it after complete results
        // in its own class/group, preserving its previous roll order.
        const incompleteByCohort = new Map();
        for (const st of everyone) {
          if (rankOf.has(st.id)) continue;
          const key = Number(st.grade) + "|" + (Number(st.grade) >= 9 ? String(st.group||"") : "");
          if (!incompleteByCohort.has(key)) incompleteByCohort.set(key, []);
          incompleteByCohort.get(key).push(st);
        }
        for (const [key, cohort] of incompleteByCohort) {
          const rankedCount = Number(rankings[cohort[0]?.id]?.rankOf || 0);
          cohort.sort((a,b)=>Number(a.roll)-Number(b.roll)||String(a.id).localeCompare(String(b.id)));
          cohort.forEach((st,index)=>rankOf.set(st.id,rankedCount+index+1));
        }
      }
      const byRank = rankExamId && !revoke;
      const counters = new Map();
      const skipped = [];
      const plans = [];
      const boardPlans = [];
      // Highest class first so the next class's rolls are freed before they are re-used.
      for (const st of (revoke ? chosen.filter(x => Number(x.grade) >= 10) : chosen).sort((a, b) => Number(b.grade) - Number(a.grade)
        || (byRank ? (rankOf.get(a.id) || 1e9) - (rankOf.get(b.id) || 1e9) : 0) || Number(a.roll) - Number(b.roll))) {
        const grade = Number(st.grade);
        if (grade >= 10) { boardPlans.push(st); continue; }
        const nextGrade = grade + 1;
        const group = nextGrade >= 9 ? (!all && targetGroup ? targetGroup : (st.group || groupFor9)) : "";
        if (nextGrade >= 9 && !group) { skipped.push({ id: st.id, name: st.name, reason: "বিভাগ নেই" }); continue; }
        const patch = { grade: nextGrade, group: nextGrade >= 9 ? group : "", session: "2027" };
        if (nextGrade >= 9) {
          try { Object.assign(patch, fourthSubjectSelection(group, selectedFourthSubject({ ...st, group }), st.elective)); }
          catch { skipped.push({ id: st.id, name: st.name, reason: "৪র্থ বিষয় নির্ধারণ করা যায়নি" }); continue; }
        }
        const oldKey = studentKey(st.grade, st.roll, st.group);
        let roll = Number(st.roll);
        if (byRank) {
          if (!all) {
            // For an individually promoted student, use their actual position in
            // the current class/group rather than restarting the sequence at 1.
            roll = rankOf.get(st.id) || Number(st.roll);
            while (taken.has(studentKey(nextGrade, roll, patch.group)) && taken.get(studentKey(nextGrade, roll, patch.group)) !== st.id) roll++;
          } else {
            // Bulk promotion assigns consecutive rolls in merit order within each target cohort.
            const bucket = nextGrade + "|" + patch.group;
            roll = counters.get(bucket) || 1;
            while (taken.has(studentKey(nextGrade, roll, patch.group))) roll++;
            counters.set(bucket, roll + 1);
          }
        } else if (taken.get(studentKey(nextGrade, roll, patch.group)) && taken.get(studentKey(nextGrade, roll, patch.group)) !== st.id) {
          roll = 1;
          while (taken.has(studentKey(nextGrade, roll, patch.group))) roll++;
        }
        taken.delete(oldKey);
        taken.set(studentKey(nextGrade, roll, patch.group), st.id);
        plans.push({ st, oldKey, newKey: studentKey(nextGrade, roll, patch.group), patch: { ...patch, roll } });
      }
      let promoted = 0;
      for (let i = 0; i < plans.length; i += 100) {
        const chunk = plans.slice(i, i + 100);
        await store.runTransaction(async tx => {
          const reads = await Promise.all(chunk.map(pl => tx.get(store.collection("studentRolls").doc(pl.newKey))));
          const oldReads = await Promise.all(chunk.map(pl => tx.get(store.collection("studentRolls").doc(pl.oldKey))));
          chunk.forEach((pl, k) => {
            const occupant = reads[k].exists ? reads[k].data()?.studentId : null;
            if (occupant && occupant !== pl.st.id && !chunk.some(o => o.st.id === occupant)) {
              skipped.push({ id: pl.st.id, name: pl.st.name, reason: "রোল দ্বন্দ্ব" }); pl.skip = true;
            }
          });
          chunk.forEach((pl, k) => {
            if (pl.skip) return;
            tx.update(store.collection("students").doc(pl.st.id), { ...pl.patch, section: FieldValue.delete(), promotedAt: iso(), promotedFrom: Number(pl.st.grade), updatedBy: actor.uid });
            if (oldReads[k].exists && oldReads[k].data()?.studentId === pl.st.id && pl.oldKey !== pl.newKey)
              tx.delete(store.collection("studentRolls").doc(pl.oldKey));
          });
          chunk.forEach(pl => { if (!pl.skip) tx.set(store.collection("studentRolls").doc(pl.newKey), { studentId: pl.st.id, grade: pl.patch.grade, group: pl.patch.group, roll: pl.patch.roll }, { merge: true }); });
        });
        promoted += chunk.filter(pl => !pl.skip).length;
      }
      // Class 10 has no next class: "promotion" means cleared to sit the board (SSC) exam.
      for (let i = 0; i < boardPlans.length; i += 400) {
        const batch = store.batch();
        for (const st of boardPlans.slice(i, i + 400))
          batch.update(store.collection("students").doc(st.id), revoke
            ? { boardPromoted: false, boardPromotedAt: FieldValue.delete(), updatedBy: actor.uid }
            : { boardPromoted: true, boardPromotedAt: iso(), session: "2027", updatedBy: actor.uid });
        await batch.commit();
      }
      await audit(actor, action, "count:" + promoted + (boardPlans.length ? ",board:" + boardPlans.length : ""));
      return json({ ok: true, promoted, ranked: byRank ? plans.filter(pl => completeRanked.has(pl.st.id)).length : 0, boardPromoted: revoke ? 0 : boardPlans.length, boardRevoked: revoke ? boardPlans.length : 0, skipped });
    }
    if (action === "student.classMeritRolls") {
      needRole(actor,["principal","staff_manager"]);
      const targetGrade=parseBanglaNumber(body.targetGrade);
      const sourceGrade=targetGrade-1;
      if(![7,8].includes(targetGrade))return fail("৭ম অথবা ৮ম শ্রেণি নির্বাচন করুন");
      const examId=cleanText(body.examId,150);
      if(!examId||examId.includes("/"))return fail("পূর্ববর্তী শ্রেণির বার্ষিক পরীক্ষা নির্বাচন করুন");
      const examSnap=await store.collection("exams").doc(examId).get();
      const exam=examSnap.exists?{...examSnap.data(),id:examId}:null;
      if(!exam||exam.deleted||!examAppliesToGrade(exam,sourceGrade)||!/বার্ষিক|annual/i.test(String(exam.name||"")))
        return fail(sourceGrade+"ম শ্রেণির সঠিক বার্ষিক পরীক্ষা নির্বাচন করুন",404);
      const studentSnap=await store.collection("students").where("grade","==",targetGrade).get();
      const cohort=studentSnap.docs.map(d=>({id:d.id,...d.data()})).filter(st=>!st.deleting);
      if(!cohort.length)return fail("নির্বাচিত শ্রেণিতে কোনো শিক্ষার্থী পাওয়া যায়নি",404);
      const marksSnap=await store.collection("marks").where("examId","==",examId).limit(5000).get();
      const subjectMap=new Map();
      for(const doc of marksSnap.docs){
        const mark=doc.data();
        if(!subjectMap.has(mark.studentId))subjectMap.set(mark.studentId,{});
        subjectMap.get(mark.studentId)[mark.subjectId]=mark.scores||{};
      }
      const reports=[];
      for(const st of cohort){
        try{reports.push({student:{...st,grade:sourceGrade},report:evaluateTranscript({...st,grade:sourceGrade},subjectMap.get(st.id)||{})});}
        catch{}
      }
      const rankings=buildCohortRankings(reports);
      const ranked=cohort.filter(st=>Number(rankings[st.id]?.rank)>0)
        .sort((a,b)=>Number(rankings[a.id].rank)-Number(rankings[b.id].rank)||Number(a.roll)-Number(b.roll)||String(a.id).localeCompare(String(b.id)));
      if(!ranked.length)return fail("নির্বাচিত বার্ষিক পরীক্ষায় কোনো সম্পূর্ণ ফলাফল পাওয়া যায়নি। কোনো রোল পরিবর্তন করা হয়নি।",409);
      const rankedIds=new Set(ranked.map(st=>st.id));
      const incomplete=cohort.filter(st=>!rankedIds.has(st.id))
        .sort((a,b)=>Number(a.roll)-Number(b.roll)||String(a.id).localeCompare(String(b.id)));
      const ordered=[...ranked,...incomplete];
      for(let i=0;i<cohort.length;i+=400){
        const batch=store.batch();
        for(const st of cohort.slice(i,i+400))batch.delete(store.collection("studentRolls").doc(studentKey(targetGrade,st.roll,st.group)));
        await batch.commit();
      }
      for(let i=0;i<ordered.length;i+=200){
        const batch=store.batch();
        for(const [offset,st] of ordered.slice(i,i+200).entries()){
          const roll=i+offset+1;
          batch.update(store.collection("students").doc(st.id),{roll,session:"2027",updatedAt:iso(),updatedBy:actor.uid});
          batch.set(store.collection("studentRolls").doc(studentKey(targetGrade,roll,st.group)),{studentId:st.id,grade:targetGrade,group:st.group||"",roll},{merge:true});
        }
        await batch.commit();
      }
      await audit(actor,action,"grade:"+targetGrade+",exam:"+examId+",updated:"+ordered.length+",incomplete:"+incomplete.length);
      return json({ok:true,updated:ordered.length,ranked:ranked.length,incomplete:incomplete.length,examId,targetGrade,session:"2027"});
    }
    if (action === "student.demote") {
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const id=cleanText(body.studentId,120);
      const grade=parseBanglaNumber(body.grade),roll=parseBanglaNumber(body.roll);
      const group=grade>=9?cleanText(body.group,20):"";
      if(!id||id.includes("/")||!validGrade(grade))return fail("শিক্ষার্থী ও গন্তব্য শ্রেণি নির্বাচন করুন");
      if(!Number.isInteger(roll)||roll<1||roll>9999)return fail("রোল ১ থেকে ৯৯৯৯ হতে হবে");
      if(grade>=9&&!["science","business","humanities"].includes(group))return fail("নবম–দশম শ্রেণির বিভাগ নির্বাচন করুন");
      const studentRef=store.collection("students").doc(id);
      const current=await studentRef.get();
      if(!current.exists||current.data()?.deleting)return fail("শিক্ষার্থী পাওয়া যায়নি",404);
      const student={id,...current.data()};
      if(Number(student.grade)===grade&&String(student.group||"")===group&&Number(student.roll)===roll)
        return fail("শিক্ষার্থী ইতিমধ্যে এই শ্রেণি, বিভাগ ও রোলে রয়েছে");
      const oldKey=studentKey(student.grade,student.roll,student.group),newKey=studentKey(grade,roll,group);
      const oldRollRef=store.collection("studentRolls").doc(oldKey),newRollRef=store.collection("studentRolls").doc(newKey);
      const patch={grade,group,roll,section:FieldValue.delete(),updatedAt:iso(),updatedBy:actor.uid};
      if(grade>=9){
        try{Object.assign(patch,fourthSubjectSelection(group,selectedFourthSubject({...student,group}),student.elective));}
        catch{return fail("নির্বাচিত বিভাগের জন্য ৪র্থ বিষয় নির্ধারণ করা যায়নি",409);}
      }
      await store.runTransaction(async tx=>{
        const [fresh,oldIndex,newIndex]=await Promise.all([tx.get(studentRef),tx.get(oldRollRef),tx.get(newRollRef)]);
        if(!fresh.exists||fresh.data()?.deleting)throw Object.assign(Error("শিক্ষার্থী পাওয়া যায়নি"),{status:404});
        const occupant=newIndex.exists?newIndex.data()?.studentId:null;
        if(occupant&&occupant!==id)throw Object.assign(Error("এই শ্রেণি ও বিভাগে রোলটি অন্য শিক্ষার্থীর দখলে আছে। অন্য রোল দিন।"),{status:409});
        const freshKey=studentKey(fresh.data().grade,fresh.data().roll,fresh.data().group);
        if(freshKey!==oldKey)throw Object.assign(Error("শিক্ষার্থীর শ্রেণি/রোল ইতিমধ্যে পরিবর্তিত হয়েছে। তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।"),{status:409});
        tx.update(studentRef,patch);
        if(oldIndex.exists&&oldIndex.data()?.studentId===id&&oldKey!==newKey)tx.delete(oldRollRef);
        tx.set(newRollRef,{studentId:id,grade,group,roll},{merge:true});
      });
      await audit(actor,action,id+":"+grade+":"+group+":"+roll);
      return json({ok:true,demoted:1,studentId:id,grade,group,roll,meritRecalculated:true});
    }
    if(action==="student.secondaryPin.set"||action==="student.secondaryPin.clear"){
      needRole(actor,["principal","staff_manager"]);
      const id=cleanText(body.studentId,120);
      if(!id||id.includes("/"))return fail("Select a student",400);
      const student=await store.collection("students").doc(id).get();
      if(!student.exists||!student.data()?.uid||student.data()?.deleting)
       return fail("The student's login account is not active",409);
      const credentialRef=store.collection("loginCredentials").doc(student.data().uid);
      const isSet=action==="student.secondaryPin.set";
      const secondPin=isSet?normalizePin(body.pin):null;
      if(isSet&&!secondPin)return fail("Secondary PIN must contain 5 digits",400);
      await store.runTransaction(async tx=>{
       const snap=await tx.get(credentialRef);
       if(!snap.exists)throw Object.assign(Error("Student credentials not found"),{status:404});
       if(isSet&&verifyPin(secondPin,snap.data()))
        throw Object.assign(Error("Secondary PIN must differ from the main PIN"),{status:409});
       if(isSet)tx.update(credentialRef,{secondary:makePinCredential(secondPin),secondaryUpdatedAt:iso()});
       else tx.update(credentialRef,{secondary:FieldValue.delete(),secondaryUpdatedAt:iso()});
      });
      await store.collection("students").doc(id).update({secondaryPinEnabled:isSet,updatedAt:iso(),updatedBy:actor.uid});
      await audit(actor,action,id);
      return json({ok:true,secondaryPinEnabled:isSet});
    }
    if(action==="student.pin.reset"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const id=cleanText(body.studentId,120),pin=normalizePin(body.pin);
      if(!id||id.includes("/")||!pin)return fail("শিক্ষার্থী ও নতুন ৫ সংখ্যার PIN দিন");
      const snap=await store.collection("students").doc(id).get();
      if(!snap.exists||!snap.data()?.uid)return fail("শিক্ষার্থীর অ্যাকাউন্ট সক্রিয় নয়",409);
      const uid=snap.data().uid;
      const credentials=store.collection("loginCredentials").doc(uid);
      if(!(await credentials.get()).exists)return fail("এই শিক্ষার্থীর আগের PIN সেট করা নেই",409);
      await credentials.update({...makePinCredential(pin),updatedAt:iso(),updatedBy:actor.uid});
      await adminAuth().revokeRefreshTokens(uid);
      await audit(actor,action,id);
      return json({ok:true});
    }
    if (action === "student.activate") {
      needRole(actor,["principal","staff_manager"]);
      const id=cleanText(body.studentId,120),pin=normalizePin(body.pin);
      if(!id||id.includes("/")||!pin)return fail("শিক্ষার্থী ও ৫ সংখ্যার PIN সঠিকভাবে দিন");
      const studentRef=store.collection("students").doc(id),snap=await studentRef.get();
      if(!snap.exists||snap.data()?.deleting)return fail("শিক্ষার্থী পাওয়া যায়নি",404);
      const student=snap.data();
      if(student.uid)return fail("এই শিক্ষার্থীর লগইন অ্যাকাউন্ট আগে থেকেই আছে",409);
      const phone=normalizePhone(student.phone||"");
      const remaining=incompleteStudentFields({...student,phone,uid:"pending"});
      if(remaining.length)return fail("অ্যাকাউন্ট চালুর আগে তথ্য দিন: "+remaining.join(", "),409);
      const user=await adminAuth().createUser({displayName:student.name});
      createdUid=user.uid;
      const phoneRef=store.collection("loginPhones").doc(phone);
      const userRef=store.collection("users").doc(user.uid);
      const credentialRef=store.collection("loginCredentials").doc(user.uid);
      await store.runTransaction(async tx=>{
       const [latest,mapping]=await Promise.all([tx.get(studentRef),tx.get(phoneRef)]);
       const ownerUid=mapping.exists?studentPhoneOwners(mapping.data())[0]:null;
       const owner=ownerUid?await tx.get(store.collection("users").doc(ownerUid)):null;
       if(!latest.exists||latest.data()?.uid||latest.data()?.deleting||normalizePhone(latest.data()?.phone||"")!==phone)
         throw Object.assign(Error("শিক্ষার্থীর তথ্য পরিবর্তিত হয়েছে"),{status:409});
       const missing=incompleteStudentFields({...latest.data(),uid:"pending"});
       if(missing.length)throw Object.assign(Error("সব তথ্য পূরণ না হওয়ায় অ্যাকাউন্ট চালু করা যায়নি"),{status:409});
       if(mapping.exists&&owner?.data()?.role!=="student")
         throw Object.assign(Error("এই নম্বর শিক্ষার্থী ছাড়া অন্য ধরনের অ্যাকাউন্টে ব্যবহৃত"),{status:409});
       const now=iso();
       tx.set(phoneRef,addStudentPhoneOwner(mapping.data(),user.uid));
       tx.create(credentialRef,{...makePinCredential(pin),phone,createdAt:now});
       tx.create(userRef,{role:"student",name:student.name,phone,active:true,pinEnabled:true,studentId:id,createdAt:now});
       tx.update(studentRef,{uid:user.uid,loginPending:false,importIncomplete:false,missingFields:[],updatedAt:now,updatedBy:actor.uid});
      });
      createdUid=null;
      await audit(actor,action,id);
      return json({ok:true});
    }
    if (action === "student.delete") {
      needRole(actor,["principal","staff_manager"]);
      if(body.confirmed!==true)return fail("শিক্ষার্থী মুছে ফেলার আগে নিশ্চিত করুন");
      return removeStudentRecords(actor,cleanText(body.studentId,120),store,action);
    }
    if (action === "routine.save") {
      needRole(actor,["principal","staff_manager"]);
      const routine=normalizeRoutine(body);
      const id=cleanText(body.id,140);
      const ref=id?store.collection("routines").doc(id):store.collection("routines").doc();
      const previous=id?await ref.get():null;
      if(id&&!previous.exists)return fail("রুটিনটি পাওয়া যায়নি",404);
      const now=iso();
      await ref.set({...routine,createdAt:previous?.data()?.createdAt||now,updatedAt:now,updatedBy:actor.uid},{merge:false});
      await audit(actor,action,ref.id);
      return json({ok:true,id:ref.id,routine:{id:ref.id,...routine,createdAt:previous?.data()?.createdAt||now,updatedAt:now,updatedBy:actor.uid}});
    }
    if (action === "routine.delete") {
      needRole(actor,["principal","staff_manager"]);
      const id=cleanText(body.id,140);
      if(!id)return fail("রুটিন নির্বাচন করুন");
      const ref=store.collection("routines").doc(id);
      if(!(await ref.get()).exists)return fail("রুটিনটি পাওয়া যায়নি",404);
      await ref.delete();
      await audit(actor,action,id);
      return json({ok:true,id});
    }
    if (action === "notice.save") {
      needRole(actor,["principal","staff_manager"]);
      const title = cleanText(body.title, 170), message = cleanText(body.message, 3000);
      if (!title || !message) return fail("শিরোনাম ও বিবরণ দিন");
      const imageUrl=cleanText(body.imageUrl,1200),pdfUrl=cleanText(body.pdfUrl,1200);
      const pdfName=cleanText(body.pdfName,180);
      if(imageUrl&&!/^https:\/\/(?:i\.ibb\.co|image\.ibb\.co)\/[^\s]+$/i.test(imageUrl))
        return fail("নোটিশের ছবির URL অনুমোদিত নয়");
      const publicBase=(process.env.CLOUDFLARE_R2_PUBLIC_URL||"").replace(/\/$/,"");
      if(pdfUrl&&(!publicBase.startsWith("https://")||!pdfUrl.startsWith(publicBase+"/notices/")||!/\.pdf$/i.test(pdfUrl)))
        return fail("নোটিশের PDF URL অনুমোদিত নয়");
      const ref = body.id ? store.collection("notices").doc(String(body.id)) : store.collection("notices").doc();
      const now=iso(),record={ title, message, imageUrl, pdfUrl, pdfName, published: !!body.published, updatedAt:now, updatedBy: actor.uid };
      if(!body.id)record.createdAt=now;
      await ref.set(record, { merge: true });
      await audit(actor, action, ref.id); return json({ ok: true,notice:{id:ref.id,...record} });
    }
    if (action === "notice.delete") {
      needRole(actor,["principal","staff_manager"]);
      if (!body.id) return fail("নোটিশ নির্বাচন করুন");
      await store.collection("notices").doc(String(body.id)).delete();
      await audit(actor, action, body.id); return json({ ok: true,id:String(body.id) });
    }
    if (action === "settings.update") {
      needRole(actor,["principal","staff_manager"]);
      const keys=["photoUrl","photoUrl2","principalPhotoUrl","assistantPrincipalPhotoUrl","staffManagerPhotoUrl","founderPhotoUrl"];
      const values={};
      for(const key of keys){
        const value=cleanText(body[key],1000);
        if(value&&!/^https:\/\/[^\s]+$/i.test(value))return fail("শুধুমাত্র সঠিক HTTPS ছবি URL গ্রহণযোগ্য");
        values[key]=value;
      }
      for(const key of ["principalName","principalDesignation","assistantPrincipalName","assistantPrincipalDesignation","staffManagerName","staffManagerDesignation","founderName","founderDesignation"])
        values[key]=cleanText(body[key],350);
      // Keep the full public school description instead of silently truncating it with short profile fields.
      if(body.donors!==undefined){
        if(!Array.isArray(body.donors)||body.donors.length>50)return fail("সর্বোচ্চ ৫০ জন দাতা সদস্য যোগ করা যাবে");
        values.donors=body.donors.map((item,index)=>{
          const id=cleanText(item?.id,80);
          const category=["স্থায়ী দাতা","প্রতিষ্ঠাকালীন দাতা সদস্য"].includes(item?.category)?item.category:"স্থায়ী দাতা";
          const name=cleanText(item?.name,250);
          const description=cleanText(item?.description,1200);
          const photoUrl=cleanText(item?.photoUrl,1000);
          if(!id||!name)return fail("দাতা সদস্য "+(index+1)+"-এর নাম ও আইডি আবশ্যক");
          if(photoUrl&&!/^https:\/\/[^\s]+$/i.test(photoUrl))return fail("দাতা সদস্যের ছবির HTTPS লিংক সঠিক নয়");
          return {id,category,name,description,photoUrl};
        });
      }
      values.subtitle=cleanText(body.subtitle,3000);
      const rawLat=body.staffGeofenceLatitude,rawLon=body.staffGeofenceLongitude;
      const lat=rawLat===""||rawLat===null||rawLat===undefined?null:Number(rawLat);
      const lon=rawLon===""||rawLon===null||rawLon===undefined?null:Number(rawLon);
      const radius=Number(body.staffGeofenceRadiusMeters);
      if((lat===null)!==(lon===null)||(lat!==null&&(!Number.isFinite(lat)||lat< -90||lat>90))||(lon!==null&&(!Number.isFinite(lon)||lon< -180||lon>180)))
        return fail("বিদ্যালয়ের সঠিক latitude ও longitude দিন; দুটিই একসঙ্গে দিতে হবে।");
      if(lat!==null&&(!Number.isFinite(radius)||radius<50||radius>1000))
        return fail("হাজিরার সীমানা ৫০ থেকে ১০০০ মিটারের মধ্যে দিন।");
      values.staffGeofenceLatitude=lat;
      values.staffGeofenceLongitude=lon;
      values.staffGeofenceRadiusMeters=lat===null?150:Math.round(radius);
      await store.collection("settings").doc("school").set({ ...values, updatedAt: iso() }, { merge: true });
      await audit(actor, action, "school"); return json({ ok: true });
    }
    if(action==="guardian.approve"||action==="guardian.reject"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const id=cleanText(body.id,140);
      if(!id||id.includes("/"))return fail("অভিভাবক আবেদন নির্বাচন করুন");
      const requestRef=store.collection("guardianRequests").doc(id),requestSnap=await requestRef.get();
      if(!requestSnap.exists||requestSnap.data()?.status!=="pending")return fail("অপেক্ষমাণ আবেদন পাওয়া যায়নি",404);
      const request=requestSnap.data();
      if(action==="guardian.reject"){
        await requestRef.update({status:"rejected",reviewedAt:iso(),reviewedBy:actor.uid});
        await audit(actor,action,id);return json({ok:true});
      }
      const studentRef=store.collection("students").doc(request.studentId),studentSnap=await studentRef.get();
      if(!studentSnap.exists||studentSnap.data()?.deleting)return fail("শিক্ষার্থীর রেকর্ড পাওয়া যায়নি",404);
      const student=studentSnap.data(),phone=normalizePhone(request.guardianPhone||"");
      if(!phone||![student.fatherPhone,student.motherPhone].some(v=>normalizePhone(v||"")===phone))
        return fail("অভিভাবকের পরিচয় পুনরায় যাচাই করুন",409);
      if(!request.pinCredential?.hash||!request.pinCredential?.salt)return fail("আবেদনের PIN তথ্য পাওয়া যায়নি",409);
      const mappingRef=store.collection("guardianLoginPhones").doc(phone),existing=await mappingRef.get();
      if(existing.exists)return fail("এই মোবাইল নম্বরে অভিভাবক অ্যাকাউন্ট আগে থেকেই রয়েছে",409);
      const created=await adminAuth().createUser({displayName:request.guardianName});
      createdUid=created.uid;
      await store.runTransaction(async tx=>{
        const [latest,map,child]=await Promise.all([tx.get(requestRef),tx.get(mappingRef),tx.get(studentRef)]);
        if(!latest.exists||latest.data()?.status!=="pending")throw Object.assign(Error("আবেদনটি ইতিমধ্যে নিষ্পত্তি হয়েছে"),{status:409});
        if(map.exists)throw Object.assign(Error("এই মোবাইল নম্বরে অভিভাবক অ্যাকাউন্ট আগে থেকেই রয়েছে"),{status:409});
        if(!child.exists||child.data()?.deleting)throw Object.assign(Error("শিক্ষার্থীর রেকর্ড পাওয়া যায়নি"),{status:404});
        tx.create(mappingRef,{uid:created.uid,createdAt:iso()});
        tx.create(store.collection("loginCredentials").doc(created.uid),{...request.pinCredential,phone,createdAt:iso()});
        tx.create(store.collection("users").doc(created.uid),{role:"guardian",name:request.guardianName,phone,active:true,pinEnabled:true,studentId:request.studentId,relationship:request.relation,createdAt:iso(),approvedBy:actor.uid});
        tx.update(requestRef,{status:"approved",guardianUid:created.uid,reviewedAt:iso(),reviewedBy:actor.uid});
      });
      createdUid=null;
      await audit(actor,action,id);return json({ok:true});
    }
    if (action === "publicStaff.create") {
      needRole(actor,["principal"]);
      const name=cleanText(body.name,120),designation=cleanText(body.designation,120);
      if(!name||!designation)return fail("কর্মচারীর নাম ও ডিজিগনেশন লিখুন");
      const ref=store.collection("publicStaff").doc();
      await ref.set({name,designation,createdAt:iso(),createdBy:actor.uid,updatedAt:iso(),updatedBy:actor.uid});
      await audit(actor,action,ref.id);
      return json({ok:true,id:ref.id});
    }
    if (action === "publicStaff.update") {
      needRole(actor,["principal"]);
      const id=cleanText(body.id,128),name=cleanText(body.name,120),designation=cleanText(body.designation,120);
      if(!id||id.includes("/")||!name||!designation)return fail("নাম ও ডিজিগনেশন সঠিকভাবে লিখুন");
      const ref=store.collection("publicStaff").doc(id),snap=await ref.get();
      if(!snap.exists)return fail("স্টাফের তথ্য পাওয়া যায়নি",404);
      await ref.update({name,designation,updatedAt:iso(),updatedBy:actor.uid});
      await audit(actor,action,id);
      return json({ok:true});
    }
    if (action === "publicStaff.delete") {
      needRole(actor,["principal"]);
      const id=cleanText(body.id,128);
      if(!id||id.includes("/")||body.confirmed!==true)return fail("ডিলিট নিশ্চিত করুন");
      const ref=store.collection("publicStaff").doc(id),snap=await ref.get();
      if(!snap.exists)return fail("স্টাফের তথ্য পাওয়া যায়নি",404);
      await ref.delete();
      await audit(actor,action,id);
      return json({ok:true});
    }
    if (action === "account.create") {
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const name=cleanText(body.name,120),phone=normalizePhone(body.phone),pin=normalizePin(body.pin);
      if(!name||!phone||!pin)return fail("নাম, মোবাইল নম্বর ও ৫ সংখ্যার PIN সঠিকভাবে দিন");
      const photoUrl=cleanText(body.photoUrl,1000);
      if(photoUrl&&!/^https:\/\/[^\s]+$/i.test(photoUrl))return fail("শুধুমাত্র সঠিক HTTPS ছবি URL গ্রহণযোগ্য");
      const chosenRoles=Array.isArray(body.roles)?body.roles:[body.role];
      const privilegedRole=chosenRoles.length===1&&["assistant_principal","staff_manager"].includes(chosenRoles[0])?chosenRoles[0]:"";
      if(privilegedRole&&!["principal","staff_manager"].includes(actor.role))return fail("প্রশাসনিক অ্যাকাউন্ট তৈরি করার অনুমতি শুধু প্রধান শিক্ষকের",403);
      const assignments=privilegedRole?null:teacherAssignments({...body,roles:chosenRoles},{});
      const user = await adminAuth().createUser({ displayName: name });
      createdUid = user.uid;
      await registerPhoneCredential({ uid: user.uid, phone, pin,
        userPatch: { name, photoUrl, ...(privilegedRole?{role:privilegedRole}:{...assignments}), active: true, createdAt: iso() }
      });
      createdUid = null;
      await audit(actor, action, user.uid); return json({ ok: true });
    }
    if (action === "account.update") {
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const uid=cleanText(body.uid,128),values=body.values||{};
      if(!uid||uid.includes("/"))return fail("অ্যাকাউন্ট সঠিক নয়");
      const userRef=store.collection("users").doc(uid),current=await userRef.get();
      if(!current.exists)return fail("অ্যাকাউন্ট পাওয়া যায়নি",404);
      const before=current.data(),name=cleanText(values.name,120),photoUrl=cleanText(values.photoUrl,1000);
      if(photoUrl&&!/^https:\/\/[^\s]+$/i.test(photoUrl))return fail("শুধুমাত্র সঠিক HTTPS ছবি URL গ্রহণযোগ্য");
      const staffAccount=["teacher","class_teacher"].includes(before.role);
      const assignments=staffAccount?teacherAssignments({...values,roles:Array.isArray(values.roles)?values.roles:[values.role]},before):null;
      const role=staffAccount?assignments.role:values.role,active=values.active===true;
      if(!name)return fail("ব্যবহারকারীর নাম লিখুন");
      if(before.role==="student" && role!=="student")return fail("শিক্ষার্থীর ভূমিকা পরিবর্তন করা যাবে না");
      if(before.role==="principal" && role!=="principal")return fail("প্রধান শিক্ষকের ভূমিকা এখানে পরিবর্তন করা যাবে না");
      if(uid===actor.uid && (role!=="principal"||!active))return fail("নিজের প্রধান শিক্ষক অধিকার বা অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না",403);
      const oldPhone=normalizePhone(before.phone||"");
      const suppliedPhone=cleanText(values.phone,30);
      const phone=suppliedPhone?normalizePhone(suppliedPhone):oldPhone;
      if(suppliedPhone&&!phone)return fail("সঠিক লগইন মোবাইল নম্বর দিন");
      if(oldPhone&&!phone)return fail("লগইন নম্বর ফাঁকা করা যাবে না");
      const pinText=cleanText(values.pin,10),pin=pinText?normalizePin(pinText):null;
      if(pinText&&!pin)return fail("PIN অবশ্যই পাঁচ সংখ্যার হতে হবে");
      if(pin&&!phone)return fail("PIN সেট করতে আগে লগইন মোবাইল দিন");
      const assignedClasses=assignments?.assignedClasses||[];
      const teachingSubjects=assignments?.teachingSubjects||[];
      const phoneChanged=phone!==oldPhone;
      const credential=pin?makePinCredential(pin):null,now=iso();
      const credentialRef=store.collection("loginCredentials").doc(uid);
      const studentRef=before.role==="student"&&before.studentId?store.collection("students").doc(before.studentId):null;
      const oldMapping=oldPhone?store.collection("loginPhones").doc(oldPhone):null;
      const newMapping=phone?store.collection("loginPhones").doc(phone):null;
      await store.runTransaction(async tx=>{
        const [latest,oldMap,newMap,existingCredential,studentSnap]=await Promise.all([
          tx.get(userRef),oldMapping?tx.get(oldMapping):null,
          newMapping?tx.get(newMapping):null,
          tx.get(credentialRef),studentRef?tx.get(studentRef):null
        ]);
        if(!latest.exists)throw Object.assign(Error("অ্যাকাউন্ট পাওয়া যায়নি"),{status:404});
        if(latest.data().phone!==before.phone||latest.data().role!==before.role)
          throw Object.assign(Error("অ্যাকাউন্টের তথ্য পরিবর্তিত হয়েছে, আবার খুলুন"),{status:409});
        if(newMap?.exists&&newMap.data()?.uid!==uid)
          throw Object.assign(Error("এই লগইন নম্বর অন্য অ্যাকাউন্টে ব্যবহার হচ্ছে"),{status:409});
        if(studentRef&&(!studentSnap?.exists||studentSnap.data()?.deleting))
          throw Object.assign(Error("শিক্ষার্থীর অ্যাকাউন্ট পাওয়া যায়নি"),{status:404});
        tx.set(userRef,{name,photoUrl,phone:phone||"",role,active,
          assignedClasses,teachingSubjects,...(assignments?{roles:assignments.roles,teachingClasses:assignments.teachingClasses,classTeacherClasses:assignments.classTeacherClasses,subjectAssignments:assignments.subjectAssignments}:{}),pinEnabled:!!(existingCredential.exists||pin),updatedAt:now,updatedBy:actor.uid},{merge:true});
        if(newMapping&&(phoneChanged||!newMap?.exists))tx.set(newMapping,{uid,createdAt:now});
        if(phoneChanged&&oldMap?.exists&&oldMap.data()?.uid===uid)tx.delete(oldMapping);
        if(credential)tx.set(credentialRef,{...credential,phone,updatedAt:now},{merge:true});
        else if(phoneChanged&&existingCredential.exists)tx.update(credentialRef,{phone});
        if(studentRef)tx.update(studentRef,{name,phone:phone||"",updatedAt:now,updatedBy:actor.uid});
      });
      if(pin||!active){try{await adminAuth().revokeRefreshTokens(uid)}catch(e){if(e.code!=="auth/user-not-found")throw e}}
      await audit(actor,action,uid);
      return json({ok:true,relogin:uid===actor.uid&&!!pin});
    }
    if (action === "account.delete") {
      needRole(actor,["principal","staff_manager"]);
      const uid=cleanText(body.uid,128);
      if(!uid||uid.includes("/"))return fail("অ্যাকাউন্ট সঠিক নয়");
      if(uid===actor.uid)return fail("নিজের অ্যাকাউন্ট ডিলিট করা যাবে না",403);
      if(body.confirmed!==true)return fail("ডিলিট করার আগে নিশ্চিত করুন");
      const userRef=store.collection("users").doc(uid),snap=await userRef.get();
      if(!snap.exists)return fail("অ্যাকাউন্ট পাওয়া যায়নি",404);
      const user=snap.data();
      if(user.role==="student"){
        if(!user.studentId)return fail("শিক্ষার্থীর রেকর্ড খুঁজে পাওয়া যাচ্ছে না",409);
        return removeStudentRecords(actor,user.studentId,store,action);
      }
      await userRef.update({active:false,deleting:true,updatedAt:iso()});
      try{await adminAuth().deleteUser(uid)}
      catch(e){if(e.code!=="auth/user-not-found")throw e}
      const related=await store.collection("deviceRecognitions").where("uid","==",uid).get();
      const refs=[userRef,store.collection("loginCredentials").doc(uid),
        store.collection("loginSecurity").doc(uid),...related.docs.map(d=>d.ref)];
      const phone=normalizePhone(user.phone||"");
      if(phone){
        const phoneRef=store.collection("loginPhones").doc(phone);
        const mapping=await phoneRef.get();
        if(mapping.exists&&mapping.data()?.uid===uid)refs.push(phoneRef);
      }
      const batch=store.batch();
      for(const ref of refs)batch.delete(ref);
      await batch.commit();
      await audit(actor,action,uid);return json({ok:true});
    }
    if (action === "application.approve") {
      needRole(actor, ["principal","assistant_principal","staff_manager","class_teacher"]);
      const id=cleanText(body.id,150),ref=store.collection("admissions").doc(id);
      const snap=await ref.get();
      if(!snap.exists)return fail("আবেদন পাওয়া যায়নি",404);
      const application=snap.data();
      if(!canManageHomeroom(actor,application.grade))return fail("এই শ্রেণির ভর্তি অনুমোদনের অনুমতি নেই",403);
      if(application.status!=="pending")return fail("আবেদন ইতিমধ্যে নিষ্পত্তি হয়েছে",409);
      const roll=toAsciiDigits(body.roll||application.requestedRoll||"");
      const phone=normalizePhone(body.phone||application.studentPhone||application.fatherPhone);
      if(!/^[1-9][0-9]{0,3}$/.test(roll)||!phone)
        return fail("রোল ও মোবাইল নম্বর সঠিকভাবে দিন");
      const suppliedPin=body.pin===undefined||body.pin===""?null:normalizePin(body.pin);
      if(body.pin!==undefined&&body.pin!==""&&!suppliedPin)return fail("নতুন PIN অবশ্যই ৫ সংখ্যার হতে হবে");
      const storedPin=application.studentPinCredential;
      const storedPinValid=/^[a-f0-9]{32}$/.test(storedPin?.salt||"")&&/^[a-f0-9]{128}$/.test(storedPin?.hash||"");
      if(!suppliedPin&&!storedPinValid)return fail("শিক্ষার্থীর জন্য অনুমোদনের সময় নতুন ৫ সংখ্যার PIN দিন।",409);
      const approvalCredential=suppliedPin?makePinCredential(suppliedPin):storedPin;
      const roster=await store.collection("students").where("grade","==",Number(application.grade)).limit(950).get();
      const rosterStudents=asDocs(roster);
      const found=findApplicantRosterMatch(application,rosterStudents,roll);
      if(found.conflicts.length)return fail("রোলটি অন্য সক্রিয় শিক্ষার্থী ব্যবহার করছে; যাচাই করুন",409);
      const studentRef=found.match?store.collection("students").doc(found.match.id):store.collection("students").doc();
      const studentId=studentRef.id;
      const name=found.match?.name||application.studentName;
      const opts=admissionSubjects(application);
      const selections=found.match&&!application.optionalSubject
       ?{elective:found.match.elective,fourthSubject:found.match.fourthSubject,optionalId:found.match.optionalId}
       :opts;
      const selected={
       uid:null,applicationId:id,session:storedAdmissionSession(application),name,phone,grade:Number(application.grade),roll:Number(roll),
       group:Number(application.grade)>=9?application.group:"",...selections,
       dob:application.dob,gender:application.gender,birthRegistration:application.birthRegistration,
       fatherName:application.fatherName,fatherPhone:application.fatherPhone,
       motherName:application.motherName,motherPhone:application.motherPhone,
       guardianAddress:application.guardianAddress,previousSchool:application.previousSchool
      };
      const newUser=await adminAuth().createUser({displayName:name});
      createdUid=newUser.uid;
      const phoneRef=store.collection("loginPhones").doc(phone);
      const credentialRef=store.collection("loginCredentials").doc(newUser.uid);
      const userRef=store.collection("users").doc(newUser.uid);
      const rollRef=store.collection("studentRolls").doc(studentKey(selected.grade,selected.roll,selected.group));
      await store.runTransaction(async tx=>{
       const [appNow,studentNow,phoneNow,rollNow]=await Promise.all([
        tx.get(ref),tx.get(studentRef),tx.get(phoneRef),tx.get(rollRef)
       ]);
       const ownerUid=phoneNow.exists?studentPhoneOwners(phoneNow.data())[0]:null;
       const ownerAccount=ownerUid?await tx.get(store.collection("users").doc(ownerUid)):null;
       if(appNow.data()?.status!=="pending")throw Object.assign(Error("আবেদন ইতিমধ্যে নিষ্পত্তি হয়েছে"),{status:409});
       if(found.match){
        if(!studentNow.exists||studentNow.data()?.uid||studentNow.data()?.deleting||
          Number(studentNow.data()?.roll)!==Number(roll)||studentNow.data()?.group!==selected.group)
         throw Object.assign(Error("শিক্ষার্থীর অসম্পূর্ণ রেকর্ডটি পরিবর্তিত হয়েছে"),{status:409});
       }else if(studentNow.exists)throw Object.assign(Error("শিক্ষার্থী আগে থেকেই আছে"),{status:409});
       if(phoneNow.exists&&ownerAccount?.data()?.role!=="student")
         throw Object.assign(Error("এই নম্বর শিক্ষার্থী ছাড়া অন্য ধরনের অ্যাকাউন্টে ব্যবহৃত"),{status:409});
       if(rollNow.exists&&rollNow.data()?.studentId!==studentId)
        throw Object.assign(Error("এই বিভাগে রোলটি অন্য শিক্ষার্থীর"),{status:409});
       const at=iso(),completed={...selected,uid:newUser.uid,updatedAt:at};
       const missing=incompleteStudentFields(completed);
       if(found.match)tx.update(studentRef,{...selected,uid:newUser.uid,loginPending:false,
        importIncomplete:missing.length>0,missingFields:missing,updatedAt:at,updatedBy:actor.uid});
       else tx.create(studentRef,{...selected,uid:newUser.uid,due:0,createdAt:at,
        loginPending:false,importIncomplete:missing.length>0,missingFields:missing});
       tx.set(rollRef,{studentId,grade:selected.grade,group:selected.group,roll:selected.roll},{merge:true});
       tx.set(phoneRef,addStudentPhoneOwner(phoneNow.data(),newUser.uid));
       const applicantPin=suppliedPin?approvalCredential:appNow.data()?.studentPinCredential;
       if(!/^[a-f0-9]{32}$/.test(applicantPin?.salt||"")||
          !/^[a-f0-9]{128}$/.test(applicantPin?.hash||""))
         throw Object.assign(Error("শিক্ষার্থীর PIN সেট করা হয়নি।"),{status:409});
       tx.create(credentialRef,{...applicantPin,phone,createdAt:at});
       tx.create(userRef,{role:"student",name,phone,active:true,pinEnabled:true,studentId,createdAt:at});
       tx.update(ref,{studentPinCredential:FieldValue.delete(),status:"approved",studentId,approvedBy:actor.uid,approvedAt:at,
        approvedRosterName:name,requestedRoll:String(roll)});
      });
      createdUid=null;
      await audit(actor,action,studentId);
      return json({ok:true,studentId,linkedExisting:!!found.match});
    }
    if (action === "application.cleanup") {
      needRole(actor,["principal","staff_manager"]);
      const [rejected,deleted] = await Promise.all([
        store.collection("admissions").where("status","==","rejected").get(),
        store.collection("admissions").where("status","==","student_deleted").get()
      ]);
      const refs = [...rejected.docs,...deleted.docs];
      let removed = 0;
      for (let i=0; i<refs.length; i+=450) {
        const batch = store.batch();
        for (const doc of refs.slice(i,i+450)) batch.delete(doc.ref);
        await batch.commit();
        removed += Math.min(450, refs.length-i);
      }
      await audit(actor, action, String(removed));
      return json({ok:true,removed});
    }
    if (action === "application.reject") {
      needRole(actor, ["class_teacher","principal","assistant_principal","staff_manager"]);
      const ref = store.collection("admissions").doc(cleanText(body.id, 150));
      const snap = await ref.get();
      if (!snap.exists || !canManageHomeroom(actor,snap.data().grade)) return fail("আবেদন পাওয়া যায়নি");
      if (snap.data().status !== "pending") return fail("ইতিমধ্যে নিষ্পত্তি হয়েছে");
      await ref.update({ status: "rejected", reviewedBy: actor.uid, reviewedAt: iso() });
      await audit(actor, action, ref.id); return json({ ok: true });
    }
    if(action==="staff.attendance.clockIn"||action==="staff.attendance.clockOut"){
      needRole(actor,["teacher","class_teacher"]);
      const location=normalizeStaffLocation(body.location);
      if(!location)return fail("লোকেশন চালু করুন এবং নির্ভুল GPS অবস্থান দিন।");
      const schoolSettingsSnap=await store.collection("settings").doc("school").get();
      const geofenceCheck=checkStaffGeofence(location,schoolSettingsSnap.exists?schoolSettingsSnap.data():{});
      if(!geofenceCheck.ok)return fail(geofenceCheck.error,403);
      const date=dhakaDate(),key=date+"_"+actor.uid,ref=store.collection("staffAttendance").doc(key),now=iso();
      const result=await store.runTransaction(async tx=>{
        const snap=await tx.get(ref),old=snap.data()||{};
        if(action.endsWith("clockIn")){
          if(old.clockInAt)return {ok:false,status:409,error:"আজকের আগমনের সময় ইতিমধ্যে দেওয়া হয়েছে"};
          tx.set(ref,{uid:actor.uid,staffName:cleanText(actor.name,120),role:actor.role,date,
            clockInAt:now,clockInLocation:location,updatedAt:now},{merge:true});
        }else{
          if(!old.clockInAt)return {ok:false,status:409,error:"আগে আগমনের সময় দিতে হবে"};
          if(old.clockOutAt)return {ok:false,status:409,error:"আজকের প্রস্থানের সময় ইতিমধ্যে দেওয়া হয়েছে"};
          tx.update(ref,{clockOutAt:now,clockOutLocation:location,updatedAt:now});
        }
        return {ok:true};
      });
      if(!result.ok)return fail(result.error,result.status);
      await audit(actor,action,key);return json({ok:true,date});
    }
    if(action==="staff.leave.request"){
      needRole(actor,["teacher","class_teacher"]);
      const startDate=cleanText(body.startDate,10),endDate=cleanText(body.endDate,10);
      const days=leaveDayCount(startDate,endDate),year=Number(startDate.slice(0,4));
      const type=cleanText(body.type,20),reason=cleanText(body.reason,500);
      if(!days||Number(endDate.slice(0,4))!==year||!Number.isInteger(year)||year<2020||year>2100)
        return fail("একই বছরের মধ্যে সঠিক ছুটির তারিখ দিন (একই ক্যালেন্ডার বছরের মধ্যে)");
      if(!["casual","sick","earned","unpaid"].includes(type)||!reason)return fail("ছুটির ধরন ও কারণ লিখুন");
      const ref=store.collection("staffLeaveRequests").doc(),now=iso();
      const result=await store.runTransaction(async tx=>{
        const existing=await tx.get(store.collection("staffLeaveRequests").where("uid","==",actor.uid).limit(250));
        const overlap=existing.docs.some(doc=>{
          const item=doc.data();
          return ["pending","approved"].includes(item.status)&&item.startDate<=endDate&&item.endDate>=startDate;
        });
        if(overlap)return {ok:false,status:409,error:"এই সময়ের সঙ্গে মিলে যায় এমন একটি আবেদন আগে থেকেই আছে"};
        tx.create(ref,{uid:actor.uid,staffName:cleanText(actor.name,120),role:actor.role,year,startDate,endDate,days,type,reason,
          status:"pending",createdAt:now,updatedAt:now});
        return {ok:true};
      });
      if(!result.ok)return fail(result.error,result.status);
      await audit(actor,action,ref.id);return json({ok:true,id:ref.id,days});
    }
    if(action==="staff.leave.record"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const uid=cleanText(body.uid,128),startDate=cleanText(body.startDate,10),endDate=cleanText(body.endDate,10);
      const days=leaveDayCount(startDate,endDate),year=Number(startDate.slice(0,4)),reason=cleanText(body.reason,500);
      if(!uid||uid.includes("/")||!days||Number(endDate.slice(0,4))!==year||!Number.isInteger(year)||year<2020||year>2100||!reason)
        return fail("শিক্ষক, সঠিক তারিখ ও ছুটির কারণ যাচাই করুন");
      const user=await store.collection("users").doc(uid).get();
      if(!user.exists||user.data()?.active!==true||user.data()?.deleting||!["teacher","class_teacher"].includes(user.data()?.role))
        return fail("সক্রিয় শিক্ষক অ্যাকাউন্ট পাওয়া যায়নি",404);
      const ref=store.collection("staffLeaveRequests").doc(),now=iso();
      await ref.set({uid,staffName:cleanText(user.data()?.name,120),role:user.data()?.role,year,startDate,endDate,days,
        type:"casual",reason,status:"approved",createdAt:now,updatedAt:now,reviewedAt:now,reviewedBy:actor.uid,recordedBy:actor.uid});
      await audit(actor,action,ref.id);return json({ok:true,id:ref.id,days});
    }
    if(action==="staff.leave.delete"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const id=cleanText(body.id,140);
      if(!id||id.includes("/"))return fail("ছুটির রেকর্ড নির্বাচন করুন");
      const ref=store.collection("staffLeaveRequests").doc(id);
      const result=await store.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(!snap.exists)return {ok:false,status:404,error:"ছুটির রেকর্ড পাওয়া যায়নি"};
        const item=snap.data();
        if(item.status!=="approved")return {ok:false,status:409,error:"শুধু অনুমোদিত ছুটির রেকর্ড মুছে ফেলা যাবে"};
        tx.delete(ref);
        return {ok:true};
      });
      if(!result.ok)return fail(result.error,result.status);
      await audit(actor,action,id);return json({ok:true,id});
    }
    if(action==="staff.leave.balance.set"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const uid=cleanText(body.uid,128),year=Number(body.year),entitlementDays=Number(body.entitlementDays);
      if(!uid||uid.includes("/")||!Number.isInteger(year)||year<2020||year>2100||
         !Number.isInteger(entitlementDays)||entitlementDays<0||entitlementDays>365)return fail("শিক্ষক, বছর ও ০–৩৬৫ দিনের বরাদ্দ যাচাই করুন");
      const user=await store.collection("users").doc(uid).get();
      if(!user.exists||user.data()?.active!==true||!["teacher","class_teacher"].includes(user.data()?.role))
        return fail("সক্রিয় শিক্ষক অ্যাকাউন্ট পাওয়া যায়নি",404);
      const approved=await store.collection("staffLeaveRequests").where("uid","==",uid).limit(700).get();
      const used=approved.docs.map(d=>d.data()).filter(item=>item.year===year&&item.status==="approved"&&item.type!=="unpaid")
        .reduce((sum,item)=>sum+Number(item.days||0),0);
      if(entitlementDays<used)return fail("বরাদ্দ ব্যবহৃত ছুটির দিনের চেয়ে কম হতে পারবে না",409);
      const ref=store.collection("staffLeaveBalances").doc(year+"_"+uid),now=iso();
      await ref.set({uid,staffName:cleanText(user.data()?.name,120),year,entitlementDays,updatedAt:now,updatedBy:actor.uid},{merge:true});
      await audit(actor,action,uid+"_"+year);return json({ok:true});
    }
    if(action==="staff.leave.review"){
      needRole(actor,["principal","assistant_principal","staff_manager"]);
      const id=cleanText(body.id,140),status=body.status;
      if(!id||id.includes("/")||!["approved","rejected"].includes(status))return fail("আবেদন ও সিদ্ধান্ত সঠিকভাবে নির্বাচন করুন");
      const ref=store.collection("staffLeaveRequests").doc(id),now=iso();
      const result=await store.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(!snap.exists)return {ok:false,status:404,error:"ছুটির আবেদন পাওয়া যায়নি"};
        const item=snap.data();
        if(item.status!=="pending")return {ok:false,status:409,error:"এই আবেদন ইতিমধ্যে নিষ্পত্তি হয়েছে"};
        tx.update(ref,{status,reviewedAt:now,reviewedBy:actor.uid,updatedAt:now});
        return {ok:true};
      });
      if(!result.ok)return fail(result.error,result.status);
      await audit(actor,action,id);return json({ok:true});
    }
    if(action==="staff.leave.cancel"){
      needRole(actor,["teacher","class_teacher"]);
      const id=cleanText(body.id,140);
      if(!id||id.includes("/"))return fail("আবেদন নির্বাচন করুন");
      const ref=store.collection("staffLeaveRequests").doc(id);
      const result=await store.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(!snap.exists||snap.data()?.uid!==actor.uid)return {ok:false,status:404,error:"নিজের আবেদনটি পাওয়া যায়নি"};
        if(snap.data()?.status!=="pending")return {ok:false,status:409,error:"শুধু অপেক্ষমাণ আবেদন বাতিল করা যাবে"};
        tx.update(ref,{status:"cancelled",updatedAt:iso(),cancelledAt:iso()});return {ok:true};
      });
      if(!result.ok)return fail(result.error,result.status);
      await audit(actor,action,id);return json({ok:true});
    }
    if (action === "attendance.set") {
      needRole(actor, allowedStaff);
      const student = await studentFor(actor, cleanText(body.studentId, 100));
      const date = toAsciiDigits(cleanText(body.date, 15)), status = body.status;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !["present", "absent", "left_early"].includes(status)) return fail("তারিখ বা উপস্থিতি সঠিক নয়");
      const key = date + "_" + student.id;
      ctx.date=date;
      await store.collection("attendance").doc(key).set({
        studentId: student.id, studentName: student.name, grade: student.grade,
        date, status, note: cleanText(body.note, 250),
        updatedBy: actor.uid, updatedAt: iso()
      });
      let notification = null;
      if (status === "absent") {
        try {
          notification = await sendAbsenceNotification({ store, student, date });
        } catch {
          notification = { status: "failed", message: "হাজিরা সংরক্ষিত হয়েছে, কিন্তু বার্তা পাঠানোর চেষ্টা সম্পন্ন হয়নি।" };
        }
      }
      await audit(actor, action, key);
      return json({ ok: true, notification });
    }
    if (action === "exam.create") {
      needRole(actor, ["principal", "assistant_principal", "staff_manager"]);
      const name=cleanText(body.name,130);
      if(!name)return fail("পরীক্ষার নাম লিখুন");
      const raw=body.scopeGrade??"all";
      const scopeGrade=raw==="all"||raw===""?null:parseBanglaNumber(raw);
      if(scopeGrade!==null&&![6,7,8,9,10].includes(scopeGrade))return fail("সঠিক শ্রেণি নির্বাচন করুন");
      if(!["principal","assistant_principal","staff_manager"].includes(actor.role))return fail("পরীক্ষা তৈরি করার অনুমতি নেই",403);
      const ref=await store.collection("exams").add({name,scopeGrade,year:new Date().getFullYear(),
       published:false,publicationVersion:0,createdAt:iso(),createdBy:actor.uid});
      await audit(actor,action,ref.id);
      return json({ok:true,examId:ref.id,scopeGrade});
    }
    if(action==="exam.update"){
      needRole(actor,["principal","class_teacher","staff_manager"]);
      const id=cleanText(body.examId,150),name=cleanText(body.name,130);
      if(!id||id.includes("/")||!name)return fail("Select an exam and enter its name",400);
      const raw=body.scopeGrade??"all";
      const scopeGrade=raw==="all"||raw===""?null:parseBanglaNumber(raw);
      if(scopeGrade!==null&&![6,7,8,9,10].includes(scopeGrade))return fail("Invalid class",400);
      const ref=store.collection("exams").doc(id);
      const snap=await ref.get();
      if(!snap.exists||snap.data().deleted)return fail("Exam not found",404);
      if(!["principal","assistant_principal","staff_manager"].includes(actor.role))return fail("পরীক্ষার নাম বা তথ্য সম্পাদনার অনুমতি নেই",403);
      if((snap.data().scopeGrade??null)!==scopeGrade){
       const existing=await store.collection("marks").where("examId","==",id).limit(1).get();
       if(!existing.empty)return fail("Cannot change exam class after marks have been entered. You can still rename it.",409);
      }
      await ref.update({name,scopeGrade,updatedAt:iso(),updatedBy:actor.uid});
      await audit(actor,action,id);
      return json({ok:true,examId:id});
    }
    if(action==="exam.delete"){
      needRole(actor,["principal","staff_manager"]);
      const id=cleanText(body.examId,150);
      if(!id||id.includes("/")||body.confirmed!==true)return fail("Select and confirm an exam to remove",400);
      const ref=store.collection("exams").doc(id);
      await store.runTransaction(async tx=>{
       const old=await tx.get(ref);
       if(!old.exists||old.data()?.deleted)throw Object.assign(Error("Exam not found"),{status:404});
       tx.update(ref,{deleted:true,published:false,deletedAt:iso(),deletedBy:actor.uid,
        publicationVersion:FieldValue.increment(1),updatedAt:iso()});
      });
      // Archive instead of physically erasing marks, for accidental-deletion recovery.
      await audit(actor,action,id);
      return json({ok:true,examId:id,archived:true});
    }
    if(action==="result.publish"){
      needRole(actor,["principal","staff_manager"]);
      const examId=cleanText(body.examId,150),studentId=cleanText(body.studentId,150);
      if(!examId||!studentId||examId.includes("/")||studentId.includes("/"))
       return fail("পরীক্ষা ও শিক্ষার্থী নির্বাচন করুন");
      const [examSnap,studentSnap,studentMarksSnap]=await Promise.all([
       store.collection("exams").doc(examId).get(),store.collection("students").doc(studentId).get(),
       store.collection("marks").where("examId","==",examId).where("studentId","==",studentId).limit(100).get()
      ]);
      if(!examSnap.exists||examSnap.data()?.deleted||!studentSnap.exists||studentSnap.data()?.deleting)return fail("Exam or student not found",404);
      if(!examStudents(examSnap.data(),[{id:studentSnap.id,...studentSnap.data()}],asDocs(studentMarksSnap)).length)return fail("এই পরীক্ষা শিক্ষার্থীর শ্রেণির জন্য নয়",409);
      const published=body.published===true;
      if(published&&!body.allowIncomplete){
       const subjects=await store.collection("marks").where("examId","==",examId).limit(5000).get();
       const own=asDocs(subjects).filter(x=>x.studentId===studentId);
       const audit=auditExamScores([{id:studentId,...studentSnap.data()}],own);
       if(audit.incompleteCount)return json({error:"এই শিক্ষার্থীর কিছু বিষয়ের নম্বর দেওয়া হয়নি",audit},409);
      }
      const ref=store.collection("resultPublications").doc(publicationKey(examId,studentId));
      await ref.set({examId,studentId,published,publicationVersion:examSnap.data()?.publicationVersion||0,
       updatedAt:iso(),updatedBy:actor.uid},{merge:true});
      await audit(actor,action,ref.id);
      return json({ok:true,published});
    }
    if (action === "exam.publish") {
      needRole(actor,["principal","staff_manager"]);
      const ref = store.collection("exams").doc(cleanText(body.examId, 150));
      const examSnap=await ref.get();
      if(!examSnap.exists||examSnap.data()?.deleted)return fail("Exam not found",404);
      if(body.published===true&&!body.allowIncomplete){
       const [rosterSnap,marksSnap]=await Promise.all([
        store.collection("students").limit(950).get(),
        store.collection("marks").where("examId","==",ref.id).limit(5000).get()
       ]);
       const audit=auditExamScores(examStudents(examSnap.data(),asDocs(rosterSnap),asDocs(marksSnap)),asDocs(marksSnap));
       if(audit.incompleteCount)return json({error:"কিছু শিক্ষার্থীর নম্বর অসম্পূর্ণ; আগে Preview দেখুন",audit},409);
      }
      // Advance the version so "publish all" also supersedes earlier per-student hides.
      await ref.update({published:!!body.published,publicationVersion:FieldValue.increment(1),updatedAt:iso()});
      await audit(actor, action, ref.id); return json({ ok: true });
    }
    if (action === "marks.set") {
      needRole(actor, allowedStaff);
      const student = await studentForMarks(actor, cleanText(body.studentId, 120));
      const examId = cleanText(body.examId, 150), subjectId = cleanText(body.subjectId, 80);
      ctx.marksGrades=[student.grade];
      if(!canManageSubject(actor,student,subjectId))return fail("এই বিষয় বা শ্রেণির নম্বর দেওয়ার অনুমতি নেই",403);
      
      const exam = await store.collection("exams").doc(examId).get();
      if (!exam.exists||exam.data()?.deleted) return fail("Exam not found",404);
      if(!examAppliesToStudent(exam.data(),student))return fail("এই পরীক্ষা শিক্ষার্থীর শ্রেণির জন্য নয়",409);
      const publication = await store.collection("resultPublications").doc(publicationKey(examId, student.id)).get();
      if (resultIsPublished(exam.data(), publication.exists ? publication.data() : null)) return fail(PUBLISHED_LOCK_MESSAGE, 409);
      const scores = Object.fromEntries(Object.entries(body.scores||{}).map(([part,value])=>[part,parseBanglaNumber(value)]));
      validateMarkForStudent(student, subjectId, scores);
      const key = examId + "_" + student.id + "_" + subjectId;
      await store.collection("marks").doc(key).set({
        examId, studentId: student.id, subjectId, scores, grade: student.grade,
        updatedBy: actor.uid, updatedAt: iso()
      });
      await audit(actor, action, key);
      await refreshMarkSummaries(store,actor,examId,[student],[{studentId:student.id,subjectId,scores,replace:true}]).catch(e=>console.error("Mark summary:",e?.message));
      return json({ ok: true });
    }
    if (action === "marks.batch") {
      needRole(actor,allowedStaff);
      const examId=cleanText(body.examId,150),entries=body.entries;
      if(!Array.isArray(entries)||!entries.length||entries.length>50)return fail("সর্বোচ্চ ৫০টি নম্বর রেকর্ড একবারে সংরক্ষণ করা যাবে");
      const examSnap=await store.collection("exams").doc(examId).get();
      if(!examSnap.exists||examSnap.data()?.deleted)return fail("Exam not found",404);
      const ids=[...new Set(entries.map(e=>cleanText(e?.studentId,120)))];
      if(ids.some(id=>!id||id.includes("/")))return fail("শিক্ষার্থী সঠিক নয়");
      // Published results (whole exam or individual) are locked for everyone.
      const pubSnaps=await store.getAll(...ids.map(id=>store.collection("resultPublications").doc(publicationKey(examId,id))));
      const lockedIds=publishedStudentIds(examSnap.data(),pubSnaps.filter(s=>s.exists).map(s=>s.data()),ids);
      if(lockedIds.size)return fail(PUBLISHED_LOCK_MESSAGE,409);
      const snaps=await store.getAll(...ids.map(id=>store.collection("students").doc(id)));
      const studentMap=new Map(snaps.filter(s=>s.exists&&!s.data()?.deleting).map(s=>[s.id,{id:s.id,...s.data()}]));
      const batch=store.batch(),used=new Set(),now=iso();
      for(const entry of entries){
        const student=studentMap.get(cleanText(entry?.studentId,120));
        const subjectId=cleanText(entry?.subjectId,80);
        if(!student)return fail("নম্বর দেওয়ার জন্য শিক্ষার্থী পাওয়া যায়নি",404);
        if(!examAppliesToStudent(examSnap.data(),student))return fail("এই পরীক্ষা শিক্ষার্থীর শ্রেণির জন্য নয়",409);
        if(!canManageSubject(actor,student,subjectId))return fail("এই শ্রেণি বা বিষয়ে নম্বর দেওয়ার অনুমতি নেই",403);
        const subject=getStudentSubjects(student).find(s=>s.id===subjectId);
        if(!subject)return fail(student.name+" এর জন্য বিষয়টি প্রযোজ্য নয়");
        const key=examId+"_"+student.id+"_"+subjectId;
        if(used.has(key))return fail("একই বিষয়ের নম্বর একাধিকবার পাঠানো হয়েছে");
        used.add(key);
        const scores=validatePartialMarkForStudent(student,subjectId,entry.scores);
        batch.set(store.collection("marks").doc(key),{examId,studentId:student.id,subjectId,scores,grade:student.grade,updatedBy:actor.uid,updatedAt:now},{merge:true});
      }
      await batch.commit();
      ctx.marksGrades=[...studentMap.values()].map(s=>s.grade);
      await audit(actor,action,examId+" ("+entries.length+")");
      const changed=[...new Set(entries.map(e=>cleanText(e?.studentId,120)))].map(id=>studentMap.get(id));
      const changes=entries.map(e=>({studentId:cleanText(e?.studentId,120),subjectId:cleanText(e?.subjectId,80),
        scores:validatePartialMarkForStudent(studentMap.get(cleanText(e?.studentId,120)),cleanText(e?.subjectId,80),e.scores)}));
      const gpaByStudent=await refreshMarkSummaries(store,actor,examId,changed,changes)
        .catch(e=>{console.error("Mark summary:",e?.message);return null});
      return json({ok:true,count:entries.length,gpaByStudent});
    }
    if (action === "ledger.add") {
      needRole(actor,["principal", "class_teacher","staff_manager"]);
      const type = body.type, amount = parseBanglaNumber(body.amount), grade = parseBanglaNumber(body.grade),
        description = cleanText(body.description, 250);
      if (!["income", "expense"].includes(type) || !Number.isFinite(amount) || amount <= 0 || amount > 10000000 ||
          !validGrade(grade) || !description) return fail("হিসাবের তথ্য যাচাই করুন");
      if (!visible(actor, { grade })) return fail("নিজের শ্রেণির হিসাবেই পরিবর্তন করতে পারবেন", 403);
      const ref = await store.collection("ledger").add({
        type, amount, grade, description, createdBy: actor.uid, createdAt: iso()
      });
      await audit(actor, action, ref.id); return json({ ok: true });
    }
    if (action === "student.dues") {
      needRole(actor,["principal", "class_teacher","staff_manager"]);
      const student = await studentFor(actor, cleanText(body.studentId, 120));
      const amount = parseBanglaNumber(body.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) return fail("সঠিক পাওনা দিন");
      await store.collection("students").doc(student.id).update({ due: amount, dueUpdatedAt: iso() });
      await audit(actor, action, student.id); return json({ ok: true });
    }
    if (action === "student.subjects") {
      needRole(actor,["principal", "class_teacher","staff_manager"]);
      const student = await studentFor(actor, cleanText(body.studentId, 120));
      if (student.grade < 9) return fail("শুধু ৯ম ও ১০ম শ্রেণির জন্য");
      const group=body.group||student.group, choice=body.optionalId, elective=body.elective||student.elective;
      let subjectFields;
      try{subjectFields=fourthSubjectSelection(group,choice,elective)}
      catch{return fail("বিভাগ অনুযায়ী শুধু সঠিক ৪র্থ বিষয় নির্বাচন করুন",400)}
      const subjects=getStudentSubjects({...student,group,...subjectFields});
      if(!subjects.some(s=>s.id===choice))return fail("এই শিক্ষার্থীর ৪র্থ বিষয়টি প্রযোজ্য নয়",400);
      await store.collection("students").doc(student.id).update({group,...subjectFields,updatedAt:iso(),updatedBy:actor.uid});
      await audit(actor, action, student.id); return json({ ok: true });
    }
    if (action === "payment.verify") {
      needRole(actor,["principal","staff_manager"]);
      const ref = store.collection("admissions").doc(cleanText(body.id, 150));
      if (!(await ref.get()).exists) return fail("আবেদন পাওয়া যায়নি");
      await ref.update({ paymentStatus: "verified_manually", paymentVerifiedBy: actor.uid, paymentVerifiedAt: iso() });
      await audit(actor, action, ref.id); return json({ ok: true });
    }
    return fail("অজানা অ্যাকশন");
  } catch (e) {
    if (createdUid) { try { await adminAuth().deleteUser(createdUid); } catch {} }
    return handleError(e);
  }
}