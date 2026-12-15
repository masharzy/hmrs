import { db } from "../../../lib/firebase-admin";
import { publicTeachers } from "../../../lib/public-staff.js";

export const dynamic = "force-dynamic";

// Public, non-personal data. Vercel's CDN serves it for a minute, then keeps serving
// the last good copy (for up to a day) while it refreshes in the background, so
// visitors never wait for Firestore and the home page stays up if Firestore is slow,
// down or over quota. Edits by the principal appear within about a minute.
const PUBLIC_CACHE = "public, max-age=0, s-maxage=60, stale-while-revalidate=86400";
const cached = data => Response.json(data, { headers: { "Cache-Control": PUBLIC_CACHE } });
// Failures are 503 and never cached, so the CDN keeps its last good copy.
const unavailable = data => Response.json(data, { status: 503, headers: { "Cache-Control": "no-store" } });
// Firestore retries quota and network errors for a long time; give up after 4 s.
const within = (promise, ms = 4000) => Promise.race([promise,
  new Promise((_, reject) => setTimeout(() => reject(Error("Firestore timeout")), ms))]);

export async function GET() {
  try {
    // A failed notices query must not hide an otherwise available hero photo.
    const [noticeResult, settingsResult, routinesResult, teachersResult, publicStaffResult] = await Promise.allSettled([
      within(db().collection("notices").orderBy("createdAt", "desc").limit(100).get()),
      within(db().collection("settings").doc("school").get()),
      within(db().collection("routines").orderBy("updatedAt", "desc").limit(30).get()),
      within(db().collection("users").where("role", "in", ["principal", "assistant_principal", "staff_manager", "teacher", "class_teacher"]).limit(150).get()),\n      within(db().collection("publicStaff").orderBy("createdAt", "desc").limit(250).get())
    ]);
    const notices = noticeResult.status === "fulfilled"
      ? noticeResult.value.docs.map(d => ({ id: d.id, ...d.data() })).filter(n => n.published)
      : [];
    const settings = settingsResult.status === "fulfilled" && settingsResult.value.exists
      ? settingsResult.value.data()
      : {};
    const routines = routinesResult.status === "fulfilled"
      ? routinesResult.value.docs.map(d=>({id:d.id,...d.data()}))
          .filter(r=>r.published===true)
          .map(({id,title,kind,grade,group,imageUrl,updatedAt})=>({id,title,kind,grade,group,imageUrl,updatedAt}))
      : [];
    const teachers = teachersResult.status === "fulfilled"
      ? publicTeachers(teachersResult.value.docs.map(d => d.data()))
      : [];
    const publicStaff = publicStaffResult.status === "fulfilled" ? publicStaffResult.value.docs.map(d => ({ name: String(d.data().name || "").trim().slice(0,120), designation: String(d.data().designation || "").trim().slice(0,120), isClassTeacher:false, homeroom:[], subjects:[], photoUrl:"", phone:"" })).filter(x => x.name && x.designation) : [];\n    const body = { notices, settings, routines, teachers: [...teachers, ...publicStaff], ...(settingsResult.status === "rejected" ? { setupRequired: true } : {}) };
    const failed = [noticeResult, settingsResult, routinesResult, teachersResult, publicStaffResult].some(r => r.status === "rejected");
    return failed ? unavailable(body) : cached(body);
  } catch {
    return unavailable({ notices: [], settings: {}, routines: [], teachers: [], setupRequired: true });
  }
}
