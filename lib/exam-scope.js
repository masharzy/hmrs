import {gradeLabel} from "./bangla-numbers.js";
/** Legacy exams without a scope apply to all classes. */
export function examScopeGrade(exam){
 const value=exam?.scopeGrade;
 return Number.isInteger(Number(value))&&[6,7,8,9,10].includes(Number(value))?Number(value):null;
}
export function examAppliesToGrade(exam,grade){
 const scope=examScopeGrade(exam);
 return scope===null||scope===Number(grade);
}
/** A student promoted after an exam remains eligible for the original class. */
export function examAppliesToStudent(exam,student){
 const scope=examScopeGrade(exam);
 if(scope===null)return true;
 const promotedFrom=Number(student?.promotedFrom);
 const createdAt=Date.parse(exam?.createdAt||"");
 const promotedAt=Date.parse(student?.promotedAt||"");
 if(Number.isFinite(createdAt)&&Number.isFinite(promotedAt))
  return createdAt<promotedAt?promotedFrom===scope:Number(student?.grade)===scope;
 // Older records without timestamps: current class wins when it matches;
 // otherwise the immediately previous class is the best available history.
 if(Number(student?.grade)===scope)return true;
 return Number.isInteger(promotedFrom)&&[6,7,8,9,10].includes(promotedFrom)&&promotedFrom===scope;
}
export function examScopeLabel(exam){
 const grade=examScopeGrade(exam);
 return grade===null?"সব শ্রেণি":gradeLabel(grade);
}
/** Calculate results using exam-time grade; marks retain their grade at entry. */
export function examStudents(exam,students,marks=[]){
 const scope=examScopeGrade(exam);
 const markGrades=new Map();
 for(const mark of marks||[]){
  const grade=Number(mark.grade);
  if(mark.studentId&&Number.isInteger(grade)&&[6,7,8,9,10].includes(grade)){
   const set=markGrades.get(mark.studentId)||new Set();
   set.add(grade);markGrades.set(mark.studentId,set);
  }
 }
 return (students||[]).filter(student=>{
  if(student.deleting)return false;
  if(scope===null)return true;
  return examAppliesToStudent(exam,student)||markGrades.get(student.id)?.has(scope);
 }).map(student=>{
  if(scope===null||Number(student.grade)===scope)return student;
  const hasHistoricalMarks=markGrades.get(student.id)?.has(scope);
  return (Number(student.promotedFrom)===scope||hasHistoricalMarks)
   ?{...student,grade:scope,examGrade:scope}:student;
 });
}