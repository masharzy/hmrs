/**
 * School academic rules. These rules implement the provided HMRS policy,
 * not a claim of automatic Bangladesh board certification.
 * All percentages are inclusive at 33%, consistent with the supplied grade table.
 */
import { parseBanglaNumber } from "./bangla-numbers.js";

export const GRADE_SCALE = [
  { min: 80, letter: "A+", point: 5 },
  { min: 70, letter: "A", point: 4 },
  { min: 60, letter: "A-", point: 3.5 },
  { min: 50, letter: "B", point: 3 },
  { min: 40, letter: "C", point: 2 },
  { min: 33, letter: "D", point: 1 },
  { min: 0, letter: "F", point: 0 }
];

/*
 * Passing rule (school policy, matching board practice):
 *  - Only two written-exam components are pass-checked: written ("cq") and MCQ.
 *    Short-answer / descriptive / financial-statement marks are entered inside
 *    the written component; they are never pass-checked separately.
 *  - Practical subjects additionally pass-check the practical component.
 *  - Each component needs 33% (board-rounded: 70→23, 30→10, 50→17, 25→8).
 *  - Paired papers (Bangla 1st+2nd) are pass-checked per section across both
 *    papers (written total vs written minimum, MCQ total vs MCQ minimum).
 * Mark splits follow NCTB 2025 (classes 6–8) and SSC 2026/2027 documents.
 */
const theory = (id, name) => ({ id, name, max: 100, parts: [
  { key: "cq", label: "লিখিত (সৃজনশীল + সংক্ষিপ্ত)", max: 70, pass: 23 },
  { key: "mcq", label: "বহুনির্বাচনী (MCQ)", max: 30, pass: 10 }
] });
// Old class 6–8 records stored only one "total" number per subject.
const legacyTotal = max => [{ key: "total", label: "মোট নম্বর (পুরোনো)", max }];
const practical = (id, name) => ({ id, name, max: 100, parts: [
  { key: "cq", label: "লিখিত (সৃজনশীল + সংক্ষিপ্ত)", max: 50, pass: 17 },
  { key: "mcq", label: "বহুনির্বাচনী (MCQ)", max: 25, pass: 8 },
  { key: "practical", label: "ব্যবহারিক", max: 25, pass: 8 }
] });
const language = (id, name, lower = false) => ({
  id, name, max: lower ? 150 : 200,
  parts: lower
    ? [{ key: "first", label: "১ম পত্র", max: 100 }, { key: "second", label: "২য় পত্র", max: 50 }]
    : id === "bangla"
      ? [{ key: "cq", label: "দুই পত্রের CQ", max: 140, pass: 46 }, { key: "mcq", label: "দুই পত্রের MCQ", max: 60, pass: 20 }]
      : [{ key: "first", label: "ইংরেজি ১ম পত্র", max: 100 }, { key: "second", label: "ইংরেজি ২য় পত্র", max: 100 }]
});

const withLegacyTotal = subject => ({ ...subject, legacyLayouts: [legacyTotal(subject.max)] });

// Classes 6–8 (NCTB, 2025 academic year onward). The 50-mark continuous-assessment
// subject (agriculture/arts/PE etc.) is shown on report cards only and is NOT graded.
export const SUBJECTS_6_8 = [
  { id: "bangla", name: "বাংলা", max: 150, combinedSections: true,
    parts: [
      { key: "firstCq", label: "লিখিত", paper: "বাংলা ১ম পত্র", max: 70, pass: 23 },
      { key: "firstMcq", label: "MCQ", paper: "বাংলা ১ম পত্র", max: 30, pass: 10 },
      { key: "secondCq", label: "লিখিত/নির্মিতি", paper: "বাংলা ২য় পত্র", max: 35, pass: 12 },
      { key: "secondMcq", label: "MCQ", paper: "বাংলা ২য় পত্র", max: 15, pass: 5 }
    ],
    // Older records stored 1st/2nd paper totals only.
    legacyLayouts: [[{ key: "first", label: "১ম পত্র (পুরোনো)", max: 100 }, { key: "second", label: "২য় পত্র (পুরোনো)", max: 50 }]] },
  language("english", "ইংরেজি", true),
  withLegacyTotal(theory("math", "গণিত")),
  withLegacyTotal({ id: "ict", name: "তথ্য ও যোগাযোগ প্রযুক্তি", max: 50, parts: [
    { key: "cq", label: "লিখিত (সংক্ষিপ্ত উত্তর)", max: 10, pass: 3 },
    { key: "mcq", label: "বহুনির্বাচনী (MCQ)", max: 15, pass: 5 },
    { key: "practical", label: "ব্যবহারিক", max: 25, pass: 8 }
  ] }),
  withLegacyTotal(theory("science", "বিজ্ঞান")),
  withLegacyTotal(theory("bgs", "বাংলাদেশ ও বিশ্বপরিচয়")),
  withLegacyTotal(theory("religion", "ধর্ম ও নৈতিক শিক্ষা")),
  // Separate 50-mark continuous assessment subjects for every student in classes 6–8.
  { id: "agriculture", name: "কৃষিশিক্ষা", max: 50, continuousAssessment: true, parts: [
    { key: "classwork", label: "শ্রেণির কাজ", max: 20 },
    { key: "inquiry", label: "অনুসন্ধান/ব্যবহারিক/প্রকল্প/অ্যাসাইনমেন্ট", max: 10 },
    { key: "classTest", label: "শ্রেণি অভীক্ষা", max: 20 }
  ] },
  { id: "physical-education", name: "শারীরিক শিক্ষা", max: 50, continuousAssessment: true, parts: [
    { key: "classwork", label: "শ্রেণির কাজ", max: 20 },
    { key: "inquiry", label: "অনুসন্ধান/ব্যবহারিক/প্রকল্প/অ্যাসাইনমেন্ট", max: 10 },
    { key: "classTest", label: "শ্রেণি অভীক্ষা", max: 20 }
  ] }
];

// Maintain one 200-mark Bangla subject for GPA, but enter each paper independently.
const secondaryBangla = {
  id: "bangla", name: "বাংলা", max: 200, combinedSections: true, legacyTitle: "বাংলা (পুরোনো একত্রিত নম্বর)",
  // Old 9th/10th records stored combined CQ/MCQ across both papers.
  legacyLayouts: [[
    { key: "cq", label: "CQ (দুই পত্র)", max: 140, pass: 46 },
    { key: "mcq", label: "MCQ (দুই পত্র)", max: 60, pass: 20 }
  ]],
  parts: [
    { key:"firstCq", label:"CQ", paper:"বাংলা ১ম পত্র", max:70, pass:23 },
    { key:"firstMcq", label:"MCQ", paper:"বাংলা ১ম পত্র", max:30, pass:10 },
    { key:"secondCq", label:"লিখিত/CQ", paper:"বাংলা ২য় পত্র", max:70, pass:23 },
    { key:"secondMcq", label:"MCQ", paper:"বাংলা ২য় পত্র", max:30, pass:10 }
  ]
};
const common = [
  secondaryBangla, language("english", "ইংরেজি"),
  theory("math", "গণিত"), theory("religion", "ধর্ম ও নৈতিক শিক্ষা"),
  { id: "ict", name: "তথ্য ও যোগাযোগ প্রযুক্তি", max: 50, parts: [
    { key: "mcq", label: "MCQ", max: 25, pass: 8 },
    { key: "practical", label: "ব্যবহারিক", max: 25, pass: 8 }
  ] }
];

export function getSubjects(grade, group = "science", elective = "higher-math", fourthSubject = "") {
  const n = parseBanglaNumber(grade);
  if (!Number.isInteger(n) || n < 6 || n > 10) throw Error("শ্রেণি ৬ থেকে ১০ হতে হবে");
  if (n <= 8) return SUBJECTS_6_8.map(s => ({ ...s, overallOnlyPass: true }));
  if (!["science", "business", "humanities"].includes(group)) throw Error("সঠিক বিভাগ নির্বাচন করুন");
  const out = [...common];
  if (group === "science") {
    if (!["higher-math", "agriculture", "home-science"].includes(elective)) throw Error("সঠিক ঐচ্ছিক বিষয় নির্বাচন করুন");
    out.push(theory("bgs", "বাংলাদেশ ও বিশ্বপরিচয়"), practical("physics", "পদার্থবিজ্ঞান"),
      practical("chemistry", "রসায়ন"), practical("biology", "জীববিজ্ঞান"));
    out.push(elective === "higher-math" ? practical("higher-math", "উচ্চতর গণিত")
      : practical(elective, elective === "agriculture" ? "কৃষি শিক্ষা" : "গার্হস্থ্য বিজ্ঞান"));
  } else if (group === "business") {
    if (!["agriculture", "home-science"].includes(elective)) throw Error("সঠিক চতুর্থ বিষয় নির্বাচন করুন");
    out.push(theory("science", "সাধারণ বিজ্ঞান"), theory("accounting", "হিসাববিজ্ঞান"),
      theory("entrepreneurship", "ব্যবসায় উদ্যোগ"), theory("finance", "ফিন্যান্স ও ব্যাংকিং"),
      elective === "agriculture" ? practical("agriculture", "কৃষি শিক্ষা") : theory("home-science", "গার্হস্থ্য বিজ্ঞান"));
  } else {
    if (!["civics", "economics"].includes(elective)) throw Error("সঠিক নৈর্বাচনিক বিষয় নির্বাচন করুন");
    const optional = ["agriculture", "home-science"].includes(fourthSubject) ? fourthSubject : "agriculture";
    out.push(theory("science", "সাধারণ বিজ্ঞান"), theory("history", "বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা"),
      theory("geography", "ভূগোল ও পরিবেশ"),
      theory(elective, elective === "civics" ? "পৌরনীতি ও নাগরিকতা" : "অর্থনীতি"),
      optional === "agriculture" ? practical("agriculture", "কৃষি শিক্ষা") : theory("home-science", "গার্হস্থ্য বিজ্ঞান"));
  }
  // Physics/Chemistry/etc require separate CQ, MCQ, practical thresholds.
  return out;
}

/** One fourth-subject field controls each student subject list and grade calculation. */
export const FOURTH_SUBJECT_OPTIONS={
 science:[{id:"biology",name:"জীববিজ্ঞান"},{id:"higher-math",name:"উচ্চতর গণিত"},{id:"agriculture",name:"কৃষি শিক্ষা"}],
 business:[{id:"agriculture",name:"কৃষি শিক্ষা"},{id:"home-science",name:"গার্হস্থ্য বিজ্ঞান"}],
 humanities:[{id:"agriculture",name:"কৃষি শিক্ষা"},{id:"home-science",name:"গার্হস্থ্য বিজ্ঞান"}]
};
export function selectedFourthSubject(student={}){
 const group=student.group,options=FOURTH_SUBJECT_OPTIONS[group];
 if(!options)return "";
 const requested=student.optionalId||student.optionalSubject||"";
 if(options.some(x=>x.id===requested))return requested;
 if(group==="science"){
  // No explicit 4th subject → Agricultural Studies (school default).
  return "agriculture";
 }
 if(group==="business"&&options.some(x=>x.id===student.elective))return student.elective;
 if(group==="humanities"&&options.some(x=>x.id===student.fourthSubject))return student.fourthSubject;
 return "agriculture";
}
/** `elective` keeps a humanities student's Civics/Economics choice. */
export function fourthSubjectSelection(group,choice,elective){
 const options=FOURTH_SUBJECT_OPTIONS[group];
 if(!options||!options.some(s=>s.id===choice))throw Error("বিভাগ অনুযায়ী সঠিক ৪র্থ বিষয় নির্বাচন করুন");
 if(group==="science")return {
  elective:choice==="agriculture"?"agriculture":"higher-math",
  fourthSubject:choice,optionalId:choice
 };
 if(group==="business")return {elective:choice,fourthSubject:choice,optionalId:choice};
 return {elective:["civics","economics"].includes(elective)?elective:"civics",fourthSubject:choice,optionalId:choice};
}
export function getStudentSubjects(student){
 const n=parseBanglaNumber(student.grade);
 if(n<=8)return getSubjects(n);
 const derived=fourthSubjectSelection(student.group,selectedFourthSubject(student),student.elective);
 return getSubjects(n,student.group,derived.elective,derived.fourthSubject);
}

export function gradeFor(percent, passed = true) {
  if (!passed) return { letter: "F", point: 0 };
  const level = GRADE_SCALE.find(g => percent >= g.min);
  return { letter: level.letter, point: level.point };
}

const isEntered = value => value !== undefined && value !== null && value !== "";

/** Pick a stored legacy layout only when none of the current part keys were entered. */
function legacyLayoutFor(subject, scores) {
  if (!subject.legacyLayouts || subject.parts.some(p => isEntered(scores[p.key]))) return null;
  return subject.legacyLayouts.find(layout => layout.every(p => isEntered(scores[p.key]))) || null;
}

export function evaluateSubject(subject, scores) {
  const missing = { status: "missing", subjectId: subject.id, name: subject.name, received: 0, max: subject.max,
    percent: 0, passed: false, letter: "F", point: 0 };
  if (!scores || typeof scores !== "object") return missing;
  // Old records (class 6–8 single totals, 9–10 combined Bangla CQ/MCQ) stay
  // calculable with the layout they were entered in; nothing is fabricated.
  const legacyParts = legacyLayoutFor(subject, scores);
  if (legacyParts) {
    const result = evaluateSubject({ ...subject, parts: legacyParts, legacyLayouts: undefined, combinedSections: false }, scores);
    return result.status === "complete" ? { ...result, legacy: true, legacyParts } : result;
  }
  let received = 0;
  let passedComponents = true;
  // Paired papers form ONE subject: written and MCQ are each pass-checked
  // across both papers (e.g. Bangla 9–10: 46/140 written, 20/60 MCQ).
  const combined = subject.combinedSections === true;
  const sections = { written: 0, mcq: 0 }, minimums = { written: 0, mcq: 0 };
  for (const part of subject.parts) {
    const rawValue = scores[part.key];
    const value = typeof rawValue === "string" ? parseBanglaNumber(rawValue) : rawValue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > part.max) return missing;
    received += value;
    if (combined) {
      const section = /mcq$/i.test(part.key) ? "mcq" : "written";
      sections[section] += value;
      minimums[section] += part.pass || 0;
    } else if (part.pass !== undefined && value < part.pass) {
      passedComponents = false;
    }
  }
  if (combined) passedComponents = sections.written >= minimums.written && sections.mcq >= minimums.mcq;
  const percent = received / subject.max * 100;
  const passed = (subject.overallOnlyPass || passedComponents) && percent >= 33;
  return { status: "complete", subjectId: subject.id, name: subject.name, received, max: subject.max,
    percent: Math.round(percent * 100) / 100, passed, ...gradeFor(percent, passed) };
}

/**
 * Keys of the entered mark cells that make this subject a fail, using the same
 * rules as evaluateSubject. Judged as soon as the relevant cells are entered:
 * a single component once it is filled, a combined section once all its cells
 * are filled, the overall 33% once every cell is filled.
 */
export function failedPartKeys(subject, scores = {}) {
  const failed = new Set();
  const values = new Map();
  for (const part of subject.parts) {
    const raw = scores?.[part.key];
    if (!isEntered(raw)) continue;
    const v = typeof raw === "number" ? raw : parseBanglaNumber(raw);
    if (Number.isFinite(v) && v >= 0 && v <= part.max) values.set(part.key, v);
  }
  if (subject.combinedSections === true) {
    for (const section of ["written", "mcq"]) {
      const parts = subject.parts.filter(p => (/mcq$/i.test(p.key) ? "mcq" : "written") === section);
      if (!parts.length || !parts.every(p => values.has(p.key))) continue;
      const got = parts.reduce((n, p) => n + values.get(p.key), 0);
      const need = parts.reduce((n, p) => n + (p.pass || 0), 0);
      if (got < need) parts.forEach(p => failed.add(p.key));
    }
  } else {
    for (const part of subject.parts)
      if (part.pass !== undefined && values.has(part.key) && values.get(part.key) < part.pass) failed.add(part.key);
  }
  if (subject.parts.every(p => values.has(p.key))) {
    const total = subject.parts.reduce((n, p) => n + values.get(p.key), 0);
    if (total / subject.max * 100 < 33) subject.parts.forEach(p => failed.add(p.key));
  }
  return failed;
}

export function evaluateTranscript(student, marks = {}) {
  const subjects = getStudentSubjects(student);
  const rows = subjects.map(subject => ({ subject, ...evaluateSubject(subject, marks[subject.id]) }));
  const complete = rows.every(row => row.status === "complete");
  const chosenOptional = parseBanglaNumber(student.grade) >= 9 ? selectedFourthSubject(student) : null;
  const optionalRow=rows.find(row=>row.subjectId===chosenOptional);
  const required=rows.filter(row=>row.subjectId!==chosenOptional&&!row.subject.continuousAssessment);
  const requiredComplete=required.length>0&&required.every(row=>row.status==="complete");
  // An unentered result is treated as zero for grading only, NOT saved as a real mark.
  // Keep "complete" separate for result-publication warnings.
  const passed=required.length>0&&required.every(row=>row.passed===true);
  const round=n=>Math.round(n*100)/100;
  const totalPoints=required.reduce((sum,row)=>sum+(row.point||0),0);
  const base=passed?round(totalPoints/required.length):0;
  const bonus=optionalRow?.status==="complete"?Math.max(0,optionalRow.point-2):0;
  const withOptional=passed?round(Math.min(5,(totalPoints+bonus)/required.length)):0;
  const gpa=withOptional;
  const letter=!passed?"F":gpa>=5?"A+":gpa>=4?"A":gpa>=3.5?"A-":
   gpa>=3?"B":gpa>=2?"C":gpa>=1?"D":"F";
  return {
   rows,complete,requiredComplete,passed,provisional:!complete,optionalId:chosenOptional,
   withoutFourthGpa:base,withFourthGpa:withOptional,bonus, gpa,letter,
   // Continuous-assessment subjects are displayed separately and never enter exam totals.
   total:rows.filter(row=>!row.subject.continuousAssessment).reduce((sum,row)=>sum+(row.received||0),0),
   maxTotal:rows.filter(row=>!row.subject.continuousAssessment).reduce((sum,row)=>sum+row.subject.max,0),
   missingSubjects:rows.filter(row=>row.status!=="complete").map(row=>row.subject.name),
   hasAllRequiredMarks:requiredComplete
  };
}

export function validateMarkForStudent(student, subjectId, scores) {
  const subject = getStudentSubjects(student).find(s => s.id === subjectId);
  if (!subject) throw Error("এই শিক্ষার্থীর বিষয় তালিকায় বিষয়টি নেই");
  const result = evaluateSubject(subject, scores);
  if (result.status !== "complete") throw Error("নম্বর সঠিক নয়: প্রতিটি অংশে ০ থেকে পূর্ণ নম্বর দিন");
  return result;
}

/** Validate only the supplied cells. Missing other paper cells remain incomplete. */
export function validatePartialMarkForStudent(student,subjectId,scores){
 const subject=getStudentSubjects(student).find(s=>s.id===subjectId);
 if(!subject)throw Error("এই শিক্ষার্থীর বিষয় তালিকায় বিষয়টি নেই");
 if(!scores || typeof scores!=="object" || Array.isArray(scores))throw Error("নম্বরের তথ্য সঠিক নয়");
 const allowed=new Map(subject.parts.map(part=>[part.key,part]));
 const keys=Object.keys(scores);
 if(!keys.length || keys.some(key=>!allowed.has(key)))throw Error("বিষয়ের অংশ নির্বাচন করুন");
 const parsed={};
 for(const key of keys){
  const raw=scores[key];
  if(raw===null||raw===""){parsed[key]=null;continue}
  const v=typeof raw==="number"?raw:parseBanglaNumber(raw);
  if(!Number.isFinite(v)||v<0||v>allowed.get(key).max)
   throw Error(allowed.get(key).label+" must be between 0 and "+allowed.get(key).max);
  parsed[key]=v;
 }
 return parsed;
}
