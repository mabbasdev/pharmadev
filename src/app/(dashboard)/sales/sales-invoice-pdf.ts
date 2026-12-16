import type { InvoiceData } from "@/lib/inventory/invoices";
import { pharmaDevUrl, salesInvoiceDisplay, salesInvoiceQrOptions, warrantyInvoiceLabel } from "@/lib/inventory/sales-invoice-display";
import { pdfPalette, pdfText, wrapPdfText } from "@/lib/pdf/design";

export async function buildSalesInvoicePdf(data: InvoiceData, monochrome = false) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const view = salesInvoiceDisplay(data);
  const colors = pdfPalette(monochrome);
  const left = 12, right = 198, width = right - left, middle = 105;
  const rowStep = 3.65, pageBottom = 277;
  const warranty = data.salesInvoice && data.pricingTier === "warranty";
  const qr = data.shareUrl ? await (await import("qrcode")).default.toDataURL(data.shareUrl, salesInvoiceQrOptions) : null;
  doc.setProperties({ title: data.reference, author: data.settings.merchant, subject: view.title });

  const font = (size: number, bold = false, fill = colors.ink) => pdfText(doc, size, fill, bold);
  const wrap = (text: string, available: number) => wrapPdfText(doc, text, available);
  const rule = (x: number, y: number, end = right) => doc.setDrawColor(colors.rule).setLineWidth(.22).line(x, y, end, y);
  function panel(x: number, y: number, w: number, h: number, fill: string) {
    doc.setFillColor(fill).setDrawColor(colors.rule).setLineWidth(.22)
      .roundedRect(x, y, w, h, monochrome ? 0 : 2, monochrome ? 0 : 2, monochrome ? "S" : "F");
  }
  function textLines(lines: string[], x: number, y: number, step = rowStep, align: "left" | "right" = "left") {
    lines.forEach((line, index) => doc.text(line, x, y + index * step, { align }));
  }

  let merchantTop = 20;
  if (data.settings.logo && typeof Image !== "undefined") {
    try {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.src = data.settings.logo;
      await Promise.race([image.decode(), new Promise((_, reject) => setTimeout(() => reject(new Error("Logo unavailable")), 3500))]);
      const ratio = Math.min(35 / image.naturalWidth, 12 / image.naturalHeight);
      let asset: HTMLImageElement | HTMLCanvasElement = image;
      if (monochrome) {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Logo unavailable");
        context.filter = "grayscale(100%)";
        context.drawImage(image, 0, 0);
        asset = canvas;
      }
      doc.addImage(asset, monochrome || data.settings.logo.toLowerCase().includes(".png") ? "PNG" : "JPEG", left, 11, image.naturalWidth * ratio, image.naturalHeight * ratio);
      merchantTop = 28;
    } catch { /* An unavailable logo can be replaced by the merchant name. */ }
  } else if (!monochrome) {
    doc.setFillColor(colors.lime).rect(left, 11, 12, 1.2, "F");
  }
  font(20, true);
  const merchant = wrap(data.settings.merchant, 88);
  textLines(merchant, left, merchantTop, 7);
  let merchantEnd = merchantTop + merchant.length * 7;
  font(8.5, false, colors.muted);
  for (const value of [data.settings.address, data.settings.phone, data.settings.email, data.settings.website].filter(Boolean)) {
    const lines = wrap(value, 87);
    textLines(lines, left, merchantEnd);
    merchantEnd += lines.length * rowStep;
  }

  font(16, true);
  const titles = wrap(view.title, 86);
  textLines(titles, right, 19, 6, "right");
  let headingEnd = 19 + titles.length * 6;
  font(9, true);
  for (const [label, value] of view.invoice) {
    const lines = wrap(label === "Issued by" ? `Issued by ${value}` : label.startsWith("Original") ? `${label}: ${value}` : value, 86);
    textLines(lines, right, headingEnd, rowStep, "right");
    headingEnd += lines.length * rowStep;
    font(8.5, false, colors.muted);
  }
  let y = Math.max(merchantEnd, headingEnd) + 4;
  const facts = [view.customer, view.delivery].map(rows => rows.map(([label, value]) => {
    font(8);
    return { label: wrap(label, 31), value: wrap(value, 51) };
  }));
  const factsHeight = Math.max(...facts.map(rows => rows.reduce((h, r) => h + Math.max(r.label.length, r.value.length) * rowStep + .55, 0)));
  panel(left, y, width, factsHeight + 13, colors.dark);
  const panelText = monochrome ? colors.ink : colors.white;
  facts.forEach((rows, index) => {
    const x = left + index * width / 2 + 4;
    font(10, true, panelText);
    doc.text(index === 0 ? view.counterpartyTitle : view.contextTitle, x, y + 6);
    let at = y + 12;
    for (const row of rows) {
      font(8, false, panelText);
      textLines(row.label, x, at);
      textLines(row.value, x + 34, at);
      at += Math.max(row.label.length, row.value.length) * rowStep + .55;
    }
  });
  doc.setDrawColor(monochrome ? colors.rule : "#4e7266").setLineWidth(.22).line(middle, y + 3, middle, y + factsHeight + 10);
  y += factsHeight + 21;
  font(11, true);
  doc.text("Items", left, y);
  font(8, false, colors.muted);
  if (!data.purchaseDocument) {
    doc.text(warranty ? "Warranty pricing" : "Regular pricing", left + 15, y);
    doc.text(`Amounts in ${data.currency}`, right, y, { align: "right" });
  }
  y += 4;

  const columns = data.purchaseDocument ? [9, 20, 53, 23, 18, 11, 25, 27] : [9, 18, 57, 29, 10, 16, 17, 14, 16];
  const starts = columns.map((_, index) => left + columns.slice(0, index).reduce((sum, value) => sum + value, 0));
  const alignRight = (index: number) => index >= (data.purchaseDocument ? 5 : 4);
  function writeColumn(lines: string[], index: number, at: number) {
    const numeric = alignRight(index);
    textLines(lines, starts[index] + (numeric ? columns[index] - 1.2 : 1.2), at, rowStep, numeric ? "right" : "left");
  }
  function tableHeader() {
    font(8, true);
    const labels = view.headlines.map((label, i) => wrap(label, columns[i] - 2.4));
    const height = Math.max(...labels.map(label => label.length)) * rowStep + 3;
    if (monochrome) {
      rule(left, y);
      rule(left, y + height);
    } else doc.setFillColor(colors.dark).rect(left, y, width, height, "F");
    font(8, true, panelText);
    labels.forEach((lines, i) => writeColumn(lines, i, y + 4));
    y += height;
  }
  function nextPage(items: boolean) {
    doc.addPage();
    font(10, true);
    textLines(wrap(data.settings.merchant, 87), left, 16, 4);
    textLines(wrap(data.reference, 87), right, 16, 4, "right");
    y = 23 + Math.max(wrap(data.settings.merchant, 87).length, wrap(data.reference, 87).length) * 4;
    rule(left, y - 3);
    if (items) tableHeader();
  }
  function itemsBottom() {
    return warranty && doc.getNumberOfPages() === 1 ? 261 : pageBottom;
  }
  font(8.5);
  const notes = [view.statusDetail, data.documentNote, view.terms.length ? view.reverseNote : "", data.settings.footer]
    .filter(Boolean).flatMap(note => wrap(note!, 91));
  const status = [data.status, data.saleState].filter(Boolean).join(" / ");
  const statusLines = wrap(status, 77);
  const totalsHeight = 13 + statusLines.length * rowStep + view.moneyRows.length * 4.8;
  const qrHeight = qr ? 21 : 0;
  const normalSummaryHeight = Math.max(totalsHeight, notes.length * 4 + qrHeight + 4);
  if (y + 16 > itemsBottom()) nextPage(false);
  tableHeader();
  for (const [index, row] of view.lines.entries()) {
    font(8.5);
    const cells = row.map((value, i) => wrap(value, columns[i] - 2.4));
    const longest = Math.max(...cells.map(cell => cell.length));
    let offset = 0;
    while (offset < longest) {
      const remaining = longest - offset;
      const rowHeight = remaining * rowStep + 2;
      const lastRow = index === view.lines.length - 1;
      const reserve = lastRow && rowHeight + normalSummaryHeight < 225 ? normalSummaryHeight + 4 : 0;
      if (y + rowHeight + reserve > itemsBottom() && rowHeight + reserve < 225) nextPage(true);
      const count = Math.min(remaining, Math.floor((itemsBottom() - y - 2) / rowStep));
      if (count < 1) { nextPage(true); continue; }
      const height = count * rowStep + 2;
      if (!monochrome && index % 2 === 0) doc.setFillColor(colors.pale).rect(left, y, width, height, "F");
      font(8.5);
      cells.forEach((lines, i) => writeColumn(lines.slice(offset, offset + count), i, y + 3.8));
      y += height;
      rule(left, y);
      offset += count;
    }
  }

  const tailNotes = notes.slice();
  while (tailNotes.length * 4 + qrHeight > 210) {
    if (y + 4 > itemsBottom()) nextPage(false);
    const lines = tailNotes.splice(0, Math.floor((itemsBottom() - y) / 4));
    font(8.5);
    textLines(lines, left, y + 3, 4);
    y += lines.length * 4;
  }
  const summaryHeight = Math.max(totalsHeight, tailNotes.length * 4 + qrHeight + 4);
  if (y + summaryHeight + 4 > itemsBottom()) nextPage(false);
  const top = itemsBottom() - summaryHeight;
  const totalsX = 113;
  panel(totalsX, top, right - totalsX, totalsHeight, colors.pale);
  font(10, true);
  doc.text("Payment summary", totalsX + 4, top + 6);
  font(8.5, true, colors.muted);
  textLines(statusLines, right - 4, top + 11, rowStep, "right");
  let paymentY = top + 12 + statusLines.length * rowStep;
  view.moneyRows.forEach(([label, value], index) => {
    const final = index === view.moneyRows.length - 1;
    if (final) rule(totalsX + 4, paymentY - 3.4, right - 4);
    font(8.5, final || /^(Invoice total|Total credit)$/.test(label));
    doc.text(label, totalsX + 4, paymentY);
    doc.text(value, right - 4, paymentY, { align: "right" });
    paymentY += 4.8;
  });
  font(8.5, false, colors.muted);
  textLines(tailNotes, left, top + 4, 4);
  if (qr && data.shareUrl) {
    const qrTop = top + tailNotes.length * 4 + 4;
    doc.addImage(qr, "PNG", left, qrTop, 17, 17);
    doc.link(left, qrTop, 17, 17, { url: data.shareUrl });
  }

  if (view.terms.length) {
    if (doc.getNumberOfPages() % 2 === 0) doc.addPage();
    nextPage(false);
    font(14, true);
    doc.text("Terms and conditions", left, y + 3);
    y += 12;
    for (const [title, value] of view.terms) {
      if (y + 10 > pageBottom) nextPage(false);
      font(10, true);
      doc.text(title, left, y);
      y += 6;
      font(9);
      for (const line of wrap(value, width)) {
        if (y > pageBottom) { nextPage(false); font(9); }
        doc.text(line, left, y);
        y += 4.3;
      }
      y += 5;
    }
  }
  if (warranty) {
    doc.setPage(1);
    panel(left, 266, width, 9, colors.lime);
    font(9, true);
    doc.text(warrantyInvoiceLabel, middle, 272, { align: "center" });
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    rule(left, 282);
    font(8, false, colors.muted);
    doc.textWithLink("Issued by PharmaDev", left, 288, { url: pharmaDevUrl });
    doc.text(`Page ${page} of ${pages}`, right, 288, { align: "right" });
  }
  return doc;
}
