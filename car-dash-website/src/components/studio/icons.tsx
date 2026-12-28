import type { ReactNode } from "react";

export type StudioIconName =
  | "today" | "calendar" | "list" | "wrench" | "check" | "inbox" | "message" | "quote" | "spark"
  | "phone" | "mail" | "help" | "people" | "heart" | "repeat" | "shield" | "gift" | "receipt"
  | "calc" | "chart" | "wallet" | "tag" | "dollar" | "clock" | "sliders" | "megaphone" | "globe"
  | "image" | "bag" | "box" | "team" | "book" | "grid" | "bell" | "history" | "user" | "settings"
  | "search" | "plus" | "menu" | "close" | "chevron" | "chevron-left" | "external" | "eye" | "eye-off"
  | "logout" | "pin" | "car" | "refresh" | "arrow";

const paths: Record<StudioIconName, ReactNode> = {
  today: <><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/><circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none"/></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17M8 14h2M14 14h2M8 17.5h2"/></>,
  list: <><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1"/><circle cx="4.8" cy="12" r="1"/><circle cx="4.8" cy="17.5" r="1"/></>,
  wrench: <path d="M14.5 4.2a4.6 4.6 0 0 0-5.6 5.9L3.8 15.2a2 2 0 0 0 2.9 2.9l5.1-5.1a4.6 4.6 0 0 0 5.9-5.6l-2.8 2.8-2.5-.6-.6-2.5 2.7-2.9Z"/>,
  check: <><circle cx="12" cy="12" r="8.5"/><path d="m8.4 12.3 2.4 2.4 4.8-5.2"/></>,
  inbox: <><path d="M4 13.5 6.2 6a2 2 0 0 1 1.9-1.5h7.8A2 2 0 0 1 17.8 6l2.2 7.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4.5Z"/><path d="M4 13.5h4.5l1.2 2h4.6l1.2-2H20"/></>,
  message: <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3v-3H5A1.5 1.5 0 0 1 3.5 16V7A1.5 1.5 0 0 1 5 5.5Z"/>,
  quote: <><path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V3.5Z"/><path d="M14 3.5v4h4M9 12h6M9 15.5h4"/></>,
  spark: <path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.9L12 18.5l-1.8-5.8-5.7-1.9L10.2 9 12 3.5Z"/>,
  phone: <path d="M7.2 3.8 4.6 5.5c-.7.5-.7 1.7 0 3.2a21 21 0 0 0 10.7 10.7c1.5.7 2.7.7 3.2 0l1.7-2.6-4.4-2.7-1.6 1.8c-.3.3-.8.4-1.2.2a12.5 12.5 0 0 1-5-5c-.2-.4-.1-.9.2-1.2l1.8-1.6-2.8-4.5Z"/>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7 7.5 6 7.5-6"/></>,
  help: <><circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.4a2.4 2.4 0 1 1 3.3 2.2c-.7.3-1 .8-1 1.6M12 16.6h.01"/></>,
  people: <><circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.5-3.6 2.6-5.5 5.5-5.5s5 1.9 5.5 5.5"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.8.6 2.8 2.3 3 5.2"/></>,
  heart: <path d="M12 19.5s-7.5-4.3-7.5-9.6A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7.5 2.3c0 5.3-7.5 9.6-7.5 9.6Z"/>,
  repeat: <><path d="M17 3.5 20 6.5l-3 3"/><path d="M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5l-3-3 3-3"/><path d="M20 12.5v1a4 4 0 0 1-4 4H4"/></>,
  shield: <><path d="M12 3.5 5 6.3v5.2c0 4.3 2.8 7.6 7 9 4.2-1.4 7-4.7 7-9V6.3l-7-2.8Z"/><path d="m9 12 2.1 2.1L15.2 10"/></>,
  gift: <><rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3.5 9h17M12 9v11M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9Zm0 0c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9Z"/></>,
  receipt: <><path d="M6 3.5h12v17l-2.5-1.5-2 1.5-1.5-1.2-1.5 1.2-2-1.5L6 20.5v-17Z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/></>,
  calc: <><rect x="5" y="3.5" width="14" height="17" rx="2.2"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/></>,
  chart: <><path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx=".8"/><rect x="10.5" y="6.5" width="3" height="11" rx=".8"/><rect x="15.5" y="9" width="3" height="8.5" rx=".8"/></>,
  wallet: <><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16.5" height="11.5" rx="2"/><path d="M16 13.8h.01"/></>,
  tag: <><path d="M3.8 12.6 11.4 5a2 2 0 0 1 1.4-.6h5.8a1 1 0 0 1 1 1v5.8a2 2 0 0 1-.6 1.4l-7.6 7.6a1.6 1.6 0 0 1-2.2 0l-5.4-5.4a1.6 1.6 0 0 1 0-2.2Z"/><circle cx="15.5" cy="8.5" r="1.2"/></>,
  dollar: <><circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2c-.6-.9-1.6-1.3-2.8-1.3-1.6 0-2.7.8-2.7 2 0 2.9 5.7 1.4 5.7 4.2 0 1.2-1.1 2.1-3 2.1-1.3 0-2.4-.5-3-1.4M12 6.5v11"/></>,
  clock: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></>,
  sliders: <><path d="M5 6.5h8M17 6.5h2M5 12h2M11 12h8M5 17.5h10M19 17.5h0"/><circle cx="15" cy="6.5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17.5" r="2"/></>,
  megaphone: <><path d="M4 10v4a1 1 0 0 0 1 1h2l8 4.5v-15L7 9H5a1 1 0 0 0-1 1Z"/><path d="M18.5 9.5a3.5 3.5 0 0 1 0 5M7.5 15l1 5"/></>,
  globe: <><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5S9.7 5.9 12 3.5Z"/></>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4.5 18 4.8-4.6 3.4 3.1 3-2.7 4 3.7"/></>,
  bag: <><path d="M5.5 8h13l-1 12h-11l-1-12Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></>,
  box: <><path d="m12 3.5 8 4.2v8.6l-8 4.2-8-4.2V7.7l8-4.2Z"/><path d="m4.3 7.9 7.7 4.2 7.7-4.2M12 12.1v8.3"/></>,
  team: <><circle cx="12" cy="8" r="3"/><circle cx="5.5" cy="10" r="2.2"/><circle cx="18.5" cy="10" r="2.2"/><path d="M7.5 19.5c.4-3 2.1-4.8 4.5-4.8s4.1 1.8 4.5 4.8M2.5 18.5c.2-2 1.2-3.3 2.8-3.6M21.5 18.5c-.2-2-1.2-3.3-2.8-3.6"/></>,
  book: <><path d="M5 4.5h10.5A3.5 3.5 0 0 1 19 8v12H8.5A3.5 3.5 0 0 1 5 16.5v-12Z"/><path d="M5 16.5A3.5 3.5 0 0 1 8.5 13H19M9 8h6"/></>,
  grid: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/></>,
  bell: <><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5l1.5-1.5Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></>,
  history: <><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9M12 8v4.3l2.8 1.7"/></>,
  user: <><circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.8-3.9 3.3-6 7-6s6.2 2.1 7 6"/></>,
  settings: <><circle cx="12" cy="12" r="2.8"/><path d="M19.2 13.4a7.4 7.4 0 0 0 0-2.8l1.9-1.4-2-3.4-2.2.9a7.3 7.3 0 0 0-2.4-1.4L14.2 3h-4l-.3 2.3a7.3 7.3 0 0 0-2.4 1.4l-2.2-.9-2 3.4 1.9 1.4a7.4 7.4 0 0 0 0 2.8l-1.9 1.4 2 3.4 2.2-.9a7.3 7.3 0 0 0 2.4 1.4l.3 2.3h4l.3-2.3a7.3 7.3 0 0 0 2.4-1.4l2.2.9 2-3.4-1.9-1.4Z"/></>,
  search: <><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  menu: <path d="M4 7h16M4 12h16M4 17h16"/>,
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>,
  chevron: <path d="m9.5 6 6 6-6 6"/>,
  "chevron-left": <path d="m14.5 6-6 6 6 6"/>,
  external: <><path d="M13.5 4.5h6v6M19.5 4.5 11 13"/><path d="M17.5 13.5v5a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V8A1.5 1.5 0 0 1 6 6.5h5"/></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/></>,
  "eye-off": <><path d="M4 4.5 20 19.5M9.9 6c.7-.3 1.4-.5 2.1-.5 6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.5 7.6A16 16 0 0 0 2.5 12s3.5 6.5 9.5 6.5c1.5 0 2.9-.4 4.1-1"/><path d="M10 10.1a2.8 2.8 0 0 0 3.9 3.9"/></>,
  logout: <><path d="M14 4.5h4A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-4"/><path d="M10 8.5 6.5 12l3.5 3.5M6.5 12H15"/></>,
  pin: <><path d="M12 20.5s6-5.4 6-10.5a6 6 0 0 0-12 0c0 5.1 6 10.5 6 10.5Z"/><circle cx="12" cy="10" r="2.2"/></>,
  car: <><path d="M5 16.5v2M19 16.5v2M3.5 16.5v-4l2-5a2 2 0 0 1 1.9-1.3h9.2a2 2 0 0 1 1.9 1.3l2 5v4h-17Z"/><path d="M3.5 12.5h17M7 14.5h1.5M15.5 14.5H17"/></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3l2.2 2.3"/><path d="M19.5 4.5V9H15"/></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6"/>,
};

export function StudioIcon({ name, size = 20, className }: { name: StudioIconName; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
