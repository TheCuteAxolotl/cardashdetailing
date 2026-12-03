"use client";
import { useEffect, useState } from "react";
import { chicagoNowParts } from "@/lib/booking-availability";
import { DEFAULT_PROMOTIONS, parsePromotions, type PromotionSettings } from "@/lib/promotions";
export default function PromotionBanner(){
 const [bookedNotice,setBookedNotice]=useState(false);
 useEffect(()=>{
  const refresh=()=>{const day=chicagoNowParts().date;setBookedNotice(day>="2026-12-01" && day<="2026-12-16");};
  refresh();const timer=setInterval(refresh,60000);return()=>clearInterval(timer);
 },[]);
 const [data,setData]=useState<PromotionSettings>(DEFAULT_PROMOTIONS);
 useEffect(()=>{let cancelled=false;fetch("/api/promotions",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(v=>{if(!cancelled && v)setData(parsePromotions(JSON.stringify(v)));}).catch(()=>{});return()=>{cancelled=true};},[]);
 if(bookedNotice)return <a href="/#book" className="block bg-[#d6b779] px-4 py-3 text-center text-sm font-semibold text-[#171717]">We’re fully booked through December 16. Now accepting bookings for December 17 onward.</a>;
 if(!data.bannerEnabled || !data.bannerText.trim())return null;
 return <a href={data.bannerLink} className="block bg-[#a52d30] px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[.13em] text-white transition-colors hover:bg-[#8b2326] sm:text-xs">{data.bannerText} </a>;
}
