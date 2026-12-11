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

// All version tokens live in one document, dataVersions/feed ({v: {key: token}}):
// a version check is one read, a change is one write, and browsers listen to this
// single document to learn in real time which data changed (see lib/realtime-feed.js).
const feedRef=store=>collection(store).doc("feed");

/** The feed's token map (one read). */
export async function readFeed(store){
 const snap=await feedRef(store).get();
 const v=snap.exists?snap.data()?.v:null;
 return v&&typeof v==="object"?v:{};
}

/** Current tokens for these keys plus the actor and build. One read. */
export async function readVersions(store,actor,keys,feed){
 const v=feed||await readFeed(store);
 const out={actor:actorToken(actor),build:BUILD};
 for(const key of new Set(keys))out[key]=String(v[key]||"0");
 return out;
}

/** Give these keys new tokens (one write). */
export async function bumpVersions(store,keys){
 const unique=[...new Set(keys)].filter(Boolean);
 if(!unique.length)return {};
 await feedRef(store).set({v:Object.fromEntries(unique.map(key=>[key,newToken()])),at:new Date().toISOString()},{merge:true});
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
