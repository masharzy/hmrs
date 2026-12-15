"use client";
import {useMemo,useState} from "react";
import {toAsciiDigits} from "../lib/bangla-numbers";
import {enGrade} from "../lib/result-english";
export default function StudentDemotion({students=[],working,mutate,onClose}){
 const [grade,setGrade]=useState(""),[confirmed,setConfirmed]=useState(false);
 const eligible=useMemo(()=>students.filter(s=>Number.isInteger(Number(s.promotedFrom))&&Number(s.promotedFrom)>=6&&Number(s.promotedFrom)<Number(s.grade)&&(!grade||Number(s.grade)===Number(grade))),[students,grade]);
 async function run(){const r=await mutate("student.demote",{all:true,grade:grade||undefined});if(r)setConfirmed(true);}
 return <div className="record-modal-backdrop" role="dialog" aria-modal="true"><div className="record-modal">
 <div className="flex justify-between items-center gap-3 mb-3"><h3 className="font-bold">Demote Students</h3><button type="button" className="btn sm" onClick={onClose}>Close</button></div>
 {confirmed?<div className="grid gap-3"><div className="alert">{toAsciiDigits(eligible.length)} students have been returned to their previously recorded classes.</div><button className="btn primary justify-self-start" onClick={onClose}>Done</button></div>:<div className="grid gap-3">
 <label className="field">Current class<select value={grade} onChange={e=>setGrade(e.target.value)}><option value="">All eligible classes</option>{[7,8,9,10].map(g=><option key={g} value={g}>{enGrade(g)}</option>)}</select></label>
 <p>{toAsciiDigits(eligible.length)} students have a saved previous class and can be demoted.</p>
 <div className="alert">Only class, group and roll registry information will be adjusted. Marks, attendance, fees and personal details remain unchanged. If the previous roll is occupied, the next available roll is assigned. Students without saved promotion history are excluded.</div>
 <div className="inline-actions"><button className="btn primary" disabled={working||!eligible.length} onClick={run}>Demote {toAsciiDigits(eligible.length)} students</button><button className="btn" onClick={onClose}>Cancel</button></div>
 </div>}
 </div></div>;
}
