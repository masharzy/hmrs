import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createTtlCache,gradeValues} from "../lib/ttl-cache.js";
import {summaryEntry,gpaFromSummary,summaryId} from "../lib/mark-summary.js";

const read=path=>readFileSync(path,"utf8");

test("ttl cache returns fresh values, expires them and bounds its size",async()=>{
 let clock=0,loads=0;
 const cache=createTtlCache({ttlMs:1000,maxEntries:2,now:()=>clock});
 const load=async()=>++loads;
 assert.equal(await cache.getOrLoad("a",load),1);
 assert.equal(await cache.getOrLoad("a",load),1,"second call within TTL is served from cache");
 clock=1000;
 assert.equal(await cache.getOrLoad("a",load),2,"expired entry is reloaded");
 await cache.getOrLoad("b",load);await cache.getOrLoad("c",load);
 assert.equal(cache.size,2);
 assert.equal(cache.get("a"),undefined,"oldest entry is evicted");
});

test("ttl cache shares one load between concurrent requests and does not cache failures",async()=>{
 const cache=createTtlCache({ttlMs:1000});
 let loads=0;
 const slow=()=>new Promise(resolve=>setTimeout(()=>resolve(++loads),5));
 const values=await Promise.all([cache.getOrLoad("k",slow),cache.getOrLoad("k",slow),cache.getOrLoad("k",slow)]);
 assert.deepEqual(values,[1,1,1]);
 assert.equal(loads,1);
 await assert.rejects(cache.getOrLoad("bad",async()=>{throw Error("x")}));
 assert.equal(await cache.getOrLoad("bad",async()=>"ok"),"ok");
});

test("gradeValues matches numeric and legacy string grades",()=>{
 assert.deepEqual(gradeValues(9),[9,"9"]);
 assert.deepEqual(gradeValues([6,"7",6,"x"]),[6,"6",7,"7"]);
});

test("marks register reads only the selected class and refreshes GPA once after typing",()=>{
 const route=read("app/api/portal/route.js");
 assert.match(route,/if\(scoped\)query=query\.where\("grade","in",gradeValues\(grade\)\)/);
 const grid=read("components/ResultEntryGrid.jsx");
 assert.doesNotMatch(grid,/refreshServerGpa\(\);?\s*\n?\s*\}catch/,"no whole-sheet read after autosave");
 assert.doesNotMatch(grid,/if\(savedCount\)(refreshServerGpa|scheduleServerGpaRefresh)/);
 assert.match(route,/where\("examId","==",examId\)\.where\("studentId","in",ids\)/,"saves read only the changed students' marks");
 const portal=read("components/DashboardPortal.jsx");
 assert.match(portal,/if\(tab==="marks"&&markMode==="grid"\)\{examSequence\.current\+\+/,"grid mode does not fetch the whole exam twice");
 assert.match(portal,/wantMarks\?"&marks=1":""/);
 assert.match(read("lib/dashboard-data.js"),/if\(includeMarks&&examId/);
});

test("student results read class marks once per class, not every class per student",()=>{
 const lib=read("lib/published-student-results.js");
 assert.match(lib,/where\("grade","in",gradeValues\(grade\)\)/);
 assert.match(lib,/classMarksCache\.getOrLoad/);
 assert.doesNotMatch(lib,/where\("examId","==",exam\.id\)\.limit\(5000\)/);
});

test("overview uses aggregate counts and scoped attendance reads",()=>{
 const lib=read("lib/dashboard-data.js");
 assert.match(lib,/where\("date","==",date\)\.where\("status","==","present"\)\.count\(\)/);
 assert.match(lib,/attendanceQuery\.where\("grade","in",gradeValues\(grades\)\)/);
});

test("public data is CDN cached and the PIN account list loads on demand",()=>{
 const api=read("app/api/public/route.js");
 assert.match(api,/s-maxage=60, stale-while-revalidate=86400/);
 assert.match(api,/return failed \? unavailable\(body\) : cached\(body\)/,"errors are never cached");
 assert.doesNotMatch(read("lib/public-client.js"),/cache:"no-store"/);
 const reset=read("components/AccountPinReset.jsx");
 assert.doesNotMatch(reset,/useEffect\(\(\)=>\{load\(\)\},\[\]\)/);
 assert.match(reset,/onFocus=\{loadOnce\}/);
});

test("class summary ranks the whole class and only returns students the teacher may see",()=>{
 const report=(total,complete=true,passed=true)=>({total,complete,passed,gpa:passed?4:0,withoutFourthGpa:passed?4:0,rows:[]});
 const students={
  a:summaryEntry({grade:6,roll:1},report(500)),
  b:summaryEntry({grade:6,roll:2},report(700)),
  c:summaryEntry({grade:6,roll:3},report(600,true,false))
 };
 assert.equal(summaryId("exam1","6"),"exam1_6");
 assert.equal(students.a.total,500);
 assert.equal("scores" in students.a,false,"no marks are stored in the summary");
 const all=gpaFromSummary({role:"principal"},students);
 assert.deepEqual([all.b.rank,all.c.rank,all.a.rank],[1,2,3]);
 assert.equal(all.c.meritRank,null,"failed students have no merit position");
 assert.equal(all.a.meritRank,2);
 const none=gpaFromSummary({role:"teacher",assignedClasses:[],teachingSubjects:[]},students);
 assert.deepEqual(none,{});
});

test("saved scores merge into the summary like the marks documents do",async()=>{
 const {applyScoreChanges}=await import("../lib/mark-summary.js");
 const before={bangla:{written:40,mcq:20},math:{written:50}};
 const after=applyScoreChanges(before,[{studentId:"s",subjectId:"bangla",scores:{mcq:25}},{studentId:"s",subjectId:"english",scores:{written:30},replace:true}]);
 assert.deepEqual(after,{bangla:{written:40,mcq:25},math:{written:50},english:{written:30}});
 assert.deepEqual(before.bangla,{written:40,mcq:20},"input is not mutated");
});

test("a save reads the class summary instead of the class marks, and sheets are cached on the client",()=>{
 const route=read("app/api/portal/route.js");
 assert.match(route,/const missing=group\.filter\(s=>!known\[s\.id\]\?\.scores\)/,"marks are queried only for students missing from the summary");
 assert.match(route,/summaryEntry\(student,report,subjectMap\.get\(student\.id\)\|\|\{\}\)/,"the grid stores scores in the summary");
 const grid=read("components/ResultEntryGrid.jsx");
 assert.match(grid,/cacheGet\(key\)/);
 assert.match(read("components/DashboardPortal.jsx"),/const ckey=examCacheKey\(v\),cached=v\?await cacheGet\(ckey\):null/);
});

test("functions run next to Firestore, and slow Firestore cannot hang pages",()=>{
 assert.deepEqual(JSON.parse(read("vercel.json")).regions,["sin1"],"Firestore is in asia-southeast1 (Singapore)");
 const api=read("app/api/public/route.js");
 assert.match(api,/status: 503/,"failures keep the CDN's last good copy");
 assert.match(api,/within\(db\(\)\.collection\("settings"\)/);
 const portal=read("app/api/portal/route.js");
 assert.match(portal,/Promise\.race\(\[handleGet\(req\),deadline\]\)/);
 assert.match(read("lib/server-auth.js"),/verifyIdToken\(token, req\.method !== "GET"\)/);
});
