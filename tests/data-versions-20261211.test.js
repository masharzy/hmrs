import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {K,sectionKeys,marksKeys,actionKeys,sameVersions,parseKnownVersions} from "../lib/data-version-keys.js";

const read=path=>readFileSync(path,"utf8");

test("version keys are valid Firestore document ids",()=>{
 for(const key of [K.attendance("2026-12-11"),K.examMarks("abc123"),K.classMarks("abc123","7"),K.publications("abc123")])
  assert.equal(key.includes("/"),false);
 assert.equal(K.classMarks("e1","7"),K.classMarks("e1",7),"grade as text or number gives one key");
});

test("each cached section lists the data it is built from",()=>{
 assert.deepEqual(sectionKeys("students"),["students","admissions"]);
 assert.deepEqual(sectionKeys("attendance",{date:"2026-12-11"}),["students","att~2026-12-11"]);
 assert.equal(sectionKeys("attendance",{date:"bad"}),null,"bad dates are not cached");
 assert.deepEqual(sectionKeys("marks",{examId:"e1"}),["students","exams"],"grid mode does not depend on whole-exam marks");
 assert.deepEqual(sectionKeys("marks",{examId:"e1",includeMarks:true}),["students","exams","marks","mx~e1"]);
 assert.deepEqual(sectionKeys("exams",{examId:"a/b"}),["exams","students"],"unsafe exam ids are ignored");
 assert.equal(sectionKeys("records"),null);
 assert.deepEqual(marksKeys("e1",7),["students","exams","marks","pub~e1","mc~e1~7"]);
 assert.deepEqual(marksKeys("e1",null),["students","exams","marks","pub~e1","mx~e1"]);
});

test("writes invalidate what they change, and unknown actions invalidate broadly",()=>{
 assert.deepEqual(actionKeys("marks.batch",{examId:"e1"},{marksGrades:[7,7,8]}),["mx~e1","mc~e1~7","mc~e1~8"]);
 assert.deepEqual(actionKeys("attendance.set",{date:"২০২৬-১২-১১"},{date:"2026-12-11"}),["att~2026-12-11"]);
 assert.deepEqual(actionKeys("result.publish",{examId:"e1"}),["pub~e1","publications"]);
 assert.ok(actionKeys("student.update").includes("students"));
 assert.ok(actionKeys("student.update").includes("marks"),"student edits can move historic marks");
 const unknown=actionKeys("something.new");
 for(const key of ["students","exams","marks","admissions","users"])assert.ok(unknown.includes(key));
});

test("tokens must match exactly to skip a read",()=>{
 const current={actor:"a",build:"b",students:"1"};
 assert.equal(sameVersions({...current},current),true);
 assert.equal(sameVersions({...current,students:"2"},current),false);
 assert.equal(sameVersions({actor:"a",build:"b"},current),false,"missing key");
 assert.equal(sameVersions({...current,extra:"x"},current),false,"extra key");
 assert.equal(sameVersions(null,current),false);
 assert.deepEqual(parseKnownVersions(JSON.stringify(current)),current);
 assert.equal(parseKnownVersions("not json"),null);
 assert.equal(parseKnownVersions("[1]"),null);
 assert.equal(parseKnownVersions("x".repeat(5000)),null);
});

test("every write route invalidates cached data",()=>{
 const portal=read("app/api/portal/route.js");
 assert.match(portal,/const adopted=await bumpVersions\(ctx\.store,actionKeys\(ctx\.action,ctx\.body,ctx\),known\)/);
 assert.match(portal,/Object\.assign\(ctx,\{action,body,store\}\)/);
 for(const route of ["admissions","guardian-requests","install","school-photo","staff-photo","selection-import","security","account-reset"])
  assert.match(read("app/api/"+route+"/route.js"),/export const POST=withVersionBump\(handlePost,/,route);
});

test("reads check versions before loading data",()=>{
 const portal=read("app/api/portal/route.js");
 assert.match(portal,/if\(versions&&sameVersions\(parseKnownVersions\(u\.searchParams\.get\("v"\)\),versions\)\)return json\(\{actor,notModified:true,versions\}\)/);
 assert.match(portal,/const versions=await readVersions\(store,actor,marksKeys\(examId,grade\)\);/);
 assert.match(portal,/studentId\?store\.collection\("students"\)\.doc\(studentId\)\.get\(\)/,"individual publish checks one student");
});

test("the browser keeps data across reloads and confirms it with versions",()=>{
 const portal=read("components/DashboardPortal.jsx");
 assert.match(portal,/await cacheGet\(who\.uid\+"\|route\|"\+key\)/);
 assert.match(portal,/versionParam\(cached\)/);
 assert.match(portal,/if\(action==="result\.publish"\)return r;/,"an individual publish does not reload the section");
 assert.match(portal,/cacheClear\(\);router\.replace/,"sign-out clears cached data");
 const grid=read("components/ResultEntryGrid.jsx");
 assert.match(grid,/loadSheet\(examId,grade\)/);
 assert.match(grid,/knownVersions\?\{knownVersions\}:\{\}/);
});

test("class autosave goes through the one-transaction save with the class grade",()=>{
 const portal=read("app/api/portal/route.js");
 assert.match(portal,/if \(action === "marks\.batch" && body\.grade!==undefined\)/);
 assert.match(portal,/const result=await saveClassMarks\(\{store,actor,examId,grade,entries:body\.entries,/);
 assert.match(portal,/builtFor:\{students:versions\[K\.students\],publications:versions\[K\.publications\(examId\)\]\}/);
 assert.match(read("components/ResultEntryGrid.jsx"),/mutate\("marks\.batch",\{examId,grade,entries:batch,/);
});
