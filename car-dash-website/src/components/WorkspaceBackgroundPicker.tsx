"use client";

import { useRef, useState } from "react";
import { backgroundCss, backgroundPresets, saveBackground, shrinkImage, type BackgroundChoice } from "@/lib/workspace-preferences";

export default function WorkspaceBackgroundPicker({ userId, value }: { userId: string; value: BackgroundChoice }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function save(change: Parameters<typeof saveBackground>[1]) {
    try { saveBackground(userId, change); setError(""); }
    catch { setError("That photo is too large to save in this browser. Try a smaller one."); }
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try { save({ image: await shrinkImage(file) }); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "That photo couldn't be used."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  const tiles = [
    ...backgroundPresets.map(preset => ({ id: preset.id, label: preset.label, css: preset.css })),
    ...(value.custom ? [{ id: "custom", label: "Your photo", css: backgroundCss({ ...value, id: "custom" }) }] : []),
  ];

  return (
    <fieldset className="cd-bg-picker">
      <legend className="mb-1 font-semibold">Background</legend>
      <p className="mb-3 text-sm opacity-70">Saved on this device for your account.</p>
      <div className="cd-bg-grid" role="radiogroup" aria-label="Dashboard background">
        {tiles.map(tile => (
          <button key={tile.id} type="button" role="radio" aria-checked={value.id === tile.id} onClick={() => save({ preset: tile.id })} className="cd-bg-tile">
            <span className="cd-bg-thumb" style={{ backgroundImage: tile.css }} />
            <span className="cd-bg-name">{tile.label}</span>
          </button>
        ))}
        <button type="button" onClick={() => input.current?.click()} className="cd-bg-tile cd-bg-upload" disabled={busy}>
          <span className="cd-bg-thumb"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19h14"/></svg></span>
          <span className="cd-bg-name">{busy ? "Adding…" : value.custom ? "Replace photo" : "Upload photo"}</span>
        </button>
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={event => upload(event.target.files?.[0])} />
      <label className="cd-bg-dim">
        <span>Darken <output>{value.dim}%</output></span>
        <input type="range" min={0} max={85} step={5} value={value.dim} onChange={event => save({ dim: Number(event.target.value) })} />
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </fieldset>
  );
}
