import "server-only";
import { prisma } from "@/lib/prisma";

let ready: Promise<void> | null = null;

/**
 * Additive tables for consent-aware notifications. Like booking chat, they are
 * created on first use so Vercel builds never run `prisma db push` (which could
 * drop data). Nothing here alters or deletes existing customer records.
 */
export function ensureNotifySchema() {
  if (!ready) {
    ready = (async () => {
      // Append-only consent ledger. Every opt-in, opt-out or "not selected"
      // is a new row; rows are never edited, so the history stays auditable.
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "CommConsentEvent" (
          "id" TEXT PRIMARY KEY,
          "phone" TEXT,
          "email" TEXT,
          "scope" TEXT NOT NULL,
          "action" TEXT NOT NULL,
          "source" TEXT NOT NULL,
          "disclosureVersion" TEXT,
          "ip" TEXT,
          "userAgent" TEXT,
          "bookingId" TEXT,
          "quoteId" TEXT,
          "actorId" TEXT,
          "note" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "CommConsentEvent_scope_check" CHECK ("scope" IN ('transactional_sms','marketing_sms','marketing_email')),
          CONSTRAINT "CommConsentEvent_action_check" CHECK ("action" IN ('opt_in','opt_out','not_selected')),
          CONSTRAINT "CommConsentEvent_contact_check" CHECK ("phone" IS NOT NULL OR "email" IS NOT NULL)
        )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "CommConsentEvent_phone_idx" ON "CommConsentEvent"("phone","scope","createdAt" DESC)`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "CommConsentEvent_email_idx" ON "CommConsentEvent"("email","createdAt" DESC)`);
      await prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION cd_consent_append_only() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'Consent history is append-only'; END; $$ LANGUAGE plpgsql`);
      await prisma.$executeRawUnsafe(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'cd_consent_append_only_trg') THEN
            CREATE TRIGGER cd_consent_append_only_trg BEFORE UPDATE OR DELETE ON "CommConsentEvent"
            FOR EACH ROW EXECUTE FUNCTION cd_consent_append_only();
          END IF;
        EXCEPTION WHEN duplicate_object THEN NULL; END $$`);

      // One row per notification per channel. The unique dedupe key is what
      // stops repeated cron runs, webhooks or double-clicks from sending twice.
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "NotificationLog" (
          "id" TEXT PRIMARY KEY,
          "dedupeKey" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "channel" TEXT NOT NULL,
          "status" TEXT NOT NULL,
          "reason" TEXT,
          "recipient" TEXT,
          "customerName" TEXT,
          "bookingId" TEXT,
          "quoteId" TEXT,
          "invoiceId" TEXT,
          "providerId" TEXT,
          "attempts" INTEGER NOT NULL DEFAULT 0,
          "manual" BOOLEAN NOT NULL DEFAULT false,
          "actorId" TEXT,
          "subject" TEXT,
          "payload" JSONB,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "sentAt" TIMESTAMP(3),
          CONSTRAINT "NotificationLog_channel_check" CHECK ("channel" IN ('sms','email')),
          CONSTRAINT "NotificationLog_status_check" CHECK ("status" IN ('sending','sent','failed','skipped'))
        )`);
      await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "NotificationLog_dedupeKey_key" ON "NotificationLog"("dedupeKey")`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "NotificationLog_created_idx" ON "NotificationLog"("createdAt" DESC)`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "NotificationLog_booking_idx" ON "NotificationLog"("bookingId")`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "NotificationLog_recipient_idx" ON "NotificationLog"("recipient","createdAt" DESC)`);
      // Email delivery as reported by the provider: pending → sent (Gmail accepted it)
      // → delivered (recipient server confirmed, via delivery report) or bounced
      // (Gmail's undeliverable notice). "failed" = rejected or retries used up.
      await prisma.$executeRawUnsafe(`ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "delivery" TEXT`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "deliveryAt" TIMESTAMP(3)`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "deliveryDetail" TEXT`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "messageRef" TEXT`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "NotificationLog_messageRef_idx" ON "NotificationLog"("messageRef")`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "NotificationLog_delivery_idx" ON "NotificationLog"("channel","delivery","sentAt")`);

      // Addresses that permanently rejected mail are never emailed again
      // automatically, which protects the business Gmail's sending reputation.
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "EmailSuppression" (
          "email" TEXT PRIMARY KEY,
          "reason" TEXT NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
    })().catch((error) => { ready = null; throw error; });
  }
  return ready;
}
