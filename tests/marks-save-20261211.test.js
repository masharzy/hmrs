import test from "node:test";
import assert from "node:assert/strict";
import {saveClassMarks} from "../lib/marks-save.js";
import {evaluateTranscript} from "../lib/academic.js";
import {gpaFromSummary} from "../lib/mark-summary.js";
const totalOf=scores=>evaluateTranscript({grade:6},scores).total;
const fullBangla={firstCq:50,firstMcq:20,secondCq:25,secondMcq:10};

// Minimal in-memory Firestore: enough for transactions, getAll, equality/in queries
// and merge writes. Counts billed document reads like Firestore does.
function fakeStore(initial={}){
 const docs=new Map(Object.entries(initial).map(([path,data])=>[path,structuredClone(data)]));
 const stats={reads:0};
 const snap=(path)=>{const data=docs.get(path);return {id:path.split("/").pop(),exists:data!==undefined,data:()=>data===undefined?undefined:structuredClone(data)}};
 const merge=(target,source)=>{
  for(const [k,v] of Object.entries(source)){
   if(v&&typeof v==="object"&&!Array.isArray(v)&&target[k]&&typeof target[k]==="object"&&!Array.isArray(target[k]))merge(target[k],v);
   else target[k]=structuredClone(v);
  }
  return target;
 };
 const write=(ref,data,opts)=>{
  const old=docs.get(ref.path);
  if(opts?.mergeFields){
   const next=structuredClone(old||{});
   for(const path of opts.mergeFields){
    const parts=path.split(".");let src=data,dst=next;
    for(const p of parts.slice(0,-1)){src=src[p];dst=dst[p]??=({})}
    dst[parts.at(-1)]=structuredClone(src[parts.at(-1)]);
   }
   docs.set(ref.path,next);return;
  }
  docs.set(ref.path,opts?.merge&&old?merge(structuredClone(old),data):structuredClone(data));
 };
 function query(name,filters=[]){
  return {kind:"query",
   where:(field,op,value)=>query(name,[...filters,{field,op,value}]),
   limit:()=>query(name,filters),
   run(){
    const out=[];
    for(const [path,data] of docs){
     if(!path.startsWith(name+"/")||path.split("/").length!==2)continue;
     if(filters.every(f=>f.op==="=="?data[f.field]===f.value:f.value.includes(data[f.field])))out.push(snap(path));
    }
    stats.reads+=Math.max(1,out.length);
    return {docs:out,size:out.length};
   }
  };
 }
 const store={
  stats,docs,
  collection:name=>({...query(name),doc:id=>({path:name+"/"+id,id})}),
  async runTransaction(fn){
   const pending=[];
   const tx={
    getAll:async(...refs)=>{stats.reads+=refs.length;return refs.map(r=>snap(r.path))},
    get:async q=>q.run(),
    set:(ref,data,opts)=>pending.push(()=>write(ref,data,opts))
   };
   const result=await fn(tx);
   pending.forEach(f=>f());
   return result;
  }
 };
 return store;
}

const principal={uid:"p1",role:"principal"};
const examId="e1";
function school({studentsToken="s1",pubToken="p0",built=true}={}){
 const init={
  "exams/e1":{name:"Half yearly",published:false},
  "dataVersions/students":{v:studentsToken},
  "dataVersions/pub~e1":{v:pubToken},
  "dataVersions/mc~e1~6":{v:"c1"}
 };
 for(const id of ["a","b","c"])init["students/"+id]={name:"Student "+id,grade:6,roll:id.charCodeAt(0)};
 if(built)init["markSummaries/e1_6"]={examId,grade:6,built:true,builtFor:{students:"s1",publications:"p0"},publications:{},
  students:Object.fromEntries(["a","b","c"].map((id,i)=>[id,{grade:6,group:"",roll:i+1,elective:"",fourthSubject:"",optionalId:"",optionalSubject:"",
   name:"Student "+id,total:0,complete:false,passed:false,gpa:null,withoutFourthGpa:null,failedSubjectCount:0,scores:{}}]))};
 return fakeStore(init);
}
let n=0;const newToken=()=>"t"+(++n);
const cell=(studentId,scores,subjectId="bangla")=>({studentId,subjectId,scores});

test("a save with an up-to-date summary reads 5 documents, whatever the number of cells",async()=>{
 const store=school();
 const result=await saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"2026-12-11",
  entries:[cell("a",fullBangla),cell("b",{firstCq:40}),cell("c",{firstCq:30}),cell("a",{first:80,second:40},"english")],
  knownVersions:{"mc~e1~6":"c1"}});
 assert.equal(store.stats.reads,5);
 assert.equal(result.count,4);
 assert.equal(store.docs.get("marks/e1_a_bangla").scores.firstCq,50);
 assert.deepEqual(store.docs.get("markSummaries/e1_6").students.a.scores,{bangla:fullBangla,english:{first:80,second:40}});
 assert.equal(store.docs.get("markSummaries/e1_6").students.a.total,totalOf({bangla:fullBangla,english:{first:80,second:40}}));
 assert.ok(store.docs.get("markSummaries/e1_6").students.a.total>0);
 assert.deepEqual(result.gpaByStudent,gpaFromSummary(principal,store.docs.get("markSummaries/e1_6").students),"GPA and ranks come from the whole class summary");
 assert.deepEqual(Object.keys(result.gpaByStudent).sort(),["a","b","c"]);
 const token=store.docs.get("dataVersions/mc~e1~6").v;
 assert.deepEqual(result.versions,{"mc~e1~6":token},"the writer may keep its cached sheet");
 assert.notEqual(store.docs.get("dataVersions/mx~e1").v,undefined,"whole-exam caches are invalidated");
});

test("another teacher's save in between means the writer must refetch",async()=>{
 const store=school();
 const result=await saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("a",{firstCq:10})],knownVersions:{"mc~e1~6":"old"}});
 assert.deepEqual(result.versions,{});
});

test("a stale summary falls back to student, publication and marks reads",async()=>{
 const store=school({studentsToken:"s2"});
 store.docs.set("marks/e1_a_english",{examId,studentId:"a",subjectId:"english",scores:{first:70,second:30},grade:6});
 store.docs.get("markSummaries/e1_6").students.a.scores={english:{first:1,second:1},history:{x:1}};
 await saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("a",fullBangla)]});
 assert.equal(store.stats.reads,5+2+1,"5 + student and publication documents + the student's marks");
 assert.deepEqual(store.docs.get("markSummaries/e1_6").students.a.scores,{english:{first:70,second:30},bangla:fullBangla},"stale scores are replaced");
 assert.equal(store.docs.get("markSummaries/e1_6").students.b.name,"Student b","other students are untouched");
});

test("missing summary scores are rebuilt from the student's marks",async()=>{
 const store=school({built:false});
 store.docs.set("marks/e1_a_english",{examId,studentId:"a",subjectId:"english",scores:{first:70,second:30},grade:6});
 const result=await saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("a",fullBangla)]});
 assert.equal(store.docs.get("markSummaries/e1_6").students.a.total,totalOf({bangla:fullBangla,english:{first:70,second:30}}));
 assert.deepEqual(store.docs.get("markSummaries/e1_6").students.a.scores,{english:{first:70,second:30},bangla:fullBangla});
 assert.equal(result.gpaByStudent.a.rank,null,"no class ranks until the grid builds the summary");
});

test("published results stay locked, both whole-exam and individual",async()=>{
 const store=school();
 store.docs.get("exams/e1").published=true;
 await assert.rejects(saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("a",{firstCq:1})]}),e=>e.status===409);
 const store2=school();
 store2.docs.get("markSummaries/e1_6").publications={b:{studentId:"b",published:true}};
 await assert.rejects(saveClassMarks({store:store2,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("b",{firstCq:1})]}),e=>e.status===409);
 assert.equal(store2.docs.has("marks/e1_b_bangla"),false,"nothing is written");
});

test("teachers can only save their own subjects and classes",async()=>{
 const store=school();
 const teacher={uid:"t1",role:"teacher",roles:["teacher"],assignedClasses:[6],teachingSubjects:["english"],subjectAssignments:{"6":["english"]}};
 await assert.rejects(saveClassMarks({store,actor:teacher,examId,grade:6,newToken,now:"x",entries:[cell("a",{firstCq:1})]}),e=>e.status===403);
 const ok=await saveClassMarks({store,actor:teacher,examId,grade:6,newToken,now:"x",entries:[cell("a",{first:60},"english")]});
 assert.equal(ok.count,1);
 const other={...teacher,assignedClasses:[7],subjectAssignments:{"7":["english"]}};
 await assert.rejects(saveClassMarks({store,actor:other,examId,grade:6,newToken,now:"x",entries:[cell("a",{first:60},"english")]}),e=>e.status===403);
});

test("bad input is rejected before writing",async()=>{
 const store=school();
 await assert.rejects(saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("a",{firstCq:999})]}));
 await assert.rejects(saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("zzz",{firstCq:1})]}),e=>e.status===404);
 await assert.rejects(saveClassMarks({store,actor:principal,examId,grade:7,newToken,now:"x",entries:[cell("a",{firstCq:1})]}));
 await assert.rejects(saveClassMarks({store,actor:principal,examId,grade:6,newToken,now:"x",entries:[cell("a",{firstCq:1}),cell("a",{firstCq:2})]}));
 assert.equal([...store.docs.keys()].some(k=>k.startsWith("marks/")),false);
});
