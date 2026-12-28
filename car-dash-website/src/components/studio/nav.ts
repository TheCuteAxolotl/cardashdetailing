import type { StudioIconName } from "./icons";

export type StudioNavItem = {
  href: string;
  adminHref?: string;
  label: string;
  icon: StudioIconName;
  /** Staff see the item when they hold any of these. */
  permissions?: string[];
  ownerOnly?: boolean;
  /** Extra words that help search find it. */
  keywords?: string;
};

export type StudioNavGroup = { id: string; label: string; items: StudioNavItem[] };

/**
 * One map of the whole workspace, ordered by how often an owner reaches for it.
 * Every existing page keeps its address; only the grouping and names changed.
 */
export const STUDIO_NAV: StudioNavGroup[] = [
  {
    id: "today", label: "",
    items: [
      { href: "/owner/dashboard", adminHref: "/admin/dashboard", label: "Today", icon: "today", keywords: "home dashboard overview" },
      { href: "/owner/schedule", label: "Schedule", icon: "calendar", ownerOnly: true, keywords: "planner calendar tasks" },
      { href: "/owner/bookings", adminHref: "/admin/bookings", label: "Bookings", icon: "list", permissions: ["bookings"], keywords: "appointments" },
      { href: "/owner/jobs", label: "Jobs", icon: "wrench", permissions: ["assignedJobs"], keywords: "quality field work photos" },
      { href: "/owner/inspection", label: "Final inspection", icon: "check", permissions: ["assignedJobs"], keywords: "review approve" },
    ],
  },
  {
    id: "inbox", label: "Inbox",
    items: [
      { href: "/owner/messages", adminHref: "/admin/messages", label: "Texts", icon: "message", permissions: ["smsInbox"], keywords: "sms messages chat" },
      { href: "/owner/quotes", adminHref: "/admin/quotes", label: "Quote requests", icon: "quote", permissions: ["quoteChats"], keywords: "estimates" },
      { href: "/owner/leads", label: "New leads", icon: "spark", ownerOnly: true },
      { href: "/owner/calls", label: "Calls & voicemail", icon: "phone", permissions: ["businessPhone"], keywords: "business phone" },
      { href: "/owner/email", label: "Email", icon: "mail", ownerOnly: true, keywords: "gmail" },
      { href: "/owner/support", adminHref: "/admin/support", label: "Support", icon: "help", permissions: ["support"], keywords: "tickets help" },
    ],
  },
  {
    id: "customers", label: "Customers",
    items: [
      { href: "/owner/crm", label: "Customers", icon: "people", ownerOnly: true, keywords: "crm vehicles history" },
      { href: "/owner/loyalty", label: "Loyalty cards", icon: "heart", permissions: ["loyalty"], keywords: "rewards punch" },
      { href: "/owner/maintenance", label: "Maintenance plans", icon: "repeat", permissions: ["maintenance"], keywords: "subscriptions monthly" },
      { href: "/owner/warranties", label: "Ceramic warranties", icon: "shield", permissions: ["warranties"] },
      { href: "/owner/gift-cards", label: "Gift cards", icon: "gift", ownerOnly: true },
    ],
  },
  {
    id: "money", label: "Money",
    items: [
      { href: "/owner/invoices", label: "Invoices", icon: "receipt", permissions: ["invoices"], keywords: "payments bill" },
      { href: "/owner/detail-builder", label: "Build an estimate", icon: "calc", permissions: ["estimateTools"], keywords: "detail builder price" },
      { href: "/owner/estimate-calculator", label: "Profit calculator", icon: "calc", ownerOnly: true, keywords: "estimate calculator" },
      { href: "/owner/analytics", label: "Analytics", icon: "chart", permissions: ["analytics"], keywords: "reports" },
      { href: "/owner/revenue", label: "Revenue by service", icon: "dollar", ownerOnly: true },
      { href: "/owner/pay-tracking", label: "Pay tracking", icon: "wallet", ownerOnly: true, keywords: "payroll staff pay" },
    ],
  },
  {
    id: "business", label: "Business setup",
    items: [
      { href: "/owner/services", label: "Services", icon: "sliders", permissions: ["services"], keywords: "products packages" },
      { href: "/owner/pricing-pages", label: "Pricing", icon: "tag", permissions: ["pricing"], keywords: "prices add-ons" },
      { href: "/owner/service-durations", label: "Service times", icon: "clock", permissions: ["pricing"], keywords: "durations" },
      { href: "/owner/booking-settings", label: "Booking settings", icon: "settings", permissions: ["pricing", "bookings"], keywords: "availability hours travel" },
      { href: "/owner/promo-codes", label: "Promo codes", icon: "tag", permissions: ["pricing"], keywords: "discounts coupons" },
      { href: "/owner/promotions", label: "Promotions", icon: "megaphone", ownerOnly: true, keywords: "announcements" },
      { href: "/owner/website", label: "Website content", icon: "globe", permissions: ["website"], keywords: "copy text editor" },
      { href: "/owner/gallery", label: "Photos & media", icon: "image", permissions: ["gallery"], keywords: "gallery pictures" },
      { href: "/owner/shop", label: "Merch shop", icon: "bag", ownerOnly: true, keywords: "store orders" },
      { href: "/owner/inventory", label: "Supplies", icon: "box", permissions: ["inventory", "assignedJobs"], keywords: "inventory products chemicals" },
    ],
  },
  {
    id: "team", label: "Team",
    items: [
      { href: "/owner/admins", label: "Staff & accounts", icon: "team", ownerOnly: true, keywords: "employees roles permissions owner" },
      { href: "/owner/teams", label: "Detailer teams", icon: "people", ownerOnly: true },
      { href: "/staff-guide", adminHref: "/admin/staff-guide", label: "Staff guide", icon: "book", permissions: ["staffGuide"], keywords: "rules scripts" },
      { href: "/owner/service-guides", label: "Training guides", icon: "book", ownerOnly: true },
    ],
  },
  {
    id: "system", label: "More",
    items: [
      { href: "/owner/workspace", label: "Command center", icon: "grid", ownerOnly: true },
      { href: "/owner/notifications", label: "Notifications & consent", icon: "bell", ownerOnly: true },
      { href: "/owner/deleted-history", label: "Change history", icon: "history", ownerOnly: true, keywords: "deleted undo" },
      { href: "/owner/profile", adminHref: "/admin/profile", label: "My profile", icon: "user" },
      { href: "/owner/settings", adminHref: "/admin/settings", label: "Settings", icon: "settings", keywords: "appearance theme" },
    ],
  },
];

export function navHref(item: StudioNavItem, owner: boolean) {
  return owner ? item.href : (item.adminHref || item.href);
}

export function visibleNav(owner: boolean, permissions: string[]) {
  return STUDIO_NAV.map(group => ({
    ...group,
    items: group.items.filter(item => {
      if (owner) return true;
      if (item.ownerOnly) return false;
      if (!item.permissions?.length) return Boolean(item.adminHref);
      return item.permissions.some(permission => permissions.includes(permission));
    }),
  })).filter(group => group.items.length);
}

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
