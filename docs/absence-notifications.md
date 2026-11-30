
## Student absence notifications (WhatsApp → SMS fallback)

- When a teacher marks a student **Absent**, the server can submit a WhatsApp Business Cloud API template message first. If that API request fails or is not configured, it tries the BulkSMSBD SMS API next.
- This feature is **off by default**. Set `ABSENCE_NOTIFICATIONS_ENABLED=true` only after the WhatsApp template and/or SMS provider credentials are configured as Vercel server environment variables. Never add API keys to browser code or commit real secrets.
- WhatsApp requires a Meta WhatsApp Business Cloud API phone-number ID, access token, and an approved Bengali utility template. Configure `WHATSAPP_ABSENCE_TEMPLATE` to the template name. The template body must contain four text placeholders in this order: student name, class, roll, date. The configured language defaults to `bn`.
- SMS fallback currently uses the BulkSMSBD HTTP API and requires `BULKSMSBD_API_KEY` and an approved `BULKSMSBD_SENDER_ID`. SMS is only attempted when the WhatsApp API request cannot be submitted.
- The dashboard reports whether a request was submitted, and a per-student/per-date record prevents duplicate submissions. A provider's accepted/submitted response is not the same as confirmed handset delivery; delivery receipts/webhooks are not currently implemented.
- If neither provider is configured, attendance is still saved normally and the dashboard explains that notifications are not enabled.
