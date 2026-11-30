"use client";

import { useMemo, useState } from "react";
import { MessageCircle, ChevronRight, Users, AlertTriangle } from "lucide-react";
import { toAsciiDigits } from "../lib/bangla-numbers";

function guardianPhone(student) {
  const digits = toAsciiDigits(String(student.fatherPhone || student.motherPhone || "")).replace(/[^0-9]/g, "");
  if (/^01[3-9][0-9]{8}$/.test(digits)) return "88" + digits;
  if (/^8801[3-9][0-9]{8}$/.test(digits)) return digits;
  if (/^1[3-9][0-9]{8}$/.test(digits)) return "880" + digits;
  return "";
}

function whatsappUrl(student, date) {
  const phone = guardianPhone(student);
  const message = "সম্মানিত অভিভাবক, " + student.name + " (শ্রেণি " +
    toAsciiDigits(student.grade) + ", রোল " + toAsciiDigits(student.roll) +
    ") আজ " + toAsciiDigits(date) +
    " বিদ্যালয়ে অনুপস্থিত। অনুগ্রহ করে বিদ্যালয়ের সঙ্গে যোগাযোগ করুন। — হাজী মতিউর রহমান সরকার উচ্চ বিদ্যালয়";
  return "https://wa.me/" + phone + "?text=" + encodeURIComponent(message);
}

export default function AttendanceWhatsAppBatch({ students = [], date }) {
  const [active, setActive] = useState(false);
  const [current, setCurrent] = useState(0);
  const queue = useMemo(() => students.map(student => ({ student, phone: guardianPhone(student) })), [students]);
  const ready = queue.filter(item => item.phone);
  const missing = queue.filter(item => !item.phone);
  const done = current >= ready.length;

  function openMessage(index) {
    const item = ready[index];
    if (!item) return;
    window.open(whatsappUrl(item.student, date), "_blank", "noopener,noreferrer");
    setCurrent(index + 1);
  }

  if (!queue.length) return null;

  return (
    <section className="panel p-4 mb-4" aria-label="অনুপস্থিত শিক্ষার্থীদের WhatsApp বার্তা">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold flex items-center gap-2"><MessageCircle size={18}/> অনুপস্থিত অভিভাবকদের WhatsApp বার্তা</h3>
          <p className="muted text-xs mt-1">
            {toAsciiDigits(queue.length)} জন অনুপস্থিত · {toAsciiDigits(ready.length)} জনের নম্বর প্রস্তুত
            {missing.length ? " · " + toAsciiDigits(missing.length) + " জনের বৈধ নম্বর নেই" : ""}
          </p>
        </div>
        <button type="button" className="btn primary" disabled={!ready.length}
          onClick={() => { setActive(true); openMessage(0); }}>
          <MessageCircle size={15}/> WhatsApp বার্তা শুরু করুন
        </button>
      </div>
      {missing.length > 0 && <p className="alert mt-3"><AlertTriangle size={15} className="inline mr-1"/> {toAsciiDigits(missing.length)} জন শিক্ষার্থীর অভিভাবকের বৈধ মোবাইল নম্বর পাওয়া যায়নি।</p>}
      {active && <div className="mt-4 rounded-lg border p-3">
        {done ? <>
          <p className="font-semibold">তালিকার সব WhatsApp চ্যাট খোলা হয়েছে।</p>
          <p className="muted text-xs mt-1">প্রতিটি চ্যাটে বার্তা পাঠানো হয়েছে কি না WhatsApp-এ দেখে নিন।</p>
          <button type="button" className="btn sm mt-3" onClick={() => {setActive(false);setCurrent(0);}}>তালিকা বন্ধ করুন</button>
        </> : <>
          <p className="font-semibold">পরবর্তী অভিভাবক: {ready[current]?.student.name}</p>
          <p className="muted text-xs mt-1">প্রগতি: {toAsciiDigits(current)} / {toAsciiDigits(ready.length)}। WhatsApp-এ গিয়ে Send চাপুন, তারপর পরবর্তী অভিভাবকের জন্য নিচের বাটনে চাপুন।</p>
          <button type="button" className="btn primary mt-3" onClick={() => openMessage(current)}>
            <ChevronRight size={15}/> পরবর্তী WhatsApp চ্যাট খুলুন
          </button>
          <button type="button" className="btn sm mt-3 ml-2" onClick={() => {setActive(false);setCurrent(0);}}>বন্ধ করুন</button>
        </>}
      </div>}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold flex items-center gap-2"><Users size={15}/> অনুপস্থিত শিক্ষার্থীদের তালিকা</summary>
        <ul className="mt-2 grid gap-2">
          {queue.map(({student,phone}) => <li key={student.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{student.name} · {toAsciiDigits(student.grade)} / {toAsciiDigits(student.roll)}</span>
            {phone ? <a className="btn sm" href={whatsappUrl(student,date)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/> WhatsApp</a> : <span className="muted text-xs">নম্বর নেই</span>}
          </li>)}
        </ul>
      </details>
      <p className="muted text-xs mt-3">নোট: API ছাড়া WhatsApp নিজে থেকে বার্তা পাঠাতে দেয় না। প্রতিটি চ্যাটে গিয়ে শিক্ষককে Send চাপতে হবে।</p>
    </section>
  );
}
