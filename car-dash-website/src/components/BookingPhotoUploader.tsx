"use client";

import { upload } from "@vercel/blob/client";
import { useEffect, useRef, useState } from "react";
import { MAX_BOOKING_PHOTOS } from "@/lib/booking-photos";

type Item = {
  key: string;
  preview: string;
  status: "waiting" | "working" | "done" | "error";
  progress: number;
  url?: string;
  error?: string;
  file: File;
};

/** Inline fallback only when photo storage is unreachable; kept small so the booking request stays under size limits. */
const MAX_INLINE_FALLBACK = 3;
const PARALLEL = 3;

async function toJpeg(file: File, maxSide: number, quality: number): Promise<Blob> {
  if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) throw new Error("That file isn't a photo.");
  let width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, done = () => {};
  try {
    const bitmap = await createImageBitmap(file);
    width = bitmap.width; height = bitmap.height;
    draw = (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h);
    done = () => bitmap.close();
  } catch {
    const url = URL.createObjectURL(file);
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("This photo format can't be opened here. Try a JPG or PNG."));
      img.src = url;
    });
    width = image.naturalWidth; height = image.naturalHeight;
    draw = (ctx, w, h) => ctx.drawImage(image, 0, 0, w, h);
    done = () => URL.revokeObjectURL(url);
  }
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare photos.");
  draw(ctx, canvas.width, canvas.height);
  done();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't prepare that photo."))), "image/jpeg", quality));
}

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error("Couldn't read that photo."));
  reader.readAsDataURL(blob);
});

function photoPath(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "photo";
  return `booking-photos/${Date.now()}-${base}.jpg`;
}

export default function BookingPhotoUploader({ onChange }: { onChange: (urls: string[], busy: boolean) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [notice, setNotice] = useState("");
  const running = useRef(new Set<string>());
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;

  const patch = (key: string, change: Partial<Item>) => setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const send = async (item: Item) => {
    patch(item.key, { status: "working", progress: 4, error: undefined });
    try {
      const jpeg = await toJpeg(item.file, 2000, 0.82);
      patch(item.key, { progress: 12 });
      let url = "";
      try {
        const stored = await upload(photoPath(item.file.name), jpeg, {
          access: "public",
          handleUploadUrl: "/api/booking-photo-upload",
          contentType: "image/jpeg",
          onUploadProgress: ({ percentage }) => patch(item.key, { progress: 12 + Math.round(percentage * 0.86) }),
        });
        url = stored.url;
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/too many|unavailable/i.test(message)) throw new Error(message);
        const inline = itemsRef.current.filter((i) => i.url?.startsWith("data:")).length;
        if (inline >= MAX_INLINE_FALLBACK) throw new Error("Upload failed. Check your connection and tap Retry.");
        const small = await toDataUrl(await toJpeg(item.file, 1400, 0.7));
        if (small.length > 650000) throw new Error("Upload failed. Tap Retry.");
        url = small;
      }
      patch(item.key, { status: "done", progress: 100, url });
    } catch (error) {
      patch(item.key, { status: "error", error: error instanceof Error ? error.message : "Upload failed." });
    } finally {
      running.current.delete(item.key);
    }
  };

  // Simple queue: keep up to PARALLEL uploads going.
  useEffect(() => {
    const slots = PARALLEL - running.current.size;
    if (slots <= 0) return;
    items.filter((i) => i.status === "waiting" && !running.current.has(i.key)).slice(0, slots).forEach((item) => {
      running.current.add(item.key);
      void send(item);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  useEffect(() => {
    const urls = items.filter((i) => i.status === "done" && i.url).map((i) => i.url!);
    onChange(urls, items.some((i) => i.status === "waiting" || i.status === "working"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  useEffect(() => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.preview)), []);

  const add = (files: FileList | null) => {
    setNotice("");
    const chosen = [...(files || [])];
    if (!chosen.length) return;
    const room = MAX_BOOKING_PHOTOS - itemsRef.current.length;
    if (chosen.length > room) setNotice(`You can attach up to ${MAX_BOOKING_PHOTOS} photos per booking. The first ${Math.max(0, room)} were added.`);
    const next = chosen.slice(0, Math.max(0, room)).map((file, index) => ({
      key: `${Date.now()}-${index}-${file.name}`,
      preview: URL.createObjectURL(file),
      status: "waiting" as const,
      progress: 0,
      file,
    }));
    setItems((list) => [...list, ...next]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const remove = (key: string) => setItems((list) => {
    const gone = list.find((i) => i.key === key);
    if (gone) URL.revokeObjectURL(gone.preview);
    return list.filter((i) => i.key !== key);
  });

  const done = items.filter((i) => i.status === "done").length;
  const busy = items.filter((i) => i.status === "waiting" || i.status === "working").length;
  const failed = items.filter((i) => i.status === "error").length;

  return (
    <div className="mt-3">
      <input ref={inputRef} id="booking-photo-input" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*" multiple className="sr-only" onChange={(e) => add(e.target.files)} />
      <label htmlFor="booking-photo-input" className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[#d6b779]/45 bg-[#d6b779]/[.06] px-4 py-5 text-center transition hover:bg-[#d6b779]/[.1]">
        <span className="text-sm font-semibold text-[#f1dfb4]">{items.length ? "+ Add more photos" : "Choose photos"}</span>
        <span className="text-xs text-white/40">Select as many as you like from your phone or computer</span>
      </label>

      {items.length > 0 && (
        <p className="mt-3 text-xs text-white/50" aria-live="polite">
          {done} of {items.length} uploaded{busy ? ` · uploading ${busy}…` : ""}{failed ? ` · ${failed} failed` : ""}
        </p>
      )}
      {notice && <p className="mt-2 text-xs text-amber-200">{notice}</p>}

      {items.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {items.map((item, index) => (
            <div key={item.key} className="relative aspect-square overflow-hidden rounded-xl bg-black/40">
              <img src={item.preview} alt={`Vehicle photo ${index + 1}`} className={`h-full w-full object-cover ${item.status === "done" ? "" : "opacity-60"}`} />
              {(item.status === "working" || item.status === "waiting") && (
                <div className="absolute inset-x-1.5 bottom-1.5 h-1.5 overflow-hidden rounded-full bg-black/60">
                  <div className="h-full rounded-full bg-[#d6b779] transition-[width]" style={{ width: `${Math.max(4, item.progress)}%` }} />
                </div>
              )}
              {item.status === "done" && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/70 px-1.5 text-[10px] font-semibold text-green-300">✓</span>}
              {item.status === "error" && (
                <button type="button" onClick={() => patch(item.key, { status: "waiting", progress: 0, error: undefined })} title={item.error}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/70 p-1 text-center text-[11px] font-semibold text-red-200">
                  Failed<span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-black">Retry</span>
                </button>
              )}
              <button type="button" onClick={() => remove(item.key)} aria-label={`Remove photo ${index + 1}`}
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-xs text-white">✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
