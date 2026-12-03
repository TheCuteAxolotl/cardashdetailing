# Automatic two-hour detailing reminders

## What gets sent
- Every five minutes, the production cron checks confirmed bookings whose start time is about two hours away in the configured booking timezone (default `America/Chicago`).
- It emails the customer, and also texts them when they have current SMS consent (see `NOTIFICATIONS.md`). Both go through `lib/notify`.
- The message includes the service, available vehicle details, appointment date/time and the service address **only when one was recorded**. Private owner notes are never included.
- The SMS is stored in both the phone-number conversation timeline and the booking's chat (de-duplicated by Twilio SID in the unified inbox).

## Safety
- **Confirmed bookings only.** Pending bookings and quotes never trigger reminders.
- **Consent required for texts.** Texts go only to numbers whose latest consent record is an opt-in (website checkbox, preference link, or START reply). Older website bookings with `SMS consent: Yes` still count unless a later STOP exists. Staff-entered bookings never count. Everyone with a valid email gets the email reminder.
- Cancelled/completed bookings don't get reminders. Changes to the appointment time automatically change what is eligible.
- One row per booking/date/time/channel in `NotificationLog` (unique key) prevents duplicates from overlapping cron runs or a manual reminder. Temporary failures are retried by the same cron for up to 24 hours (3 attempts).
- No customer reminders send without a configured `CRON_SECRET` (and existing Twilio credentials).

## Activate
1. Ensure the Vercel project uses `car-dash-website` as its root directory and uses the **Pro** plan (Hobby cron schedules cannot run every five minutes).
2. In Vercel project environment variables, configure `CRON_SECRET` with a long unpredictable string (at least 16 characters). Keep it private. Use the production environment.
3. Ensure the existing `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_MESSAGING_SERVICE_SID` are correctly configured.
4. Deploy this change. Vercel reads `vercel.json` and invokes `GET /api/cron/appointment-reminders` every five minutes with `Authorization: Bearer <CRON_SECRET>`.
5. Confirm the cron is active in Vercel's Cron Jobs settings and inspect its function logs. The response reports candidate, sent, skipped, and failed counts without exposing customer details.

## Local testing
Run `npx tsx tests/detail-appointment-reminders.test.ts` from `car-dash-website`.

Note: Reminder delivery may be several minutes after the exact two-hour mark due to the five-minute polling cadence and provider processing. After a prolonged outage beyond the ten-minute window, the job won't send a late reminder.
