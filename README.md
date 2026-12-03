# Localdrop
Run one Next.js server on your local network with Node.js 24.x.

1. Run `npm ci` and copy `.env.example` to `.env.local`.
2. Set `RESEND_API_KEY` to your Resend API key and `EMAIL_FROM` to a sender on your verified domain. The host needs internet access for email delivery.
3. Run `npm run build` then `npm start`. For development use `npm run dev`.
4. Open the host's LAN address on port 3000 on each device. Enter the same email and verify each device with a fresh code. Complete one login before requesting the next code.
5. Drop files or folders into the transfer desk and download from the shared inbox. Use device chat to exchange messages.

Files persist in .inbox under an email-specific directory. Older unassigned files stay on disk outside the private rooms. The last 100 chat messages per email and login sessions live in memory and clear on restart. Run a single server process. Sessions expire after one day. Use a trusted LAN for HTTP or serve through HTTPS and enable COOKIE_SECURE.

## Deploy on Vercel

1. Create an Upstash Redis database. Copy its REST URL and writable REST token.
2. Create a Supabase project and a **private** Storage bucket named `localdrop`. Keep its access policies private. Copy the project URL and legacy service_role key. Set the bucket file-size limit to suit your transfers.
3. Configure a sender domain in Resend. Set all six service variables listed in .env.example in your Vercel project's production environment. Keep these server-side. Vercel activates hosted mode and secure cookies automatically.
4. From this folder run `npx vercel link` to link your project, then `npx vercel --prod` after setting the variables. Alternatively import this repository into Vercel using the Next.js preset.
5. Open the same HTTPS deployment URL on both devices and verify the same mailbox on each. Devices can use Wi-Fi or cellular. Upload a file, then download it from the other device's shared inbox.

Hosted uploads go directly to the private bucket. Email verification, device sessions, and the last 100 chat messages per account use Redis. Hosted storage starts empty. Local files stay on the original host and can be uploaded through the hosted app.
