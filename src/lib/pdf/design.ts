import type { jsPDF } from "jspdf";

export function pdfPalette(monochrome = false) {
  return monochrome
    ? { ink: "#000000", dark: "#000000", muted: "#000000", rule: "#000000", pale: "#ffffff", lime: "#ffffff", white: "#ffffff" }
    : { ink: "#142d25", dark: "#10392e", muted: "#49625a", rule: "#d8e3dd", pale: "#f2f7f3", lime: "#daf784", white: "#ffffff" };
}

export function pdfText(doc: jsPDF, size: number, color: string, bold = false) {
  doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(color);
}

export function wrapPdfText(doc: jsPDF, value: string, width: number): string[] {
  return value.replaceAll("\u00a0", " ").split("\n").flatMap(part =>
    part ? doc.splitTextToSize(part, width) as string[] : [""]);
}
