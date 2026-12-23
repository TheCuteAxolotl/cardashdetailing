export const CHAT_VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const CHAT_VIDEO_INLINE_BYTES = 2 * 1024 * 1024;
export const CHAT_VIDEO_MMS_BYTES = 600_000;
export const CHAT_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm", "video/3gpp"] as const;
export function isChatVideo(value: unknown): value is string {
  return typeof value === "string" && /^\/api\/chat-video\/[a-f0-9]{64}$/.test(value);
}
export function attachmentDescription(items: readonly string[]) {
  const videos = items.filter(isChatVideo).length;
  return videos ? (videos === items.length ? "Video attachment" : "Media attachments") : "Photo attachment";
}
