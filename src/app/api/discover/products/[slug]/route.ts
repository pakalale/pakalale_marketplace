import { NextRequest, NextResponse } from "next/server";
import { LIVE_SHOP, PRODUCT_CARD_SELECT, activePromotions, toDiscoverProduct, withPhotoDetails } from "@/lib/discover";
import { paymentLine } from "@/lib/markets";
import { readShopWeek, shopStatus } from "@/lib/openingHours";
import { prisma } from "@/lib/prisma";
import { shopReplyLine } from "@/lib/replyTime";
import { getSessionUser } from "@/lib/session";
import { getShopAvailability, redactShopContact } from "@/lib/shopAvailability";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MORE_FROM_SHOP = 4;

export interface ProductOptionValue {
  name: string;
  value: string;
}

/** One buyable version as the product page and quick view use it. */
export interface ProductVariantData {
  id: string;
  label: string;
  options: ProductOptionValue[];
  /** What the buyer pays for this version (its own price, else the product's). */
  price: number;
  stock: number;
}

function readOptions(json: unknown): ProductOptionValue[] {
  if (!Array.isArray(json)) return [];
  return json.filter(
    (o): o is ProductOptionValue => typeof o === "object" && o !== null && typeof (o as ProductOptionValue).name === "string" && typeof (o as ProductOptionValue).value === "string"
  );
}

/**
 * One product for its page and the quick view: the card fields, every photo,
 * the options to choose with stock per choice, where to collect it and how to
 * pay, and up to four more products from the same shop. Reached by slug, or by
 * id for products listed before slugs existed. A product of a shop that isn't
 * live (or can't be browsed) is not found.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const key = decodeURIComponent(slug).toLowerCase();
    const row = await prisma.product.findFirst({
      where: { ...(UUID.test(key) ? { OR: [{ id: key }, { slug: key }] } : { slug: key }), shop: LIVE_SHOP },
      select: {
        ...PRODUCT_CARD_SELECT,
        brand: true,
        category: true,
        variants: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, label: true, options: true, price: true, stock: true, isAvailable: true } },
      },
    });
    if (!row) return NextResponse.json({ error: "Product not found", code: "NOT_FOUND" }, { status: 404 });

    const [availability, session, shop, promos, others] = await Promise.all([
      getShopAvailability(row.shop.id),
      getSessionUser(request),
      prisma.shop.findUnique({
        where: { id: row.shop.id },
        select: {
          ownerId: true,
          profileImageUrl: true,
          hours: true,
          contactPhone: true,
          contactWhatsapp: true,
          physicalAddress: true,
          latitude: true,
          longitude: true,
          paymentMethods: { where: { isActive: true }, select: { method: true } },
          specialDays: { where: { date: { gte: new Date(Date.now() - 86_400_000) } }, select: { date: true, isClosed: true, opensAt: true, closesAt: true } },
        },
      }),
      activePromotions([row.id]),
      prisma.product.findMany({
        where: { shopId: row.shop.id, id: { not: row.id }, isAvailable: true },
        select: PRODUCT_CARD_SELECT,
        // In stock first, then newest.
        orderBy: [{ stock: "desc" }, { createdAt: "desc" }],
        take: MORE_FROM_SHOP,
      }),
    ]);
    if (!shop || !availability?.browsable) return NextResponse.json({ error: "Product not found", code: "NOT_FOUND" }, { status: 404 });

    const otherPromos = await activePromotions(others.map((p) => p.id));
    const [card] = await withPhotoDetails([toDiscoverProduct(row, promos.get(row.id))]);
    // A product the shop switched off, or any product of a shop that can't
    // take orders now, reads as not available rather than disappearing.
    const orderable = row.isAvailable && availability.trading;
    const promo = promos.get(row.id);
    const variants: ProductVariantData[] = row.optionNames.length
      ? row.variants.map((v) => ({
          id: v.id,
          label: v.label,
          options: readOptions(v.options),
          // A running promotion sets the price for every version of the product.
          price: promo ? card.price : v.price === null ? card.price : Number(v.price),
          stock: v.isAvailable && orderable ? v.stock : 0,
        }))
      : [];
    const contact = redactShopContact(shop, availability);
    const week = readShopWeek(shop.hours);
    const specialDays = shop.specialDays.map((d) => ({ date: d.date.toISOString().slice(0, 10), isClosed: d.isClosed, opensAt: d.opensAt, closesAt: d.closesAt }));
    const category = row.categoryRef && row.categoryRef.slug !== "other" ? row.categoryRef : null;

    return NextResponse.json({
      product: {
        ...card,
        stock: orderable ? (variants.length ? variants.reduce((sum, v) => sum + v.stock, 0) : card.stock) : 0,
        brand: row.brand?.trim() || null,
        // Top-level category first, for the breadcrumb.
        crumbs: category ? [...(category.parent ? [category.parent] : []), { slug: category.slug, name: category.name }] : [],
        categoryName: category?.name ?? null,
        optionNames: variants.length ? row.optionNames : [],
        variants,
        orderable,
        unavailableReason: orderable ? null : availability.trading ? "This shop isn't selling this item right now." : availability.reason || "This shop isn't taking orders right now.",
      },
      shop: {
        id: row.shop.id,
        ownerId: row.shop.ownerId,
        name: row.shop.name,
        logo: shop.profileImageUrl || null,
        verified: row.shop.status === "Verified",
        market: row.shop.location ? { name: row.shop.location.name, slug: row.shop.location.slug } : null,
        address: contact.physicalAddress || null,
        status: availability.trading ? shopStatus(week, specialDays) : null,
        payment: paymentLine(shop.paymentMethods.map((m) => m.method)),
        replies: await shopReplyLine(row.shop.ownerId).catch(() => null),
      },
      more: await withPhotoDetails(others.map((p) => toDiscoverProduct(p, otherPromos.get(p.id)))),
      isOwner: session?.id === row.shop.ownerId,
    });
  } catch (error) {
    console.error("Discover product error:", error);
    return NextResponse.json({ error: "Failed to load product" }, { status: 500 });
  }
}
