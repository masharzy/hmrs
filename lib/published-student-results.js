import "server-only";
import {evaluateTranscript} from "./academic.js";
import {buildClassResultMetrics} from "./result-metrics.js";
import {resultIsPublished} from "./result-publication.js";
import {examAppliesToStudent} from "./exam-scope.js";
import {createTtlCache,gradeValues} from "./ttl-cache.js";
const asDocs=snap=>snap.docs.map(d=>({id:d.id,...d.data()}));

// On result day every student of a class asks for the same class marks and
// roster. Published marks are locked, so a short per-instance cache is safe and
// turns "class size x class marks" reads into one read per class per instance.
const CLASS_TTL_MS=5*60*1000;
const classMarksCache=createTtlCache({ttlMs:CLASS_TTL_MS,maxEntries:100});
const rosterCache=createTtlCache({ttlMs:CLASS_TTL_MS,maxEntries:20});

function classMarks(store,examId,grade){
 return classMarksCache.getOrLoad(examId+"|"+grade,async()=>asDocs(
  await store.collection("marks").where("examId","==",examId).where("grade","in",gradeValues(grade)).limit(5000).get()
 ));
}
function classRoster(store,grade){
 return rosterCache.getOrLoad(String(grade),async()=>asDocs(
  await store.collection("students").where("grade","==",grade).limit(900).get()
 ));
}

export async function getPublishedStudentResults(student,store){
 const grade=Number(student.grade);
 const [examsSnap,pubsSnap,ownSnap,roster]=await Promise.all([
  store.collection("exams").orderBy("createdAt","desc").limit(50).get(),
  store.collection("resultPublications").where("studentId","==",student.id).limit(100).get(),
  store.collection("marks").where("studentId","==",student.id).limit(1000).get(),
  classRoster(store,grade)
 ]);
 const publications=new Map(asDocs(pubsSnap).map(p=>[p.examId,p]));
 const exams=asDocs(examsSnap).filter(exam=>!exam.deleted&&examAppliesToStudent(exam,student)&&resultIsPublished(exam,publications.get(exam.id)));
 const own=asDocs(ownSnap);
 const group=grade>=9?student.group:"";
 const cohort=roster.filter(s=>grade<9||s.group===group);
 const results=await Promise.all(exams.map(async exam=>{
  const ownExamMarks=own.filter(m=>m.examId===exam.id);
  const marksMap=Object.fromEntries(ownExamMarks.map(m=>[m.subjectId,m.scores]));
  const result=evaluateTranscript(student,marksMap);
  // Only this class's marks are needed for the class highs and rank. Marks keep
  // the grade they were entered in, so use that grade for exams from before a promotion.
  const examGrade=Number(ownExamMarks.find(m=>Number.isInteger(Number(m.grade)))?.grade??grade);
  // Public response contains only aggregate highs and rank; never peer marks or names.
  const metrics=buildClassResultMetrics(student,cohort,await classMarks(store,exam.id,examGrade));
  return {exam,result,metrics,marks:marksMap};
 }));
 return results;
}
