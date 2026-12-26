# Chat notification setup

The Firebase project sehatslot-android-92 has an Android app for com.sehatslot.app. The registration alone does not enable production sending.

1. Android uses the client identifiers in res/values/firebase.xml generated from the registered client. Restrict the Android API key to the application and approved signing certificates. Never put service credentials in the mobile app.
2. Apply server/migrations/013.sql before deploying this branch. The chat_devices table uses RLS and is accessed by the private API. Ensure migrations run before login and logout traffic.
3. Enable the Cloud Messaging, STS and IAM Credentials APIs. Configure workload identity federation from the Vercel production deployment only. The pool sehatslot-vercel and provider production must be scoped to the team and project IDs and production environment. Allow only that subject to impersonate chat-push@sehatslot-android-92.iam.gserviceaccount.com with cloudmessaging.messages.create. Never download a service-account key. The server skips sending outside Vercel production.
4. On two test devices sign in with synthetic patient and doctor accounts. Grant notifications, check both directions on a confirmed visit, test notification denial, duplicate retries, background delivery, token rotation, device reassignment, logout and appointment cancellation. Check that no private content appears on the lock screen. Verify the old build still reads chat history.
5. The data-only FCM event contains a numeric message ID. The authenticated recipient calls POST /api/chat-push/received. The first eligible device acknowledgment sets delivered_at and allows one generic alert. Opening the thread sets read state. Acknowledgment confirms API receipt, not OS notification display. Missed pushes remain recoverable from the inbox. No durable retry queue is implemented.

The backend integration tests simulate delivery acknowledgments. Actual FCM delivery needs a configured project, sender credentials and registered devices.
