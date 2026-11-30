import "server-only";

const normalizeGuardianPhone = student => {
  const values = [student.fatherPhone, student.motherPhone];
  for (const value of values) {
    const digits = String(value || "").replace(/\D/g, "");
    if (/^01[3-9]\d{8}$/.test(digits)) return "88" + digits;
    if (/^8801[3-9]\d{8}$/.test(digits)) return digits;
    if (/^1[3-9]\d{8}$/.test(digits)) return "880" + digits;
  }
  return "";
};

const responseBody = async response => {
  const raw = await response.text();
  try { return JSON.parse(raw); } catch { return { raw }; }
};

async function sendWhatsApp(phone, student, date) {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const template = process.env.WHATSAPP_ABSENCE_TEMPLATE;
  if (!phoneId || !token || !template) return { configured: false };
  const version = process.env.WHATSAPP_GRAPH_API_VERSION || "v27.0";
  const response = await fetch("https://graph.facebook.com/" + version + "/" + encodeURIComponent(phoneId) + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "template",
      template: {
        name: template,
        language: { code: process.env.WHATSAPP_ABSENCE_LANGUAGE || "bn" },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: String(student.name || "শিক্ষার্থী") },
            { type: "text", text: String(student.grade || "") },
            { type: "text", text: String(student.roll || "") },
            { type: "text", text: String(date) }
          ]
        }]
      }
    })
  });
  const data = await responseBody(response);
  const messageId = data?.messages?.[0]?.id;
  return response.ok && messageId
    ? { ok: true, reference: messageId }
    : { ok: false, error: data?.error?.message || data?.raw || "WhatsApp API request failed" };
}

async function sendSms(phone, student, date) {
  const apiKey = process.env.BULKSMSBD_API_KEY;
  const senderId = process.env.BULKSMSBD_SENDER_ID;
  if (!apiKey || !senderId) return { configured: false };
  const message = "সম্মানিত অভিভাবক, " + (student.name || "আপনার সন্তান") +
    " (শ্রেণি " + student.grade + ", রোল " + student.roll + ") আজ " + date +
    " বিদ্যালয়ে অনুপস্থিত। অনুগ্রহ করে বিদ্যালয়ের সঙ্গে যোগাযোগ করুন। — হাজী মতিউর রহমান সরকার উচ্চ বিদ্যালয়";
  const form = new URLSearchParams({ api_key: apiKey, senderid: senderId, number: phone, message });
  const response = await fetch("https://bulksmsbd.net/api/smsapi", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    signal: AbortSignal.timeout(12000)
  });
  const data = await responseBody(response);
  const code = Number(data?.response_code ?? data?.code ?? data?.raw);
  return response.ok && code === 202
    ? { ok: true, reference: data?.message_id || data?.reference || null }
    : { ok: false, error: data?.error || data?.message || data?.raw || "SMS gateway request failed" };
}

export async function sendAbsenceNotification({ store, student, date }) {
  if (process.env.ABSENCE_NOTIFICATIONS_ENABLED !== "true") {
    return { status: "not_configured", message: "অনুপস্থিতি সংরক্ষিত হয়েছে; স্বয়ংক্রিয় বার্তা এখনো চালু করা হয়নি।" };
  }
  const phone = normalizeGuardianPhone(student);
  if (!phone) return { status: "no_phone", message: "অনুপস্থিতি সংরক্ষিত হয়েছে; অভিভাবকের বৈধ মোবাইল নম্বর পাওয়া যায়নি।" };

  const key = String(date) + "_" + String(student.id);
  const ref = store.collection("attendanceNotifications").doc(key);
  const claim = await store.runTransaction(async tx => {
    const old = await tx.get(ref);
    const item = old.exists ? old.data() : {};
    if (item.status === "submitted") return { skip: true, item };
    if (item.status === "sending" && Date.now() - Number(item.startedAtMs || 0) < 120000) {
      return { skip: true, item };
    }
    tx.set(ref, {
      studentId: student.id, date, phone, status: "sending",
      startedAtMs: Date.now(), updatedAt: new Date().toISOString()
    }, { merge: true });
    return { skip: false };
  });
  if (claim.skip) {
    return claim.item?.status === "submitted"
      ? { status: "already_submitted", message: "এই দিনের অনুপস্থিতির বার্তা আগেই পাঠানোর জন্য জমা হয়েছে।" }
      : { status: "pending", message: "বার্তা পাঠানোর প্রক্রিয়া ইতিমধ্যে চলছে।" };
  }

  const failures = [];
  try {
    const whatsapp = await sendWhatsApp(phone, student, date);
    if (whatsapp.ok) {
      await ref.set({ status: "submitted", channel: "whatsapp", providerReference: whatsapp.reference || null, updatedAt: new Date().toISOString() }, { merge: true });
      return { status: "submitted", channel: "whatsapp", message: "WhatsApp-এ বার্তা পাঠানোর অনুরোধ সফল হয়েছে।" };
    }
    if (whatsapp.configured === false) failures.push("WhatsApp API সেটআপ করা হয়নি");
    else failures.push("WhatsApp: " + whatsapp.error);
  } catch (error) {
    failures.push("WhatsApp: " + (error?.message || "অনুরোধ ব্যর্থ"));
  }

  try {
    const sms = await sendSms(phone, student, date);
    if (sms.ok) {
      await ref.set({ status: "submitted", channel: "sms", providerReference: sms.reference || null, updatedAt: new Date().toISOString() }, { merge: true });
      return { status: "submitted", channel: "sms", message: "WhatsApp সম্ভব হয়নি; SMS পাঠানোর অনুরোধ সফল হয়েছে।" };
    }
    if (sms.configured === false) failures.push("SMS Gateway সেটআপ করা হয়নি");
    else failures.push("SMS: " + sms.error);
  } catch (error) {
    failures.push("SMS: " + (error?.message || "অনুরোধ ব্যর্থ"));
  }

  await ref.set({ status: "failed", error: failures.join("; ").slice(0, 500), updatedAt: new Date().toISOString() }, { merge: true });
  return { status: "failed", message: "অনুপস্থিতি সংরক্ষিত হয়েছে, কিন্তু WhatsApp ও SMS—কোনো মাধ্যমেই বার্তা পাঠানো যায়নি।" };
}
