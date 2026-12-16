import type { InvoiceData } from "@/lib/inventory/invoices";

export async function openInvoicePrint(data: InvoiceData, format: "modern" | "thermal", width: number) {
  const preview = window.open("about:blank", "_blank");
  if (!preview) throw new Error("Allow a new tab or use Download print PDF.");
  preview.opener = null;
  try {
    const { buildInvoicePdf } = await import("./invoice-pdf");
    const pdf = await buildInvoicePdf(data, format, width, true);
    pdf.autoPrint();
    const url = URL.createObjectURL(pdf.output("blob"));
    preview.location.replace(url);
    window.setTimeout(() => URL.revokeObjectURL(url), 300000);
  } catch {
    preview.close();
    throw new Error("Could not prepare the print PDF.");
  }
}
