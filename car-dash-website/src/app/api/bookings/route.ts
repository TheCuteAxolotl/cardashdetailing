import { needsTravelFee, TRAVEL_FEES_ENABLED } from "@/lib/travel-fee-policy";
import { verifyTravelFeeQuote } from "@/lib/travel-fee";
import { CONDITION_TAG_IDS, conditionTagLabels } from "@/lib/booking-conditions";
import { readTeams } from "@/lib/detailer-teams";
import { ensureBookingReference } from "@/lib/booking-reference";
import { cleanEmail, recordConsentEvent, SMS_DISCLOSURE_VERSION } from "@/lib/notify/consent";
import { notifyBooking } from "@/lib/notify/booking-notices";
import { discordIpLine } from "@/lib/discord-ip";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureTenDollarPackagePriceUpdate } from "@/lib/ten-dollar-pricing-update";
import { normalizePhoneNumber } from "@/lib/twilio-sms";
import { getAuthFromRequest } from "@/lib/auth";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { getClientIp, hashVisitor } from "@/lib/support-security";
import { addBookingSystemMessage, getBookingChatUrl } from "@/lib/booking-chat";
import { DEFAULT_PRICING_PAGES, VEHICLE_LABELS, getPackagePrice, parsePricingConfig } from "@/lib/pricing-config";
import {
  DEFAULT_BOOKING_PRICING,
  DISCOUNT_CODES_KEY,
  STANDALONE_HEADLIGHT_SERVICE_ID,
  STANDALONE_UNDERCARRIAGE_SERVICE_ID,
  undercarriageService,
  isUndercarriageServiceName,
  calculateDiscount,
  describeDiscount,
  discountAppliesToTarget,
  normalizeDiscountCode,
  parseBookingPricingConfig,
  addOnIncludedInPackage,
  parseDiscountCodes,
} from "@/lib/booking-pricing";
import { totalBookingMinutes, recommendedServiceMinutes } from "@/lib/booking-duration";
import { PROMOTIONS_KEY, matchingPromotion, parsePromotions, promotionalPrice } from "@/lib/promotions";
import { checkDiscountAvailability } from "@/lib/discount-usage";
import { ensureGuestQuoteSupport } from "@/lib/quote-guest";
import { createBookingWithSlotProtection, BookingSlotConflictError, BookingSlotUnavailableError } from "@/lib/booking-slot";
import { isDateString, normalizeBookingTime } from "@/lib/booking-availability";
import { embedBookingPhotos } from "@/lib/booking-photos";
import { bookingServiceAddress, customerVisibleBookingNotes } from "@/lib/booking-owner-details";

function required(form: FormData, key: string) {
  const value = String(form.get(key) ?? "").trim();
  if (!value) throw new Error(`Missing required field: ${key}`);
  return value;
}

function parseStringArray(value: FormDataEntryValue | null) {
  try {
    const parsed = JSON.parse(String(value || "[]"));
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

async function discordBooking(data: Record<string, string>) {
  const url = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!url) return;

  const lines = [
    "**New detailing booking**",
    discordIpLine(data.ip, "Website request"),
    `Customer: ${data.name}`,
    `Phone: ${data.phone}`,
    `Email: ${data.email}`,
    `Vehicle: ${data.vehicle}`,
    `Service: ${data.service}`,
    `Booking total: ${data.total}`,
    `Preferred: ${data.preferred}`,
    `Source: ${data.source}`,
    `Address: ${data.address || "Not specified"}`,
    `Notes: ${data.notes || "None"}`,
    "",
    `Visitor hash: ${data.visitorHash}`,
  ].join("\n");

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: lines.slice(0, 1950), username: "Car Dash Detailing" }),
    });
    if (!response.ok) console.error("Discord booking notification failed:", response.status, await response.text());
  } catch (error) {
    console.error("Discord booking notification failed:", error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getCurrentAccountFromRequest(request);
    if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const staff = hasStaffPermission(auth, "bookings");
    const bookings = await prisma.booking.findMany({
      where: staff ? {} : { userId: auth.id },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
    });
    const references = await prisma.siteContent.findMany({
      where: { key: { in: bookings.map(booking => `booking-reference:${booking.id}`) } },
      select: { key: true, value: true },
    });
    const referenceMap = new Map(references.map(row => [row.key, row.value]));
    const fieldRows = staff && auth.role === "owner" ? await prisma.$queryRaw<{id:string;state:string;teamId:string|null;lead:string}[]>`SELECT j.id,j.state,j.data->>'teamId' AS "teamId",u.name AS lead FROM "DetailJob" j JOIN "User" u ON u.id=j."assigneeId"` : [];
    const roster = fieldRows.length ? (await readTeams()).teams : [];
    const workByBooking = new Map(fieldRows.map(j=>[j.id,{state:j.state,lead:j.lead,team:roster.find(t=>t.id===j.teamId)?.name || ""}]));
    const numbered = [];
    for (const booking of bookings) {
      let bookingNumber = referenceMap.get(`booking-reference:${booking.id}`);
      if (!bookingNumber) {
        try { bookingNumber = await ensureBookingReference(booking.id); }
        catch (error) { console.error("Could not assign booking reference:", booking.id, error); }
      }
      numbered.push({ ...booking, serviceAddress: bookingServiceAddress(staff ? booking.notes : customerVisibleBookingNotes(booking.notes)), bookingNumber, ...(workByBooking.has(booking.id) ? {fieldWork:workByBooking.get(booking.id)} : {}) });
    }
    return NextResponse.json(staff ? numbered : numbered.map(booking => ({ ...booking, notes: customerVisibleBookingNotes(booking.notes) })), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Failed to fetch bookings:", error);
    return NextResponse.json({ error: "Failed to fetch bookings" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureTenDollarPackagePriceUpdate();
    const ip = getClientIp(request);
    const visitorHash = hashVisitor(ip);
    const blocked = await prisma.blockedVisitor.findUnique({ where: { hash: visitorHash } });
    if (blocked) return NextResponse.json({ success: false, message: "Booking requests are unavailable from this connection." }, { status: 403 });

    const recent = await prisma.booking.count({ where: { createdAt: { gte: new Date(Date.now() - 20 * 60 * 1000) } } });
    if (recent > 1000) return NextResponse.json({ success: false, message: "Please try again later." }, { status: 429 });

    const form = await request.formData();
    const attachments = parseStringArray(form.get("attachments")).slice(0, 3);
    if (attachments.some((item) => !/^data:image\/(?:jpeg|png|webp);base64,/i.test(item) || item.length > 650000)) {
      return NextResponse.json({ success: false, message: "Booking photos must be JPG, PNG, or WebP images and small enough to upload." }, { status: 400 });
    }
    const name = required(form, "name");
    const phone = required(form, "phone");
    const email = required(form, "email");
    const vehicleMake = required(form, "vehicleMake");
    const vehicleModel = required(form, "vehicleModel");
    const vehicleYear = required(form, "vehicleYear");
    const policyAgreed = String(form.get("policyAgreed") || "false") === "true";
    if (!policyAgreed) return NextResponse.json({ success: false, message: "Please confirm the booking acknowledgement before submitting." }, { status: 400 });

    const vehicleTrim = String(form.get("vehicleTrim") || "").trim();
    const serviceMethod = "mobile";
    const preferredDate = String(form.get("preferredDate") || "").trim();
    const preferredTime = String(form.get("preferredTime") || "").trim();
    if (!isDateString(preferredDate) || !normalizeBookingTime(preferredTime)) {
      return NextResponse.json({ success: false, message: "Choose an available booking date and time." }, { status: 400 });
    }
    const serviceAddress = String(form.get("serviceAddress") || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 500);
    if (!serviceAddress) {
      return NextResponse.json({ success: false, message: "Enter the full address where we should detail your vehicle." }, { status: 400 });
    }
    const customerNotes = String(form.get("serviceNotes") || "None").trim();
    // Only tags from the known list are saved; they never change the price.
    const conditionTags = parseStringArray(form.get("conditionTags")).filter((tag) => CONDITION_TAG_IDS.includes(tag));
    // Texts are optional: only a ticked checkbox with the current disclosure
    // counts. A phone number alone is never consent to automated texts.
    const smsConsent = String(form.get("smsConsent") || "false") === "true" && String(form.get("smsDisclosureVersion") || "") === SMS_DISCLOSURE_VERSION;
    if (!normalizePhoneNumber(phone)) return NextResponse.json({ success: false, message: "Enter a valid phone number." }, { status: 400 });
    if (!cleanEmail(email)) return NextResponse.json({ success: false, message: "Enter a valid email address so we can send your confirmation." }, { status: 400 });

    const serviceId = String(form.get("serviceId") || "").trim();
    const quoteThreadId = String(form.get("quoteThreadId") || "").trim();
    const pricingPage = String(form.get("pricingPage") || "").trim();
    const packageId = String(form.get("packageId") || "").trim();
    const vehicleClass = String(form.get("vehicleClass") || "").trim();
    const requestedAddOnIds = parseStringArray(form.get("addOns"));
    const discountCode = normalizeDiscountCode(String(form.get("discountCode") || ""));
    const displayedBookingTotal = Number(form.get("displayedBookingTotal"));
    const auth = getAuthFromRequest(request);

    const bookingPricingRow = await prisma.siteContent.findUnique({ where: { key: "bookingPricingConfig" } });
    const bookingPricing = parseBookingPricingConfig(bookingPricingRow?.value || JSON.stringify(DEFAULT_BOOKING_PRICING));

    let bookingName = name;
    let bookingEmail = email;
    let bookingVehicleMake = vehicleMake;
    let bookingVehicleModel = vehicleModel;
    let bookingVehicleYear = vehicleYear;
    let bookingVehicleTrim = vehicleTrim;
    let serviceName = "Custom Booking";
    let baseTotal = 0;
    let source = "Fixed-price website booking";
    let verifiedVehicleId = String(form.get("vehicleId") || "").trim() || null;
    let allowAddOns = false;
    let bookingDiscountTarget: string | null = null;
    let durationTarget: string | null = null;
    let quoteUpdatedAt: Date | undefined;

    if (quoteThreadId) {
      await ensureGuestQuoteSupport();
      if (!auth?.id) return NextResponse.json({ success: false, message: "Please sign in again to book an accepted quote." }, { status: 401 });

      const quote = await prisma.quoteThread.findFirst({
        where: { id: quoteThreadId, userId: auth.id },
        include: { service: true, vehicle: true, user: { select: { name: true, email: true } } },
      });
      if (!quote) return NextResponse.json({ success: false, message: "Accepted quote not found." }, { status: 404 });
      if (quote.status !== "accepted") return NextResponse.json({ success: false, message: "This quote must be accepted before it can be booked." }, { status: 409 });
      if (!quote.quotedPrice || quote.quotedPrice <= 0) return NextResponse.json({ success: false, message: "This quote does not have a valid final price." }, { status: 409 });

      if (!quote.user) return NextResponse.json({ success: false, message: "Please link this guest quote to your account before booking it." }, { status: 409 });

      serviceName = quote.service?.title || quote.subject || "Accepted Quote";
      baseTotal = quote.quotedPrice;
      quoteUpdatedAt = quote.updatedAt;
      source = `Accepted specialist quote ${quote.id}`;
      durationTarget = quote.service?.id ? `service:${quote.service.id}` : null;
      bookingName = quote.user.name;
      bookingEmail = quote.user.email;
      if (quote.vehicle) {
        verifiedVehicleId = quote.vehicle.id;
        bookingVehicleYear = quote.vehicle.year;
        bookingVehicleMake = quote.vehicle.make;
        bookingVehicleModel = quote.vehicle.model;
        bookingVehicleTrim = quote.vehicle.trim || "";
      }
    } else if (pricingPage && packageId && vehicleClass) {
      if (!["packages", "exterior", "interior"].includes(pricingPage)) return NextResponse.json({ success: false, message: "That pricing page is not available." }, { status: 400 });
      const key = pricingPage === "packages" ? "pricingPackagesConfig" : pricingPage === "exterior" ? "pricingExteriorConfig" : "pricingInteriorConfig";
      const fallback = pricingPage === "packages" ? DEFAULT_PRICING_PAGES.packages : pricingPage === "exterior" ? DEFAULT_PRICING_PAGES.exterior : DEFAULT_PRICING_PAGES.interior;
      const stored = await prisma.siteContent.findUnique({ where: { key } });
      const config = parsePricingConfig(stored?.value, fallback);
      const selected = getPackagePrice(config, packageId, vehicleClass);
      if (!selected) return NextResponse.json({ success: false, message: "That package or vehicle price is no longer available. Please choose it again from the pricing page." }, { status: 409 });
      const submittedVehicleType = String(form.get("vehicleType") || "").trim();
      if (submittedVehicleType !== VEHICLE_LABELS[selected.key]) return NextResponse.json({ success: false, message: "The selected vehicle type no longer matches this package price. Please choose the package again." }, { status: 409 });

      serviceName = `${selected.pkg.name} — ${VEHICLE_LABELS[selected.key]}`;
      baseTotal = selected.price;
      source = `Fixed pricing page: ${pricingPage}/${selected.pkg.id}/${selected.key}`;
      bookingDiscountTarget = `package:${pricingPage}:${selected.pkg.id}`;
      durationTarget = `package:${pricingPage}:${selected.pkg.id}:${selected.key}`;
      allowAddOns = true;
    } else if (serviceId === STANDALONE_UNDERCARRIAGE_SERVICE_ID) {
      const service = undercarriageService(bookingPricing);
      if (!service) return NextResponse.json({ success: false, message: "Undercarriage cleaning is not available." }, { status: 409 });
      serviceName = service.title;
      baseTotal = service.price;
      source = "Standalone Undercarriage Deep Cleaning";
      bookingDiscountTarget = `service:${service.id}`;
      durationTarget = bookingDiscountTarget;
      allowAddOns = false;
    } else if (serviceId === STANDALONE_HEADLIGHT_SERVICE_ID) {
      serviceName = "Headlight Restoration";
      baseTotal = bookingPricing.headlightStandalonePrice;
      source = "Standalone Headlight Restoration";
      bookingDiscountTarget = `service:${STANDALONE_HEADLIGHT_SERVICE_ID}`;
      durationTarget = bookingDiscountTarget;
      allowAddOns = false;
    } else {
      if (!serviceId) return NextResponse.json({ success: false, message: "Choose a service or pricing package before booking." }, { status: 400 });
      const service = await prisma.service.findUnique({ where: { id: serviceId } });
      if (!service || !service.active) return NextResponse.json({ success: false, message: "That service is not available." }, { status: 404 });
      if (service.pricingType !== "fixed" || !service.price || service.price <= 0) return NextResponse.json({ success: false, message: "This service needs an exact quote before booking. Please use Request a Quote." }, { status: 409 });

      bookingDiscountTarget = `service:${service.id}`;
      durationTarget = bookingDiscountTarget;
      if (isUndercarriageServiceName(service.title)) {
        const undercarriage = undercarriageService(bookingPricing);
        if (!undercarriage) return NextResponse.json({ success: false, message: "Undercarriage cleaning is not available." }, { status: 409 });
        serviceName = undercarriage.title;
        baseTotal = undercarriage.price;
        source = "Standalone Undercarriage Deep Cleaning";
        bookingDiscountTarget = `service:${undercarriage.id}`;
        durationTarget = bookingDiscountTarget;
        allowAddOns = false;
      } else if (service.title.trim().toLowerCase() === "headlight restoration") {
        serviceName = "Headlight Restoration";
        baseTotal = bookingPricing.headlightStandalonePrice;
        source = "Standalone Headlight Restoration";
      } else {
        serviceName = service.title;
        baseTotal = service.price;
        allowAddOns = !service.category.toLowerCase().includes("marine");
      }
    }

    if (!baseTotal || baseTotal <= 0) return NextResponse.json({ success: false, message: "This booking no longer has a valid exact price." }, { status: 409 });

    if (!allowAddOns && requestedAddOnIds.length > 0) return NextResponse.json({ success: false, message: "Add-ons are not available for this booking type. Refresh the booking page and try again." }, { status: 409 });

    const activeAddOns = bookingPricing.addOns.filter((item) => item.active && !addOnIncludedInPackage(pricingPage, packageId, item.id));
    const selectedAddOns = allowAddOns ? requestedAddOnIds.map((id) => activeAddOns.find((item) => item.id === id)).filter(Boolean) : [];
    if (allowAddOns && selectedAddOns.length !== requestedAddOnIds.length) return NextResponse.json({ success: false, message: "One of the selected add-ons is already included in your package or is no longer available. Refresh the booking page and choose the add-ons again." }, { status: 409 });
    if (selectedAddOns.some((item) => item?.quoteRequired)) {
      return NextResponse.json({ success: false, message: "Severe odor restoration needs a custom inspection and quote before booking." }, { status: 409 });
    }
    if (selectedAddOns.filter((item) => ["odor-treatment", "odor-smoke", "odor-severe"].includes(item?.id || "")).length > 1) {
      return NextResponse.json({ success: false, message: "Select one odor treatment per booking." }, { status: 400 });
    }

    const addOnTotal = selectedAddOns.reduce((sum, item) => sum + Number(item?.price || 0), 0);
    const promotionRow=await prisma.siteContent.findUnique({where:{key:PROMOTIONS_KEY}});
    const promotions=parsePromotions(promotionRow?.value);
    const category=pricingPage && packageId ? pricingPage : (serviceId===STANDALONE_HEADLIGHT_SERVICE_ID || bookingDiscountTarget===`service:${STANDALONE_UNDERCARRIAGE_SERVICE_ID}`) ? "service" : serviceId ? (await prisma.service.findUnique({where:{id:serviceId},select:{category:true}}))?.category || "service" : "service";
    const promoId=packageId || (bookingDiscountTarget===`service:${STANDALONE_UNDERCARRIAGE_SERVICE_ID}` ? STANDALONE_UNDERCARRIAGE_SERVICE_ID : serviceId);
    const mainSale=!quoteThreadId && promoId ? matchingPromotion(promotions,category,promoId,packageId?"package":"service") : null;
    const saleBase=promotionalPrice(baseTotal,mainSale);
    const discountedAddOnTotal=selectedAddOns.reduce((sum,item)=>sum+promotionalPrice(Number(item?.price||0), matchingPromotion(promotions,"addon",item?.id||"","addon")),0);
    const subtotal = Math.round((saleBase + discountedAddOnTotal) * 100) / 100;
    const hasAutomaticSale=saleBase<baseTotal || discountedAddOnTotal<addOnTotal;

    let appliedDiscount = null as ReturnType<typeof parseDiscountCodes>[number] | null;
    if (discountCode) {
      if(hasAutomaticSale)return NextResponse.json({success:false,message:"Coupon codes cannot be combined with an automatic promotion."},{status:409});
      const discountRow = await prisma.siteContent.findUnique({ where: { key: DISCOUNT_CODES_KEY } });
      appliedDiscount = parseDiscountCodes(discountRow?.value).find((item) => item.code === discountCode) || null;
      if (!appliedDiscount) return NextResponse.json({ success: false, message: "That discount code is no longer valid. Remove it and try again." }, { status: 409 });
      if (!discountAppliesToTarget(appliedDiscount, bookingDiscountTarget)) {
        return NextResponse.json({ success: false, message: "That discount code is not valid for the selected service." }, { status: 409 });
      }

      const availability = await checkDiscountAvailability(appliedDiscount, {
        userId: auth?.id,
        email: bookingEmail,
        phone,
      });
      if (!availability.valid) {
        return NextResponse.json({ success: false, message: availability.message || "That discount code is no longer available." }, { status: 409 });
      }
    }
    const discountAmount = calculateDiscount(subtotal, appliedDiscount, baseTotal);
    const travelRequired = TRAVEL_FEES_ENABLED && needsTravelFee(baseTotal, Boolean(quoteThreadId));
    const travelFee = travelRequired ? verifyTravelFeeQuote(String(form.get("travelFeeToken") || ""), serviceAddress) : 0;
    if (travelFee === null) return NextResponse.json({ success: false, code: "TRAVEL_FEE_REFRESH", message: "Please calculate the travel fee for your current service address before submitting." }, { status: 409 });
    const bookingTotal = Math.max(0, Math.round((subtotal - discountAmount + travelFee) * 100) / 100);

    if (Number.isFinite(displayedBookingTotal) && Math.abs(displayedBookingTotal - bookingTotal) > 0.01) {
      return NextResponse.json({ success: false, message: "The booking price changed before submission. Refresh the page to see the current total." }, { status: 409 });
    }

    if (verifiedVehicleId && auth?.id) {
      const ownedVehicle = await prisma.vehicle.findFirst({ where: { id: verifiedVehicleId, userId: auth.id }, select: { id: true } });
      if (!ownedVehicle) verifiedVehicleId = null;
    } else if (!auth?.id) {
      verifiedVehicleId = null;
    }

    const addOnSummary = selectedAddOns.length ? selectedAddOns.map((item) => `${item?.name} (+$${Number(item?.price || 0).toFixed(2)})`).join(", ") : "None";
    const configuredBase = durationTarget ? bookingPricing.serviceDurations[durationTarget] : undefined;
    const baseMinutes = configuredBase ?? recommendedServiceMinutes(durationTarget, serviceName);
    const estimatedDuration = totalBookingMinutes(serviceName, selectedAddOns.filter((item): item is NonNullable<typeof item> => Boolean(item)), baseMinutes);
    const detailsText = [
      `Estimated duration minutes: ${estimatedDuration}`,
      `Base service: $${baseTotal.toFixed(2)}`,
      `Add-ons: ${addOnSummary}`,
      `Add-ons total: ${discountedAddOnTotal.toFixed(2)}`,
      hasAutomaticSale ? `Automatic promotion savings: ${(baseTotal+addOnTotal-subtotal).toFixed(2)}` : "Automatic promotion: None",
      hasAutomaticSale ? `Automatic promotion campaign: ${mainSale?.id || "add-on-promotion"}` : null,
      appliedDiscount ? `Discount: ${appliedDiscount.code} (${describeDiscount(appliedDiscount)}) -$${discountAmount.toFixed(2)}` : "Discount: None",
      travelRequired ? `Travel fee: $${travelFee.toFixed(2)}` : null,
      `Booking total: $${bookingTotal.toFixed(2)}`,
      `Booking source: ${source}`,
      quoteThreadId ? `Quote ID: ${quoteThreadId}` : null,
      `Vehicle type: ${String(form.get("vehicleType") || "Not specified")}`,
      `Preferred time: ${preferredTime || "Not specified"}`,
      `Interior condition: ${String(form.get("interiorCondition") || "Not specified")}`,
      `Condition notes: ${conditionTags.length ? conditionTagLabels(conditionTags).join(", ") : "None"}`,
      `Exterior condition: ${String(form.get("exteriorCondition") || "Not specified")}`,
      `SMS consent: ${smsConsent ? "Yes" : "No"}`,
      `Customer notes: ${customerNotes}`,
      `Service address: ${serviceAddress}`,
    ].filter(Boolean).join("\n");
    const details = embedBookingPhotos(detailsText, attachments);

    const booking = await createBookingWithSlotProtection(
      {
        userId: auth?.id ?? null,
        vehicleId: verifiedVehicleId,
        serviceName,
        serviceMethod,
        customerName: bookingName,
        customerEmail: bookingEmail,
        customerPhone: phone,
        vehicleMake: bookingVehicleMake,
        vehicleModel: bookingVehicleModel,
        vehicleYear: bookingVehicleYear,
        vehicleTrim: bookingVehicleTrim,
        preferredDate,
        preferredTime,
        quotedPrice: bookingTotal,
        notes: details,
      },
      { enforcePublicAvailability: true, quoteThreadId: quoteThreadId || undefined, expectedQuoteStatus: "accepted", expectedQuoteUpdatedAt: quoteUpdatedAt }
    );

    const bookingChatUrl = getBookingChatUrl(booking.id, booking.customerEmail, Boolean(auth?.id));
    try {
      await addBookingSystemMessage(booking.id, `Booking request submitted for $${bookingTotal.toFixed(2)}. Use this conversation for appointment questions and updates.`);
    } catch (error) {
      console.error("Booking chat setup failed:", error);
    }

    if (quoteThreadId && auth?.id) {
      await prisma.quoteThread.update({ where: { id: quoteThreadId }, data: { lastCustomerSeenAt: new Date() } });
      await prisma.quoteMessage.create({ data: { threadId: quoteThreadId, sender: "team", body: `Booking request submitted for $${bookingTotal.toFixed(2)}. Appointment confirmation will appear in your account once Car Dash confirms it.` } });
    }

    await discordBooking({
      name: bookingName,
      phone,
      email: bookingEmail,
      vehicle: [bookingVehicleYear, bookingVehicleMake, bookingVehicleModel, bookingVehicleTrim].filter(Boolean).join(" "),
      service: `${serviceName}${selectedAddOns.length ? ` + ${selectedAddOns.map((item) => item?.name).join(", ")}` : ""}${appliedDiscount ? ` · code ${appliedDiscount.code}` : ""}`,
      total: `$${bookingTotal.toFixed(2)}`,
      preferred: [preferredDate, preferredTime].filter(Boolean).join(" · ") || "Not specified",
      source,
      address: serviceAddress,
      notes: `${customerNotes}${attachments.length ? ` · ${attachments.length} vehicle photo${attachments.length === 1 ? "" : "s"} attached` : ""}`,
      ip,
      visitorHash,
    });

    try {
      await recordConsentEvent({
        phone, email: booking.customerEmail,
        action: smsConsent ? "opt_in" : "not_selected",
        source: "website_booking_form",
        disclosureVersion: smsConsent ? SMS_DISCLOSURE_VERSION : null,
        ip: getClientIp(request), userAgent: request.headers.get("user-agent"),
        bookingId: booking.id,
      });
    } catch (error) { console.error("Booking consent record failed:", error); }

    // Confirmation by email always, and by text too when the customer opted in.
    try { await notifyBooking(booking, "booking_request_received"); }
    catch (error) { console.error("Booking request notification failed:", error); }

    return NextResponse.json({ success: true, booking, chatUrl: bookingChatUrl, message: `Booking request submitted with a total of $${bookingTotal.toFixed(2)}. Car Dash will confirm the appointment shortly.` }, { status: 201 });
  } catch (error) {
    console.error("Booking submission error:", error);
    if (error instanceof BookingSlotConflictError || error instanceof BookingSlotUnavailableError) {
      return NextResponse.json({ success: false, message: error.message }, { status: 409 });
    }
    return NextResponse.json({ success: false, message: error instanceof Error ? error.message : "Unable to process booking request." }, { status: 400 });
  }
}


