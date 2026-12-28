"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { appearances, appearanceFor, employeePreview, savePreference, type Appearance } from "@/lib/workspace-preferences";
import { BACKGROUND_EVENT, backgroundCss, backgroundFor, type BackgroundChoice } from "@/lib/workspace-preferences";
import WorkspaceBackgroundPicker from "@/components/WorkspaceBackgroundPicker";
import OwnerActivityBell from "@/components/OwnerActivityBell";
import { useOwnerScreenPrivacy } from "@/lib/owner-screen-privacy";
import { StudioIcon, type StudioIconName } from "@/components/studio/icons";
import { isActive, navHref, visibleNav } from "@/components/studio/nav";
import OwnerToday from "@/components/studio/OwnerToday";

type OwnerUser = { id: string; name?: string | null; email?: string | null; role?: string | null };

const INBOX_HREFS = ["/owner/messages", "/owner/quotes", "/owner/support", "/owner/calls", "/owner/email"];

function Badge({ count = 0, dot = false }: { count?: number; dot?: boolean }) {
  if (count < 1) return null;
  if (dot) return <span className="sd-dot" aria-label={`${count} new`} />;
  return <span className="sd-badge" aria-label={`${count} new`}>{count > 99 ? "99+" : count}</span>;
}

export default function OwnerShell({ children, user, permissions = [] }: { children: ReactNode; user: OwnerUser; permissions?: string[] }) {
  const pathname = usePathname();
  const preview = employeePreview(user);
  const owner = user.role === "owner" && !preview;

  /* ---------- profile ---------- */
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [profileName, setProfileName] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch("/api/account-profile", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (active) {
          setProfilePhoto(typeof data.profile?.avatar === "string" ? data.profile.avatar : null);
          setProfileName(typeof data.user?.name === "string" ? data.user.name : null);
        }
      } catch {}
    };
    void load();
    window.addEventListener("car-dash-profile-updated", load);
    return () => { active = false; window.removeEventListener("car-dash-profile-updated", load); };
  }, []);
  const displayName = profileName || user.name || (owner ? "Owner" : "Staff");
  const initial = (displayName || user.email || "C").slice(0, 1).toUpperCase();

  /* ---------- appearance ---------- */
  const [appearance, setAppearance] = useState<Appearance>(() => appearanceFor(user.id));
  const [preferenceError, setPreferenceError] = useState("");
  const [background, setBackground] = useState<BackgroundChoice>(() => backgroundFor(user.id));
  useEffect(() => {
    const sync = () => setBackground(backgroundFor(user.id));
    sync();
    window.addEventListener(BACKGROUND_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(BACKGROUND_EVENT, sync); window.removeEventListener("storage", sync); };
  }, [user.id]);
  function choose(setting: "appearance" | "view", value: string) {
    try {
      savePreference(user.id, setting, value);
      setPreferenceError("");
      if (setting === "appearance") setAppearance(appearanceFor(user.id));
      else window.location.assign(value === "employee" ? "/admin/dashboard" : "/owner/dashboard");
    } catch {
      setPreferenceError("Allow browser storage to save your workspace preference.");
    }
  }

  /* ---------- privacy + notifications ---------- */
  const { recording, changeRecording } = useOwnerScreenPrivacy(owner ? "owner" : "staff");
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let disposed = false;
    let loading = false;
    const refresh = async () => {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const response = await fetch("/api/owner/notifications", { cache: "no-store" });
        if (response.ok) { const data = await response.json(); if (!disposed) setCounts(current => ({ ...current, ...data.counts })); }
      } catch {} finally { loading = false; }
    };
    const section = pathname.endsWith("/messages") ? "sms" : pathname.endsWith("/quotes") ? "quotes" : pathname.endsWith("/support") ? "support" : pathname.endsWith("/calls") ? "calls" : null;
    void (async () => {
      if (section) await fetch("/api/owner/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section }) }).catch(() => undefined);
      if (!disposed) await refresh();
    })();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("car-dash-notifications-refresh", refresh);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("car-dash-notifications-refresh", refresh); };
  }, [pathname]);

  /* ---------- navigation ---------- */
  const groups = useMemo(() => visibleNav(owner, permissions), [owner, permissions]);
  const allItems = useMemo(() => groups.flatMap(group => group.items.map(item => ({ ...item, group: group.label || "Daily", to: navHref(item, owner) }))), [groups, owner]);
  const current = allItems.find(item => isActive(pathname, item.to));
  const activeGroupId = groups.find(group => group.items.some(item => isActive(pathname, navHref(item, owner))))?.id || "today";
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const groupOpen = (id: string) => id === "today" || (openGroups[id] ?? (id === activeGroupId || id === "inbox"));
  const countFor = (href: string) => counts[href] || 0;
  const inboxCount = INBOX_HREFS.filter(href => allItems.some(item => item.href === href)).reduce((sum, href) => sum + countFor(href), 0);
  const homeHref = owner ? "/owner/dashboard" : "/admin/dashboard";
  const profileHref = owner ? "/owner/profile" : "/admin/profile";
  const inboxItem = allItems.find(item => item.group === "Inbox");

  /* ---------- overlays ---------- */
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const anyOverlay = drawerOpen || createOpen || searchOpen;
  useEffect(() => {
    if (!anyOverlay) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setDrawerOpen(false); setCreateOpen(false); setSearchOpen(false); } };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener("keydown", onKey); };
  }, [anyOverlay]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setQuery(""); setSearchOpen(true); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allItems;
    return allItems.filter(item => `${item.label} ${item.group} ${item.keywords || ""}`.toLowerCase().includes(needle));
  }, [allItems, query]);

  const canBook = owner || permissions.includes("bookings");
  const createActions: Array<{ href: string; label: string; sub: string; icon: StudioIconName }> = [
    ...(owner ? [{ href: "/owner/bookings?create=1", label: "New booking", sub: "Add an appointment to the schedule", icon: "calendar" as StudioIconName }] : []),
    ...(owner || permissions.includes("estimateTools") ? [{ href: "/owner/detail-builder", label: "New estimate", sub: "Price a detail and check profit", icon: "calc" as StudioIconName }] : []),
    ...(owner || permissions.includes("invoices") ? [{ href: "/owner/invoices", label: "New invoice", sub: "Bill a customer", icon: "receipt" as StudioIconName }] : []),
    ...(owner ? [{ href: "/owner/schedule", label: "Add a task", sub: "Plan a follow-up or errand", icon: "check" as StudioIconName }] : []),
    ...(owner || permissions.includes("loyalty") ? [{ href: "/owner/loyalty", label: "Record a loyalty visit", sub: "Stamp a customer's card", icon: "heart" as StudioIconName }] : []),
  ];

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/");
  };

  /* ---------- page states ---------- */
  const isHome = pathname === homeHref;
  const showToday = isHome && (owner || permissions.includes("bookings"));
  const isSettings = pathname === "/owner/settings" || pathname === "/admin/settings";
  const title = isHome ? "Today" : current?.label || "Workspace";
  const crumb = isHome ? "" : current?.group && current.group !== "Daily" ? current.group : "";

  /* Mobile tab bar: four fixed spots plus Create in the middle. */
  type Tab = { href?: string; label: string; icon: StudioIconName; count?: number; action?: () => void; active: boolean };
  const staffTabs: Tab[] = [];
  const tabs: Tab[] = owner ? [
    { href: "/owner/dashboard", label: "Today", icon: "today", active: isHome && !anyOverlay },
    { href: "/owner/schedule", label: "Schedule", icon: "calendar", active: !anyOverlay && ["/owner/schedule", "/owner/bookings", "/owner/jobs", "/owner/inspection"].some(path => isActive(pathname, path)) },
    { label: "Create", icon: "plus", action: () => setCreateOpen(true), active: createOpen },
    { href: "/owner/messages", label: "Inbox", icon: "inbox", count: inboxCount, active: !anyOverlay && INBOX_HREFS.some(path => isActive(pathname, path)) },
    { label: "Menu", icon: "menu", action: () => setDrawerOpen(true), active: drawerOpen },
  ] : staffTabs;
  if (!owner) {
    staffTabs.push({ href: homeHref, label: "Today", icon: "today", active: isHome && !anyOverlay });
    if (permissions.includes("bookings")) staffTabs.push({ href: "/admin/bookings", label: "Bookings", icon: "list", active: !anyOverlay && isActive(pathname, "/admin/bookings") });
    if (permissions.includes("assignedJobs")) staffTabs.push({ href: "/owner/jobs", label: "Jobs", icon: "wrench", active: !anyOverlay && isActive(pathname, "/owner/jobs") });
    if (inboxItem) staffTabs.push({ href: inboxItem.to, label: "Inbox", icon: "inbox", count: inboxCount, active: !anyOverlay && allItems.some(item => item.group === "Inbox" && isActive(pathname, item.to)) });
    staffTabs.splice(4);
    staffTabs.push({ label: "Menu", icon: "menu", action: () => setDrawerOpen(true), active: drawerOpen });
  }

  const navList = (onPick?: () => void) => (
    <div className="sd-nav">
      {groups.map(group => {
        const open = groupOpen(group.id);
        const groupCount = group.items.reduce((sum, item) => sum + countFor(item.href), 0);
        return (
          <div key={group.id} className="sd-nav-group" data-open={open || undefined}>
            {group.label && (
              <button type="button" className="sd-nav-heading" aria-expanded={open} onClick={() => setOpenGroups(state => ({ ...state, [group.id]: !open }))}>
                <span>{group.label}</span>
                {!open && <Badge count={groupCount} dot />}
                <StudioIcon name="chevron" size={14} className="sd-nav-caret" />
              </button>
            )}
            {open && group.items.map(item => {
              const to = navHref(item, owner);
              const active = isActive(pathname, to);
              return (
                <a key={to} href={to} onClick={onPick} aria-current={active ? "page" : undefined} className="sd-nav-link">
                  <StudioIcon name={item.icon} size={18} />
                  <span className="sd-nav-label">{item.label}</span>
                  <Badge count={countFor(item.href)} />
                </a>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  const avatar = (size: "sm" | "md" = "md") => (
    <span className={`sd-avatar sd-avatar-${size}`}>{profilePhoto ? <img src={profilePhoto} alt="" /> : initial}</span>
  );

  return (
    <div data-appearance={appearance} className="sd-shell owner-app" style={{ ["--sd-glass-image" as string]: appearance === "glass" ? backgroundCss(background) : undefined }}>
      {/* ---------- desktop sidebar ---------- */}
      <aside className="sd-side" aria-label={owner ? "Owner navigation" : "Staff navigation"}>
        <a href={homeHref} className="sd-brand">
          <img src="/favicon.png" alt="" />
          <span><strong>Car Dash</strong><small>{owner ? "Owner" : "Staff"} workspace</small></span>
        </a>
        <button type="button" className="sd-search-trigger" onClick={() => { setQuery(""); setSearchOpen(true); }}>
          <StudioIcon name="search" size={16} /><span>Search</span><kbd>⌘K</kbd>
        </button>
        {createActions.length > 0 && (
          <button type="button" className="sd-create-button" onClick={() => setCreateOpen(true)}>
            <StudioIcon name="plus" size={16} /> Create
          </button>
        )}
        <nav className="sd-side-scroll" aria-label="Workspace sections">{navList()}</nav>
        <div className="sd-side-foot">
          <a href="/" target="_blank" rel="noreferrer" className="sd-foot-link"><StudioIcon name="external" size={16} /> Public website</a>
          <div className="sd-me">
            <a href={profileHref} aria-label="My profile">{avatar("sm")}</a>
            <a href={profileHref} className="sd-me-text"><strong>{displayName}</strong><small>{user.email}</small></a>
            <button type="button" onClick={logout} className="sd-icon-button" aria-label="Sign out" title="Sign out"><StudioIcon name="logout" size={17} /></button>
          </div>
        </div>
      </aside>

      <div className="sd-main">
        {/* ---------- top bar ---------- */}
        <header className="sd-top">
          <a href={profileHref} className="sd-top-avatar" aria-label="My profile">{avatar("sm")}</a>
          <div className="sd-top-title">
            {crumb && <small>{crumb}</small>}
            <h1>{title}</h1>
          </div>
          <div className="sd-top-actions">
            <button type="button" className="sd-icon-button sd-hide-desktop" aria-label="Search" onClick={() => { setQuery(""); setSearchOpen(true); }}><StudioIcon name="search" size={19} /></button>
            <button type="button" role="switch" aria-checked={recording} onClick={() => changeRecording(!recording)}
              className="sd-privacy" data-on={recording || undefined} title={recording ? "Customer details are hidden. Tap to show." : "Hide customer details while screen sharing"}>
              <StudioIcon name={recording ? "eye-off" : "eye"} size={17} />
              <span>{recording ? "Details hidden" : "Hide details"}</span>
            </button>
            <div className="sd-bell"><OwnerActivityBell privacyScope={owner ? "owner" : "staff"} /></div>
            <a href="/" target="_blank" rel="noreferrer" className="sd-ghost-button sd-hide-mobile"><StudioIcon name="external" size={15} /> View site</a>
          </div>
        </header>

        {preview && (
          <div className="sd-banner">
            <span>You are previewing the employee view.</span>
            <button type="button" onClick={() => choose("view", "owner")}>Back to owner view</button>
          </div>
        )}
        {preferenceError && <p role="alert" className="sd-banner">{preferenceError}</p>}

        <main className="sd-content owner-shell-content">
          {isSettings && (
            <section aria-label="Workspace preferences" className="sd-prefs">
              <h2>Look &amp; feel</h2>
              <p>Pick how your workspace looks on this device.</p>
              <div className="sd-prefs-grid">
                {appearances.map(({ id, label, colors }) => (
                  <label key={id} data-checked={appearance === id || undefined}>
                    <input type="radio" name="appearance" checked={appearance === id} onChange={() => choose("appearance", id)} />
                    <span className="sd-swatches" aria-hidden="true">{colors.map(color => <i key={color} style={{ backgroundColor: color }} />)}</span>
                    {label}
                  </label>
                ))}
              </div>
              {appearance === "glass" && <WorkspaceBackgroundPicker userId={user.id} value={background} />}
              {user.role === "owner" && (
                <div className="sd-prefs-view">
                  <h3>Workspace view</h3>
                  {(["owner", "employee"] as const).map(view => (
                    <label key={view}>
                      <input type="radio" name="workspace-view" checked={view === (preview ? "employee" : "owner")} onChange={() => choose("view", view)} />
                      {view === "owner" ? "Owner view" : "Preview what employees see"}
                    </label>
                  ))}
                </div>
              )}
            </section>
          )}
          {showToday
            ? <OwnerToday owner={owner} permissions={permissions} recording={recording} name={displayName} counts={counts} onCreate={() => setCreateOpen(true)} onShowDetails={() => changeRecording(false)} />
            : !isHome && recording
              ? <>
                  <div className="sd-privacy-gate">
                    <StudioIcon name="eye-off" size={26} />
                    <h2>Customer details are hidden</h2>
                    <p>Privacy mode is on, so this page stays out of screen recordings and screen shares.</p>
                    <button type="button" className="sd-primary" onClick={() => changeRecording(false)}>Show details</button>
                  </div>
                  <div className="sd-desktop-only">{children}</div>
                </>
              : children}
        </main>
      </div>

      {/* ---------- mobile tab bar ---------- */}
      <nav className="sd-tabbar" aria-label="Quick navigation">
        {tabs.map(tab => {
          const body = <>
            <span className="sd-tab-icon"><StudioIcon name={tab.icon} size={tab.label === "Create" ? 22 : 21} />{tab.count ? <Badge count={tab.count} /> : null}</span>
            <span className="sd-tab-label">{tab.label}</span>
          </>;
          return tab.href
            ? <a key={tab.label} href={tab.href} aria-current={tab.active ? "page" : undefined} className="sd-tab" data-active={tab.active || undefined}>{body}</a>
            : <button key={tab.label} type="button" onClick={tab.action} className={tab.label === "Create" ? "sd-tab sd-tab-create" : "sd-tab"} data-active={tab.active || undefined} aria-haspopup="dialog">{body}</button>;
        })}
      </nav>

      {/* ---------- mobile menu ---------- */}
      {drawerOpen && (
        <div className="sd-overlay" onMouseDown={event => { if (event.currentTarget === event.target) setDrawerOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Menu" className="sd-sheet sd-sheet-tall">
            <div className="sd-sheet-grip" aria-hidden="true" />
            <div className="sd-sheet-head">
              <div className="sd-me">
                {avatar("md")}
                <span className="sd-me-text"><strong>{displayName}</strong><small>{user.email}</small></span>
              </div>
              <button type="button" className="sd-icon-button" aria-label="Close menu" onClick={() => setDrawerOpen(false)}><StudioIcon name="close" size={19} /></button>
            </div>
            <button type="button" className="sd-search-trigger" onClick={() => { setDrawerOpen(false); setQuery(""); setSearchOpen(true); }}>
              <StudioIcon name="search" size={16} /><span>Search everything</span>
            </button>
            <div className="sd-sheet-scroll">{navList(() => setDrawerOpen(false))}</div>
            <div className="sd-sheet-foot">
              <a href="/" className="sd-ghost-button"><StudioIcon name="external" size={15} /> Website</a>
              <button type="button" className="sd-ghost-button" onClick={logout}><StudioIcon name="logout" size={15} /> Sign out</button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- create sheet ---------- */}
      {createOpen && (
        <div className="sd-overlay" onMouseDown={event => { if (event.currentTarget === event.target) setCreateOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Create" className="sd-sheet sd-sheet-create">
            <div className="sd-sheet-grip" aria-hidden="true" />
            <div className="sd-sheet-head">
              <h2>Create</h2>
              <button type="button" className="sd-icon-button" aria-label="Close" onClick={() => setCreateOpen(false)}><StudioIcon name="close" size={19} /></button>
            </div>
            <div className="sd-create-list">
              {createActions.map(action => (
                <a key={action.label} href={action.href} className="sd-create-item">
                  <span className="sd-create-icon"><StudioIcon name={action.icon} size={20} /></span>
                  <span><strong>{action.label}</strong><small>{action.sub}</small></span>
                  <StudioIcon name="chevron" size={16} />
                </a>
              ))}
              {!createActions.length && canBook && <a href="/admin/bookings" className="sd-create-item"><span className="sd-create-icon"><StudioIcon name="list" size={20} /></span><span><strong>Open bookings</strong></span></a>}
            </div>
          </div>
        </div>
      )}

      {/* ---------- search ---------- */}
      {searchOpen && (
        <div className="sd-overlay sd-overlay-top" onMouseDown={event => { if (event.currentTarget === event.target) setSearchOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Search" className="sd-palette">
            <div className="sd-palette-input">
              <StudioIcon name="search" size={18} />
              <input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Jump to a page…" aria-label="Search pages" />
              <button type="button" onClick={() => setSearchOpen(false)}>Esc</button>
            </div>
            <div className="sd-palette-results">
              {results.map(item => (
                <a key={item.to} href={item.to} className="sd-palette-item" onClick={() => setSearchOpen(false)}>
                  <span className="sd-create-icon"><StudioIcon name={item.icon} size={17} /></span>
                  <span><strong>{item.label}</strong><small>{item.group}</small></span>
                  <Badge count={countFor(item.href)} />
                </a>
              ))}
              {!results.length && <p className="sd-empty">Nothing matches “{query}”.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
