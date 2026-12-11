// Marks autosave for one class, in one Firestore transaction.
//
// Reads (fixed, whatever the number of cells): the exam, the class summary and three
// version documents. The summary already holds each student's subject fields, scores
// and publication state, so student and publication documents are read only when the
// summary is out of date (a student or a publication changed since it was built).
//
// Writes: the marks, the summary entries of the changed students, and the class and
// exam version tokens. Everything commits together, so the summary can never drift
// from the marks, and two teachers saving the same class are serialised.
import {evaluateTranscript,getStudentSubjects,validatePartialMarkForStudent} from "./academic.js";
import {canManageSubject} from "./staff-permissions.js";
import {examAppliesToStudent} from "./exam-scope.js";
import {publicationKey,publishedStudentIds,PUBLISHED_LOCK_MESSAGE} from "./result-publication.js";
import {summaryId,summaryEntry,gpaFromSummary,applyScoreChanges} from "./mark-summary.js";
import {K} from "./data-version-keys.js";

const fail=(message,status=400)=>Object.assign(Error(message),{status});
const tokenOf=snap=>snap.exists?String(snap.data()?.v||"0"):"0";
const clean=(value,max)=>typeof value==="string"?value.trim().slice(0,max):"";

/** Student fields the summary keeps for validation (no contact details). */
export function summaryStudent(id,entry){
 return {id,name:entry.name||"",grade:entry.grade,group:entry.group,roll:entry.roll,elective:entry.elective,
  fourthSubject:entry.fourthSubject,optionalId:entry.optionalId,optionalSubject:entry.optionalSubject};
}

export async function saveClassMarks({store,actor,examId,grade,entries,knownVersions={},newToken,now}){
 if(!Array.isArray(entries)||!entries.length||entries.length>50)throw fail("সর্বোচ্চ ৫০টি নম্বর রেকর্ড একবারে সংরক্ষণ করা যাবে");
 const ids=[...new Set(entries.map(e=>clean(e?.studentId,120)))];
 if(ids.some(id=>!id||id.includes("/")))throw fail("শিক্ষার্থী সঠিক নয়");
 const versions=store.collection("dataVersions");
 const refs={
  exam:store.collection("exams").doc(examId),
  summary:store.collection("markSummaries").doc(summaryId(examId,grade)),
  students:versions.doc(K.students),
  publications:versions.doc(K.publications(examId)),
  classMarks:versions.doc(K.classMarks(examId,grade)),
  examMarks:versions.doc(K.examMarks(examId))
 };
 return store.runTransaction(async tx=>{
  const [examSnap,summarySnap,studentsVer,pubVer,classVer]=await tx.getAll(refs.exam,refs.summary,refs.students,refs.publications,refs.classMarks);
  if(!examSnap.exists||examSnap.data()?.deleted)throw fail("Exam not found",404);
  const exam=examSnap.data();
  const summary=summarySnap.exists?summarySnap.data():{};
  const stored=summary.built&&summary.students&&typeof summary.students==="object"?summary.students:{};
  const trusted=!!summary.built&&summary.builtFor?.students===tokenOf(studentsVer)&&summary.builtFor?.publications===tokenOf(pubVer)&&
   ids.every(id=>stored[id]&&Number(stored[id].grade)===Number(grade)&&stored[id].scores);

  let students,publications;
  if(trusted){
   students=new Map(ids.map(id=>[id,summaryStudent(id,stored[id])]));
   publications=ids.map(id=>summary.publications?.[id]).filter(Boolean);
  }else{
   const snaps=await tx.getAll(...ids.map(id=>store.collection("students").doc(id)),
    ...ids.map(id=>store.collection("resultPublications").doc(publicationKey(examId,id))));
   const studentSnaps=snaps.slice(0,ids.length),pubSnaps=snaps.slice(ids.length);
   students=new Map(studentSnaps.filter(s=>s.exists&&!s.data()?.deleting).map(s=>[s.id,{id:s.id,...s.data()}]));
   publications=pubSnaps.filter(s=>s.exists).map(s=>s.data());
  }
  if(publishedStudentIds(exam,publications,ids).size)throw fail(PUBLISHED_LOCK_MESSAGE,409);

  // Validate every cell before writing anything.
  const changes=[],used=new Set();
  for(const entry of entries){
   const student=students.get(clean(entry?.studentId,120));
   const subjectId=clean(entry?.subjectId,80);
   if(!student)throw fail("নম্বর দেওয়ার জন্য শিক্ষার্থী পাওয়া যায়নি",404);
   if(Number(student.grade)!==Number(grade))throw fail("শিক্ষার্থী এই শ্রেণির নয়",409);
   if(!examAppliesToStudent(exam,student))throw fail("এই পরীক্ষা শিক্ষার্থীর শ্রেণির জন্য নয়",409);
   if(!canManageSubject(actor,student,subjectId))throw fail("এই শ্রেণি বা বিষয়ে নম্বর দেওয়ার অনুমতি নেই",403);
   if(!getStudentSubjects(student).some(s=>s.id===subjectId))throw fail((student.name||"শিক্ষার্থী")+" এর জন্য বিষয়টি প্রযোজ্য নয়");
   const key=examId+"_"+student.id+"_"+subjectId;
   if(used.has(key))throw fail("একই বিষয়ের নম্বর একাধিকবার পাঠানো হয়েছে");
   used.add(key);
   let scores;
   try{scores=validatePartialMarkForStudent(student,subjectId,entry.scores)}catch(e){throw fail(e.message)}
   changes.push({key,student,subjectId,scores,studentId:student.id});
  }

  // Current scores of the changed students: from the summary while it is up to date,
  // otherwise from their marks (other writers, such as imports, do not update it).
  const current=new Map();
  const missing=[...students.values()].filter(s=>!trusted||!stored[s.id]?.scores);
  for(let i=0;i<missing.length;i+=30){
   const chunk=missing.slice(i,i+30).map(s=>s.id);
   const snap=await tx.get(store.collection("marks").where("examId","==",examId).where("studentId","in",chunk));
   for(const doc of snap.docs){
    const m=doc.data();
    if(!current.has(m.studentId))current.set(m.studentId,{});
    current.get(m.studentId)[m.subjectId]=m.scores||{};
   }
  }

  // Writes.
  for(const change of changes)
   tx.set(store.collection("marks").doc(change.key),{examId,studentId:change.studentId,subjectId:change.subjectId,
    scores:change.scores,grade:change.student.grade,updatedBy:actor.uid,updatedAt:now},{merge:true});
  const patch={},next={...stored};
  for(const student of students.values()){
   const own=changes.filter(c=>c.studentId===student.id);
   const before=(trusted&&stored[student.id]?.scores)||current.get(student.id)||{};
   const scores=applyScoreChanges(before,own);
   let report=null;
   try{report=evaluateTranscript(student,scores)}catch{}
   const entry=summaryEntry(student,report,scores);
   if(!entry)continue;
   const withName={...entry,name:student.name||""};
   next[student.id]=withName;
   // Up to date: write only the changed subjects (merge keeps other subjects, which another
   // teacher may have saved). Rebuilt from marks: replace the student's whole entry.
   patch[student.id]=trusted?{...withName,scores:Object.fromEntries(own.map(c=>[c.subjectId,scores[c.subjectId]]))}:withName;
  }
  // Field paths are written as plain strings, so only use them for simple ids (Firestore auto ids).
  const simpleIds=Object.keys(patch).every(id=>/^[A-Za-z0-9_]+$/.test(id));
  if(trusted||!simpleIds)tx.set(refs.summary,{examId,grade:Number(grade),students:patch,updatedAt:now},{merge:true});
  else tx.set(refs.summary,{examId,grade:Number(grade),students:patch,updatedAt:now},
   {mergeFields:["examId","grade","updatedAt",...Object.keys(patch).map(id=>"students."+id)]});
  const classToken=newToken(),examToken=newToken();
  tx.set(refs.classMarks,{v:classToken,at:now});
  tx.set(refs.examMarks,{v:examToken,at:now});

  const ranked=gpaFromSummary(actor,summary.built?next:Object.fromEntries([...students.keys()].map(id=>[id,next[id]])));
  const gpaByStudent=summary.built?ranked:Object.fromEntries(Object.entries(ranked).map(([id,v])=>[id,{...v,rank:null,rankOf:null,meritRank:null,meritOf:null}]));
  const classKey=K.classMarks(examId,grade);
  const adopted=knownVersions?.[classKey]===tokenOf(classVer)?{[classKey]:classToken}:{};
  return {count:changes.length,gpaByStudent,versions:adopted,trusted};
 });
}
