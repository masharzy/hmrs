// Conditional reads (like HTTP ETags) for dashboard data.
//
// Each slice of data has a small Firestore document `dataVersions/{key}` holding a
// random token that changes on every write to that slice. A browser keeps the data
// it loaded together with the tokens it was built from, and sends the tokens back.
// When nothing changed the server answers "not modified" after reading only those
// few version documents, instead of re-reading students and marks.
//
// Keys never contain "/" so they are valid document ids.
export const K={
 students:"students",exams:"exams",marks:"marks",admissions:"admissions",ledger:"ledger",
 notices:"notices",routines:"routines",settings:"settings",users:"users",staff:"staff",
 publicationsAll:"publications",
 attendance:date=>"att~"+date,
 examMarks:examId=>"mx~"+examId,
 classMarks:(examId,grade)=>"mc~"+examId+"~"+Number(grade),
 publications:examId=>"pub~"+examId
};

const safeId=value=>typeof value==="string"&&value.length>0&&value.length<=150&&!value.includes("/");
const safeDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||""));

/** Version keys a dashboard section depends on, or null when it is not cached. */
export function sectionKeys(section,{date,examId,includeMarks,today}={}){
 const exam=safeId(examId)?examId:"";
 switch(section){
  case "overview":return safeDate(today)?[K.students,K.admissions,K.attendance(today)]:null;
  case "students":return [K.students,K.admissions];
  case "admissions":return [K.admissions];
  case "attendance":return safeDate(date)?[K.students,K.attendance(date)]:null;
  case "exams":return [K.exams,K.students,...(exam?[K.marks,K.examMarks(exam)]:[])];
  case "marks":return [K.students,K.exams,...(includeMarks&&exam?[K.marks,K.examMarks(exam)]:[])];
  case "staff-attendance":case "staff-leave":return [K.staff,K.users,K.settings];
  case "finance":return [K.students,K.ledger];
  case "notices":return [K.notices];
  case "routines":return [K.routines];
  case "settings":return [K.settings];
  // Students and guardians: published results change only when results are published,
  // exams change, or broad student/marks changes happen.
  case "results":return [K.exams,K.publicationsAll,K.students,K.marks];
  default:return null;
 }
}

/** Version keys for the marks register: one class, or the whole exam. */
export function marksKeys(examId,grade){
 return [K.students,K.exams,K.marks,K.publications(examId),
  ...(grade!==null&&grade!==undefined?[K.classMarks(examId,grade)]:[K.examMarks(examId)])];
}

// Anything that is not listed invalidates the broad slices, so a forgotten action
// can only cause an extra read, never stale data.
const BROAD=[K.students,K.exams,K.marks,K.admissions,K.users,K.ledger,K.staff,K.publicationsAll];

/** Version keys a successful portal action changes. `ctx` carries ids the action used. */
export function actionKeys(action,body={},ctx={}){
 const examId=safeId(body.examId)?body.examId:"";
 if(action==="marks.batch"||action==="marks.set"){
  if(!examId)return [K.marks];
  return [K.examMarks(examId),...[...new Set(ctx.marksGrades||[])].map(g=>K.classMarks(examId,g))];
 }
 if(action==="attendance.set")return safeDate(ctx.date)?[K.attendance(ctx.date)]:[K.students];
 if(action==="result.publish")return examId?[K.publications(examId),K.publicationsAll]:[K.exams,K.publicationsAll];
 if(action==="exam.publish")return examId?[K.exams,K.publications(examId),K.publicationsAll]:[K.exams,K.publicationsAll];
 if(action.startsWith("exam."))return [K.exams,K.marks,K.publicationsAll];
 if(action.startsWith("student.")||action==="pin.change")return [K.students,K.marks,K.admissions,K.users];
 if(action.startsWith("application."))return [K.admissions,K.students,K.users];
 if(action.startsWith("payment."))return [K.admissions,K.students,K.ledger];
 if(action.startsWith("ledger."))return [K.ledger];
 if(action.startsWith("notice."))return [K.notices];
 if(action.startsWith("routine."))return [K.routines];
 if(action.startsWith("settings."))return [K.settings];
 if(action.startsWith("account."))return [K.users,K.students,K.staff];
 if(action.startsWith("staff."))return [K.staff];
 if(action.startsWith("guardian."))return [K.users,K.students];
 if(action==="whatsapp.principal.send")return [];
 return BROAD;
}

/** True when the browser's tokens match the current ones exactly. */
export function sameVersions(known,current){
 if(!known||typeof known!=="object"||!current)return false;
 const keys=Object.keys(current);
 return keys.length===Object.keys(known).length&&keys.every(key=>known[key]===current[key]);
}

/** Parse the `v` query parameter (JSON of key → token). Returns null if absent or bad. */
export function parseKnownVersions(raw){
 if(!raw||raw.length>4000)return null;
 try{
  const value=JSON.parse(raw);
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  return Object.fromEntries(Object.entries(value).filter(([k,v])=>typeof k==="string"&&typeof v==="string").slice(0,40));
 }catch{return null}
}

/**
 * The marks edit gate (dataVersions/gate) mirrors the tokens that decide whether a
 * signed edit ticket is still valid: accounts, students, exams and each exam's
 * publications. A save reads only this one document (see lib/marks-ticket.js).
 */
export function gatePatch(tokens){
 const patch={};
 for(const [key,token] of Object.entries(tokens)){
  if(key==="users"||key==="students"||key==="exams")patch[key]=token;
  else if(key.startsWith("pub~"))(patch.pubs??={})[key.slice(4)]=token;
 }
 return patch;
}

