import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getPermissionSnapshotForUser } from "@/lib/permissions";
import StaffGuideClient, { type StaffGuideSection } from "@/components/StaffGuideClient";

export const dynamic = "force-dynamic";

const sections: StaffGuideSection[] = [
  {
    id: "rules",
    eyebrow: "01 · Standards",
    title: "Rules",
    summary: "The non-negotiables for anyone representing Car Dash Detailing.",
    points: [
      "Be clear, respectful, and accurate. Never guess about pricing, availability, completion time, warranties, or what a service includes.",
      "Protect customer information. Do not share addresses, phone numbers, vehicle information, messages, photos, or account details outside the work needed to help that customer.",
      "Do not promise discounts, refunds, free add-ons, warranty coverage, or special exceptions unless you have permission to do so.",
      "Exact quotes should be honored when the customer accurately represented the vehicle. If the condition is materially different, stop and escalate before changing the price.",
      "Never argue with a customer. If the conversation becomes tense, acknowledge the concern, document the facts, and move it to the owner when needed.",
      "Keep internal notes factual. Do not insult customers, joke about them, or write anything you would not want shown back to them.",
      "Do not delete customer records, close important disputes, or block a customer solely because the conversation is difficult. Escalate first unless there is spam, abuse, or a clear safety issue.",
      "If you make a mistake, correct it quickly and tell the customer what changed. Do not hide it or blame another staff member.",
    ],
  },
  {
    id: "professionalism",
    eyebrow: "02 · Brand",
    title: "Car Dash Professionalism Guide",
    summary: "Friendly and human, but organized enough that the customer feels taken care of.",
    points: [
      "Use the customer’s name when you know it. Keep messages natural, not robotic or overly formal.",
      "Lead with the answer. If they ask a price, availability question, or what happens next, address that before adding extra information.",
      "Use short paragraphs. A customer on a phone should be able to understand the message in a few seconds.",
      "Avoid slang that could sound careless. Casual is fine; confusing, dismissive, or overly familiar is not.",
      "Confirm important details in writing: vehicle, service, exact quote, appointment date/time, mobile location, and any condition-based price changes.",
      "Never pressure someone into a higher package. Explain the difference and recommend only what makes sense for the vehicle.",
      "When something is uncertain, say what you need to verify and when the customer should expect an answer.",
      "End conversations with a clear next step instead of a vague 'let us know.'",
    ],
    scripts: [
      { label: "Good tone", text: "Absolutely — for that vehicle I’d want to look at the condition first so I can give you an exact price instead of overcharging you." },
      { label: "When unsure", text: "I don’t want to give you the wrong answer. Let me verify that with the owner and I’ll follow up here." },
    ],
  },
  {
    id: "support",
    eyebrow: "03 · Support",
    title: "Support Tickets",
    summary: "Acknowledge, understand, solve, confirm. Keep the customer updated while you work through the issue.",
    points: [
      "Read the full ticket and any previous messages before replying.",
      "Identify the actual request: booking help, pricing, website/account issue, service concern, refund/payment issue, warranty question, or something else.",
      "Ask only for information you actually need. Do not make the customer repeat details already visible in the ticket or account.",
      "If you can solve it, explain what you changed and what happens next. If you cannot, tell them you are escalating it instead of inventing an answer.",
      "Use Waiting only when you genuinely need something from the customer. Close the ticket only when the issue is resolved or the customer clearly no longer needs help.",
      "Escalate complaints involving damage, threats, refunds, chargebacks, legal claims, privacy concerns, warranty disputes, or anything that could materially affect the business.",
    ],
    scripts: [
      { label: "First reply", text: "Hi [Customer Name], this is [Your Name] with Car Dash Detailing. Thanks for reaching out — I’m reviewing this for you now." },
      { label: "Need more info", text: "I can help with that. Before I make any changes, can you confirm [specific detail]?" },
      { label: "Escalating", text: "I want to make sure this is handled correctly, so I’m sending this to the owner for review. We’ll follow up here once it’s been checked." },
      { label: "Closing reply", text: "You’re all set — [briefly state what was done]. If anything changes, reply here and we can pick the conversation back up. — [Your Name], Car Dash Detailing" },
    ],
  },
  {
    id: "calls",
    eyebrow: "04 · Phone",
    title: "Voice Calls",
    summary: "Answer quickly, identify yourself and Car Dash, then let the customer tell you what they need.",
    points: [
      "Answer in a quiet place when possible. Do not answer a customer call while you are unable to give them your attention.",
      "Write down the caller’s name, phone number, vehicle, requested service, and next step if the call creates a lead or changes a booking.",
      "Do not quote a complicated vehicle from memory if condition matters. Move them into Get an Exact Quote and request photos when needed.",
      "Repeat important appointment details before ending the call.",
      "If the caller is angry, lower the pace of the conversation. Do not match their tone. Move serious complaints to the owner.",
    ],
    scripts: [
      { label: "Answer", text: "Hi, this is [Your Name] from Car Dash Detailing. How can I help you today?" },
      { label: "Pricing needs review", text: "I can definitely get you an exact price. Since condition can change the amount, I’d rather review the vehicle than quote you too high or too low." },
      { label: "End the call", text: "Perfect, I have [next step] noted. You’ll receive the update through [text/booking chat/quote chat]. Thanks for calling Car Dash Detailing." },
    ],
  },
  {
    id: "quotes",
    eyebrow: "05 · Sales",
    title: "Quote Chat",
    summary: "The goal is an accurate exact quote, not automatically charging the highest listed price.",
    points: [
      "Review the vehicle year, make, model, service requested, condition selection, notes, and every uploaded photo before quoting.",
      "Guest quote requests do not require an account. Help the lead first; offer the customer dashboard as an optional convenience instead of making account creation a hurdle.",
      "Use the public package price as a reference, not a reason to overcharge. A cleaner SUV that normally lists at $279 can reasonably receive a lower exact quote when the work supports it.",
      "Ask follow-up questions when photos do not show the problem areas, pet hair, stains, cargo area, third row, or exterior condition clearly enough.",
      "When sending an exact quote, make clear what is included and whether any unusual condition was excluded from that price.",
      "Do not stack unrequested add-ons into the quote. Explain optional upgrades separately.",
      "Once the customer accepts, make sure the accepted amount is the amount carried into booking.",
    ],
    scripts: [
      { label: "Opening", text: "Hi [Customer Name], [Your Name] from Car Dash here. I’m looking over your [Vehicle] and the photos you sent now." },
      { label: "Exact quote", text: "Based on the condition shown, your exact quote for [Service] is $[Amount]. That includes [key items]." },
      { label: "Need another photo", text: "Before I lock in the exact price, could you send one photo of [area]? I want to make sure I quote it fairly." },
    ],
  },
  {
    id: "booking-chat",
    eyebrow: "06 · Operations",
    title: "Booking Chat",
    summary: "Use booking chat for appointment-specific communication and keep the thread easy to follow.",
    points: [
      "Confirm the appointment date/time, vehicle, service, and mobile location when anything changes.",
      "Use the arrival update when the detailer is actually leaving or when an accurate arrival time is known.",
      "If running late, communicate before the appointment time whenever possible and give a realistic new ETA.",
      "Keep price changes out of casual conversation. If extra work is discovered, explain the reason and get agreement before proceeding.",
      "After completion, note anything the customer should know about curing, first wash timing, maintenance, or warranty requirements when applicable.",
    ],
    scripts: [
      { label: "Confirmed", text: "You’re confirmed for [Date] at [Time] for [Service]. We have your [Vehicle] on the booking." },
      { label: "Running late", text: "Quick update from Car Dash: we’re running about [time] behind and now expect to arrive around [ETA]. Sorry for the delay — I wanted to let you know before your appointment time." },
      { label: "Complete", text: "Your detail is complete. Thanks for choosing Car Dash Detailing — I’ve also added [maintenance/care note] for you." },
    ],
  },
  {
    id: "sms",
    eyebrow: "07 · Texting",
    title: "SMS Inbox",
    summary: "Texting should be fast and useful. Treat SMS as a customer conversation, not a marketing blast.",
    points: [
      "Reply to the message they actually sent. Do not send a canned response that ignores their question.",
      "Keep routine SMS messages concise. Move complex quote discussions into Quote Chat when photos or detailed pricing are needed.",
      "Before sending an arrival message, confirm you are actually on the way or that the ETA is realistic.",
      "Do not send repeated messages because a customer has not answered yet unless there is a real appointment need.",
      "Respect opt-outs. If someone uses STOP or clearly asks not to be texted, do not try to work around it.",
      "If an SMS is unmatched, identify the caller/customer before discussing private booking information.",
    ],
    scripts: [
      { label: "General reply", text: "Hi [Name], this is [Your Name] with Car Dash Detailing. [Direct answer]." },
      { label: "On the way", text: "Car Dash Detailing: Your detailer is on the way and is expected to arrive around [Time]. We’ll see you soon." },
      { label: "Move to quote", text: "I can get you an exact price. I’m going to send you through our quote request so we can review the vehicle/photos and price it correctly." },
    ],
  },
  {
    id: "escalation",
    eyebrow: "08 · Judgment",
    title: "When to Escalate to the Owner",
    summary: "Staff should solve routine issues confidently and escalate the things that can create financial, legal, safety, or reputation risk.",
    points: [
      "Vehicle damage claims or allegations that Car Dash caused damage.",
      "Refunds, chargebacks, disputed payments, large discounts, or requests for free corrective work.",
      "Threats, harassment, unsafe locations, aggressive behavior, or situations where a staff member does not feel safe.",
      "Warranty disputes, coating failure claims, or requests outside the written warranty terms.",
      "Legal threats, privacy/data requests, police/insurance requests, or requests for customer information from someone other than that customer.",
      "A customer asking for something you cannot confidently authorize or explain.",
    ],
  },
  {
    "id": "microfiber-handbook",
    "eyebrow": "09 · CDD-SOP-01 · Rev. 1.1 / Dec 2026",
    "title": "Microfiber Towel Handbook — Color assignments & stock",
    "summary": "Prevent scratches, residue transfer and chemical cross-contamination. Use the assigned towel, inspect it before use and return it to the correct dirty-towel container. 220 known towels, excluding existing yellow and drying towels; this is the stated purchase plan, not an audited stock count.",
    "points": [
      "BLACK — Wheels · 34 towels.",
      "RED — Acid wash · 4 towels.",
      "GREY / PLUSH — Door jambs · 34 towels.",
      "ORANGE — First contact wash · 30 towels.",
      "DARK BLUE — Second contact wash · 34 towels.",
      "LIGHT BLUE / SKY BLUE — Machine polish removal · 36 towels.",
      "YELLOW — Interior cleaning · existing stock; count separately.",
      "GREEN / WAFFLE — Glass cleaning · 6 towels.",
      "GREY / THIN — Ceramic panel preparation · 24 towels.",
      "WHITE / LOW-PILE — Initial coating leveling · 12 towels.",
      "WHITE / PLUSH — Final coating buffing · 6 towels.",
      "DEDICATED DRYING — Exterior drying · existing stock; count separately.",
      "No swapping colors. No floor towels on customer vehicles. Never return a dirty towel to clean storage. Keep the two grey textures and the two white textures in separate labeled compartments. No pink category is required."
    ]
  },
  {
    "id": "microfiber-vehicle-use",
    "eyebrow": "10 · CDD-SOP-01 · Vehicle workflow",
    "title": "Microfiber — Using towels on vehicles",
    "summary": "Exterior, interior, paint correction and ceramic workflow.",
    "points": [
      "Wheels and door jambs | Black / plush grey. Use black for wheel surfaces only. Grey plush is for jambs, including dirt and grease around hinges. Use separate fresh towels when contaminated. Never transfer either type to exterior paint.",
      "Acid wash | Red. Use only when the chemical label permits the intended surface and method. Wear SDS-specified protective equipment. Prevent drips or transfer to other surfaces and tools. Isolate used red towels immediately; see laundry separation below.",
      "Contact washing | Orange, then dark blue. Thoroughly prewash and rinse loose grit before contact. Use clean, lubricated wash media; a dedicated paint-safe mitt is preferable if plush towels are unsuitable. Orange is the first pass; dark blue is the second pass if needed. Work from cleaner upper panels downward. Never reuse a dirty face; replace dropped or gritty towels.",
      "Drying | Dedicated drying towels. Use clean, absorbent towels with light pressure. Blot or glide over lubricated paint where appropriate. Keep drying towels away from wheels, jambs and interiors. If a drying aid leaves residue, isolate those towels for laundering.",
      "Interior and glass | Yellow / green waffle. Yellow: general interior cleaning. Reserve fresh, exceptionally soft yellow towels for screens, clusters and piano-black trim, using surface-approved methods. Green waffle: glass only. Use a clean face or second dry towel for streak-free finishing.",
      "Paint correction | Light blue / sky blue. Fold a clean towel into quarters; rotate faces often. Remove compound or polish residue gently rather than scrubbing. Replace when loaded, dragging or contaminated. Never use on wheels or jambs.",
      "Coating preparation | Thin grey. Use clean, lint-free, paint-safe low-pile towels with the specified panel prep. Follow the prep product instructions. Keep separate from plush grey jamb towels.",
      "Ceramic coating | White low-pile, then white plush. Follow the coating-specific flash and removal directions. Level with white low-pile; finish with fresh white plush. Check under inspection lighting for high spots. Rotate faces and replace frequently. Do not use coating-exposed towels on paint again."
    ]
  },
  {
    "id": "microfiber-washing",
    "eyebrow": "11 · CDD-SOP-01 · Laundry",
    "title": "Microfiber — Washing & drying",
    "summary": "Standard detergent: YumCars Yum Wash MF. Follow the stricter towel and detergent instructions.",
    "points": [
      "Detergent dosing: 30 mL for lightly soiled towels; 60 mL for larger, dirty loads. For very dirty towels, pre-soak with detergent and warm water. The manufacturer does not specify a fixed soak ratio or duration on its product page; follow the bottle instructions and do not invent a concentrated mixture.",
      "Sort before loading: remove loose debris from ordinary towels safely, inspect for grit, and group by the laundry matrix. Wash new towels before use, separating colors that may bleed. Do not mix microfiber with cotton, clothing or household laundry.",
      "Load and dose: use an appropriate load size so towels move freely. Measure detergent with the dosing cup. Do not add fabric softener, bleach or dryer sheets; avoid mixing cleaning chemicals.",
      "Machine settings: warm wash if the towel label permits; 30°C / 86°F is a conservative starting point. Select normal or gentle depending on towel construction. Use an extra rinse when residue remains.",
      "Dry and inspect: air-dry on a clean rack or tumble dry on low only if the towel label permits. Clean the lint filter before use. Avoid high heat, ironing and dirty drying surfaces. Inspect completely dry towels before returning them to service.",
      "After washing: if a towel is still oily, slick, unusually stiff, streaky or poorly absorbent, quarantine and rewash separately. Do not assume a stain means a towel is unsafe, or that a visually clean towel is paint-safe. Inspect for debris, hardened fibers and residue.",
      "Detergent planning: purchased bottle 500 mL / $21.99. Provides 16 complete 30 mL loads or 8 complete 60 mL loads. Approx. $1.32 or $2.64 per load, respectively; excludes pre-soak detergent and leftover product."
    ]
  },
  {
    "id": "microfiber-load-matrix",
    "eyebrow": "12 · CDD-SOP-01 · Chemical safety",
    "title": "Microfiber — Laundry separation",
    "summary": "Sort by contamination risk. Red acid towels and coating-exposed white towels are excluded from routine laundry.",
    "points": [
      "A | Dirty exterior: black + plush grey. May share a load if both contain only compatible ordinary dirt/grease. Remove loose grit; pre-soak heavy soil. Use 60 mL for larger, soiled loads.",
      "B | First wash: orange. Separate from cleaner paint towels. Rinse away loose dirt before laundry; pre-soak if heavily soiled. 30 or 60 mL according to load.",
      "C | Second wash: dark blue. Keep clean paint-contact towels separate from dirty exterior loads. 30 mL for light soil; 60 mL for larger/soiled loads.",
      "D | Polish removal: light blue. Separate from wash, glass and drying towels; pre-soak if heavily soiled. 30 or 60 mL according to load.",
      "E | Interior: yellow. Separate from paint towels and isolate any bodily-fluid or other hazardous contamination. 30 or 60 mL according to load.",
      "F | Glass: green waffle. Wash separately to avoid oils and lint. 30 mL for lightly soiled loads.",
      "G | Ceramic preparation: thin grey. Wash separately only when the panel-prep SDS permits laundering; do not machine wash solvent-saturated towels. 30 mL for light soil.",
      "H | Drying towels. Wash separately; isolate towels with drying-aid or sealant residue from glass and other clean towels. 30 or 60 mL according to load.",
      "RED — NO routine laundry. Acid chemistry is not confirmed. Do not put used red towels into ordinary laundry unless the product SDS/manufacturer explicitly permits the procedure. HF or ammonium bifluoride contamination requires qualified hazardous-waste handling. Do not attempt improvised neutralization.",
      "WHITE — NO routine laundry. Retire both coating-exposed textures from paint use. Keep separate; handle and dispose according to coating SDS and local rules. Never place solvent-saturated or reactive materials in a washer or dryer."
    ]
  },
  {
    "id": "microfiber-storage",
    "eyebrow": "13 · CDD-SOP-01 · Mobile storage",
    "title": "Microfiber — Towel bins & mesh bag system",
    "summary": "24-pack mesh drawstring bags, 13 × 15.5 inches. Use for daily organization, not sealed containment. Permanently label each bag CLEAN or DIRTY, plus task and texture. Bag colors are secondary.",
    "points": [
      "CLEAN / C01–C11: 11 bags, one per color or texture; drying towels stored separately.",
      "DIRTY / D01–D08: 8 bags, one each for black, plush grey, orange, dark blue, light blue, yellow, green and thin grey. Thin grey is permitted only for ordinary non-hazardous panel-prep towels suitable for laundering per SDS.",
      "SPARE / S01–S05: 5 bags for overflow, replacement or extra clean stock; label before use.",
      "Clean bin: use a lidded, dry tote for clean bags. Fold 16 × 16-inch towels to fit. Start with 4–6 plush or 8–12 thin towels per bag; verify fit in person. Do not force the cord closed. Keep reserve stock at the shop in separate closed bins. Carry only the quantity needed for scheduled jobs.",
      "Dirty bin: use a ventilated, washable bin for ordinary dirty bags. Keep wheel and jamb bags in a separate rigid washable bin or compartment from paint, glass and prep bags; mesh does not stop dirt or liquid transfer. Store drying towels separately. Empty bags daily; do not leave damp towels packed overnight. Do not store clean and dirty bags together.",
      "Chemical exceptions: no used red acid towels or white coating towels in mesh bags. Use separate SDS-compatible containers and follow chemical handling/disposal requirements. Isolate solvent-saturated prep towels and biological contamination.",
      "Laundry: empty ordinary mesh bags into the correct wash load; wash bags separately if needed. Keep cord locks away from paint. Clean and dry bins and bags before refilling.",
      "End-of-day reset: sort used towels at the vehicle; count and transfer to the matching laundry group. Inspect clean stock, refill each clean bag, and report shortages. Do not interchange clean and dirty bags. The 24-pack is a proposed daily organizer, not storage for all 220+ towels."
    ]
  },
  {
    "id": "microfiber-quality-control",
    "eyebrow": "14 · CDD-SOP-01 · Accountability",
    "title": "Microfiber — Quality control & employee sign-off",
    "summary": "Keep clean towels dry in closed, labeled bins by color and texture. Keep ordinary dirty towels in separate labeled containers. Isolate chemical-contaminated materials in SDS-compatible containers, away from heat and clean stock.",
    "points": [
      "Grade A: clean, soft and debris-free; return to assigned duty.",
      "Grade B: unsuitable for sensitive work but safe for a lower-risk task; permanently relabel and segregate.",
      "Grade C: hardened, gritty, damaged or chemically contaminated; remove from service and dispose appropriately. Never downgrade hazardous towels into general use.",
      "Daily check 1: clean towels counted and loaded by category before departure.",
      "Daily check 2: dirty towels sorted immediately after every vehicle.",
      "Daily check 3: red and white towels isolated; product SDS available.",
      "Daily check 4: laundry dosed, washed and dried according to the label.",
      "Daily check 5: every clean towel inspected; failures quarantined or retired.",
      "Daily check 6: clean stock replenished and shortages reported to the owner.",
      "Employee acknowledgment: I understand the color assignments, laundry procedures, chemical restrictions and inspection standards. I will report shortages, contamination and damaged towels before using them on a customer vehicle. Employee, date and trainer/supervisor sign-off are recorded by the supervisor.",
      "Manufacturer and safety references: YumCars — Yum Wash MF instructions; The Rag Company — microfiber care; GYEON — BaldWipe initial removal; GYEON — SoftWipe final removal; University of Illinois — HF handling."
    ]
  },
];

export default async function StaffGuidePage() {
  const tokenUser = await getCurrentUser();
  if (!tokenUser) redirect("/login");

  const dbUser = await prisma.user.findUnique({
    where: { id: tokenUser.id },
    select: { id: true, email: true, role: true, name: true },
  });
  if (!dbUser) redirect("/login");

  const access = await getPermissionSnapshotForUser(dbUser);
  if (access.role !== "owner" && !access.permissions.includes("staffGuide")) {
    redirect(access.staffAccess ? "/admin/dashboard" : "/dashboard");
  }

  return <StaffGuideClient sections={sections} isOwner={access.role === "owner"} permissions={access.permissions} />;
}
