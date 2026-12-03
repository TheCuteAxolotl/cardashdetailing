"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { DEFAULT_PRICING_PAGES, PricingPageConfig, parsePricingConfig } from "@/lib/pricing-config";
import GalleryMediaCard from "@/components/GalleryMediaCard";
import type { MediaItem } from "@/lib/media";
import { getMediaKind } from "@/lib/media";
import { STATIC_MEDIA_PLACEMENTS, getMediaPlacementPath, type MediaPlacement } from "@/lib/media-placements";

type Placement = MediaPlacement;
type MediaMode = "photo" | "video-file" | "video-url";
type PricingConfigs = { packages: PricingPageConfig; exterior: PricingPageConfig; interior: PricingPageConfig };
type QueueItem = { key: string; name: string; preview: string; progress: number; status: "waiting" | "working" | "done" | "error"; error?: string; file: File; category: string };

const MAX_VIDEO_UPLOAD_BYTES = 500 * 1024 * 1024;
const PARALLEL_UPLOADS = 3;

// Friendly names for the page groups; the stored group values stay the same.
const GROUP_NAMES: Record<string, string> = {
  "Public Gallery": "Our Work",
  "Car Detailing Packages": "Packages",
  "Exterior Detailing": "Exterior",
  "Interior Detailing": "Interior",
  "Marine Detailing": "Marine",
  "Ceramic Coatings": "Ceramic",
  "Other Pages": "Other pages",
  "Explore Pages": "About & more",
  "Fallback Media": "Backup photo",
};
const GROUP_ORDER = ["Public Gallery", "Homepage", "Car Detailing Packages", "Interior Detailing", "Exterior Detailing", "Ceramic Coatings", "Marine Detailing", "Explore Pages", "Other Pages", "Fallback Media"];

function spotName(placement: Placement) {
  return placement.label.split(" / ").slice(1).join(" · ").trim() || placement.label;
}

function spotHint(value: string) {
  if (value === "gallery") return "Your public Our Work gallery. Post finished jobs here.";
  if (value === "before-after") return "Before and after shots on the gallery page.";
  if (value === "portfolio") return "Highlight jobs in the gallery portfolio.";
  if (value === "home-360") return "Rotating photos at the very top of the homepage.";
  if (value === "hero") return "Used anywhere a page has no photo of its own.";
  if (value.endsWith("-condition")) return "Dirty “before” examples for this package.";
  if (value.includes("-pkg-")) return "Shown on this package’s card and details.";
  if (value.endsWith("-hero")) return "The big photo at the top of the page.";
  if (value.endsWith("-results")) return "Finished work shown lower on the page.";
  if (value.endsWith("-intro") || value.endsWith("-story")) return "Beside the opening text on the page.";
  return "";
}

function safePath(name: string, ext: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "photo";
  return `gallery/${Date.now()}-${base}.${ext}`;
}

// Resize on the phone before sending: about 2000px, JPEG. Typically 300–600 KB.
async function compressPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) throw new Error("Not a photo");
  const source = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can’t process photos");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn’t process photo"))), "image/jpeg", 0.82));
}

const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error("Couldn’t read photo"));
  reader.readAsDataURL(blob);
});

function dynamicPackagePlacements(configs: PricingConfigs): Placement[] {
  const defs = [
    ["packages", "car-packages", "Car Detailing Packages"],
    ["exterior", "exterior", "Exterior Detailing"],
    ["interior", "interior", "Interior Detailing"],
  ] as const;
  return defs.flatMap(([key, slug, label]) =>
    configs[key].packages.flatMap((pkg) => [
      { value: `pricing-${slug}-pkg-${pkg.id}`, label: `${label} / ${pkg.name} / Package photos`, group: label },
      { value: `pricing-${slug}-pkg-${pkg.id}-condition`, label: `${label} / ${pkg.name} / Before examples`, group: label },
    ])
  );
}

// Keep the list light: photos stored inside the database are shown through
// their own cached image link instead of being downloaded as text.
function lighten(item: MediaItem & { createdAt?: string }): MediaItem {
  return item.url.startsWith("data:image/") ? { ...item, url: `/api/images/${item.id}/file` } : item;
}

export default function OwnerGallery() {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [configs, setConfigs] = useState<PricingConfigs>({ packages: DEFAULT_PRICING_PAGES.packages, exterior: DEFAULT_PRICING_PAGES.exterior, interior: DEFAULT_PRICING_PAGES.interior });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [group, setGroup] = useState("Public Gallery");
  const [category, setCategory] = useState("gallery");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<MediaMode>("photo");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoProgress, setVideoProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [libraryView, setLibraryView] = useState<"spot" | "all" | "attention">("spot");
  const [dragging, setDragging] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const running = useRef(0);

  const placements = useMemo(() => [...STATIC_MEDIA_PLACEMENTS, ...dynamicPackagePlacements(configs)], [configs]);
  const placementByValue = useMemo(() => new Map(placements.map((item) => [item.value, item])), [placements]);
  const groups = useMemo(() => {
    const present = [...new Set(placements.map((item) => item.group))];
    return [...GROUP_ORDER.filter((value) => present.includes(value)), ...present.filter((value) => !GROUP_ORDER.includes(value))];
  }, [placements]);

  const counts = useMemo(() => {
    const map = new Map<string, { photos: MediaItem[]; videos: number }>();
    for (const item of media) {
      const entry = map.get(item.category) || { photos: [], videos: 0 };
      if (getMediaKind(item.url) === "image") entry.photos.push(item); else entry.videos += 1;
      map.set(item.category, entry);
    }
    return map;
  }, [media]);

  const fetchMedia = useCallback(async () => {
    const response = await fetch("/api/images?summary=1", { cache: "no-store" });
    if (!response.ok) throw new Error("Failed to fetch media");
    setMedia(await response.json());
  }, []);

  useEffect(() => {
    fetchMedia().catch(() => setLoadError(true)).finally(() => setLoading(false));
    fetch("/api/site-content", { cache: "no-store" }).then((r) => r.json()).then((content) => setConfigs({
      packages: parsePricingConfig(content?.pricingPackagesConfig, DEFAULT_PRICING_PAGES.packages),
      exterior: parsePricingConfig(content?.pricingExteriorConfig, DEFAULT_PRICING_PAGES.exterior),
      interior: parsePricingConfig(content?.pricingInteriorConfig, DEFAULT_PRICING_PAGES.interior),
    })).catch(() => {});
  }, [fetchMedia]);

  const selected = placementByValue.get(category);
  const photoOnly = Boolean(selected?.photoOnly);
  useEffect(() => { if (photoOnly) setMode("photo"); }, [photoOnly]);

  const pick = (value: string) => {
    const placement = placementByValue.get(value);
    if (!placement) return;
    setCategory(value);
    setGroup(placement.group);
    setLibraryView("spot");
    setMessage("");
    if (window.matchMedia("(max-width: 1023px)").matches) {
      window.requestAnimationFrame(() => document.getElementById("media-add")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  };

  /* ---------- Upload queue ---------- */
  const patch = (key: string, change: Partial<QueueItem>) => setQueue((items) => items.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const savePhoto = useCallback(async (item: QueueItem) => {
    patch(item.key, { status: "working", progress: 3 });
    try {
      const jpeg = await compressPhoto(item.file);
      patch(item.key, { progress: 12 });
      let url = "";
      try {
        const stored = await upload(safePath(item.name, "jpg"), jpeg, {
          access: "public",
          handleUploadUrl: "/api/media-upload",
          contentType: "image/jpeg",
          onUploadProgress: ({ percentage }) => patch(item.key, { progress: 12 + Math.round(percentage * 0.8) }),
        });
        url = stored.url;
      } catch {
        // Media storage unavailable: save the compressed photo directly instead.
        url = await blobToDataUrl(jpeg);
      }
      const response = await fetch("/api/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, title: "", category: item.category }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Upload failed");
      setMedia((items) => [lighten(data), ...items]);
      patch(item.key, { status: "done", progress: 100 });
    } catch (error) {
      patch(item.key, { status: "error", error: error instanceof Error ? error.message : "Upload failed" });
    }
  }, []);

  // Start waiting uploads, a few at a time.
  useEffect(() => {
    const waiting = queue.filter((item) => item.status === "waiting");
    while (running.current < PARALLEL_UPLOADS && waiting.length) {
      const next = waiting.shift()!;
      running.current += 1;
      patch(next.key, { status: "working" });
      void savePhoto(next).finally(() => { running.current -= 1; setQueue((items) => [...items]); });
    }
  }, [queue, savePhoto]);

  const addPhotos = (files: FileList | File[] | null) => {
    if (!files || !selected) return;
    const list = Array.from(files).filter((file) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name));
    if (!list.length) { setMessage("Choose photo files."); return; }
    setMessage("");
    setQueue((items) => [
      ...items.filter((item) => item.status !== "done"),
      ...list.map((file, index) => ({
        key: `${Date.now()}-${index}-${file.name}`, name: file.name, preview: URL.createObjectURL(file),
        progress: 0, status: "waiting" as const, file, category,
      })),
    ]);
    if (photoInput.current) photoInput.current.value = "";
  };

  const retry = (key: string) => patch(key, { status: "waiting", progress: 0, error: undefined });
  const clearDone = () => setQueue((items) => {
    items.filter((item) => item.status === "done").forEach((item) => URL.revokeObjectURL(item.preview));
    return items.filter((item) => item.status !== "done");
  });

  const addVideoFile = async (file: File | undefined) => {
    if (!file || !selected) return;
    if (!file.type.startsWith("video/")) return setMessage("Choose a video file.");
    if (file.size > MAX_VIDEO_UPLOAD_BYTES) return setMessage("That video is over 500 MB. Trim it or post a video link instead.");
    setBusy(true); setMessage(""); setVideoProgress(1);
    try {
      const ext = (file.name.split(".").pop() || "mp4").toLowerCase();
      const stored = await upload(safePath(file.name, /^(mp4|webm|mov|m4v|ogv|ogg)$/.test(ext) ? ext : "mp4"), file, {
        access: "public", handleUploadUrl: "/api/media-upload", contentType: file.type || undefined, multipart: true,
        onUploadProgress: ({ percentage }) => setVideoProgress(Math.max(1, Math.round(percentage))),
      });
      await saveLink(stored.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Video upload failed.");
    } finally {
      setBusy(false); setVideoProgress(0);
      if (videoInput.current) videoInput.current.value = "";
    }
  };

  const saveLink = async (url: string) => {
    const response = await fetch("/api/images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, title: "", category }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Couldn’t add that video.");
    setMedia((items) => [lighten(data), ...items]);
    setMessage(`Video added to ${spotName(selected!)}.`);
  };

  const addVideoLink = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!videoUrl.trim()) return;
    setBusy(true);
    try { await saveLink(videoUrl.trim()); setVideoUrl(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Couldn’t add that video."); }
    finally { setBusy(false); }
  };

  /* ---------- Library edits ---------- */
  const updateMedia = async (item: MediaItem, nextCategory: string, nextTitle?: string) => {
    if (placementByValue.get(nextCategory)?.photoOnly && getMediaKind(item.url) !== "image") throw new Error("That spot only takes photos.");
    const response = await fetch(`/api/images/${item.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: nextTitle ?? item.title, category: nextCategory }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Update failed");
    setMedia((items) => items.map((entry) => (entry.id === item.id ? { ...entry, category: nextCategory, title: nextTitle ?? entry.title } : entry)));
  };

  const deleteMedia = async (id: string) => {
    if (!confirm("Delete this photo or video from the website?")) return;
    const response = await fetch(`/api/images/${id}`, { method: "DELETE" });
    if (!response.ok) return setMessage("Delete failed. Try again.");
    setMedia((items) => items.filter((item) => item.id !== id));
  };

  /* ---------- Derived lists ---------- */
  const query = search.trim().toLowerCase();
  const spots = query
    ? placements.filter((item) => `${item.label} ${GROUP_NAMES[item.group] || item.group}`.toLowerCase().includes(query))
    : placements.filter((item) => item.group === group);
  const attention = media.filter((item) => {
    const placement = placementByValue.get(item.category);
    return !placement || (placement.photoOnly && getMediaKind(item.url) !== "image");
  });
  const libraryItems = libraryView === "all" ? media : libraryView === "attention" ? attention : media.filter((item) => item.category === category);
  const working = queue.filter((item) => item.status === "working" || item.status === "waiting").length;
  const finished = queue.filter((item) => item.status === "done").length;
  const selectedPath = getMediaPlacementPath(category);
  const groupLabel = selected ? GROUP_NAMES[selected.group] || selected.group : "";

  return (
    <div className="cd-media min-h-screen bg-[#121211] text-[#f4efe5]">
      <header className="border-b border-white/10 bg-[#191918]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-4 px-4 py-6 sm:px-7">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Photos & media</h1>
            <p className="mt-1.5 text-sm text-[#b5aea3]">Pick where it goes on the website, then add your photos.</p>
          </div>
          <a href="/gallery" target="_blank" rel="noreferrer" className="rounded-xl border border-white/20 px-4 py-2.5 text-xs font-semibold hover:border-[#d6b779]/60">View Our Work page</a>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-7 sm:py-7">
        {loadError && <div role="alert" className="mb-5 rounded-xl border border-red-400/30 bg-red-900/20 p-4 text-sm text-red-100">Your uploads couldn’t be loaded. Refresh to try again. You can still add new photos.</div>}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
          {/* STEP 1: WHERE */}
          <section className="min-w-0 rounded-2xl border border-white/12 bg-[#1b1b1a] p-4 sm:p-5" aria-labelledby="media-where">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="media-where" className="flex items-center gap-2.5 text-lg font-semibold"><span className="cd-step">1</span>Where should it go?</h2>
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search spots…"
                aria-label="Search all photo spots" className="w-full rounded-xl border border-white/15 bg-[#262523] px-3.5 py-2.5 text-sm outline-none placeholder:text-[#8f887d] focus:border-[#d6b779] sm:w-56" />
            </div>

            {!query && (
              <div className="cd-chips mt-4" role="tablist" aria-label="Website pages">
                {groups.map((value) => (
                  <button key={value} type="button" role="tab" aria-selected={group === value} onClick={() => setGroup(value)} className="cd-chip">
                    {GROUP_NAMES[value] || value}
                  </button>
                ))}
              </div>
            )}

            <ul className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Photo spots">
              {spots.map((placement) => {
                const entry = counts.get(placement.value);
                const photos = entry?.photos.length || 0;
                const total = photos + (entry?.videos || 0);
                const isOn = placement.value === category;
                return (
                  <li key={placement.value}>
                    <button type="button" onClick={() => pick(placement.value)} aria-pressed={isOn} className="cd-spot">
                      <span className="cd-spot-thumb">
                        {entry?.photos[0] ? <img src={entry.photos[0].url} alt="" loading="lazy" decoding="async" /> : (
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="m4 16 4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01"/></svg>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        {query && <span className="block text-[10px] font-semibold uppercase tracking-[.14em] text-[#d6b779]">{GROUP_NAMES[placement.group] || placement.group}</span>}
                        <span className="block truncate text-sm font-semibold">{spotName(placement)}</span>
                        <span className="mt-0.5 block text-xs leading-5 text-[#a9a196]">{spotHint(placement.value) || (placement.photoOnly ? "Photos only." : "Photos or video.")}</span>
                      </span>
                      <span className={`cd-count ${loading ? "" : total ? "is-full" : "is-empty"}`}>{loading ? "…" : total ? total : "Empty"}</span>
                    </button>
                  </li>
                );
              })}
              {!spots.length && <li className="rounded-xl border border-white/10 p-5 text-sm text-[#a9a196] sm:col-span-2">No spots match “{search}”.</li>}
            </ul>
          </section>

          {/* STEP 2: ADD */}
          <section id="media-add" className="min-w-0 scroll-mt-24 rounded-2xl border border-[#d6b779]/35 bg-[#201e1a] p-4 sm:p-5 lg:sticky lg:top-5" aria-labelledby="media-add-title">
            <h2 id="media-add-title" className="flex items-center gap-2.5 text-lg font-semibold"><span className="cd-step">2</span>Add photos or video</h2>

            <div className="mt-4 rounded-xl border border-white/12 bg-[#151413] px-4 py-3" aria-live="polite">
              <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#a9a196]">Going to</p>
              <p className="mt-1 text-[15px] font-semibold leading-6">
                <span className="text-[#d6b779]">{groupLabel}</span>{selected ? <> → {spotName(selected)}</> : null}
              </p>
              {selectedPath && <a href={selectedPath} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-[#d6b779] underline underline-offset-2">See it on the website</a>}
            </div>

            {!photoOnly && (
              <div className="cd-seg mt-4" role="tablist" aria-label="What are you adding?">
                {([["photo", "Photos"], ["video-file", "Video"], ["video-url", "Video link"]] as const).map(([value, label]) => (
                  <button key={value} type="button" role="tab" aria-selected={mode === value} onClick={() => { setMode(value); setMessage(""); }}>{label}</button>
                ))}
              </div>
            )}

            {mode === "photo" && (
              <>
                <button type="button" onClick={() => photoInput.current?.click()} disabled={!selected}
                  onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                  onDrop={(event) => { event.preventDefault(); setDragging(false); addPhotos(event.dataTransfer.files); }}
                  className={`cd-drop mt-4 ${dragging ? "is-drag" : ""}`}>
                  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19h14"/></svg>
                  <span className="text-[15px] font-semibold">Choose photos</span>
                  <span className="text-xs text-[#a9a196]">Pick as many as you like. They upload right away.</span>
                </button>
                <input ref={photoInput} type="file" accept="image/*" multiple hidden onChange={(event) => addPhotos(event.target.files)} />
              </>
            )}

            {mode === "video-file" && (
              <>
                <button type="button" onClick={() => videoInput.current?.click()} disabled={busy} className="cd-drop mt-4">
                  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="6" width="12" height="12" rx="2.5"/><path d="m15.5 10.5 5-3v9l-5-3"/></svg>
                  <span className="text-[15px] font-semibold">{busy ? `Uploading ${videoProgress}%` : "Choose a video"}</span>
                  <span className="text-xs text-[#a9a196]">Up to 500 MB.</span>
                  {busy && <span className="cd-bar mt-2 w-full"><span style={{ width: `${videoProgress}%` }} /></span>}
                </button>
                <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime,video/*" hidden onChange={(event) => void addVideoFile(event.target.files?.[0])} />
              </>
            )}

            {mode === "video-url" && (
              <form onSubmit={addVideoLink} className="mt-4 flex gap-2">
                <input value={videoUrl} onChange={(event) => setVideoUrl(event.target.value)} placeholder="YouTube, Instagram or Vimeo link" aria-label="Video link"
                  className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#262523] px-3.5 py-3 text-sm outline-none placeholder:text-[#8f887d] focus:border-[#d6b779]" />
                <button type="submit" disabled={busy || !videoUrl.trim()} className="rounded-xl bg-[#d6b779] px-4 text-sm font-bold text-[#171717] disabled:opacity-40">Add</button>
              </form>
            )}

            {queue.length > 0 && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-[#b9b1a5]">
                  <span aria-live="polite">{working ? `Uploading ${working} photo${working === 1 ? "" : "s"}…` : `${finished} photo${finished === 1 ? "" : "s"} added`}</span>
                  {!working && finished > 0 && <button type="button" onClick={clearDone} className="font-semibold text-[#d6b779]">Clear</button>}
                </div>
                <ul className="cd-queue mt-2">
                  {queue.map((item) => (
                    <li key={item.key} data-status={item.status}>
                      <img src={item.preview} alt="" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">{item.name}</span>
                        {item.status === "error" ? (
                          <span className="block text-[11px] text-red-300">{item.error} · <button type="button" onClick={() => retry(item.key)} className="font-semibold underline">Retry</button></span>
                        ) : (
                          <span className="cd-bar mt-1.5"><span style={{ width: `${item.progress}%` }} /></span>
                        )}
                      </span>
                      <span className="cd-q-state" aria-label={item.status}>
                        {item.status === "done" ? "✓" : item.status === "error" ? "!" : `${item.progress}%`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {message && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-[#292824] p-3 text-xs leading-5 text-[#e2d5bd]">{message}</p>}
          </section>
        </div>

        {/* STEP 3: WHAT'S THERE */}
        <section className="mt-5 rounded-2xl border border-white/12 bg-[#1b1b1a] p-4 sm:p-5" aria-labelledby="media-library">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="media-library" className="flex items-center gap-2.5 text-lg font-semibold"><span className="cd-step">3</span>
              {libraryView === "spot" && selected ? <>Already in {spotName(selected)}</> : libraryView === "attention" ? "Needs a new spot" : "Everything you’ve uploaded"}
            </h2>
            <div className="cd-seg cd-seg-sm" role="tablist" aria-label="Library view">
              <button type="button" role="tab" aria-selected={libraryView === "spot"} onClick={() => setLibraryView("spot")}>This spot</button>
              <button type="button" role="tab" aria-selected={libraryView === "all"} onClick={() => setLibraryView("all")}>All ({media.length})</button>
              {attention.length > 0 && <button type="button" role="tab" aria-selected={libraryView === "attention"} onClick={() => setLibraryView("attention")}>Fix ({attention.length})</button>}
            </div>
          </div>
          {loading ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-hidden="true">
              {Array.from({ length: 4 }, (_, index) => <div key={index} className="cd-skel aspect-[16/10] rounded-2xl" />)}
            </div>
          ) : !libraryItems.length ? (
            <p className="mt-4 rounded-xl border border-dashed border-white/12 px-5 py-10 text-center text-sm text-[#a9a196]">
              {libraryView === "spot" ? "Nothing here yet. Add photos in step 2." : "No uploads yet."}
            </p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {libraryItems.map((item) => (
                <GalleryMediaCard key={item.id} item={item} placements={placements}
                  onUpdate={async (original, nextCategory, nextTitle) => {
                    try { await updateMedia(original, nextCategory, nextTitle); }
                    catch (error) { setMessage(error instanceof Error ? error.message : "Couldn’t update."); }
                  }}
                  onDelete={deleteMedia} />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
