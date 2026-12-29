"use client";

let active = false;

// A real in-page modal, rather than a browser pop-up that can be suppressed.
export function confirmCustomerKeys(detail: string): Promise<boolean> {
  if (active || typeof document === "undefined") return Promise.resolve(false);
  active = true;
  return new Promise(resolve => {
    const previous = document.activeElement;
    const modal = document.createElement("dialog");
    modal.setAttribute("aria-labelledby", "key-return-title");
    modal.setAttribute("aria-describedby", "key-return-description");
    modal.className = "backdrop:bg-black/75";
    Object.assign(modal.style, { position: "fixed", inset: "0", margin: "auto", width: "min(440px, calc(100% - 32px))", maxHeight: "90dvh", overflow: "auto", background: "#201f1d", color: "#f8f3e9", border: "1px solid #d6b779", borderRadius: "20px", padding: "24px", boxShadow: "0 20px 80px #000b", fontFamily: "system-ui, sans-serif" });
    const title = document.createElement("h2");
    title.id = "key-return-title";
    title.textContent = "Return the customer's keys";
    Object.assign(title.style, { fontSize: "24px", lineHeight: "1.2", fontWeight: "700", color: "#e8cd97", margin: "0 0 14px" });
    const body = document.createElement("p");
    body.id = "key-return-description";
    body.textContent = "Check your pockets and equipment. Confirm only if the keys have been returned to the customer or agreed location, or if you never received any keys.";
    Object.assign(body.style, { fontSize: "16px", lineHeight: "1.5", margin: "0 0 16px" });
    const note = document.createElement("p");
    note.textContent = detail;
    Object.assign(note.style, { fontSize: "14px", color: "#c7c0b3", lineHeight: "1.5", margin: "0 0 22px" });
    const actions = document.createElement("div");
    Object.assign(actions.style, { display: "flex", flexDirection: "column", gap: "10px" });
    const button = (label: string, primary: boolean) => {
      const el = document.createElement("button");
      el.type = "button"; el.textContent = label;
      Object.assign(el.style, { minHeight: "48px", borderRadius: "12px", padding: "12px", fontSize: "15px", fontWeight: "700", cursor: "pointer", background: primary ? "#d6b779" : "#302e2a", color: primary ? "#171410" : "#fff", border: "1px solid #827358" });
      return el;
    };
    const cancel = button("Cancel — I still have the keys", false);
    const confirm = button("Keys returned / no keys received", true);
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true; active = false;
      if (modal.open) modal.close();
      modal.remove();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      resolve(value);
    };
    cancel.addEventListener("click", () => finish(false));
    confirm.addEventListener("click", () => finish(true));
    modal.addEventListener("cancel", event => { event.preventDefault(); finish(false); });
    modal.addEventListener("close", () => finish(false));
    actions.append(cancel, confirm);
    modal.append(title, body, note, actions);
    document.body.append(modal);
    try { modal.showModal(); cancel.focus(); } catch { finish(false); }
  });
}
