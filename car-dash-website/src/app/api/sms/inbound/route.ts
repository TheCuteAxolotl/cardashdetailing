import { NextRequest, NextResponse } from "next/server";
import { storeInboundSms } from "@/lib/inbound-sms";
import { recordConsentEvent } from "@/lib/notify/consent";
import {
  getInboundSmsWebhookUrl,
  validateTwilioWebhook,
} from "@/lib/twilio-sms";

export const runtime = "nodejs";

function twimlResponse(status = 200) {
  return new NextResponse('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
    status,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}

function formDataToRecord(form: FormData) {
  const params: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") params[key] = value;
  }
  return params;
}

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const params = formDataToRecord(form);
    const signature = request.headers.get("x-twilio-signature");
    const configuredWebhookUrl = getInboundSmsWebhookUrl();
    const forwardedHost = request.headers.get("x-forwarded-host");
    const host = request.headers.get("host");
    const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
    const forwardedUrl = forwardedHost
      ? `${forwardedProto}://${forwardedHost}${request.nextUrl.pathname}${request.nextUrl.search}`
      : "";
    const hostUrl = host
      ? `${forwardedProto}://${host}${request.nextUrl.pathname}${request.nextUrl.search}`
      : "";
    const validationUrls = Array.from(
      new Set([configuredWebhookUrl, request.url, forwardedUrl, hostUrl].filter(Boolean))
    );

    const validRequest = validationUrls.some((url) =>
      validateTwilioWebhook(signature, url, params)
    );

    if (!validRequest) {
      console.warn("Rejected inbound SMS webhook with an invalid Twilio signature.", {
        requestUrl: request.url,
        configuredWebhookUrl,
        forwardedUrl,
      });
      return twimlResponse(403);
    }

    // Record STOP / START replies in the consent history. Twilio's Messaging
    // Service also enforces STOP itself; this keeps the website in agreement
    // with it. HELP replies are answered by Twilio's built-in HELP message.
    const keyword = String(params.OptOutType || "").toUpperCase()
      || ({ STOP: "STOP", STOPALL: "STOP", UNSUBSCRIBE: "STOP", CANCEL: "STOP", END: "STOP", QUIT: "STOP", OPTOUT: "STOP", REVOKE: "STOP", START: "START", UNSTOP: "START" } as Record<string, string>)[String(params.Body || "").trim().toUpperCase()] || "";
    if (keyword === "STOP" || keyword === "START") {
      try {
        await recordConsentEvent({
          phone: params.From,
          action: keyword === "STOP" ? "opt_out" : "opt_in",
          source: keyword === "STOP" ? "sms_stop_keyword" : "sms_start_keyword",
          note: `Reply "${String(params.Body || "").trim().slice(0, 20)}" · ${params.MessageSid || ""}`,
        });
      } catch (error) {
        console.error("Could not record SMS keyword consent change:", error);
      }
    }

    await storeInboundSms({
      from: params.From,
      to: params.To,
      sid: params.MessageSid,
      body: params.Body,
      mediaCount: Number.parseInt(params.NumMedia || "0", 10) || 0,
      createdAt: new Date(),
    });

    return twimlResponse();
  } catch (error) {
    console.error("Inbound SMS webhook failed:", error);
    return twimlResponse(500);
  }
}
