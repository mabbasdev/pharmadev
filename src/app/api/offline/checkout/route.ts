import { z } from "zod";
import { secretMatches } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { localPostgresEnabled } from "@/lib/db/local-postgres";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";

const decimal = z.string().regex(/^\d{1,22}(\.\d{1,4})?$/);
const rate = z.number().min(0).max(100);
const requestSchema = z.object({
  saleId: z.uuid(),
  actor: z.string().min(1).max(160),
  currency: z.string().regex(/^[A-Z]{3}$/),
  recorded: z.iso.datetime(),
  payload: z
    .object({
      warehouseId: z.uuid(),
      customerId: z.uuid().nullish(),
      payment: z.literal("cash"),
      paidAmount: decimal,
      discount: rate,
      taxRate: rate,
      walkInNote: z.string().max(500).optional(),
      previousPayments: z.array(z.never()).max(0).optional(),
      items: z
        .array(
          z.object({
            medicineId: z.uuid(),
            quantity: z.number().int().min(1).max(1000000),
            discount: rate,
            unitPrice: decimal.optional(),
          }),
        )
        .min(1)
        .max(100),
      quotedLines: z
        .array(
          z.object({
            layerId: z.uuid(),
            name: z.string().max(160),
            lot: z.string().max(160),
            quantity: z.number().int().min(1).max(1000000),
            unitPrice: decimal,
            revenue: decimal,
          }),
        )
        .min(1)
        .max(500),
      quotedTotal: decimal,
    })
    .refine((payload) => !payload.customerId || !payload.walkInNote),
});
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const key = process.env.PHARMADEV_OFFLINE_IMPORT_KEY ?? "";
  if (localPostgresEnabled() || !/^[-_\w]{43,128}$/.test(key))
    return new Response(null, { status: 404, headers });
  const supplied = request.headers.get("authorization") ?? "";
  if (supplied.length > 135 || !secretMatches(supplied, `Bearer ${key}`))
    return new Response(null, { status: 401, headers });
  if (Number(request.headers.get("content-length") ?? 0) > 300_000)
    return new Response(null, { status: 413, headers });
  const body = await request.text();
  if (body.length > 300_000)
    return new Response(null, { status: 413, headers });
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400, headers });
  }
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return new Response(null, { status: 400, headers });
  const { saleId, actor, payload, recorded, currency } = parsed.data;
  const { sql, distributor } = developmentConnection();
  try {
    const { policies } = await readFeatureSettings();
    const [client] =
      await sql`SELECT suspended FROM pharmadev_client_access WHERE singleton`;
    if (
      client?.suspended !== false ||
      routeFeatureState("/sales/pos", policies) !== "available" ||
      (payload.customerId &&
        routeFeatureState("/customers/all", policies) !== "available")
    )
      return new Response(null, { status: 403, headers });
    const [row] =
      await sql`SELECT pharmadev_import_offline_checkout(${distributor},${saleId},${actor},
      ${JSON.stringify(payload)}::jsonb,${currency},${recorded}::timestamptz) AS state`;
    return Response.json({ saleId, state: row.state }, { headers });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P0001"
    )
      return new Response(null, { status: 409, headers });
    console.error("Could not import an offline checkout.");
    return new Response(null, { status: 503, headers });
  }
}
