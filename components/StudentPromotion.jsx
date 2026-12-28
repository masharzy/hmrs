"use client";
import { useState } from "react";
import { ArrowUpCircle, X } from "lucide-react";
import { enGrade, enStream } from "../lib/result-english.js";
import { toAsciiDigits } from "../lib/bangla-numbers";
import { examAppliesToGrade, examScopeGrade } from "../lib/exam-scope.js";

const groups=[["science","Science"],["business","Business Studies"],["humanities","Humanities"]];
const label = s => `${s.name} (${enGrade(s.grade)}${s.group ? " · " + enStream(s.group) : ""}, Roll ${toAsciiDigits(s.roll)})`;

/** Class/group-scoped bulk promotion; an individual target remains supported. Principal/staff manager only. */
export default function StudentPromotion({ students, exams = [], target, working, mutate, onClose }) {
  const one = target?.student || null;
  const [grade, setGrade] = useState("");
  const [group, setGroup] = useState("");
  const [groupFor9, setGroupFor9] = useState("");
  const [targetGroup, setTargetGroup] = useState(one?.group || "");
  const [rankExamId, setRankExamId] = useState("");
  const [result, setResult] = useState(null);
  const pool = one ? [one] : students.filter(s =>
    grade && Number(s.grade) === Number(grade) &&
    (Number(grade) < 9 || s.group === group)
  );
  const movable = pool.filter(s => Number(s.grade) < 10);
  const board = pool.filter(s => Number(s.grade) >= 10 && !s.boardPromoted);
  const undo = one && Number(one.grade) >= 10 && one.boardPromoted;
  const rankGrade = one ? Number(one.grade) : Number(grade);
  const rankable = exams.filter(e => !e.deleted && rankGrade && rankGrade < 10 && examAppliesToGrade(e, rankGrade) && /বার্ষিক|annual/i.test(String(e.name || "")));
  const rankExam = rankable.find(e => e.id === rankExamId);
  const needsGroup = movable.some(s => Number(s.grade) === 8 && !s.group);
  const cohortSelected = !!grade && (Number(grade) < 9 || !!group);

  async function run() {
    const r = await mutate("student.promote", one
      ? { studentIds: [one.id], groupFor9, targetGroup, rankExamId: rankExamId || undefined, revoke: !!undo }
      : { all: true, grade, group: Number(grade) >= 9 ? group : undefined, groupFor9, rankExamId: rankExamId || undefined });
    if (r) setResult(r);
  }
  return <div className="record-modal-backdrop" role="dialog" aria-modal="true"><div className="record-modal">
    <div className="flex justify-between items-center gap-3 mb-3"><h3 className="font-bold flex items-center gap-2"><ArrowUpCircle size={18}/> {one ? "Promote Student" : "Promote Students"}</h3>
      <button type="button" className="btn sm" onClick={onClose} aria-label="Close"><X size={15}/></button></div>
    {result ? <div className="grid gap-3">
      {(result.promoted>0||!(result.boardPromoted||result.boardRevoked))&&<div className="alert">{toAsciiDigits(result.promoted)} students promoted to the next class for academic year 2027.{result.ranked>0&&" New rolls were given by merit rank for "+toAsciiDigits(result.ranked)+" students."}</div>}
      {result.boardPromoted>0&&<div className="alert">{toAsciiDigits(result.boardPromoted)} Class 10 students marked “Promoted to Board Exam” for academic year 2027.</div>}
      {result.boardRevoked>0&&<div className="alert">Board-exam promotion removed.</div>}
      {!!result.skipped?.length && <div className="alert danger"><b>{toAsciiDigits(result.skipped.length)} not promoted:</b>
        <ul className="mt-1 text-sm">{result.skipped.slice(0, 15).map(s => <li key={s.id}>{s.name} — {s.reason === "বিভাগ নেই" ? "no group selected" : s.reason}</li>)}</ul></div>}
      <button className="btn primary justify-self-start" onClick={onClose}>Done</button>
    </div> : <div className="grid gap-3">
      {one ? <p>{label(one)} {Number(one.grade) >= 10 ? (undo ? "is marked “Promoted to Board Exam”. Remove this status?" : "will be marked “Promoted to Board Exam” (shown in green on the result).") : "will move to " + enGrade(Number(one.grade) + 1) + "."}</p> : <>
        <label className="field">Select class
          <select value={grade} onChange={e => { setGrade(e.target.value); setGroup(""); setRankExamId(""); }}>
            <option value="">Select a class…</option>
            {[6, 7, 8, 9, 10].map(g => <option key={g} value={g}>{enGrade(g)}</option>)}
          </select>
        </label>
        {Number(grade) >= 9 && <label className="field">Select group
          <select value={group} onChange={e => { setGroup(e.target.value); setRankExamId(""); }}>
            <option value="">Select a group…</option>{groups.map(([v,l])=><option key={v} value={v}>{l}</option>)}
          </select>
        </label>}
        <p className="muted text-sm">{!cohortSelected ? "Select the class and, for Classes 9–10, the group to view its students." : <>{toAsciiDigits(movable.length)} students in {enGrade(grade)}{Number(grade)>=9?" · "+enStream(group):""} will move up one class. {toAsciiDigits(board.length)} Class 10 students will be marked “Promoted to Board Exam”.</>}</p>
      </>}
      {one && Number(one.grade) >= 8 && Number(one.grade) < 10 && <label className="field">পরবর্তী শ্রেণির বিভাগ (প্রয়োজনে সংশোধন করুন)
        <select value={targetGroup} onChange={e => setTargetGroup(e.target.value)}>
          <option value="">বিভাগ নির্বাচন করুন</option>{groups.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
      {needsGroup && <label className="field">Group for students entering Class 9 (Class 8 has no group)
        <select value={groupFor9} onChange={e => setGroupFor9(e.target.value)}>
          <option value="">Select group…</option>{groups.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
      {(one ? Number(one.grade) < 10 : cohortSelected && Number(grade) < 10) && <label className="field">বার্ষিক পরীক্ষার মেধাক্রম অনুযায়ী নতুন রোল
        <select value={rankExamId} onChange={e => setRankExamId(e.target.value)}>
          <option value="">বার্ষিক পরীক্ষা নির্বাচন করুন</option>
          {rankable.map(e => <option key={e.id} value={e.id}>By merit rank in: {e.name} ({examScopeGrade(e) ? enGrade(examScopeGrade(e)) : "All classes"})</option>)}</select>
        {rankExam && <small className="alert" style={{display:"block"}}>New roll will follow the student's merit position in <b>{rankExam.name}</b>. For bulk promotion, positions are assigned across the selected class cohort.</small>}
        <small className="muted">নির্বাচিত শ্রেণির বার্ষিক পরীক্ষার মোট নম্বর অনুযায়ী মেধাক্রম হবে; নবম–দশম শ্রেণিতে বিভাগভিত্তিক আলাদা মেধাক্রম হবে। অসম্পূর্ণ ফলাফল শেষে পুরোনো রোলের ক্রমে থাকবে।</small></label>}
      <div className="alert">শুধু নির্বাচিত শ্রেণি ও বিভাগ অন্তর্ভুক্ত হবে। পরবর্তী শ্রেণিতে প্রমোশনের সময় শিক্ষাবর্ষ ২০২৭ হবে এবং বার্ষিক পরীক্ষার মেধাক্রম অনুযায়ী রোল দেওয়া হবে। Roll conflicts are checked before saving. Student details, previous marks and attendance are preserved.</div>
      <div className="inline-actions"><button className="btn primary" disabled={working || (one ? !(movable.length || board.length || undo) || (movable.length > 0 && !rankExamId) || (Number(one.grade)===8 && !targetGroup) : !cohortSelected || !(movable.length || board.length) || (needsGroup && !groupFor9) || (movable.length > 0 && !rankExamId))} onClick={run}>
        <ArrowUpCircle size={15}/> {working ? "Promoting…" : one ? "Promote" : "Promote " + toAsciiDigits(movable.length + board.length) + " students"}</button>
        <button className="btn" onClick={onClose}>Cancel</button></div>
    </div>}
  </div></div>;
}
