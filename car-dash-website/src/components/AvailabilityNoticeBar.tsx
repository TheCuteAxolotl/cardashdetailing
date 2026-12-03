import { noticeMessage, type AvailabilityNotice } from "@/lib/promotions";

/** The "fully booked" bar. Used on the site and in the owner preview. */
export default function AvailabilityNoticeBar({ notice, preview = false }: { notice: AvailabilityNotice; preview?: boolean }) {
  return (
    <div className={`cd-notice ${preview ? "cd-notice-preview" : ""}`} role={preview ? undefined : "region"} aria-label={preview ? undefined : "Booking availability"}>
      <div className="cd-notice-inner">
        <span className="cd-notice-dot" aria-hidden="true" />
        <p className="cd-notice-text">{noticeMessage(notice)}</p>
        <a href={preview ? undefined : notice.buttonLink} className="cd-notice-btn" tabIndex={preview ? -1 : undefined}>
          {notice.buttonText}
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M5 10h10M11 6l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </a>
      </div>
    </div>
  );
}
