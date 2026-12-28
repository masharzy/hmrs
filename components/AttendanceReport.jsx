"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {toAsciiDigits} from "../lib/bangla-numbers";
function currentMonth(){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit"}).formatToParts(new Date());
 const values=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return values.year+"-"+values.month;
}
export default function AttendanceReport({students=[],request}){
 const [month,setMonth]=useState(currentMonth()),[records,setRecords]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[grade,setGrade]=useState(""),[group,setGroup]=useState("");
 const requestRef=useRef(request);requestRef.current=request;
 useEffect(()=>{
  let active=true;setLoading(true);setError("");
  requestRef.current("attendance.report",{params:"month="+encodeURIComponent(month)})
   .then(result=>{if(active)setRecords(result.items||[])})
   .catch(e=>{if(active)setError(e.message||"রিপোর্ট আনা যায়নি")})
   .finally(()=>{if(active)setLoading(false)});
  return ()=>{active=false};
 },[month]);
 const rows=useMemo(()=>{
  const byStudent=new Map();
  for(const item of records){const v=byStudent.get(item.studentId)||{present:0,absent:0,left_early:0,marked:0};if(["present","absent","left_early"].includes(item.status)){v[item.status]++;v.marked++}byStudent.set(item.studentId,v)}
  return students.filter(s=>(!grade||Number(s.grade)===Number(grade))&&(!group||s.group===group))
   .map(s=>({student:s,...(byStudent.get(s.id)||{present:0,absent:0,left_early:0,marked:0})}))
   .sort((a,b)=>Number(a.student.grade)-Number(b.student.grade)||String(a.student.group||"").localeCompare(String(b.student.group||""))||Number(a.student.roll)-Number(b.student.roll));
 },[students,records,grade,group]);
 const totals=useMemo(()=>rows.reduce((sum,r)=>({present:sum.present+r.present,absent:sum.absent+r.absent,left_early:sum.left_early+r.left_early,marked:sum.marked+r.marked}),{present:0,absent:0,left_early:0,marked:0}),[rows]);
 return <section className="panel mt-4">
  <div className="flex flex-wrap justify-between items-end gap-3"><div><h3 className="section-title">মাসিক শিক্ষার্থী উপস্থিতি রিপোর্ট</h3><p className="muted text-xs mb-0">প্রতিটি শিক্ষার্থীর উপস্থিতি, অনুপস্থিতি ও আগেভাগে চলে যাওয়ার মোট হিসাব।</p></div><label className="field">মাস নির্বাচন<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label></div>
  <div className="form-grid mt-3"><label className="field">শ্রেণি<select value={grade} onChange={e=>{setGrade(e.target.value);setGroup("")}}><option value="">সকল শ্রেণি</option>{[6,7,8,9,10].map(n=><option key={n} value={n}>{toAsciiDigits(n)}ম</option>)}</select></label>{Number(grade)>=9&&<label className="field">বিভাগ<select value={group} onChange={e=>setGroup(e.target.value)}><option value="">সকল বিভাগ</option><option value="science">বিজ্ঞান</option><option value="business">ব্যবসায় শিক্ষা</option><option value="humanities">মানবিক</option></select></label>}</div>
  {loading&&<p className="muted text-sm mt-3">রিপোর্ট তৈরি হচ্ছে…</p>}{error&&<p className="alert danger mt-3">{error}</p>}
  {!loading&&!error&&<><div className="flex flex-wrap gap-3 mt-3 text-sm"><span>শিক্ষার্থী: <b>{toAsciiDigits(rows.length)}</b></span><span>উপস্থিতি: <b>{toAsciiDigits(totals.present)}</b></span><span>অনুপস্থিতি: <b>{toAsciiDigits(totals.absent)}</b></span><span>আগে চলে গেছে: <b>{toAsciiDigits(totals.left_early)}</b></span><span>মোট রেকর্ড: <b>{toAsciiDigits(totals.marked)}</b></span></div>
   <div className="table-wrap mt-3"><table><thead><tr><th>ক্রম</th><th>শিক্ষার্থীর নাম</th><th>শ্রেণি/বিভাগ</th><th>রোল</th><th>উপস্থিত</th><th>অনুপস্থিত</th><th>আগে চলে গেছে</th><th>মোট হাজিরা</th></tr></thead><tbody>{rows.map((r,i)=><tr key={r.student.id}><td>{toAsciiDigits(i+1)}</td><td>{r.student.name}</td><td>{toAsciiDigits(r.student.grade)}{r.student.group?" · "+({science:"বিজ্ঞান",business:"ব্যবসায় শিক্ষা",humanities:"মানবিক"}[r.student.group]||""):""}</td><td>{toAsciiDigits(r.student.roll)}</td><td>{toAsciiDigits(r.present)}</td><td>{toAsciiDigits(r.absent)}</td><td>{toAsciiDigits(r.left_early)}</td><td>{toAsciiDigits(r.marked)}</td></tr>)}</tbody></table></div>{!rows.length&&<p className="empty">এই শ্রেণিতে কোনো শিক্ষার্থী পাওয়া যায়নি।</p>}</>}
 </section>;
}
