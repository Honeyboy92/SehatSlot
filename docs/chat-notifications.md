# Chat notification setup

This branch requires a Firebase Android app for com.sehatslot.app. The registration alone does not enable production sending.

1. Configure the Android default Firebase app with the matching google_app_id, gcm_defaultSenderId, project_id and google_api_key resources generated from the registered client. Restrict the Android API key to the application and approved signing certificates. Never put service credentials in the mobile app.
2. Apply server/migrations/013.sql before deploying this branch. The chat_devices table uses RLS and is accessed by the private API. Ensure migrations run before login and logout traffic.
3. Configure FCM_PROJECT_ID and a protected FCM_CREDENTIALS_JSON environment variable on the sending server only. This implementation expects a dedicated Google service account from the same project with permission to send FCM messages. Do not store this credential in Git, logs or test fixtures. Without these values, sending is disabled.
4. On two test devices sign in with synthetic patient and doctor accounts. Grant notifications, check both directions on a confirmed visit, test notification denial, duplicate retries, background delivery, token rotation, device reassignment, logout and appointment cancellation. Check that no private content appears on the lock screen. Verify the old build still reads chat history.
5. The data-only FCM event contains a numeric message ID. The authenticated recipient calls POST /api/chat-push/received. The first eligible device acknowledgment sets delivered_at and allows one generic alert. Opening the thread sets read state. Acknowledgment confirms API receipt, not OS notification display. Missed pushes remain recoverable from the inbox. No durable retry queue is implemented.

The backend integration tests simulate delivery acknowledgments. Actual FCM delivery needs a configured project, sender credentials and registered devices.
