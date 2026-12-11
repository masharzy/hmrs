import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ticketPayload,signTicket,verifyTicket,ticketWrites,sameGate,TICKET_TTL_MS} from "../lib/marks-ticket.js";

const read=path=>readFileSync(path,"utf8");
const secret="test-secret";
const roster=["a","b","c"].map((id,i)=>({id,name:"S"+id,grade:6,roll:i+1}));
const gate={users:"u1",students:"s1",exams:"x1","pub~e1":"p1","pub~e2":"q1"};
const principal={uid:"p1",role:"principal"};
const teacher={uid:"t1",role:"teacher",roles:["teacher"],assignedClasses:[6],teachingSubjects:["english"],subjectAssignments:{"6":["english"]}};
const make=(actor,extra={})=>ticketPayload({actor,examId:"e1",grade:6,exam:{published:false},roster,publications:[],gate,now:1000,...extra});

test("tickets are signed, bound to the account and expire",()=>{
 const t=signTicket(make(principal),secret);
 assert.equal(verifyTicket(t,secret,{uid:"p1",now:2000}).examId,"e1");
 assert.throws(()=>verifyTicket(t,secret,{uid:"other",now:2000}),e=>e.code==="ticket-stale");
 assert.throws(()=>verifyTicket(t,secret,{uid:"p1",now:1000+TICKET_TTL_MS+1}),e=>e.code==="ticket-stale");
 assert.throws(()=>verifyTicket(t,"wrong",{uid:"p1",now:2000}),e=>e.code==="ticket-stale");
 const [body,sig]=t.split(".");
 const forged=JSON.parse(Buffer.from(body,"base64url").toString());
 forged.actor.role="principal";forged.uid="p1";forged.students.zzz={};
 assert.throws(()=>verifyTicket(Buffer.from(JSON.stringify(forged)).toString("base64url")+"."+sig,secret,{uid:"p1",now:2000}),e=>e.code==="ticket-stale");
});

test("one write per changed cell, nothing else",()=>{
 const payload=verifyTicket(signTicket(make(principal),secret),secret,{uid:"p1",now:2000});
 const writes=ticketWrites(payload,[
  {studentId:"a",subjectId:"bangla",scores:{firstCq:50}},
  {studentId:"b",subjectId:"bangla",scores:{firstCq:40}},
  {studentId:"a",subjectId:"english",scores:{first:70}}
 ]);
 assert.equal(writes.length,3);
 assert.deepEqual(writes[0],{id:"e1_a_bangla",data:{examId:"e1",studentId:"a",subjectId:"bangla",scores:{firstCq:50},grade:6}});
});

test("teachers can enter only their own subjects; bad input is rejected",()=>{
 const payload=verifyTicket(signTicket(make(teacher),secret),secret,{uid:"t1",now:2000});
 assert.equal(ticketWrites(payload,[{studentId:"a",subjectId:"english",scores:{first:60}}]).length,1);
 assert.throws(()=>ticketWrites(payload,[{studentId:"a",subjectId:"bangla",scores:{firstCq:1}}]),e=>e.status===403);
 assert.throws(()=>ticketWrites(payload,[{studentId:"zzz",subjectId:"english",scores:{first:1}}]),e=>e.status===403);
 assert.throws(()=>ticketWrites(payload,[{studentId:"a",subjectId:"english",scores:{first:999}}]));
 assert.throws(()=>ticketWrites(payload,[{studentId:"a",subjectId:"english",scores:{first:1}},{studentId:"a",subjectId:"english",scores:{first:2}}]));
 const other=make({...teacher,assignedClasses:[7],subjectAssignments:{"7":["english"]}});
 assert.deepEqual(other.students,{},"no students for a class the teacher does not teach");
});

test("published results are locked in the ticket",()=>{
 const one=make(principal,{publications:[{studentId:"b",published:true}]});
 assert.equal("b" in one.students,false);
 assert.equal("a" in one.students,true);
 const all=make(principal,{exam:{published:true}});
 assert.deepEqual(all.students,{});
 assert.deepEqual(make(principal,{exam:{deleted:true}}).students,{});
});

test("a ticket stops working when accounts, students, exams or this exam's publications change",()=>{
 const payload=make(principal);
 assert.equal(sameGate(payload,gate),true);
 assert.equal(sameGate(payload,{...gate,"pub~e2":"q2"}),true,"another exam's publication does not matter");
 for(const changed of [{users:"u2"},{students:"s2"},{exams:"x2"},{"pub~e1":"p2"}])
  assert.equal(sameGate(payload,{...gate,...changed}),false,JSON.stringify(changed));
});

test("the autosave endpoint writes marks only and reads only the gate",()=>{
 const route=read("app/api/portal/route.js");
 const save=route.slice(route.indexOf("async function saveMarksWithTicket"),route.indexOf("// Every successful action changes the feed tokens"));
 assert.match(save,/const uid=await uidFrom\(req\)/,"no user document read");
 assert.match(save,/const feed=await readFeed\(store\)/,"exactly one Firestore read: the feed document");
 assert.equal((save.match(/\.get\(\)/g)||[]).length,0);
 assert.match(save,/batch\.set\(store\.collection\("marks"\)\.doc\(write\.id\)/);
 assert.doesNotMatch(save,/audit\(|markSummaries|bumpVersions/);
 assert.match(route,/if\(peek\?\.action==="marks\.save"\)return saveMarksWithTicket\(req,peek\)/);
 const grid=read("components/ResultEntryGrid.jsx");
 assert.match(grid,/action:"marks\.save",ticket:entry\.ticket,entries:batch/);
 assert.match(grid,/sinceParam\(cached\)/,"sheets sync only changed marks");
 assert.match(read("firestore.indexes.json"),/"updatedAt"/);
});

test("realtime: feed documents readable by signed-in users only; marks for leadership",()=>{
 const rules=read("firestore.rules");
 assert.match(rules,/match \/dataVersions\/\{feedName\} \{\s*allow get: if request\.auth != null && feedName in \["feed", "attendance"\];/);
 assert.match(rules,/match \/marks\/\{markId\} \{\s*allow read: if leadership\(\);/);
 assert.match(rules,/match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
 assert.doesNotMatch(rules,/allow write: if (?!false)/);
 const versions=read("lib/data-versions.js");
 assert.match(versions,/batch\.set\(collection\(store\)\.doc\(name\),\{v,at\},\{merge:true\}\)/,"a change is one write per feed document");
 assert.match(read("lib/realtime-feed.js"),/onSnapshot\(doc\(db, "dataVersions", name\)/);
 assert.match(read("lib/data-versions.js"),/const docFor=key=>key\.startsWith\("att~"\)\?"attendance":"feed";/);
 const portal=read("components/DashboardPortal.jsx");
 assert.match(portal,/subscribeFeed\(feed=>onFeedChange\(feed,false\),"feed"\)/);
 assert.match(portal,/subscribeFeed\(feed=>onFeedChange\(feed,true\),"attendance"\)/,"attendance feed only where attendance is shown");
 assert.match(portal,/function mergeDelta\(cached,r,now\)/);
 assert.match(read("app/api/portal/route.js"),/where\("date","==",options\.date\)\.where\("updatedAt",">",since\)/,"attendance sends only changed records");
 assert.match(read("components/ResultEntryGrid.jsx"),/where\("updatedAt",">",since\)\),snap=>/);
});
