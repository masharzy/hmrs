import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createTtlCache,gradeValues} from "../lib/ttl-cache.js";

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
 assert.doesNotMatch(grid,/if\(savedCount\)refreshServerGpa\(\)/,"no whole-sheet read after every autosave");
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
 assert.match(api,/s-maxage=60, stale-while-revalidate=300/);
 assert.match(api,/return failed \? uncached\(body\) : cached\(body\)/,"errors are never cached");
 assert.doesNotMatch(read("lib/public-client.js"),/cache:"no-store"/);
 const reset=read("components/AccountPinReset.jsx");
 assert.doesNotMatch(reset,/useEffect\(\(\)=>\{load\(\)\},\[\]\)/);
 assert.match(reset,/onFocus=\{loadOnce\}/);
});
