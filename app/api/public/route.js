import { db } from "../../../lib/firebase-admin";
import { publicTeachers } from "../../../lib/public-staff.js";

export const dynamic = "force-dynamic";

// Public, non-personal data. Let Vercel's CDN serve it for a minute (and a stale
// copy while it refreshes) so visitors and bots do not each trigger Firestore reads.
// Edits by the principal appear on the home page within about a minute.
const PUBLIC_CACHE = "public, max-age=0, s-maxage=60, stale-while-revalidate=300";
const cached = data => Response.json(data, { headers: { "Cache-Control": PUBLIC_CACHE } });
// A failure response must not be cached, so the next request retries Firestore.
const uncached = data => Response.json(data, { headers: { "Cache-Control": "no-store" } });

export async function GET() {
  try {
    // A failed notices query must not hide an otherwise available hero photo.
    const [noticeResult, settingsResult, routinesResult, teachersResult] = await Promise.allSettled([
      db().collection("notices").orderBy("createdAt", "desc").limit(100).get(),
      db().collection("settings").doc("school").get(),
      db().collection("routines").orderBy("updatedAt", "desc").limit(30).get(),
      db().collection("users").where("role", "in", ["principal", "assistant_principal", "staff_manager", "teacher", "class_teacher"]).limit(150).get()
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
    const body = { notices, settings, routines, teachers, ...(settingsResult.status === "rejected" ? { setupRequired: true } : {}) };
    const failed = [noticeResult, settingsResult, routinesResult, teachersResult].some(r => r.status === "rejected");
    return failed ? uncached(body) : cached(body);
  } catch {
    return uncached({ notices: [], settings: {}, routines: [], teachers: [], setupRequired: true });
  }
}
