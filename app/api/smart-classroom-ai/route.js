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

function responseParts(data) {
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
  const content = candidates[0]?.content;
  return Array.isArray(content?.parts) ? content.parts : [];
}

export async function POST(req) {
  try {
    verifyOrigin(req);
    const actor = await actorFrom(req);
    needRole(actor, STAFF_ROLES);

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return fail("Vercel Environment Variables-এ GEMINI_API_KEY সেট করা হয়নি", 503);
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
      : (process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1");
    const prompt = mode === "recognize"
      ? "Read the handwritten content in this classroom whiteboard image. Transcribe Bengali and English exactly as written, preserving line breaks, spelling, mathematical symbols and the original language. Do not translate, explain, summarize or invent missing characters. If a character is genuinely unclear, mark it as [অস্পষ্ট]. Return only the transcription."
      : "Edit the provided classroom whiteboard sketch into a clean, polished educational illustration. Preserve the same subject, intended objects, labels, relationships and overall meaning. Do not add unrelated decoration or new objects. Use clear simple lines, a plain white background and a classroom-friendly visual style. Refine the exact sketch rather than replacing it with a different idea.";

    const generationConfig = mode === "refine"
      ? { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "4:3", imageSize: "1K" } }
      : { responseModalities: ["TEXT"] };

    const upstream = await fetch(
      "https://generativelanguage.googleapis.com/v1/models/" + encodeURIComponent(model) + ":generateContent",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { inline_data: { mime_type: image.mimeType, data: image.base64 } },
              { text: prompt }
            ]
          }],
          generationConfig
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(60000)
      }
    );

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Gemini Smart Classroom request failed:", upstream.status, result?.error?.status || "");
      return fail(upstream.status === 429
        ? "Google AI ব্যবহারের সীমা আপাতত পূর্ণ হয়েছে; কিছুক্ষণ পরে চেষ্টা করুন"
        : "Google AI থেকে ফলাফল পাওয়া যায়নি। API key, model access ও quota পরীক্ষা করুন", 502);
    }

    const parts = responseParts(result);
    if (mode === "recognize") {
      const text = parts.filter(part => typeof part?.text === "string")
        .map(part => part.text).join("\n").trim();
      if (!text) return fail("AI কোনো লেখা শনাক্ত করতে পারেনি। বোর্ডের লেখা একটু বড় করে আবার চেষ্টা করুন", 422);
      return json({ ok: true, mode, text });
    }

    const generated = parts.find(part => part?.inlineData?.data || part?.inline_data?.data);
    const data = generated?.inlineData?.data || generated?.inline_data?.data;
    if (!data) return fail("AI ছবি তৈরি করেনি। একটু পরিষ্কার স্কেচ দিয়ে আবার চেষ্টা করুন", 422);
    const mimeType = generated?.inlineData?.mimeType || generated?.inline_data?.mime_type || "image/png";
    return json({ ok: true, mode, imageData: "data:" + mimeType + ";base64," + data });
  } catch (error) {
    return handleError(error);
  }
}
