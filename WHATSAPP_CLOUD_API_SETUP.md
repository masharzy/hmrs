# Meta WhatsApp Cloud API — Principal Panel

The principal panel can send a message to a student's guardian through Meta's WhatsApp Cloud API. The action is restricted to the `principal` role and sends an approved WhatsApp template; it does not automate the WhatsApp mobile app.

## Required Meta setup

1. In Meta for Developers, create or select the school's Meta app and add the WhatsApp product.
2. Connect the school's WhatsApp Business phone number and note its **Phone Number ID**.
3. Generate a server-side access token with the WhatsApp messaging permissions required by Meta. Keep the token private.
4. In WhatsApp Manager, create and obtain approval for a Bengali message template with exactly four body parameters, in this order:
   - `{{1}}`: student name
   - `{{2}}`: class
   - `{{3}}`: roll
   - `{{4}}`: the message written by the principal
5. A possible starting draft for a school-specific notice template is:

   `সম্মানিত অভিভাবক, {{1}} (শ্রেণি {{2}}, রোল {{3}})-এর বিষয়ে হাজী মতিউর রহমান সরকার উচ্চ বিদ্যালয়ের বার্তা: {{4}}`

   Select the category that matches the real purpose of the messages. Meta reviews templates and may change or reject a category or template. Do not use a utility template for promotions or unrelated marketing.

## Vercel environment variables

Add these under the Vercel project **Settings → Environment Variables**. Apply them to the deployment environments you use, then redeploy.

- `WHATSAPP_PHONE_NUMBER_ID`: the connected WhatsApp Business phone number ID
- `WHATSAPP_ACCESS_TOKEN`: the private server-side access token
- `WHATSAPP_GRAPH_API_VERSION`: a currently supported Graph API version (the project default is `v27.0`)
- `WHATSAPP_PRINCIPAL_TEMPLATE`: the exact approved template name
- `WHATSAPP_PRINCIPAL_LANGUAGE`: `bn` if that is the approved template language code

The existing absence notification settings remain separate. Never add the access token as a `NEXT_PUBLIC_*` variable and never commit it to Git.

## How the principal uses it

1. Sign in with the principal account and open the student records.
2. Select **API দিয়ে পাঠান** beside the student's guardian contact actions.
3. Enter the message, confirm the guardian has agreed to receive school WhatsApp messages at that number, and confirm sending.

The server independently verifies the principal role, loads the student's guardian number from the database, sends the approved template, and records an audit/log entry. A request identifier prevents accidental duplicate processing of the same click.

A successful API response means Meta accepted the message request; it is not proof that the message was delivered or read. Delivery status requires a separately configured Meta webhook. Messages outside the customer-service window must use an approved template, and the school must follow WhatsApp's opt-in and messaging policies.
