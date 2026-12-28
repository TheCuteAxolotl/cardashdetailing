import { ADMIN_DEFAULT_PERMISSIONS } from "./access-control";

export const appearances = [
  { id: "studio", label: "Studio (default)", colors: ["#0b0c0e", "#1a1c20", "#8aa8ff"] },
  { id: "light", label: "Light", colors: ["#f7f6f2", "#ffffff", "#875f13"] },
  { id: "dark", label: "Car Dash Gold", colors: ["#131312", "#282723", "#d6b779"] },
  { id: "midnight", label: "Midnight Blue", colors: ["#080d1b", "#101f38", "#82ceff"] },
  { id: "evergreen", label: "Evergreen", colors: ["#0b1714", "#152b24", "#83ddba"] },
  { id: "amethyst", label: "Amethyst", colors: ["#151020", "#282035", "#cfafff"] },
  { id: "rose", label: "Dusty Rose", colors: ["#20131b", "#35222e", "#f5afca"] },
  { id: "graphite", label: "Graphite", colors: ["#141414", "#2a2a2a", "#f4f4f4"] },
  { id: "glass", label: "Frosted glass", colors: ["#1b2230", "#3a4658", "#a9cfff"] },
] as const;
export type Appearance = typeof appearances[number]["id"];
export type WorkspaceAccount = { id: string; role?: string | null };

function read(id: string, setting: string) {
  try { return localStorage.getItem(`car-dash:${id}:${setting}`); }
  catch { return null; }
}

// Theme choices are stored under a new key so every workspace starts on the
// Studio look once; picking another theme in Settings still sticks.
const storageSetting = (setting: string) => setting === "appearance" ? "theme-studio" : setting;

export function savePreference(id: string, setting: "appearance" | "view", value: string) {
  localStorage.setItem(`car-dash:${id}:${storageSetting(setting)}`, value);
}

export function appearanceFor(id: string): Appearance {
  const saved = read(id, storageSetting("appearance"));
  return appearances.find(theme => theme.id === saved)?.id ?? "studio";
}

export function employeePreview(user: WorkspaceAccount) {
  return user.role === "owner" && read(user.id, "view") === "employee";
}

export function displayPermissions(user: WorkspaceAccount, permissions: string[]) {
  return employeePreview(user) ? ADMIN_DEFAULT_PERMISSIONS : permissions;
}

/* ---- Changeable dashboard background (Frosted glass theme) ---- */
export const backgroundPresets = [
  { id: "hero", label: "Hero photo", css: "url('/api/site-photo?category=hero&fallback=home-showcase-primary')" },
  { id: "showcase", label: "Detail showcase", css: "url('/api/site-photo?category=home-showcase-primary&fallback=hero')" },
  { id: "interior", label: "Interior", css: "url('/api/site-photo?category=pricing-interior-hero&fallback=home-showcase-secondary')" },
  { id: "frost", label: "Night frost", css: "radial-gradient(90% 70% at 70% 10%, #6f86a6 0%, #34435a 38%, #161c27 75%, #0c1016 100%)" },
  { id: "dusk", label: "Gold dusk", css: "radial-gradient(90% 70% at 30% 0%, #8a744a 0%, #3f3424 40%, #17140f 78%, #0d0b09 100%)" },
  { id: "slate", label: "Slate", css: "radial-gradient(100% 80% at 50% 0%, #7b7f86 0%, #3d4047 40%, #1b1c1f 78%, #111214 100%)" },
] as const;
export type BackgroundChoice = { id: string; dim: number; custom: string | null };
export const BACKGROUND_EVENT = "car-dash-background-changed";

export function backgroundFor(id: string): BackgroundChoice {
  const saved = read(id, "background") || "hero";
  const dimRaw = Number(read(id, "background-dim"));
  const dim = Number.isFinite(dimRaw) && read(id, "background-dim") !== null ? Math.min(85, Math.max(0, dimRaw)) : 45;
  const custom = saved === "custom" ? read(id, "background-image") : null;
  return { id: saved === "custom" && !custom ? "hero" : saved, dim, custom };
}

export function backgroundCss(choice: BackgroundChoice) {
  if (choice.id === "custom" && choice.custom) return `url("${choice.custom}")`;
  return (backgroundPresets.find(preset => preset.id === choice.id) ?? backgroundPresets[0]).css;
}

export function saveBackground(id: string, change: Partial<{ preset: string; dim: number; image: string }>) {
  if (change.image !== undefined) {
    localStorage.setItem(`car-dash:${id}:background-image`, change.image);
    localStorage.setItem(`car-dash:${id}:background`, "custom");
  }
  if (change.preset !== undefined) localStorage.setItem(`car-dash:${id}:background`, change.preset);
  if (change.dim !== undefined) localStorage.setItem(`car-dash:${id}:background-dim`, String(Math.round(change.dim)));
  window.dispatchEvent(new Event(BACKGROUND_EVENT));
}

/** Shrinks a chosen photo so it fits in browser storage (about 1600px wide, JPEG). */
export function shrinkImage(file: File, maxSide = 1800): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) { reject(new Error("Choose a photo file.")); return; }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const context = canvas.getContext("2d");
      if (!context) { URL.revokeObjectURL(url); reject(new Error("This browser can't resize photos.")); return; }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That photo couldn't be opened.")); };
    image.src = url;
  });
}
