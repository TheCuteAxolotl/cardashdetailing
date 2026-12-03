"use client";
import { useEffect, useRef, useState } from "react";
import AvailabilityNoticeBar from "@/components/AvailabilityNoticeBar";
import { DEFAULT_PROMOTIONS, noticeIsActive, parsePromotions, type PromotionSettings } from "@/lib/promotions";

/**
 * Top-of-site announcements. The availability notice (e.g. "fully booked
 * through December 16th") takes priority over the promotion banner, follows
 * the visitor while scrolling when "sticky" is on, and hides itself at the
 * owner's expiry time (America/Chicago). Settings are rendered on the server
 * so the bar is in place on first paint, with no layout jump.
 */
export default function PromotionBanner({ initial }: { initial?: PromotionSettings }) {
  const [data, setData] = useState<PromotionSettings>(initial || DEFAULT_PROMOTIONS);
  const [now, setNow] = useState(() => new Date());
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/promotions", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((v) => { if (!cancelled && v) setData(parsePromotions(JSON.stringify(v))); }).catch(() => {});
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const notice = data.availabilityNotice;
  const showNotice = noticeIsActive(notice, now);
  const sticky = showNotice && notice.sticky;

  // Tell the sticky header (and the phone menu) how tall the bar is, so they
  // sit right below it instead of underneath it.
  useEffect(() => {
    const root = document.documentElement;
    const element = bar.current;
    if (!sticky || !element) { root.style.setProperty("--announce-h", "0px"); return; }
    const update = () => root.style.setProperty("--announce-h", `${Math.round(element.getBoundingClientRect().height)}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => { observer.disconnect(); root.style.setProperty("--announce-h", "0px"); };
  }, [sticky]);

  if (showNotice) {
    return <div ref={bar} className={sticky ? "cd-notice-sticky" : undefined}><AvailabilityNoticeBar notice={notice} /></div>;
  }
  if (!data.bannerEnabled || !data.bannerText.trim()) return null;
  return <a href={data.bannerLink} className="block bg-[#a52d30] px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[.13em] text-white transition-colors hover:bg-[#8b2326] sm:text-xs">{data.bannerText} </a>;
}
