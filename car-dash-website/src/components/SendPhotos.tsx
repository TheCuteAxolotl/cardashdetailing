"use client";
import { useEffect, useRef, useState } from "react";
import { sendMessageRequest } from "@/lib/send-message-request";
import { CHAT_VIDEO_MAX_BYTES, CHAT_VIDEO_INLINE_BYTES, CHAT_VIDEO_TYPES } from "@/lib/video-attachment";

function dataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read video."));
    reader.readAsDataURL(file);
  });
}
function videoType(file: File) {
  if ((CHAT_VIDEO_TYPES as readonly string[]).includes(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  return ({ mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp" } as Record<string, string>)[ext || ""] || "";
}

export default function SendPhotos({ endpoint, payload = {}, onSent }: { endpoint: string; payload?: Record<string, unknown>; onSent?: () => void }) {
  const canVideo = /^\/api\/(?:bookings\/[^/?]+\/chat|quotes\/[^/?]+|support\/[^/?]+|sms\/unmatched\/reply)(?:\?|$)/.test(endpoint);
  const requestId = useRef("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [preparedVideo, setPreparedVideo] = useState("");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!video) { setPreview(""); return; }
    const url = URL.createObjectURL(video);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [video]);
  function clear() { setPhotos([]); setVideo(null); setPreparedVideo(""); }
  async function files(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true); setNote(""); clear();
    try {
      const selected = Array.from(list);
      const chosenVideo = selected.find(file => Boolean(videoType(file)));
      if (chosenVideo) {
        if (!canVideo || selected.length !== 1) throw new Error("Choose one video at a time, or up to three photos.");
        if (chosenVideo.size <= 0 || chosenVideo.size > CHAT_VIDEO_MAX_BYTES) throw new Error("Choose a video up to 50 MB. Trim longer videos before sending.");
        const type = videoType(chosenVideo);
        setVideo(new File([chosenVideo], chosenVideo.name, { type }));
      } else {
        if (selected.length > 3) throw new Error("Choose up to three photos.");
        const images = await Promise.all(selected.map(async file => {
          const image = await createImageBitmap(file);
          try {
            const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
            canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
            let quality = .8, result = canvas.toDataURL("image/jpeg", quality);
            while (result.length > 650000 && quality > .2) { quality -= .1; result = canvas.toDataURL("image/jpeg", quality); }
            if (result.length > 650000) throw new Error("Photo is too large. Try a smaller photo.");
            return result;
          } finally { image.close(); }
        }));
        setPhotos(images);
      }
      requestId.current = crypto.randomUUID();
    } catch (error) { setNote(error instanceof Error ? error.message : "Could not prepare attachment."); }
    finally { setBusy(false); }
  }

  async function send() {
    if (busy || (!photos.length && !video)) return;
    setBusy(true); setNote("");
    try {
      let attachments = photos;
      if (video) {
        let attachment = preparedVideo;
        if (!attachment) {
          setNote("Uploading video…");
          const response = await fetch(endpoint, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, action: "prepareChatVideo", contentType: video.type, size: video.size,
              ...(video.size <= CHAT_VIDEO_INLINE_BYTES ? { data: await dataUrl(video) } : {}) }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !data.attachment) throw new Error(data.error || "Could not prepare video.");
          if (data.uploadUrl) {
            const result = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": video.type }, body: video });
            if (!result.ok) throw new Error("Video upload failed. Try again.");
          }
          attachment = data.attachment;
          setPreparedVideo(attachment);
        }
        attachments = [attachment];
      }
      setNote("Sending…");
      const result = await sendMessageRequest(endpoint, { ...payload, requestId: requestId.current, message: caption, text: caption || (video ? "Video attachment" : "Photo attachment"), attachments });
      clear(); setCaption("");
      setNote(result.warning || result.summary || (video ? "Video sent." : "Photos sent."));
      onSent?.();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not send attachment.");
    } finally { setBusy(false); }
  }
  return <div className="mt-3 rounded-xl border border-white/15 bg-[#191919] p-3 text-[#f4efe5]">
    <label className="cursor-pointer text-xs underline">
      {busy ? "Preparing / sending…" : canVideo ? "Attach photos or video" : "Attach photos (up to 3)"}
      <input disabled={busy} type="file" accept={canVideo ? "image/*,video/mp4,video/quicktime,video/webm,video/3gpp,.mp4,.mov,.webm,.3gp" : "image/*"} multiple className="sr-only" onChange={e => { void files(e.target.files); e.target.value = ""; }} />
    </label>
    {canVideo && <p className="mt-1 text-xs text-white/55">Up to 3 photos or one video (50 MB). Larger clips are shared by private link.</p>}
    {(photos.length > 0 || video) && <>
      {photos.length > 0 && <div className="my-3 flex gap-2">{photos.map((src, i) => <img key={i} src={src} alt={"Photo " + (i + 1) + " ready to send"} className="h-20 w-20 rounded-lg object-cover" />)}</div>}
      {video && <div className="my-3">
        {preview && <video src={preview} controls playsInline preload="metadata" className="max-h-52 w-full rounded-lg bg-black object-contain" />}
        <p className="mt-1 break-all text-xs text-white/70">{video.name} · {(video.size / 1024 / 1024).toFixed(1)} MB</p>
      </div>}
      <textarea rows={3} aria-label="Attachment caption" value={caption} onChange={e => setCaption(e.target.value)} placeholder="Caption (optional)" className="w-full rounded-lg border border-white/20 bg-black/30 p-2 text-sm" />
      <button type="button" disabled={busy} onClick={() => void send()} className="mt-3 rounded-lg bg-[#d6b779] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">{video ? "Send video" : "Send photos"}</button>
      <button type="button" disabled={busy} onClick={clear} className="ml-3 text-xs underline">Remove</button>
    </>}
    {note && <p role="status" className="mt-2 text-xs">{note}</p>}
  </div>;
}
