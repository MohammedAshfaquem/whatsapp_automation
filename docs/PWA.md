# WhatsApp Automation PWA

The installed app uses the existing logo and Django session. Open `/app/` on HTTPS in Chrome on Android and select **Install app** from the browser menu. In the inbox, tap **Enable inbox alerts** and allow notifications. Each browser/device opts in separately. Switching workspaces moves this device's push subscription to the active workspace. Login expiry/logout stops delivery; opening the app after login reconnects an existing browser subscription.

## Server configuration

Install `requirements.txt`, apply migrations, and generate a persistent VAPID key pair in the existing production environment file:

```sh
python manage.py configure_web_push --env-file .env.lightsail --subject https://wapp.neorizsolutions.com
python manage.py migrate --noinput
```

Run key generation in an environment with the application's dependencies. It preserves existing keys and never prints private key material. Restart web, events and retry processes after adding the keys. Docker Compose must recreate containers to reload environment variables. Back up the environment file securely: replacing the keys requires browsers to unsubscribe and enable notifications again.

The existing retry worker processes the durable push queue every cycle (normally about 30 seconds plus other queue work). It sends generic alerts for newly created inbound WhatsApp messages to subscribed staff who can access the inbox, checking mute settings, active account/workspace permissions and login-session expiry at delivery time. Failed sends retry up to five times; expired subscriptions are removed. Delivery is at least once: notification tags coalesce retries. No customer message content is included in push payloads. Only supported browser push-provider hosts are accepted.

The service worker is served at `/app/sw.js` with `/app/` scope. It caches only a generic offline page; private API responses, conversations, media and authenticated pages are never cached. It opens the conversation on notification tap, resolving the workspace through authenticated bootstrap. Chrome/Android notification settings, connection availability and battery restrictions can delay delivery. Force-stopping Chrome can prevent background delivery until reopened.

## Phone acceptance checks

1. Install from the HTTPS app URL and confirm the name and existing logo.
2. Sign in, open the inbox, enable alerts and accept the Android/browser prompt.
3. Minimize the app and lock the phone. Send a WhatsApp message to the connected business number from a different phone. Confirm one generic alert and tap it to open that chat.
4. Mute the chat; verify the next message produces no alert. Unmute to restore alerts.
5. Disable inbox alerts; verify no further alerts on this device. Re-enable them.
6. Sign out; verify alerts stop. Sign back in and open the inbox to reconnect.
7. Turn off networking and open the app; confirm the offline page shows no conversations.

USB debugging is optional and is useful for Chrome remote inspection. It is not required to install the PWA.
