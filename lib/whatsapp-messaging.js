import "server-only";

const responseBody = async response => {
  const raw = await response.text();
  try { return JSON.parse(raw); } catch { return { raw }; }
};

export async function sendPrincipalWhatsApp({ phone, student, message }) {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const template = process.env.WHATSAPP_PRINCIPAL_TEMPLATE;
  if (!phoneId || !token || !template) {
    throw Object.assign(
      Error("Meta WhatsApp API সেটআপ অসম্পূর্ণ। Phone Number ID, Access Token ও অনুমোদিত Principal Template Vercel-এ যোগ করুন।"),
      { status: 503 }
    );
  }

  const version = process.env.WHATSAPP_GRAPH_API_VERSION || "v27.0";
  const response = await fetch(
    "https://graph.facebook.com/" + version + "/" + encodeURIComponent(phoneId) + "/messages",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phone,
        type: "template",
        template: {
          name: template,
          language: { code: process.env.WHATSAPP_PRINCIPAL_LANGUAGE || "bn" },
          components: [{
            type: "body",
            parameters: [
              { type: "text", text: String(student.name || "শিক্ষার্থী").slice(0, 100) },
              { type: "text", text: String(student.grade || "").slice(0, 20) },
              { type: "text", text: String(student.roll || "").slice(0, 20) },
              { type: "text", text: String(message).slice(0, 900) }
            ]
          }]
        }
      })
    }
  );
  const data = await responseBody(response);
  const messageId = data?.messages?.[0]?.id;
  if (!response.ok || !messageId) {
    const reason = data?.error?.error_user_title || data?.error?.message || "Meta WhatsApp API request failed";
    throw Object.assign(Error(String(reason).slice(0, 350)), { status: 502 });
  }
  return { messageId };
}
