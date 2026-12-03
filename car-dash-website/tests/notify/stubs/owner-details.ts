export function bookingServiceAddress(notes: string | null) { const m = /Service address:\s*(.*)/.exec(notes || ""); return m ? m[1] : ""; }
