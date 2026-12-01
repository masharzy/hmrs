"use client";

import { useMemo, useState } from "react";
import { MessageCircle, ChevronRight, Users, AlertTriangle, Smartphone, Phone } from "lucide-react";
import { toAsciiDigits } from "../lib/bangla-numbers";

function guardianPhone(student) {
  const values = [student.fatherPhone, student.motherPhone];
  for (const value of values) {
    const digits = toAsciiDigits(String(value || "")).replace(/[^0-9]/g, "");
    if (/^01[3-9][0-9]{8}$/.test(digits)) return digits;
    if (/^8801[3-9][0-9]{8}$/.test(digits)) return "0" + digits.slice(3);
    if (/^1[3-9][0-9]{8}$/.test(digits)) return "0" + digits;
  }
  return "";
}

function messageText(student, date) {
  return "সম্মানিত অভিভাবক, " + student.name + " (শ্রেণি " +
    toAsciiDigits(student.grade) + ", রোল " + toAsciiDigits(student.roll) +
    ") আজ " + toAsciiDigits(date) +
    " বিদ্যালয়ে অনুপস্থিত। অনুগ্রহ করে বিদ্যালয়ের সঙ্গে যোগাযোগ করুন। — হাজী মতিউর রহমান সরকার উচ্চ বিদ্যালয়";
}

function whatsappUrl(student, date) {
  const phone = guardianPhone(student).replace(/^0/, "88");
  return "https://wa.me/" + phone + "?text=" + encodeURIComponent(messageText(student, date));
}

function smsUrl(student, date) {
  const phone = guardianPhone(student).replace(/^0/, "+88");
  return "sms:" + phone + "?body=" + encodeURIComponent(messageText(student, date));
}

export default function AttendanceWhatsAppBatch({ students = [], date }) {
  const [active, setActive] = useState(false);
  const [current, setCurrent] = useState(0);
  const [fallbackOpened, setFallbackOpened] = useState(false);
  const [operators, setOperators] = useState({});
  const queue = useMemo(() => students.map(student => ({ student, phone: guardianPhone(student) })), [students]);
  const ready = queue.filter(item => item.phone);
  const missing = queue.filter(item => !item.phone);
  const done = current >= ready.length;
  const item = ready[current];

  function openWhatsApp(index) {
    const next = ready[index];
    if (!next) return;
    window.open(whatsappUrl(next.student, date), "_blank", "noopener,noreferrer");
    setFallbackOpened(false);
  }

  function openSmsFallback() {
    if (!item || !operators[item.student.id]) return;
    window.location.href = smsUrl(item.student, date);
    setFallbackOpened(true);
  }

  function nextStudent() {
    setCurrent(value => value + 1);
    setFallbackOpened(false);
    if (current + 1 < ready.length) openWhatsApp(current + 1);
  }

  if (!queue.length) return null;

  return (
    <section className="panel p-4 mb-4" aria-label="অনুপস্থিত শিক্ষার্থীদের বার্তা">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold flex items-center gap-2"><MessageCircle size={18}/> অনুপস্থিত অভিভাবকদের বার্তা</h3>
          <p className="muted text-xs mt-1">
            {toAsciiDigits(queue.length)} জন অনুপস্থিত · {toAsciiDigits(ready.length)} জনের নম্বর প্রস্তুত
            {missing.length ? " · " + toAsciiDigits(missing.length) + " জনের বৈধ নম্বর নেই" : ""}
          </p>
        </div>
        <button type="button" className="btn primary" disabled={!ready.length}
          onClick={() => { setActive(true); setCurrent(0); openWhatsApp(0); }}>
          <MessageCircle size={15}/> WhatsApp দিয়ে শুরু করুন
        </button>
      </div>
      {missing.length > 0 && <p className="alert mt-3"><AlertTriangle size={15} className="inline mr-1"/> {toAsciiDigits(missing.length)} জন শিক্ষার্থীর অভিভাবকের বৈধ মোবাইল নম্বর পাওয়া যায়নি।</p>}
      {active && <div className="mt-4 rounded-lg border p-3">
        {done ? <>
          <p className="font-semibold">সব অনুপস্থিত শিক্ষার্থীর বার্তার ধাপ শেষ হয়েছে।</p>
          <p className="muted text-xs mt-1">WhatsApp বা SMS অ্যাপে Send চাপা হয়েছে কি না নিশ্চিত করুন।</p>
          <button type="button" className="btn sm mt-3" onClick={() => {setActive(false);setCurrent(0);setFallbackOpened(false);}}>তালিকা বন্ধ করুন</button>
        </> : <>
          <p className="font-semibold">অভিভাবক: {item.student.name} · শ্রেণি {toAsciiDigits(item.student.grade)} · রোল {toAsciiDigits(item.student.roll)}</p>
          <p className="muted text-xs mt-1">প্রগতি: {toAsciiDigits(current + 1)} / {toAsciiDigits(ready.length)}। প্রথমে WhatsApp-এ বার্তা পাঠান। পাঠানো সম্ভব না হলে SMS বিকল্প ব্যবহার করুন।</p>
          <label className="field mt-3">SMS পাঠানোর SIM/অপারেটর
            <select value={operators[item.student.id]||""} onChange={e=>setOperators(old=>({...old,[item.student.id]:e.target.value}))}>
              <option value="">ফোনে SIM নির্বাচন করুন</option>
              {["গ্রামীণফোন","রবি","বাংলালিংক","এয়ারটেল","টেলিটক"].map(name=><option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" className="btn primary" onClick={() => openWhatsApp(current)}>
              <MessageCircle size={15}/> WhatsApp আবার খুলুন
            </button>
            <button type="button" className="btn" disabled={!operators[item.student.id]} onClick={openSmsFallback}>
              <Smartphone size={15}/> WhatsApp হয়নি—SMS পাঠান
            </button>
          </div>
          {fallbackOpened && <p className="muted text-xs mt-2">SMS অ্যাপ খোলা হয়েছে। সেখানে Send চাপার পর নিচের বাটনে ক্লিক করুন।</p>}
          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" className="btn sm" onClick={nextStudent}>
              <ChevronRight size={15}/> এই অভিভাবকের বার্তা শেষ—পরবর্তী
            </button>
            <button type="button" className="btn sm" onClick={() => {setActive(false);setCurrent(0);setFallbackOpened(false);}}>বন্ধ করুন</button>
          </div>
        </>}
      </div>}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold flex items-center gap-2"><Users size={15}/> অনুপস্থিত শিক্ষার্থীদের তালিকা</summary>
        <ul className="mt-2 grid gap-2">
          {queue.map(({student,phone}) => <li key={student.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{student.name} · {toAsciiDigits(student.grade)} / {toAsciiDigits(student.roll)}</span>
            {phone ? <span className="flex flex-wrap items-center gap-2">
              <a className="btn sm" href={whatsappUrl(student,date)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/> WhatsApp</a>
              <button type="button" className="btn sm" disabled={!operators[student.id]} onClick={()=>{window.location.href=smsUrl(student,date)}}><Smartphone size={14}/> SMS</button>
              <a className="btn sm" href={"tel:"+phone}><Phone size={14}/> Call</a>
              <select aria-label={student.name+" SMS SIM"} value={operators[student.id]||""} onChange={e=>setOperators(old=>({...old,[student.id]:e.target.value}))}>
                <option value="">SIM/অপারেটর</option>
                {["গ্রামীণফোন","রবি","বাংলালিংক","এয়ারটেল","টেলিটক"].map(name=><option key={name} value={name}>{name}</option>)}
              </select>
            </span> : <span className="muted text-xs">নম্বর নেই</span>}
          </li>)}
        </ul>
      </details>
      <p className="muted text-xs mt-3">নোট: API চালু না থাকলে WhatsApp/SMS অ্যাপে গিয়ে শিক্ষককে Send চাপতে হবে। API চালু থাকলে Absent মার্ক করার সময় সার্ভার স্বয়ংক্রিয়ভাবে WhatsApp চেষ্টা করে, ব্যর্থ হলে SMS চেষ্টা করে।</p>
    </section>
  );
}
