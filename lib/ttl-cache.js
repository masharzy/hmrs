// Small in-process cache for warm serverless instances. It saves Firestore reads
// for data that many users request at the same time (for example class marks on
// result day). Each instance has its own copy, so only use it where a short
// staleness window is acceptable.
export function createTtlCache({ttlMs,maxEntries=200,now=()=>Date.now()}){
 const entries=new Map();
 const inFlight=new Map();
 function read(key){
  const hit=entries.get(key);
  if(!hit)return undefined;
  if(hit.expiresAt<=now()){entries.delete(key);return undefined}
  return hit.value;
 }
 function write(key,value){
  entries.delete(key);
  entries.set(key,{value,expiresAt:now()+ttlMs});
  while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
 }
 /** Return a cached value, or load it once even if many requests arrive together. */
 async function getOrLoad(key,load){
  const cached=read(key);
  if(cached!==undefined)return cached;
  if(inFlight.has(key))return inFlight.get(key);
  const pending=Promise.resolve().then(load).then(value=>{write(key,value);return value})
   .finally(()=>inFlight.delete(key));
  inFlight.set(key,pending);
  return pending;
 }
 return {get:read,set:write,getOrLoad,delete:key=>entries.delete(key),clear:()=>entries.clear(),get size(){return entries.size}};
}

/** Firestore `in` values matching a grade stored as a number or as a legacy string. */
export const gradeValues=grades=>[...new Set([].concat(grades).flatMap(g=>{
 const n=Number(g);return Number.isInteger(n)?[n,String(n)]:[];
}))];
