import "server-only";
import {createHash,randomBytes} from "node:crypto";
import {db} from "./firebase-admin.js";

const collection=store=>store.collection("dataVersions");
export const newVersionToken=()=>Date.now().toString(36)+randomBytes(4).toString("hex");
const newToken=newVersionToken;
// Data shape can change between deployments; a new build invalidates every cache.
const BUILD=process.env.VERCEL_GIT_COMMIT_SHA||process.env.VERCEL_DEPLOYMENT_ID||"local";

/** What an actor may see depends on these fields; a change to them invalidates their caches. */
export function actorToken(actor){
 const fields=["uid","role","roles","studentId","assignedClasses","teachingSubjects","subjectAssignments","classTeacherClasses","active"];
 const value=JSON.stringify(fields.map(f=>actor?.[f]??null));
 return createHash("sha256").update(value).digest("base64url").slice(0,16);
}

// Version tokens live in two documents ({v: {key: token}}), so browsers can listen
// to what concerns them (lib/realtime-feed.js):
//  - dataVersions/feed: everything except attendance; changes are occasional.
//  - dataVersions/attendance: att~{date} keys; changes with every attendance mark,
//    listened to only by screens that show attendance.
// A version check reads one or both; a change writes the one it concerns.
const docFor=key=>key.startsWith("att~")?"attendance":"feed";

/** Token map of one feed document (one read). */
export async function readFeed(store,name="feed"){
 const snap=await collection(store).doc(name).get();
 const v=snap.exists?snap.data()?.v:null;
 return v&&typeof v==="object"?v:{};
}

/** Current tokens for these keys plus the actor and build. One read per document used. */
export async function readVersions(store,actor,keys,feed){
 const unique=[...new Set(keys)];
 const names=[...new Set(unique.map(docFor))].filter(name=>!(feed&&name==="feed"));
 const maps=await Promise.all(names.map(name=>readFeed(store,name)));
 const v=Object.assign({},feed||{},...maps);
 const out={actor:actorToken(actor),build:BUILD};
 for(const key of unique)out[key]=String(v[key]||"0");
 return out;
}

/** Give these keys new tokens (one write per document concerned). */
export async function bumpVersions(store,keys){
 const unique=[...new Set(keys)].filter(Boolean);
 if(!unique.length)return {};
 const at=new Date().toISOString(),byDoc=new Map();
 for(const key of unique){if(!byDoc.has(docFor(key)))byDoc.set(docFor(key),{});byDoc.get(docFor(key))[key]=newToken()}
 const batch=store.batch();
 for(const [name,v] of byDoc)batch.set(collection(store).doc(name),{v,at},{merge:true});
 await batch.commit();
 return {};
}

/** Wrap a route handler so a successful call invalidates these version keys. */
export function withVersionBump(handler,keys,getStore){
 return async function(req,...rest){
  const response=await handler(req,...rest);
  if(response?.ok){
   try{await bumpVersions(getStore?getStore():db(),keys)}
   catch(e){console.error("Data versions:",e?.message)}
  }
  return response;
 };
}
