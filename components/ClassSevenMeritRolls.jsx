"use client";
import { useMemo, useState } from "react";
import { Award, X } from "lucide-react";
import { examAppliesToGrade, examScopeGrade } from "../lib/exam-scope.js";
import { toAsciiDigits } from "../lib/bangla-numbers.js";

export default function ClassSevenMeritRolls({ exams = [], students = [], working, mutate, onClose }) {
  const [targetGrade, setTargetGrade] = useState("7");
  const [examId, setExamId] = useState("");
  const [result, setResult] = useState(null);
  const sourceGrade = Number(targetGrade) - 1;
  const eligible = useMemo(() => exams.filter(e =>
    !e.deleted && examAppliesToGrade(e, sourceGrade) &&
    /বার্ষিক|annual/i.test(String(e.name || ""))
  ), [exams, sourceGrade]);
  const selected = eligible.find(e => e.id === examId);
  const count = students.filter(s => !s.deleting && Number(s.grade) === Number(targetGrade)).length;
  async function run() {
    const r = await mutate("student.classMeritRolls", { examId, targetGrade: Number(targetGrade) });
    if (r) setResult(r);
  }
  return <div className="record-modal-backdrop" role="dialog" aria-modal="true">
    <div className="record-modal">
      <div className="flex justify-between items-center gap-3 mb-3">
        <h3 className="font-bold flex items-center gap-2"><Award size={18}/> শ্রেণির মেধাক্রম অনুযায়ী রোল</h3>
        <button type="button" className="btn sm" onClick={onClose} aria-label="Close"><X size={15}/></button>
      </div>
      {result ? <div className="grid gap-3">
        <div className="alert">{toAsciiDigits(result.updated || 0)} জন শিক্ষার্থীর রোল মেধাক্রম অনুযায়ী সাজানো হয়েছে। অসম্পূর্ণ ফলাফল: {toAsciiDigits(result.incomplete || 0)} জন।</div>
        <p className="muted text-sm">রোল মেধাক্রম অনুযায়ী হালনাগাদ হয়েছে এবং শিক্ষাবর্ষ ২০২৭ নির্ধারণ করা হয়েছে। শিক্ষার্থীর অন্যান্য তথ্য, নম্বর ও হাজিরা অপরিবর্তিত আছে।</p>
        <button className="btn primary justify-self-start" onClick={onClose}>সম্পন্ন</button>
      </div> : <div className="grid gap-3">
        <p>বর্তমানে {targetGrade}ম শ্রেণিতে {toAsciiDigits(count)} জন শিক্ষার্থী পাওয়া গেছে। আগের শ্রেণির ({sourceGrade}ম) ২০২৬ সালের বার্ষিক পরীক্ষার ফলাফল দিয়ে রোল সাজান।</p>
        <label className="field">যে শ্রেণির রোল সাজাবেন
          <select value={targetGrade} onChange={e => { setTargetGrade(e.target.value); setExamId(""); }}>
            <option value="7">৭ম শ্রেণি (৬ষ্ঠ শ্রেণির ফল অনুযায়ী)</option>
            <option value="8">৮ম শ্রেণি (৭ম শ্রেণির ফল অনুযায়ী)</option>
          </select>
        </label>
        <label className="field">{sourceGrade}ম শ্রেণির বার্ষিক পরীক্ষা
          <select value={examId} onChange={e => setExamId(e.target.value)}>
            <option value="">পরীক্ষা নির্বাচন করুন</option>
            {eligible.map(e => <option key={e.id} value={e.id}>{e.name} ({examScopeGrade(e) || "সব শ্রেণি"})</option>)}
          </select>
        </label>
        {!eligible.length && <p className="alert danger">{sourceGrade}ম শ্রেণির বার্ষিক পরীক্ষা পাওয়া যায়নি। পরীক্ষার নাম বা শ্রেণি-সীমা পরীক্ষা করুন।</p>}
        {selected && <p className="alert">সম্পূর্ণ ফলাফল আগে মেধাক্রমে সাজানো হবে। অসম্পূর্ণ ফলাফল শেষে আগের রোলের ক্রমে থাকবে। নতুন রোল হবে ১ থেকে ধারাবাহিক।</p>}
        <div className="inline-actions">
          <button className="btn primary" disabled={working || !examId || !count} onClick={run}>{working ? "প্রক্রিয়াধীন…" : "মেধাক্রম অনুযায়ী রোল দিন"}</button>
          <button className="btn" onClick={onClose}>বাতিল</button>
        </div>
      </div>}
    </div>
  </div>;
}
