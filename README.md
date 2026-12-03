# Localdrop
Open the app on both devices, verify the same email, give each device a name, and select the recipient by name and short identifier. Keep both pages open. Drop files or folders, or send a message. The receiver accepts each connection and saves the resulting download. Folders travel as ZIP archives.

## Direct transfers
File contents, file names and messages travel over an encrypted WebRTC data channel. The app uses STUN to discover available direct routes. Restrictive firewalls or NAT can prevent a connection. Transfers up to 256 MiB are assembled in browser memory. Closing the receiving page releases unsaved downloads.

## Deploy on Vercel
Use Node.js 24 and the Next.js preset. Set RESEND_API_KEY and EMAIL_FROM for a verified sender, plus UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for login sessions, device presence and temporary WebRTC signaling. Each device heartbeat expires after about 30 seconds. No file storage service is required. Redeploy and open the same HTTPS URL on both devices.

## Local development
Copy .env.example to .env.local and configure Resend. Run npm ci, npm run build and npm start. Leave the Redis variables empty to keep login and discovery state in server memory. Use HTTPS for reliable browser support when testing across devices.
