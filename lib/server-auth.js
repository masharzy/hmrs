import "server-only";
import { adminAuth, db } from "./firebase-admin";
import { isAllowedRequestOrigin } from "./origin";
import { toAsciiDigits, parseBanglaNumber } from "./bangla-numbers";
import { classKey, studentKey, canAccessGrade } from "./school-identity.js";
import { normalizedRoles, primaryRole } from "./staff-permissions.js";
export { classKey, studentKey };

export function fail(message, status = 400) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
export function cleanText(value, max = 250) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
export function validGrade(v) { return Number.isInteger(parseBanglaNumber(v)) && parseBanglaNumber(v) >= 6 && parseBanglaNumber(v) <= 10; }
export function canAccessClass(actor, grade) {
  return canAccessGrade(actor, grade);
}
export function needRole(actor, roles) {
  if (!roles.includes(actor.role)) throw Object.assign(Error("আপনার এই কাজের অনুমতি নেই"), { status: 403 });
}

/** Only the signed-in uid (no Firestore read). Disabled or revoked accounts are rejected. */
export async function uidFrom(req) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
  if (!token) throw Object.assign(Error("প্রথমে লগইন করুন"), { status: 401 });
  try { return (await adminAuth().verifyIdToken(token, true)).uid; }
  catch { throw Object.assign(Error("সেশন শেষ হয়েছে; পুনরায় লগইন করুন"), { status: 401 }); }
}
export async function actorFrom(req) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
  if (!token) throw Object.assign(Error("প্রথমে লগইন করুন"), { status: 401 });
  let decoded;
  // Reads skip the extra token-revocation round trip to Google: the user document
  // read below already rejects deactivated accounts. Changes still check revocation.
  try { decoded = await adminAuth().verifyIdToken(token, req.method !== "GET"); }
  catch { throw Object.assign(Error("সেশন শেষ হয়েছে; পুনরায় লগইন করুন"), { status: 401 }); }
  const snap = await db().collection("users").doc(decoded.uid).get();
  if (!snap.exists || !snap.data()?.active) throw Object.assign(Error("অ্যাকাউন্ট অনুমোদিত নয়"), { status: 403 });
  const current=snap.data();
  const roles=normalizedRoles(current);
  return {uid:decoded.uid,...current,roles,role:["principal","assistant_principal","staff_manager","student","guardian"].includes(current.role)?current.role:primaryRole(roles)};
}
export function handleError(e) { console.error("HMRS API:", e.message); return fail(e.status ? e.message : "অনুরোধটি সম্পন্ন করা যায়নি", e.status || 400); }

export function verifyOrigin(req) {
  const allowed = isAllowedRequestOrigin({
    origin: req.headers.get("origin"),
    requestUrl: req.url,
    configuredOrigin: process.env.APP_ORIGIN
  });
  if (!allowed)
    throw Object.assign(Error("অবৈধ অনুরোধের উৎস"), { status: 403 });
}
