// Per exam and class, one Firestore document keeps each student's scores and totals:
//   markSummaries/{examId}_{grade} = {examId, grade, built, students: {studentId: entry}}
// Saving marks then reads this one document instead of the class's marks, and still
// returns up-to-date GPA and rank. Server-only: Firestore rules deny clients.
import {buildCohortRankings} from "./result-metrics.js";
import {failedSubjectCount} from "./result-display.js";
import {studentVisibleForTeaching} from "./staff-permissions.js";

export const summaryId=(examId,grade)=>examId+"_"+Number(grade);

/** Fields for ranking and teacher visibility, plus the student's scores by subject. */
export function summaryEntry(student,report,scores){
 if(!report)return null;
 const text=v=>typeof v==="string"?v:"";
 return {
  grade:Number(student.grade),group:text(student.group),roll:Number(student.roll)||0,
  elective:text(student.elective),fourthSubject:text(student.fourthSubject),
  optionalId:text(student.optionalId),optionalSubject:text(student.optionalSubject),
  total:Number(report.total)||0,complete:!!report.complete,passed:!!report.passed,
  gpa:report.gpa??null,withoutFourthGpa:report.withoutFourthGpa??null,
  failedSubjectCount:failedSubjectCount(report),
  ...(scores&&typeof scores==="object"?{scores}:{})
 };
}

/** Apply saved changes to a student's scores. Batch saves merge parts, marks.set replaces. */
export function applyScoreChanges(scores={},changes=[]){
 const next={...scores};
 for(const change of changes)next[change.subjectId]=change.replace?{...change.scores}:{...(next[change.subjectId]||{}),...change.scores};
 return next;
}

const studentOf=(id,entry)=>({id,grade:entry.grade,group:entry.group,roll:entry.roll,
 elective:entry.elective,fourthSubject:entry.fourthSubject,optionalId:entry.optionalId,optionalSubject:entry.optionalSubject});

/** GPA and rank for every student this actor may see, from the summary map. */
export function gpaFromSummary(actor,students={}){
 const entries=Object.entries(students||{}).filter(([,entry])=>entry&&typeof entry==="object");
 const rankings=buildCohortRankings(entries.map(([id,entry])=>({student:studentOf(id,entry),report:entry})));
 const out={};
 for(const [id,entry] of entries){
  if(!studentVisibleForTeaching(actor,studentOf(id,entry)))continue;
  out[id]={gpa:entry.gpa,withoutFourthGpa:entry.withoutFourthGpa,complete:entry.complete,
   failedSubjectCount:entry.failedSubjectCount,...rankings[id]};
 }
 return out;
}

/** Student fields kept in a summary entry (no contact details), as a student object. */
export function summaryStudent(id,entry){
 return {id,name:entry.name||"",grade:entry.grade,group:entry.group,roll:entry.roll,elective:entry.elective,
  fourthSubject:entry.fourthSubject,optionalId:entry.optionalId,optionalSubject:entry.optionalSubject};
}
