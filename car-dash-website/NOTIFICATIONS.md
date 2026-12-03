# Customer notifications and SMS consent

All customer confirmations, reminders, invoices and receipts go through `src/lib/notify/`.

## Rules
- **SMS is optional everywhere.** Quote and booking forms require name, phone and email, but the SMS checkbox is unchecked by default and never required. A phone number alone is never treated as consent.
- **Email always goes out** for transactional notices (when a valid, non-bounced email exists). Texts are added only with current consent.
- **Consent ledger** (`CommConsentEvent`) is append-only (a database trigger rejects edits and deletes). Each opt-in stores the disclosure version shown (`SMS_DISCLOSURES` in `lib/notify/consent.ts`, mirrored in `components/SmsConsentField.tsx`). The newest event wins; a STOP always beats an older opt-in, and only a newer opt-in (website checkbox, the customer's preference link, or a START reply) restores texting.
- **Staff can't opt anyone in.** The owner can view consent, record an opt-out a customer asks for, retry failures and unpause a bounced email after the customer confirms it.
- **Hard stop:** `sendTransactionalSms` refuses any number whose latest opt-in/opt-out is an opt-out, for every screen and job (verification codes excepted). Twilio error 21610 is recorded as an opt-out.
- **Reassigned numbers:** consent given before a number was released no longer applies.
- **Duplicates:** every notice has a stable key per channel in `NotificationLog` (unique). Cron overlaps, webhook repeats and double-clicks can't send twice. Rescheduled appointments get new keys.
- **Owner alerts:** if no channel could deliver an automated notice, a Discord alert is sent (existing `DISCORD_WEBHOOK_URL`).

## Email
Sent through the business Gmail the owner connects in Owner → Email (`cardashdetailing.il@gmail.com`, app password encrypted at rest). Gmail signs mail from gmail.com with Google's SPF/DKIM/DMARC, and replies land in that monitored inbox. Permanent SMTP rejections and Gmail "Delivery Status Notification" bounces (checked by the reminder cron every 30 minutes) suppress the address (`EmailSuppression`).

Gmail personal accounts are limited to about 500 recipients per day. If volume grows, move to a dedicated provider (e.g. Resend) with a verified cardashdetailing.com domain; only `lib/notify/email.ts` needs to change.

## Where to look
- Owner → Communications → **Notifications & consent** (`/owner/notifications`): delivery log with filters and retry, customer lookup with consent history, opted-out list, invalid contacts, upcoming reminders.
- Customers: `/preferences` (linked in every email, signed for 180 days; or signed-in with a verified phone).

## Tests
`tests/notify/` runs 28 routing scenarios against a local Postgres. See `tests/notify/README.md`.
