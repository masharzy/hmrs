"use client";
// Browser cache for dashboard data that survives reloads and closed apps.
// Every entry carries the server's version tokens; the server confirms them before
// the entry is shown as current (see lib/data-version-keys.js). Entries belong to one
// signed-in user and are cleared on sign-out.
const DB_NAME="hmrs-cache",STORE="entries",DB_VERSION=1;
// Safety net: even with matching tokens, refetch at least this often.
export const MAX_AGE_MS=30*60*1000;
// Data confirmed this recently is used without asking the server again.
export const REVALIDATE_MS=60*1000;

const memory=new Map();
let opening=null;
function openDb(){
 if(typeof indexedDB==="undefined")return Promise.resolve(null);
 if(!opening)opening=new Promise(resolve=>{
  try{
   const req=indexedDB.open(DB_NAME,DB_VERSION);
   req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>resolve(null);
   req.onblocked=()=>resolve(null);
  }catch{resolve(null)}
 });
 return opening;
}
async function run(mode,work){
 const db=await openDb();
 if(!db)return undefined;
 return new Promise(resolve=>{
  try{
   const tx=db.transaction(STORE,mode),req=work(tx.objectStore(STORE));
   tx.oncomplete=()=>resolve(req?.result);
   tx.onerror=tx.onabort=()=>resolve(undefined);
  }catch{resolve(undefined)}
 });
}

const usable=entry=>entry&&entry.versions&&Date.now()-(entry.fetchedAt||0)<MAX_AGE_MS?entry:null;

/** A cached entry that may still be current (to be confirmed with its versions). */
export async function cacheGet(key){
 if(memory.has(key))return usable(memory.get(key));
 const entry=await run("readonly",store=>store.get(key));
 if(entry)memory.set(key,entry);
 return usable(entry);
}
/** Same as cacheGet, without touching IndexedDB. */
export const cachePeek=key=>usable(memory.get(key));

export function cacheSet(key,entry){
 if(!entry?.versions)return;
 memory.set(key,entry);
 run("readwrite",store=>store.put(entry,key));
}
export function cacheDelete(key){memory.delete(key);run("readwrite",store=>store.delete(key))}
export function cacheClear(){memory.clear();return run("readwrite",store=>store.clear())}

/** Adopt new tokens the server returned after our own write. */
export function cacheAdopt(key,versions){
 const entry=memory.get(key);
 if(!entry?.versions||!versions)return;
 const relevant=Object.keys(versions).filter(k=>k in entry.versions);
 if(!relevant.length)return;
 cacheSet(key,{...entry,versions:{...entry.versions,...Object.fromEntries(relevant.map(k=>[k,versions[k]]))}});
}

export const isFresh=entry=>!!entry&&Date.now()-(entry.validatedAt||0)<REVALIDATE_MS;
export const versionParam=entry=>entry?.versions?"&v="+encodeURIComponent(JSON.stringify(entry.versions)):"";

// Plain key/value storage in the same database (no versions, no expiry), for small
// things such as marks typed but not yet saved. Cleared with cacheClear on sign-out.
export async function kvGet(key){return run("readonly",store=>store.get("kv|"+key))}
export function kvSet(key,value){return run("readwrite",store=>store.put(value,"kv|"+key))}
export function kvDelete(key){return run("readwrite",store=>store.delete("kv|"+key))}
export const sinceParam=entry=>entry?.since?"&since="+encodeURIComponent(entry.since):"";
