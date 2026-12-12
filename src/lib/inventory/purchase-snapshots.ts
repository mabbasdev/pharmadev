import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { invoiceDefaults, type InvoiceSettings } from "./invoices";
import { readInvoiceSettings } from "./sales";

type ItemSnapshot = {
  name?: string | null;
  sku?: string | null;
  type?: string | null;
  lot?: string;
  expiry?: string | null;
};

type PurchaseSnapshot = {
  settings?: Partial<InvoiceSettings>;
  supplier?: string | null;
  warehouse?: string | null;
  items?: Record<string, ItemSnapshot>;
};

export async function readPurchaseSnapshot(id: string, order = false) {
  const { sql, distributor } = developmentConnection();
  const [row] = order
    ? await sql`SELECT o.document_snapshot::text AS snapshot FROM inventory_order_drafts o
        JOIN distributors d ON d.id=o.distributor_id WHERE d.code=${distributor} AND o.id=${id}`
    : await sql`SELECT p.snapshot::text AS snapshot FROM purchase_document_snapshots p
        JOIN distributors d ON d.id=p.distributor_id WHERE d.code=${distributor} AND p.document_id=${id}`;
  const snapshot: PurchaseSnapshot = row?.snapshot ? JSON.parse(row.snapshot) : {};
  return {
    ...snapshot,
    settings: snapshot.settings ? { ...invoiceDefaults, ...snapshot.settings } : await readInvoiceSettings(),
    items: snapshot.items ?? {},
  };
}
