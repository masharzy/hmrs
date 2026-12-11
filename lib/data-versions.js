import "server-only";
import {createHash,randomBytes} from "node:crypto";
import {db} from "./firebase-admin.js";
import {gatePatch} from "./data-version-keys.js";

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

/** Current tokens for these keys plus the actor and build. One read per key. */
export async function readVersions(store,actor,keys){
 const unique=[...new Set(keys)];
 const snaps=unique.length?await store.getAll(...unique.map(key=>collection(store).doc(key))):[];
 const out={actor:actorToken(actor),build:BUILD};
 unique.forEach((key,i)=>{out[key]=snaps[i].exists?String(snaps[i].data()?.v||"0"):"0"});
 return out;
}

/**
 * Give these keys new tokens. For keys in `known` (the browser's current tokens),
 * the new token is returned only if nothing else changed the key since: then the
 * browser, which already applied its own change, can keep its cached copy.
 */
export async function bumpVersions(store,keys,known={}){
 const unique=[...new Set(keys)].filter(Boolean);
 if(!unique.length)return {};
 const now=new Date().toISOString();
 const tokens=Object.fromEntries(unique.map(key=>[key,newToken()]));
 const adoptable=unique.filter(key=>typeof known?.[key]==="string");
 if(!adoptable.length){
  const batch=store.batch();
  for(const key of unique)batch.set(collection(store).doc(key),{v:tokens[key],at:now});
  const gate=gatePatch(tokens);
  if(Object.keys(gate).length)batch.set(collection(store).doc("gate"),{...gate,at:now},{merge:true});
  await batch.commit();
  return {};
 }
 return store.runTransaction(async tx=>{
  const snaps=await tx.getAll(...adoptable.map(key=>collection(store).doc(key)));
  const adopted={};
  adoptable.forEach((key,i)=>{
   const before=snaps[i].exists?String(snaps[i].data()?.v||"0"):"0";
   if(before===known[key])adopted[key]=tokens[key];
  });
  for(const key of unique)tx.set(collection(store).doc(key),{v:tokens[key],at:now});
  const gate=gatePatch(tokens);
  if(Object.keys(gate).length)tx.set(collection(store).doc("gate"),{...gate,at:now},{merge:true});
  return adopted;
 });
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
