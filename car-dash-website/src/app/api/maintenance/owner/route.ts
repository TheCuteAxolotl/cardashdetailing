import { notifyCustomer, reasonText } from "@/lib/notify/notify";

/** Plan offer link: email always, text only with the customer's own consent. */
function sendPlanOffer(offer: { id: string; customerName?: string | null; customerPhone?: string | null; customerEmail?: string | null; name?: string }, link: string, requestId = "first") {
  const name = offer.customerName || "there";
  return notifyCustomer({
    type: "plan_offer", key: `plan_offer:${offer.id}:${requestId}`, manual: true,
    customerName: name, phone: offer.customerPhone || null, email: offer.customerEmail || null,
    sms: { body: `Car Dash Detailing: Your private monthly maintenance plan is ready: ${link}` },
    email_: {
      subject: "Your Car Dash monthly maintenance plan",
      content: {
        preheader: "Your private maintenance plan link is ready.",
        heading: "Your maintenance plan is ready",
        greeting: `Hi ${name.split(" ")[0]},`,
        intro: "Here's the private link to review and start your monthly maintenance plan.",
        rows: [{ label: "Plan", value: offer.name || "" }],
        button: { label: "Review your plan", url: link },
      },
    },
  });
}
import { NextRequest, NextResponse } from "next/server";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import {
  STANDARD_MAINTENANCE_PLAN,
  createMaintenanceOffer,
  getMaintenanceOfferById,
  getMaintenanceSubscriptionById,
  listMaintenanceOffers,
  listMaintenanceSubscriptions,
  setMaintenanceOfferActive,
  syncMaintenanceSubscription,
} from "@/lib/maintenance";
import { normalizePhoneNumber, getPublicSiteUrl } from "@/lib/twilio-sms";
import {
  retrieveMaintenanceSubscription,
  setMaintenanceSubscriptionCancelAtPeriodEnd,
} from "@/lib/stripe-maintenance";
import { stripeInvoiceRuntimeInfo } from "@/lib/stripe-invoice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireMaintenanceAccess(request: NextRequest) {
  const account = await getCurrentAccountFromRequest(request);
  return hasStaffPermission(account, "maintenance") ? account : null;
}

export async function GET(request: NextRequest) {
  try {
    if (!(await requireMaintenanceAccess(request))) {
      return NextResponse.json({ error: "Maintenance permission required." }, { status: 403 });
    }

    const [offers, storedSubscriptions] = await Promise.all([
      listMaintenanceOffers(),
      listMaintenanceSubscriptions(),
    ]);

    const subscriptions = await Promise.all(
      storedSubscriptions.map(async (item) => {
        if (!item.stripeSubscriptionId) return item;
        try {
          const stripe = await retrieveMaintenanceSubscription(item.stripeSubscriptionId);
          return (
            (await syncMaintenanceSubscription({
              id: item.id,
              stripeCustomerId: typeof stripe.customer === "string" ? stripe.customer : null,
              stripeSubscriptionId: stripe.id,
              status: stripe.status || item.status,
              cancelAtPeriodEnd: Boolean(stripe.cancel_at_period_end),
              currentPeriodEnd: stripe.current_period_end || null,
            })) || item
          );
        } catch {
          return item;
        }
      })
    );

    return NextResponse.json({
      standardPlan: STANDARD_MAINTENANCE_PLAN,
      offers,
      subscriptions,
      stripeConfigured: stripeInvoiceRuntimeInfo.checkoutConfigured,
    });
  } catch (error) {
    console.error("Maintenance owner load failed:", error);
    return NextResponse.json({ error: "Could not load maintenance subscriptions." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await requireMaintenanceAccess(request))) {
      return NextResponse.json({ error: "Maintenance permission required." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "create_offer") {
      const customerName = String(body.customerName || "").trim().slice(0, 120);
      const customerEmail = String(body.customerEmail || "").trim().toLowerCase().slice(0, 200) || null;
      const customerPhone = normalizePhoneNumber(String(body.customerPhone || "")) || null;
      const name = String(body.name || "Custom Maintenance").trim().slice(0, 140) || "Custom Maintenance";
      const description = String(body.description || "").trim().slice(0, 600);
      const amountCents = Math.round(Number(body.monthlyPrice || 0) * 100);

      if (!customerName) {
        return NextResponse.json({ error: "Client name is required." }, { status: 400 });
      }
      if (!customerEmail && !customerPhone) {
        return NextResponse.json({ error: "Add the client's email or phone number." }, { status: 400 });
      }
      if (!Number.isFinite(amountCents) || amountCents < 100 || amountCents > 1000000) {
        return NextResponse.json({ error: "Enter a valid monthly price." }, { status: 400 });
      }

      const offer = await createMaintenanceOffer({
        name,
        description,
        amountCents,
        customerName,
        customerEmail,
        customerPhone,
      });
      if (!offer) throw new Error("Could not create maintenance offer.");

      const link = `${getPublicSiteUrl()}/maintenance/${offer.shareToken}`;
      let sent = false;
      let sendWarning = "";

      if (Boolean(body.sendNow) && (customerPhone || customerEmail)) {
        const result = await sendPlanOffer(offer, link);
        sent = result.sms.status === "sent" || result.email.status === "sent";
        if (!sent) sendWarning = "Offer created, but it couldn't be delivered by text or email.";
      }

      return NextResponse.json({ success: true, offer, link, sent, warning: sendWarning || undefined });
    }

    if (action === "send_offer") {
      const offer = await getMaintenanceOfferById(String(body.offerId || ""));
      if (!offer) return NextResponse.json({ error: "Offer not found." }, { status: 404 });
      if (!offer.customerPhone && !offer.customerEmail) {
        return NextResponse.json({ error: "This offer has no client phone or email." }, { status: 400 });
      }

      const link = `${getPublicSiteUrl()}/maintenance/${offer.shareToken}`;
      const result = await sendPlanOffer(offer, link, String(body.requestId || Date.now()));
      if (result.sms.status !== "sent" && result.email.status !== "sent") {
        return NextResponse.json({ error: `The offer link couldn't be delivered. Text: ${reasonText(result.sms.reason) || result.sms.status}. Email: ${reasonText(result.email.reason) || result.email.status}.` }, { status: 502 });
      }
      return NextResponse.json({ success: true, link, sentBy: [result.email.status === "sent" && "email", result.sms.status === "sent" && "text"].filter(Boolean) });
    }

    if (action === "set_offer_active") {
      const offer = await setMaintenanceOfferActive(String(body.offerId || ""), Boolean(body.active));
      if (!offer) return NextResponse.json({ error: "Offer not found." }, { status: 404 });
      return NextResponse.json({ success: true, offer });
    }

    if (action === "cancel_subscription" || action === "resume_subscription") {
      const subscription = await getMaintenanceSubscriptionById(String(body.subscriptionId || ""));
      if (!subscription) return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
      if (!subscription.stripeSubscriptionId) {
        return NextResponse.json({ error: "This subscription is not active in Stripe." }, { status: 409 });
      }

      const stripe = await setMaintenanceSubscriptionCancelAtPeriodEnd(
        subscription.stripeSubscriptionId,
        action === "cancel_subscription"
      );
      const updated = await syncMaintenanceSubscription({
        id: subscription.id,
        stripeCustomerId: typeof stripe.customer === "string" ? stripe.customer : null,
        stripeSubscriptionId: stripe.id,
        status: stripe.status || subscription.status,
        cancelAtPeriodEnd: Boolean(stripe.cancel_at_period_end),
        currentPeriodEnd: stripe.current_period_end || null,
      });
      return NextResponse.json({ success: true, subscription: updated });
    }

    return NextResponse.json({ error: "Invalid maintenance action." }, { status: 400 });
  } catch (error) {
    console.error("Maintenance owner action failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update maintenance subscriptions." },
      { status: 500 }
    );
  }
}
