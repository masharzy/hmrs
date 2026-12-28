import { actorFrom, fail, handleError, json, needRole, verifyOrigin } from "../../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STAFF_ROLES = ["teacher", "class_teacher", "principal", "assistant_principal", "staff_manager"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function readImageData(value) {
  if (typeof value !== "string") return null;
  const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return null;
  return { mimeType: match[1], base64: match[2] };
}

function textFromInteraction(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  return steps.flatMap(step => Array.isArray(step?.content) ? step.content : [])
    .filter(part => part?.type === "text" && typeof part.text === "string")
    .map(part => part.text).join("\n").trim();
}

export async function POST(req) {
  try {
    verifyOrigin(req);
    const actor = await actorFrom(req);
    needRole(actor, STAFF_ROLES);

    if (!process.env.GEMINI_API_KEY?.trim()) {
      return fail("Vercel Environment Variables-এ GEMINI_API_KEY সেট করা হয়নি", 503);
    }
    if (Number(req.headers.get("content-length") || 0) > 2_900_000) {
      return fail("বোর্ডের ছবিটি ২ MB-এর মধ্যে রাখুন", 413);
    }

    const body = await req.json();
    const mode = body?.mode;
    const image = readImageData(body?.imageData);
    if (!image) return fail("বোর্ডের সঠিক PNG, JPEG বা WebP ছবি দিন (সর্বোচ্চ ২ MB)", 400);
    if (!["recognize", "refine"].includes(mode)) return fail("AI কাজের ধরন সঠিক নয়", 400);

    const model = mode === "recognize"
      ? (process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash")
      : (process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3");
    const prompt = mode === "recognize"
      ? "Read the handwritten content in this classroom whiteboard image. Transcribe Bengali and English exactly as written, preserving line breaks, spelling, mathematical symbols and the original language. Do not translate, explain, summarize or invent missing characters. If a character is genuinely unclear, mark it as [অস্পষ্ট]. Return only the transcription."
      : "Carefully interpret this teacher's classroom whiteboard sketch. Create a clean, polished educational illustration based on the sketch. Preserve the intended objects, relationships, labels and overall meaning; do not add unrelated decoration or new objects. Use clear simple lines, a white background and classroom-friendly visual style. If the sketch contains a house, tree, flower or diagram, refine that same subject rather than changing it. Return the edited image.";

    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "x-goog-api-key": process.env.GEMINI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        store: false,
        input: [{
          type: "user_input",
          content: [
            { type: "text", text: prompt },
            { type: "image", data: image.base64, mime_type: image.mimeType }
          ]
        }],
        ...(mode === "refine" ? { response_format: [{ type: "image", mime_type: "image/png", image_size: "1K", aspect_ratio: "4:3" }] } : {})
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(60000)
    });

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Gemini Smart Classroom request failed:", upstream.status, result?.error?.status || "");
      return fail(upstream.status === 429
        ? "Google AI ব্যবহারের সীমা আপাতত পূর্ণ হয়েছে; কিছুক্ষণ পরে চেষ্টা করুন"
        : "Google AI থেকে ফলাফল পাওয়া যায়নি। API key, model access ও quota পরীক্ষা করুন", 502);
    }

    if (mode === "recognize") {
      const text = textFromInteraction(result);
      if (!text) return fail("AI কোনো লেখা শনাক্ত করতে পারেনি। বোর্ডের লেখা একটু বড় করে আবার চেষ্টা করুন", 422);
      return json({ ok: true, mode, text });
    }

    const generated = result?.output_image || (Array.isArray(result?.steps)
      ? result.steps.flatMap(step => Array.isArray(step?.content) ? step.content : []).find(part => part?.type === "image" && part.data)
      : null);
    if (!generated?.data) {
      return fail("AI ছবি তৈরি করেনি। একটু পরিষ্কার স্কেচ দিয়ে আবার চেষ্টা করুন", 422);
    }
    const mimeType = /^image\\/(png|jpeg|webp)$/.test(generated.mime_type || "")
      ? generated.mime_type
      : "image/png";
    return json({ ok: true, mode, imageData: "data:" + mimeType + ";base64," + generated.data });
  } catch (error) {
    return handleError(error);
  }
}
