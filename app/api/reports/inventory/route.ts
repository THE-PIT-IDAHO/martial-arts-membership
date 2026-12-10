import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientId } from "@/lib/tenant";

/**
 * GET /api/reports/inventory
 *
 * One row per stocked line: an item with variants gives one row per
 * variant (size / color); an item without variants gives one row.
 * Cost and price live on the item, so every variant of an item shares
 * them. The Inventory report tab on /reports filters, sorts and totals
 * these rows client-side.
 */
export async function GET(req: Request) {
  try {
    const clientId = await getClientId(req);
    const items = await prisma.pOSItem.findMany({
      where: { clientId },
      select: {
        id: true,
        name: true,
        sku: true,
        category: true,
        itemType: true,
        priceCents: true,
        costCents: true,
        quantity: true,
        reorderThreshold: true,
        isActive: true,
        availableOnline: true,
        variantLabel1: true,
        variantLabel2: true,
        variants: {
          select: { id: true, size: true, color: true, sku: true, quantity: true },
        },
      },
      orderBy: { name: "asc" },
    });

    const rows = items.flatMap((item) => {
      const base = {
        itemId: item.id,
        item: item.name,
        type: item.itemType || "",
        category: item.category || "",
        costCents: item.costCents,
        priceCents: item.priceCents,
        reorderThreshold: item.reorderThreshold,
        active: item.isActive,
        online: item.availableOnline,
      };
      if (item.variants.length === 0) {
        return [{ ...base, rowId: item.id, variant: "", sku: item.sku || "", quantity: item.quantity }];
      }
      const l1 = item.variantLabel1 || "Size";
      const l2 = item.variantLabel2 || "Color";
      return item.variants.map((v) => ({
        ...base,
        rowId: v.id,
        variant: [v.size ? `${l1}: ${v.size}` : "", v.color ? `${l2}: ${v.color}` : ""].filter(Boolean).join(" / "),
        sku: v.sku || item.sku || "",
        quantity: v.quantity,
      }));
    });

    return NextResponse.json({ rows });
  } catch (err) {
    console.error("[reports/inventory] failed:", err);
    return NextResponse.json({ error: "Failed to load inventory" }, { status: 500 });
  }
}
