# Localdrop
Open the app on both devices, verify the same email, give each device a name, and select the recipient by name and short identifier. Keep both pages open. Drop files or folders, or send a message. The receiver accepts each connection and saves the resulting download. Folders travel as ZIP archives.

## Direct transfers
File contents, file names and messages travel over an encrypted WebRTC data channel. The app uses STUN to discover available direct routes. Restrictive firewalls or NAT can prevent a connection. Transfers up to 256 MiB are assembled in browser memory. Closing the receiving page releases unsaved downloads.

## Deploy on Vercel
Use Node.js 24 and the Next.js preset. Set RESEND_API_KEY and EMAIL_FROM for a verified sender, plus UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for login sessions, device presence and temporary WebRTC signaling. Each device heartbeat expires after about 30 seconds. No file storage service is required. Redeploy and open the same HTTPS URL on both devices.

## Local development
Copy .env.example to .env.local and configure Resend. Run npm ci, npm run build and npm start. Leave the Redis variables empty to keep login and discovery state in server memory. Use HTTPS for reliable browser support when testing across devices.

## Connections that fail after acceptance
Keep both pages open while accepting. If the devices cannot connect directly across networks, a private coturn relay can forward encrypted WebRTC packets without saving files. To enable this optional route, configure coturn with use-auth-secret, a realm, and a static-auth-secret. Set TURN_SHARED_SECRET on Vercel to that shared secret and TURN_URLS to comma-separated reachable TURN addresses, for example turn:relay.example.com:3478?transport=udp,turns:relay.example.com:5349?transport=tcp. Configure the relay's advertised address, TLS certificate and firewall for its listener and relay ports. Redeploy after changing variables. The app issues temporary credentials to signed-in devices. Leaving these variables empty keeps transfers direct-only.
