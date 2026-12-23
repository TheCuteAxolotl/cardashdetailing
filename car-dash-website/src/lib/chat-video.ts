import { randomBytes } from "node:crypto";
import { head, issueSignedToken, parseStoreIdFromDelegationToken, presignUrl } from "@vercel/blob";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { messagePhotos } from "@/lib/message-photos";
import { getPublicSiteUrl } from "@/lib/twilio-sms";
import { CHAT_VIDEO_MAX_BYTES, CHAT_VIDEO_INLINE_BYTES, CHAT_VIDEO_MMS_BYTES, CHAT_VIDEO_TYPES, isChatVideo } from "@/lib/video-attachment";

type VideoRecord = { scope: string; type: string; size: number; created: number; published?: boolean; data?: string; pathname?: string };
const key = (token: string) => "chat_video_" + token;
const link = (token: string) => "/api/chat-video/" + token;
const allowedType = (type: string) => (CHAT_VIDEO_TYPES as readonly string[]).includes(type);
const safeToken = (token: string) => /^[a-f0-9]{64}$/.test(token);
const suffix = (type: string) => type === "video/quicktime" ? "mov" : type === "video/webm" ? "webm" : type === "video/3gpp" ? "3gp" : "mp4";

// Never use the public gallery store for customer media.
function privateStoreId() {
  return process.env.CHAT_VIDEO_BLOB_STORE_ID?.trim() || process.env.CHAT_VIDEO_STORE_ID?.trim() || "store_acJZZ1KSVhSlmrQu";
}
function storage() {
  const token = process.env.CHAT_VIDEO_BLOB_READ_WRITE_TOKEN?.trim() || process.env.CHAT_VIDEO_READ_WRITE_TOKEN?.trim();
  const storeId = privateStoreId();
  return token ? { token } : { storeId };
}
function verifyStore(delegationToken: string) {
  if (parseStoreIdFromDelegationToken(delegationToken) !== privateStoreId().replace(/^store_/, "")) throw new Error("Private chat storage is not connected.");
}
async function loadRecord(token: string): Promise<VideoRecord | null> {
  if (!safeToken(token)) return null;
  const row = await prisma.siteContent.findUnique({ where: { key: key(token) } });
  if (!row) return null;
  try { return JSON.parse(row.value) as VideoRecord; } catch { return null; }
}
async function saveRecord(token: string, record: VideoRecord) {
  await prisma.siteContent.update({ where: { key: key(token) }, data: { value: JSON.stringify(record) } });
}
function error(message: string, status = 400) { return NextResponse.json({ error: message }, { status }); }

/** Called only after the existing chat endpoint has authorized the sender. */
export async function handleVideoAction(body: Record<string, unknown>, scope: string) {
  if (body.action !== "prepareChatVideo") return null;
  const type = String(body.contentType || "");
  const size = Number(body.size);
  if (!allowedType(type) || !Number.isSafeInteger(size) || size <= 0 || size > CHAT_VIDEO_MAX_BYTES) return error("Choose an MP4, MOV, WebM or 3GP video up to 50 MB.");
  // Limit pending video preparations per conversation to prevent storage abuse.
  const recent = await prisma.siteContent.count({ where: { key: { startsWith: "chat_video_" }, createdAt: { gte: new Date(Date.now() - 10 * 60_000) }, value: { contains: '"scope":' + JSON.stringify(scope) } } });
  if (recent >= 8) return error("Too many uploads. Please wait a few minutes.", 429);
  const token = randomBytes(32).toString("hex");
  const record: VideoRecord = { scope, type, size, created: Date.now() };
  try {
    if (size <= CHAT_VIDEO_INLINE_BYTES) {
      const data = typeof body.data === "string" ? body.data : "";
      const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(data);
      if (!match || match[1] !== type || match[2].length > Math.ceil(CHAT_VIDEO_INLINE_BYTES / 3) * 4 || Buffer.from(match[2], "base64").length !== size) return error("Invalid video data.");
      record.data = match[2];
      await prisma.siteContent.create({ data: { key: key(token), value: JSON.stringify(record) } });
      return NextResponse.json({ attachment: link(token) });
    }
    record.pathname = "chat-videos/" + token + "." + suffix(type);
    const validUntil = Date.now() + 20 * 60_000;
    const delegation = await issueSignedToken({ ...storage(), pathname: record.pathname, operations: ["put"], allowedContentTypes: [type], maximumSizeInBytes: size, validUntil });
    verifyStore(delegation.delegationToken);
    const { presignedUrl } = await presignUrl(delegation, { operation: "put", pathname: record.pathname, access: "private", allowedContentTypes: [type], maximumSizeInBytes: size, addRandomSuffix: false, allowOverwrite: false, validUntil });
    await prisma.siteContent.create({ data: { key: key(token), value: JSON.stringify(record) } });
    return NextResponse.json({ attachment: link(token), uploadUrl: presignedUrl });
  } catch {
    return error("Video storage is unavailable. Try a clip under 2 MB or try again later.", 503);
  }
}

/** Keep the old photo behavior, validate every video against the authorized conversation. */
export async function messageMedia(value: unknown, scope: string): Promise<string[]> {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 3 || value.some(item => typeof item !== "string")) throw new Error("Attach up to three photos or one video.");
  const items = value as string[];
  const videos = items.filter(isChatVideo);
  if (videos.length > 1) throw new Error("Send one video at a time.");
  messagePhotos(items.filter(item => !isChatVideo(item)));
  for (const item of videos) {
    const token = item.split("/").pop()!;
    const record = await loadRecord(token);
    if (!record || record.scope !== scope || (!record.published && Date.now() - record.created > 60 * 60_000)) throw new Error("Video attachment expired or is unavailable in this conversation.");
    if (record.pathname) {
      const meta = await head(record.pathname, storage());
      if (meta.size !== record.size || meta.contentType !== record.type) throw new Error("Video upload did not finish or has an invalid format.");
    } else if (!record.data) throw new Error("Video upload did not finish.");
    if (!record.published) await saveRecord(token, { ...record, published: true });
  }
  return items;
}

export function videoLinks(items: readonly string[]) {
  return items.filter(isChatVideo).map(item => getPublicSiteUrl() + item);
}
export async function smallMmsVideoUrls(items: readonly string[]) {
  const urls: string[] = [];
  for (const item of items.filter(isChatVideo)) {
    const row = await loadRecord(item.split("/").pop()!);
    if (row?.published && row.type === "video/mp4" && row.data && row.size <= CHAT_VIDEO_MMS_BYTES) urls.push(getPublicSiteUrl() + item);
  }
  return urls;
}
export async function revokeVideoAttachments(value: string | null | undefined) {
  if (!value) return;
  let items: unknown;
  try { items = JSON.parse(value); } catch { return; }
  if (!Array.isArray(items)) return;
  const keys = items.filter(isChatVideo).map(item => key(item.split("/").pop()!));
  if (keys.length) await prisma.siteContent.deleteMany({ where: { key: { in: keys } } });
}

/** An unguessable share link is a bearer link; private Blob URLs are short-lived.
 * Only a finalized chat attachment is readable. Range support is important for iOS playback.
 */
export async function serveChatVideo(request: Request, token: string) {
  const record = await loadRecord(token);
  if (!record?.published || !allowedType(record.type)) return new Response(null, { status: 404 });
  const noStore = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
  if (record.pathname) {
    try {
      const validUntil = Date.now() + 15 * 60_000;
      const delegation = await issueSignedToken({ ...storage(), pathname: record.pathname, operations: [request.method === "HEAD" ? "head" : "get"], validUntil });
      verifyStore(delegation.delegationToken);
      const { presignedUrl } = await presignUrl(delegation, { operation: request.method === "HEAD" ? "head" : "get", pathname: record.pathname, access: "private", validUntil });
      return new Response(null, { status: 307, headers: { ...noStore, Location: presignedUrl } });
    } catch { return new Response(null, { status: 503, headers: noStore }); }
  }
  if (!record.data) return new Response(null, { status: 404 });
  const bytes = Buffer.from(record.data, "base64");
  const headers = { ...noStore, "Content-Type": record.type, "Content-Disposition": 'inline; filename="video.' + suffix(record.type) + '"', "Accept-Ranges": "bytes" };
  let start = 0, end = bytes.length - 1, partial = false;
  const range = request.headers.get("range");
  if (range && request.method !== "HEAD") {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": "bytes */" + bytes.length } });
    if (!match[1]) start = Math.max(0, bytes.length - Number(match[2]));
    else { start = Number(match[1]); if (match[2]) end = Math.min(end, Number(match[2])); }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= bytes.length) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": "bytes */" + bytes.length } });
    partial = true;
  }
  return new Response(request.method === "HEAD" ? null : new Uint8Array(bytes.subarray(start, end + 1)), { status: partial ? 206 : 200, headers: { ...headers, "Content-Length": String(end - start + 1), ...(partial ? { "Content-Range": "bytes " + start + "-" + end + "/" + bytes.length } : {}) } });
}
