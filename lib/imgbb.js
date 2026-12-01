/**
 * Server-side ImgBB upload. The API key is never returned to the browser.
 * ImgBB v1 accepts base64 image data in a multipart POST body.
 */
function uploadError(message, status = 502) {
  return Object.assign(new Error(message), { status });
}

export function isImgBBImageUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname === "i.ibb.co" &&
      parsed.pathname.length > 1 && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export async function uploadImageToImgBB({ bytes, apiKey, name, fetchImpl = fetch }) {
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!key) throw uploadError("Vercel-এ IMGBB_API_KEY সেট করা নেই", 503);

  const formData = new FormData();
  formData.set("image", Buffer.from(bytes).toString("base64"));
  if (name) formData.set("name", name);

  let response;
  try {
    response = await fetchImpl("https://api.imgbb.com/1/upload?key=" + encodeURIComponent(key), {
      method: "POST",
      body: formData,
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw uploadError(timedOut
      ? "ImgBB সার্ভার নির্ধারিত সময়ে সাড়া দেয়নি। ইন্টারনেট সংযোগ যাচাই করে কিছুক্ষণ পর আবার চেষ্টা করুন।"
      : "ইন্টারনেট সংযোগ বা ImgBB সার্ভারে যোগাযোগ ব্যর্থ হয়েছে। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন; বারবার হলে Vercel-এর IMGBB_API_KEY সেটিং যাচাই করতে হবে।");
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw uploadError("ImgBB থেকে সঠিক উত্তর পাওয়া যায়নি");
  }
  if (!response.ok || payload?.success !== true) {
    const detail = typeof payload?.error?.message === "string" ? payload.error.message.trim().slice(0, 180) : "";
    const status = response.status ? " (HTTP " + response.status + ")" : "";
    throw uploadError("ImgBB ছবি গ্রহণ করেনি" + status + (detail ? "। কারণ: " + detail : "। সম্ভাব্য কারণ: API key ভুল/নিষ্ক্রিয়, আপলোডের সীমা শেষ, অথবা ImgBB সাময়িকভাবে অনুপলব্ধ। Vercel-এর IMGBB_API_KEY যাচাই করুন।"));
  }

  const photoUrl = payload?.data?.url;
  if (!isImgBBImageUrl(photoUrl))
    throw uploadError("ImgBB থেকে সঠিক HTTPS ছবির লিংক পাওয়া যায়নি");

  return { photoUrl, imageId: String(payload.data.id || "").slice(0, 100) };
}
