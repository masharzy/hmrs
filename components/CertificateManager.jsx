"use client";

import { useMemo, useState } from "react";
import { Printer, FileText, Search } from "lucide-react";
import { toBanglaDigits } from "../lib/bangla-numbers";
import { groupNames } from "../lib/student-admin";

const todayDhaka = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit"
}).format(new Date());

const bnDate = value => value ? toBanglaDigits(value.split("-").reverse().join("-")) : "................";
const groupLabel = value => groupNames?.[value] || (value === "science" ? "বিজ্ঞান" : value === "business" ? "ব্যবসায় শিক্ষা" : value === "humanities" ? "মানবিক" : "");

export default function CertificateManager({ students = [] }) {
  const [kind, setKind] = useState("testimonial");
  const [studentId, setStudentId] = useState("");
  const [entryMode, setEntryMode] = useState("existing");
  const [manualStudent, setManualStudent] = useState({name:"",grade:"10",roll:"",group:"",fatherName:"",motherName:"",birthRegistration:""});
  const setManual = (key,value) => setManualStudent(prev=>({...prev,[key]:value}));
  const [query, setQuery] = useState("");
  const [issueDate, setIssueDate] = useState(todayDhaka);
  const [serial, setSerial] = useState("");
  const [jscBoard, setJscBoard] = useState("");
  const [jscYear, setJscYear] = useState("");
  const [jscRoll, setJscRoll] = useState("");
  const [jscRegistration, setJscRegistration] = useState("");
  const [jscGpa, setJscGpa] = useState("");
  const [sscCenter, setSscCenter] = useState("");
  const [sscRoll, setSscRoll] = useState("");
  const [sscRegistration, setSscRegistration] = useState("");
  const [sscBoard, setSscBoard] = useState("");
  const [sscYear, setSscYear] = useState("");
  const [sscExam, setSscExam] = useState("এসএসসি");
  const [sscGroup, setSscGroup] = useState("");
  const [sscGpa, setSscGpa] = useState("");
  const [sscResult, setSscResult] = useState("");
  const [leavingDate, setLeavingDate] = useState("");
  const [reason, setReason] = useState("অভিভাবকের আবেদনের পরিপ্রেক্ষিতে");
  const [conduct, setConduct] = useState("তার আচরণ, চরিত্র ও নৈতিকতা সন্তোষজনক।");
  const [remarks, setRemarks] = useState("");
  const [customText, setCustomText] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return [...students].filter(s => !q || [s.name, s.roll, s.grade, s.phone].some(v => String(v || "").toLocaleLowerCase().includes(q)))
      .sort((a,b) => Number(a.grade)-Number(b.grade) || Number(a.roll)-Number(b.roll));
  }, [students, query]);
  const selectedStudent = students.find(s => s.id === studentId);
  const manualReady = Boolean(manualStudent.name.trim() && manualStudent.grade.trim() && manualStudent.roll.trim());
  const student = entryMode === "manual"
    ? (manualReady ? {...manualStudent,id:"manual-entry"} : null)
    : selectedStudent;
  const group = groupLabel(student?.group);
  const grade = student ? toBanglaDigits(student.grade) : "";
  const roll = student ? toBanglaDigits(student.roll) : "";
  const printDocument = () => {
    if (!student) return;
    document.body.classList.add("hmrs-print-certificate");
    window.setTimeout(() => window.print(), 80);
    window.addEventListener("afterprint", () => document.body.classList.remove("hmrs-print-certificate"), { once: true });
  };

  return (
    <section className="hmrs-certificate-manager">
      <div className="panel p-5 grid gap-4">
        <div>
          <h2 className="section-title">শিক্ষার্থীর ছাড়পত্র ও প্রশংসাপত্র</h2>
          <p className="muted text-sm">শিক্ষার্থী নির্বাচন করে তথ্য যাচাই ও প্রয়োজনীয় অংশ সম্পাদনা করে A4 কাগজে প্রিন্ট করুন।</p>
        </div>
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={"btn "+(kind==="transfer"?"primary":"")} onClick={()=>setKind("transfer")}><FileText size={16}/> ছাড়পত্র তৈরি</button>
            <button type="button" className={"btn "+(kind==="testimonial"?"primary":"")} onClick={()=>setKind("testimonial")}><FileText size={16}/> প্রশংসাপত্র তৈরি</button>
          </div>
          <label className="field">সনদ প্রদানের তারিখ
            <input type="date" value={issueDate} onChange={e => setIssueDate(e.target.value)}/>
          </label>
          <label className="field">স্মারক / ক্রমিক নম্বর (ঐচ্ছিক)
            <input value={serial} onChange={e => setSerial(e.target.value)} placeholder="যেমন: HMRS/২০২৬/০১"/>
          </label>
          {kind === "testimonial" && <>
          <div className="rounded-xl border p-3 grid gap-3">
            <b>জেএসসি পরীক্ষার তথ্য (ঐচ্ছিক)</b>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field">শিক্ষাবর্ষ<input value={jscYear} onChange={e=>setJscYear(e.target.value)} placeholder="যেমন: ২০২১"/></label>
              <label className="field">শিক্ষা বোর্ড<select value={jscBoard} onChange={e=>setJscBoard(e.target.value)}><option value="">বোর্ড নির্বাচন করুন</option>{["ঢাকা","চট্টগ্রাম","কুমিল্লা","রাজশাহী","যশোর","বরিশাল","সিলেট","দিনাজপুর","ময়মনসিংহ"].map(v=><option key={v}>{v}</option>)}</select></label>
              <label className="field">জেএসসি রোল নম্বর<input value={jscRoll} onChange={e=>setJscRoll(e.target.value)} /></label>
              <label className="field">রেজিস্ট্রেশন নম্বর<input value={jscRegistration} onChange={e=>setJscRegistration(e.target.value)} /></label>
              <label className="field">ফলাফল / GPA<input value={jscGpa} onChange={e=>setJscGpa(e.target.value)} /></label>
            </div>
          </div>
          <div className="rounded-xl border p-3 grid gap-3">
            <b>এসএসসি উত্তীর্ণ শিক্ষার্থীর তথ্য (ঐচ্ছিক)</b>
            <p className="muted text-xs mb-0">বোর্ডের সরকারি ফলাফল পোর্টালে তথ্য যাচাই করে নিচের ঘরগুলো পূরণ করুন। পোর্টালে CAPTCHA থাকায় এই প্যানেল থেকে স্বয়ংক্রিয়ভাবে ফলাফল আনা হচ্ছে না।</p>
            <a className="btn justify-self-start" href="https://educationboardresults.gov.bd/v2/home" target="_blank" rel="noopener noreferrer">সরকারি বোর্ড ফলাফল পোর্টাল খুলুন ↗</a>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field">পরীক্ষার নাম
                <select value={sscExam} onChange={e=>setSscExam(e.target.value)}>
                  <option value="এসএসসি">এসএসসি</option><option value="দাখিল">দাখিল</option><option value="এসএসসি ভোকেশনাল">এসএসসি ভোকেশনাল</option>
                </select>
              </label>
              <label className="field">শিক্ষাবর্ষ
                <input inputMode="numeric" value={sscYear} onChange={e=>setSscYear(e.target.value.replace(/[^0-9০-৯]/g,"").slice(0,4))} placeholder="যেমন: ২০২৬"/>
              </label>
              <label className="field">শিক্ষা বোর্ড
                <select value={sscBoard} onChange={e=>setSscBoard(e.target.value)}>
                  <option value="">বোর্ড নির্বাচন করুন</option>{["ঢাকা","চট্টগ্রাম","কুমিল্লা","রাজশাহী","যশোর","বরিশাল","সিলেট","দিনাজপুর","ময়মনসিংহ","মাদ্রাসা","কারিগরি"].map(v=><option key={v}>{v}</option>)}
                </select>
              </label>
              <label className="field">বিভাগ
                <select value={sscGroup} onChange={e=>setSscGroup(e.target.value)}>
                  <option value="">নির্বাচন করুন</option><option>বিজ্ঞান</option><option>ব্যবসায় শিক্ষা</option><option>মানবিক</option>
                </select>
              </label>
              <label className="field">ফলাফল / GPA
                <input value={sscGpa} onChange={e=>setSscGpa(e.target.value)} placeholder="যেমন: GPA 5.00"/>
              </label>
              <label className="field">ফলাফলের অবস্থা
                <select value={sscResult} onChange={e=>setSscResult(e.target.value)}>
                  <option value="">নির্বাচন করুন</option><option value="উত্তীর্ণ">উত্তীর্ণ</option><option value="অনুত্তীর্ণ">অনুত্তীর্ণ</option>
                </select>
              </label>
            </div>
            <label className="field">পরীক্ষার কেন্দ্র
              <input value={sscCenter} onChange={e=>setSscCenter(e.target.value)} placeholder="কেন্দ্রের নাম বা নম্বর"/>
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field">এসএসসি রোল নম্বর
                <input value={sscRoll} onChange={e=>setSscRoll(e.target.value)} placeholder="বোর্ড রোল নম্বর"/>
              </label>
              <label className="field">এসএসসি রেজিস্ট্রেশন নম্বর
                <input value={sscRegistration} onChange={e=>setSscRegistration(e.target.value)} placeholder="রেজিস্ট্রেশন নম্বর"/>
              </label>
            </div>
          </div>
          </>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={"btn "+(entryMode==="existing"?"primary":"")} onClick={()=>setEntryMode("existing")}>বর্তমান শিক্ষার্থী নির্বাচন</button>
            <button type="button" className={"btn "+(entryMode==="manual"?"primary":"")} onClick={()=>{setEntryMode("manual");setStudentId("");}}>পুরোনো / এসএসসি পাস শিক্ষার্থীর তথ্য লিখুন</button>
          </div>
          {entryMode === "manual" && <div className="rounded-xl border p-3 grid gap-3">
            <b>শিক্ষার্থীর পরিচয় সরাসরি লিখুন</b>
            <p className="muted text-xs mb-0">স্কুলের বর্তমান শিক্ষার্থী তালিকায় নাম না থাকলেও এখানে তথ্য লিখে প্রশংসাপত্র বা ছাড়পত্র তৈরি করতে পারবেন। নাম, শ্রেণি ও রোল আবশ্যক।</p>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field">শিক্ষার্থীর পূর্ণ নাম *
                <input value={manualStudent.name} onChange={e=>setManual("name",e.target.value)} placeholder="শিক্ষার্থীর নাম"/>
              </label>
              <label className="field">পিতার নাম
                <input value={manualStudent.fatherName} onChange={e=>setManual("fatherName",e.target.value)} placeholder="পিতার পূর্ণ নাম"/>
              </label>
              <label className="field">মাতার নাম
                <input value={manualStudent.motherName} onChange={e=>setManual("motherName",e.target.value)} placeholder="মাতার পূর্ণ নাম"/>
              </label>
              <label className="field">সর্বশেষ অধ্যয়নরত শ্রেণি *
                <select value={manualStudent.grade} onChange={e=>setManual("grade",e.target.value)}>
                  {[6,7,8,9,10].map(v=><option key={v} value={String(v)}>{toBanglaDigits(v)}</option>)}
                </select>
                <span className="muted text-xs">এসএসসি উত্তীর্ণ শিক্ষার্থীর ক্ষেত্রে দশম শ্রেণি নির্বাচন করুন।</span>
              </label>
              <label className="field">শ্রেণি রোল / প্রাক্তন রোল *
                <input value={manualStudent.roll} onChange={e=>setManual("roll",e.target.value)} placeholder="শ্রেণি রোল নম্বর"/>
              </label>
              <label className="field">বিভাগ
                <select value={manualStudent.group} onChange={e=>setManual("group",e.target.value)}>
                  <option value="">নির্বাচন করুন</option><option value="science">বিজ্ঞান</option><option value="business">ব্যবসায় শিক্ষা</option><option value="humanities">মানবিক</option>
                </select>
              </label>
              <label className="field">জন্মনিবন্ধন নম্বর
                <input value={manualStudent.birthRegistration} onChange={e=>setManual("birthRegistration",e.target.value)} placeholder="জন্মনিবন্ধন নম্বর"/>
              </label>
            </div>
          </div>}
          {entryMode === "existing" && <>
            <label className="field">শিক্ষার্থী খুঁজুন
              <div className="relative"><Search size={16} className="absolute left-3 top-3 text-slate-400"/><input className="pl-9" value={query} onChange={e => setQuery(e.target.value)} placeholder="নাম, শ্রেণি, রোল বা ফোন"/></div>
            </label>
            <label className="field">শিক্ষার্থী নির্বাচন
              <select value={studentId} onChange={e => setStudentId(e.target.value)}>
                <option value="">শিক্ষার্থী নির্বাচন করুন</option>
                {filtered.map(s => <option key={s.id} value={s.id}>{s.name} — শ্রেণি {toBanglaDigits(s.grade)}, রোল {toBanglaDigits(s.roll)}</option>)}
              </select>
            </label>
          </>}
        </div>
        {student && <div className="rounded-xl border p-3 bg-slate-50 text-sm grid grid-cols-2 gap-2">
          <p><b>নাম:</b> {student.name}</p><p><b>শ্রেণি:</b> {grade} {group}</p>
          <p><b>রোল:</b> {roll}</p><p><b>পিতার নাম:</b> {student.fatherName || "—"}</p>
          <p><b>মাতার নাম:</b> {student.motherName || "—"}</p><p><b>জন্মনিবন্ধন:</b> {student.birthRegistration || "—"}</p>
        </div>}
        {kind === "transfer" && <>
          <label className="field">বিদ্যালয় ত্যাগের তারিখ
            <input type="date" value={leavingDate} onChange={e => setLeavingDate(e.target.value)}/>
          </label>
          <label className="field">ছাড়পত্র প্রদানের কারণ
            <textarea rows={2} value={reason} onChange={e => setReason(e.target.value)}/>
          </label>
        </>}
        {kind === "testimonial" && <>
          <label className="field">আচরণ ও চরিত্র সম্পর্কে মন্তব্য
            <textarea rows={2} value={conduct} onChange={e => setConduct(e.target.value)}/>
          </label>
        </>}
        <label className="field">অতিরিক্ত মন্তব্য (ঐচ্ছিক)
          <textarea rows={2} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="প্রয়োজন হলে অতিরিক্ত তথ্য লিখুন"/>
        </label>
        <button type="button" className="btn primary justify-self-start" disabled={!student || (entryMode==="manual" && !manualReady)} onClick={printDocument}><Printer size={16}/> {kind === "transfer" ? "ছাড়পত্র প্রিন্ট করুন" : "প্রশংসাপত্র প্রিন্ট করুন"}</button>
        {!student && <p className="muted text-xs mb-0">{entryMode==="manual"?"প্রশংসাপত্র তৈরির আগে শিক্ষার্থীর পূর্ণ নাম, শ্রেণি ও রোল লিখুন।":"প্রথমে তালিকা থেকে একজন শিক্ষার্থী নির্বাচন করুন।"}</p>}
      </div>

      {student && <article id="hmrs-certificate-print" className="hmrs-certificate-paper" aria-label="প্রিন্টযোগ্য সনদ">
        <div className="hmrs-certificate-border">
          <header className="hmrs-certificate-header">
            <div className="hmrs-certificate-emblem">শি</div>
            <h1>HAZI MATIUR RAHMAN SARKER HIGH SCHOOL</h1>
            <p>পঞ্চবটি, আনন্দবাজার, সোনারগাঁ, নারায়ণগঞ্জ</p>
            <p>স্থাপিত: ২০০২</p>
            <div className="hmrs-certificate-rule"/>
            <div className="hmrs-certificate-meta"><span>স্মারক নং: {serial || "................"}</span><span>তারিখ: {bnDate(issueDate)}</span></div>
            <h2>{kind === "transfer" ? "ছাড়পত্র" : "প্রশংসাপত্র"}</h2>
          </header>
          {kind === "transfer" ? <div className="hmrs-certificate-body">
            <p>এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>{student.name}</b>, পিতা: <b>{student.fatherName || "................"}</b>, মাতা: <b>{student.motherName || "................"}</b>, এই বিদ্যালয়ের একজন শিক্ষার্থী। সে {grade} শ্রেণিতে {group ? group + " বিভাগে " : ""}অধ্যয়নরত ছিল। তার শ্রেণি রোল নম্বর <b>{roll}</b>{student.birthRegistration ? <> এবং জন্মনিবন্ধন নম্বর <b>{toBanglaDigits(student.birthRegistration)}</b></> : null}।</p>
            {(sscCenter||sscRoll||sscRegistration||sscBoard||sscYear||sscGpa||sscResult)&&<p>{sscExam} পরীক্ষার তথ্য: বোর্ড <b>{sscBoard}</b>, শিক্ষাবর্ষ <b>{sscYear||"................"}</b>, কেন্দ্র <b>{sscCenter||"................"}</b>, বোর্ড রোল <b>{sscRoll||"................"}</b>, রেজিস্ট্রেশন নম্বর <b>{sscRegistration||"................"}</b>, বিভাগ <b>{sscGroup||"................"}</b>, ফলাফল <b>{sscResult}</b>, GPA <b>{sscGpa||"................"}</b>।</p>}
            <p>তার বিদ্যালয় ত্যাগের তারিখ <b>{bnDate(leavingDate)}</b>। <b>{reason || "................................"}</b> কারণে তাকে এই ছাড়পত্র প্রদান করা হলো।</p>
            {remarks && <p>{remarks}</p>}
            <p>আমি তার ভবিষ্যৎ জীবনের সর্বাঙ্গীণ সাফল্য কামনা করি।</p>
          </div> : <div className="hmrs-certificate-body">
            <p>এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>{student.name}</b>, পিতা: <b>{student.fatherName || "................"}</b>, মাতা: <b>{student.motherName || "................"}</b>, অত্র বিদ্যালয়ের {grade} শ্রেণির একজন শিক্ষার্থী। তার শ্রেণি রোল নম্বর <b>{roll}</b>{group ? <> এবং বিভাগ <b>{group}</b></> : null}।</p>
            {(jscBoard||jscYear||jscRoll||jscRegistration||jscGpa)&&<p>জেএসসি পরীক্ষার তথ্য: বোর্ড <b>{jscBoard||"................"}</b>, শিক্ষাবর্ষ <b>{jscYear||"................"}</b>, বোর্ড রোল <b>{jscRoll||"................"}</b>, রেজিস্ট্রেশন নম্বর <b>{jscRegistration||"................"}</b>, GPA <b>{jscGpa||"................"}</b>।</p>}
            {(sscCenter||sscRoll||sscRegistration||sscBoard||sscYear||sscGpa||sscResult)&&<p>{sscExam} পরীক্ষার তথ্য: বোর্ড <b>{sscBoard}</b>, শিক্ষাবর্ষ <b>{sscYear||"................"}</b>, কেন্দ্র <b>{sscCenter||"................"}</b>, বোর্ড রোল <b>{sscRoll||"................"}</b>, রেজিস্ট্রেশন নম্বর <b>{sscRegistration||"................"}</b>, বিভাগ <b>{sscGroup||"................"}</b>, ফলাফল <b>{sscResult}</b>, GPA <b>{sscGpa||"................"}</b>।</p>}
            <p>{conduct}</p>
            {remarks && <p>{remarks}</p>}
            <p>আমি তার উজ্জ্বল ভবিষ্যৎ ও জীবনের সর্বাঙ্গীণ সাফল্য কামনা করি।</p>
          </div>}
          <footer className="hmrs-certificate-footer">
            <div><span>................................</span><b>শ্রেণি শিক্ষক</b></div>
            <div><span>................................</span><b>প্রধান শিক্ষক</b><small>HAZI MATIUR RAHMAN SARKER HIGH SCHOOL</small></div>
          </footer>
        </div>
      </article>}
    </section>
  );
}
