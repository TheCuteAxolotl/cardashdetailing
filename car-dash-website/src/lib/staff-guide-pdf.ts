import type { StaffGuideDocument } from "./staff-guide-content";

// A dependency-free, paginated PDF using standard PDF Type 1 fonts.
// All strings are converted to printable ASCII before byte offsets are calculated.
function ascii(value: string) {
  return value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-").replace(/·/g, "|").replace(/°/g, " deg ")
    .replace(/…/g, "...").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, " ");
}
function literal(value: string) {
  return "(" + ascii(value).replace(/([\\()])/g, "\\$1") + ")";
}
function width(value: string, size: number, bold = false) {
  // Conservative widths, including wider letters, keep every line inside margins.
  return [...ascii(value)].reduce((sum, ch) => sum + (
    "ilI.,:;!'|".includes(ch) ? 0.29 : "mwMW@%&".includes(ch) ? 0.95 :
    "ABCDEFGHKNOPQRSTUVXYZ".includes(ch) ? 0.75 : ch === " " ? 0.32 : 0.61
  ), 0) * size * (bold ? 1.08 : 1);
}
function wrap(value: string, size: number, max: number, bold = false) {
  const lines: string[] = [];
  let line = "";
  for (const word of ascii(value).split(/\s+/).filter(Boolean)) {
    // Long individual tokens (e.g. URLs) must also fit.
    let rest = word;
    while (width(rest, size, bold) > max) {
      let n = 1;
      while (n < rest.length && width(rest.slice(0, n + 1), size, bold) <= max) n++;
      if (line) { lines.push(line); line = ""; }
      lines.push(rest.slice(0, n)); rest = rest.slice(n);
    }
    if (!rest) continue;
    const next = line ? line + " " + rest : rest;
    if (line && width(next, size, bold) > max) { lines.push(line); line = rest; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
export function renderStaffGuidePdf(doc: StaffGuideDocument): Uint8Array {
  const pages: string[][] = [];
  const gold = "0.61 0.43 0.15";
  const dark = "0.12 0.12 0.12";
  const muted = "0.34 0.34 0.34";
  let commands: string[] = [];
  let y = 0;
  function text(value: string, x: number, at: number, size: number, bold = false, color = dark) {
    commands.push("BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " + color +
      " rg 1 0 0 1 " + x + " " + at + " Tm " + literal(value) + " Tj ET");
  }
  function newPage() {
    commands = [];
    pages.push(commands);
    commands.push("0.10 0.10 0.10 rg 0 736 612 56 re f", gold + " rg 0 733 612 3 re f");
    text("CAR DASH DETAILING", 48, 761, 15, true, "1 1 1");
    text("INTERNAL TRAINING LIBRARY", 48, 744, 9, false, "0.90 0.80 0.63");
    y = 701;
  }
  function paragraph(value: string, opts: { size?: number; bold?: boolean; color?: string; indent?: number; gap?: number } = {}) {
    const size = opts.size || 11;
    const indent = opts.indent || 0;
    const lead = size * 1.45;
    const lines = wrap(value, size, 516 - indent, !!opts.bold);
    for (const line of lines) {
      if (y < 65) newPage();
      text(line, 48 + indent, Math.round(y * 10) / 10, size, !!opts.bold, opts.color || dark);
      y -= lead;
    }
    y -= opts.gap ?? 8;
  }
  newPage();
  paragraph(doc.category.toUpperCase(), {size: 10, bold: true, color: gold, gap: 8});
  paragraph(doc.title, {size: 24, bold: true, gap: 12});
  paragraph(doc.summary, {color: muted, gap: 18});
  doc.sections.forEach((section, index) => {
    if (index > 0) newPage();
    if (doc.sections.length > 1) {
      paragraph(section.eyebrow, {size: 10, bold: true, color: gold});
      paragraph(section.title, {size: 17, bold: true, gap: 8});
      paragraph(section.summary, {color: muted, gap: 13});
    }
    section.points.forEach((point, i) => {
      if (y < 100) newPage();
      paragraph(String(i + 1).padStart(2, "0") + ". " + point, {gap: 10});
    });
    if (section.scripts?.length) {
      if (y < 120) newPage();
      paragraph("Suggested language", {size: 14, bold: true, color: gold});
      section.scripts.forEach(script => {
        if (y < 110) newPage();
        paragraph(script.label, {bold: true, gap: 3});
        paragraph(script.text, {indent: 12, gap: 13});
      });
    }
  });
  if (doc.id === "microfiber-handbook") {
    if (y < 150) newPage();
    paragraph("Employee acknowledgment", {size: 14, bold: true, color: gold});
    paragraph("Employee: _________________________    Date: __________________");
    paragraph("Trainer / supervisor: __________________________________________");
  }
  pages.forEach((page, i) => {
    page.push(gold + " RG 0.7 w 48 44 m 564 44 l S");
    page.push("BT /F1 9 Tf " + muted + " rg 1 0 0 1 48 28 Tm " + literal("Car Dash | Internal staff reference" + (doc.id === "microfiber-handbook" ? " | CDD-SOP-01 Rev. 1.1" : "")) + " Tj ET");
    page.push("BT /F1 9 Tf " + muted + " rg 1 0 0 1 524 28 Tm " + literal((i+1) + " / " + pages.length) + " Tj ET");
  });
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count " + pages.length + " /Kids [" + pages.map((_,i) => (5+i*2)+" 0 R").join(" ") + "] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  pages.forEach((page,i) => {
    const stream = page.join("\n") + "\n";
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (6+i*2) + " 0 R >>");
    objects.push("<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream");
  });
  let output = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object,i) => { offsets.push(output.length); output += (i+1) + " 0 obj\n" + object + "\nendobj\n"; });
  const xref = output.length;
  output += "xref\n0 " + (objects.length+1) + "\n0000000000 65535 f \n";
  offsets.forEach(offset => { output += String(offset).padStart(10,"0") + " 00000 n \n"; });
  output += "trailer\n<< /Size " + (objects.length+1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new TextEncoder().encode(output);
}
