import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { invalidateCache } from "@/lib/cache";
import { prisma } from "@/lib/prisma";
import { productSlug } from "@/lib/productLink";
import { afterReply } from "@/lib/afterReply";
import { alertSavers } from "@/lib/savedProducts";
import { ownShop } from "@/lib/shopHome";
import { createShopPost } from "@/lib/shopPosts";
import { countsStock } from "@/lib/stockCount";

/**
 * The shop owner's products (Phase 5b): the list with its filters, and adding
 * or editing a product with its photos, stock, sizes or colours, and services.
 * `/api/products` stays for older clients; new shop pages use these.
 */

export const PRODUCT_PHOTOS_MAX = 6;
export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 1000;
export const PICKUP_NOTE_MAX = 140;
export const OPTION_GROUPS_MAX = 2;
export const OPTION_VALUES_MAX = 12;
/** "Only 5 left": the same line buyers see. */
export const LOW_STOCK_AT = 5;
const SOLD_DAYS = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOUDINARY = /^https:\/\/res\.cloudinary\.com\//;

type Fail = { error: string; status: number; code?: string };
export type ServiceMode = "booking" | "walk_in";
export type StockState = "in" | "low" | "out" | "uncounted" | "service";

export interface ProductOptionGroup {
  name: string;
  values: string[];
}

export interface ProductVariantInput {
  /** One value per option group, in the groups' order. */
  values: string[];
  stock: number;
}

export interface ShopProductInput {
  kind: "product" | "service";
  name: string;
  categoryId: string;
  price: number;
  oldPrice: number | null;
  /** What the shop paid; only the shop sees it (profit in the sales book). */
  costPrice: number | null;
  description: string;
  images: string[];
  trackStock: boolean;
  stock: number;
  options: ProductOptionGroup[];
  variants: ProductVariantInput[];
  serviceMode: ServiceMode | null;
  pickupNote: string | null;
  visible: boolean;
  /** Adding only: also post it as a New arrival. */
  postArrival: boolean;
}

export interface ShopProductRow {
  id: string;
  slug: string | null;
  name: string;
  price: number;
  oldPrice: number | null;
  photo: string | null;
  kind: "product" | "service";
  serviceMode: ServiceMode | null;
  stock: number;
  stockState: StockState;
  visible: boolean;
  soldIn30: number;
  options: string[];
  reviews: number;
  rating: number | null;
  onPromo: boolean;
}

export interface ShopProductDetail extends ShopProductRow {
  categoryId: string | null;
  costPrice: number | null;
  description: string;
  photos: string[];
  trackStock: boolean;
  pickupNote: string | null;
  optionGroups: ProductOptionGroup[];
  variants: { id: string; values: string[]; label: string; stock: number }[];
  hasOrders: boolean;
}

const money = (v: unknown) => Math.round(Number(v) * 100) / 100;
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

function readGroups(raw: unknown): ProductOptionGroup[] | Fail {
  if (!Array.isArray(raw)) return [];
  if (raw.length > OPTION_GROUPS_MAX) return { error: `Up to ${OPTION_GROUPS_MAX} kinds of choice, like colour and size.`, status: 400 };
  const groups: ProductOptionGroup[] = [];
  for (const g of raw) {
    const name = text((g as { name?: unknown })?.name).slice(0, 30);
    const rawValues = (g as { values?: unknown })?.values;
    const values = [...new Set((Array.isArray(rawValues) ? rawValues : []).map((v) => text(v).slice(0, 30)).filter(Boolean))];
    if (!name) return { error: "Name each choice, like Colour or Size.", status: 400 };
    if (!values.length) return { error: `Add at least one ${name.toLowerCase()}.`, status: 400 };
    if (values.length > OPTION_VALUES_MAX) return { error: `Up to ${OPTION_VALUES_MAX} of each choice.`, status: 400 };
    if (groups.some((x) => x.name.toLowerCase() === name.toLowerCase())) return { error: `${name} is there twice.`, status: 400 };
    groups.push({ name, values });
  }
  return groups;
}

/** Every combination of the groups' values: Brown · 40, Brown · 41, … */
export function combinations(groups: ProductOptionGroup[]): string[][] {
  return groups.reduce<string[][]>((acc, g) => acc.flatMap((combo) => g.values.map((v) => [...combo, v])), [[]]).filter((c) => c.length > 0);
}

const comboKey = (values: string[]) => values.map((v) => v.toLowerCase()).join("\u0001");

export function readShopProduct(body: Record<string, unknown>, { adding }: { adding: boolean }): ShopProductInput | Fail {
  const kind = body.kind === "service" ? "service" : body.kind === "product" ? "product" : null;
  if (!kind) return { error: "Say whether it's a product or a service.", status: 400 };
  const name = text(body.name);
  if (name.length < 2) return { error: "Give it a name.", status: 400 };
  if (name.length > NAME_MAX) return { error: `Keep the name under ${NAME_MAX} characters.`, status: 400 };
  const categoryId = typeof body.categoryId === "string" && UUID.test(body.categoryId) ? body.categoryId : "";
  if (!categoryId) return { error: "Choose a category.", status: 400 };
  const price = money(body.price);
  if (!Number.isFinite(price) || price <= 0) return { error: "Enter the price.", status: 400 };
  let oldPrice: number | null = null;
  if (body.oldPrice !== undefined && body.oldPrice !== null && body.oldPrice !== "" && Number(body.oldPrice) !== 0) {
    oldPrice = money(body.oldPrice);
    if (!Number.isFinite(oldPrice) || oldPrice <= price) return { error: "The old price must be more than the price, or leave it empty.", status: 400 };
  }
  let costPrice: number | null = null;
  if (body.costPrice !== undefined && body.costPrice !== null && body.costPrice !== "") {
    costPrice = money(body.costPrice);
    if (!Number.isFinite(costPrice) || costPrice < 0) return { error: "Enter what you paid, or leave it empty.", status: 400 };
  }
  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (description.length > DESCRIPTION_MAX) return { error: `Keep the description under ${DESCRIPTION_MAX} characters.`, status: 400 };
  const rawImages = Array.isArray(body.images) ? body.images : [];
  // Only our own uploads, as with posts.
  const images = rawImages.filter((u): u is string => typeof u === "string" && CLOUDINARY.test(u));
  if (images.length !== rawImages.length) return { error: "A photo didn't upload. Remove it and add it again.", status: 400 };
  if (!images.length) return { error: "Add at least one photo.", status: 400 };
  if (images.length > PRODUCT_PHOTOS_MAX) return { error: `Up to ${PRODUCT_PHOTOS_MAX} photos.`, status: 400 };
  const pickupNote = text(body.pickupNote) || null;
  if (pickupNote && pickupNote.length > PICKUP_NOTE_MAX) return { error: `Keep the pickup note under ${PICKUP_NOTE_MAX} characters.`, status: 400 };
  const visible = body.visible !== false;
  const postArrival = adding && body.postArrival === true && visible;

  if (kind === "service") {
    const serviceMode = body.serviceMode === "walk_in" ? "walk_in" : body.serviceMode === "booking" ? "booking" : null;
    if (!serviceMode) return { error: "Say whether buyers book a date or walk in.", status: 400 };
    return { kind, name, categoryId, price, oldPrice, costPrice, description, images, trackStock: false, stock: 0, options: [], variants: [], serviceMode, pickupNote, visible, postArrival };
  }

  const trackStock = body.trackStock !== false;
  const groups = readGroups(body.options);
  if ("error" in groups) return groups;
  let variants: ProductVariantInput[] = [];
  let stock = 0;
  if (groups.length) {
    const sent = new Map<string, number>();
    for (const v of Array.isArray(body.variants) ? body.variants : []) {
      const values = Array.isArray((v as { values?: unknown })?.values) ? ((v as { values: unknown[] }).values.map(text)) : [];
      const n = Number((v as { stock?: unknown })?.stock);
      sent.set(comboKey(values), Number.isInteger(n) && n >= 0 ? n : 0);
    }
    variants = combinations(groups).map((values) => ({ values, stock: trackStock ? (sent.get(comboKey(values)) ?? 0) : 0 }));
    if (variants.length > 60) return { error: "That's too many combinations. Use fewer colours or sizes.", status: 400 };
    stock = variants.reduce((sum, v) => sum + v.stock, 0);
  } else if (trackStock) {
    stock = Number(body.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 100_000) return { error: "Enter how many you have.", status: 400 };
  }
  return { kind, name, categoryId, price, oldPrice, costPrice, description, images, trackStock, stock, options: groups, variants, serviceMode: null, pickupNote, visible, postArrival };
}

function stockState(p: { isService: boolean; trackStock: boolean; stock: number }): StockState {
  if (p.isService) return "service";
  if (!countsStock(p)) return "uncounted";
  if (p.stock <= 0) return "out";
  return p.stock <= LOW_STOCK_AT ? "low" : "in";
}

const ROW_SELECT = {
  id: true,
  slug: true,
  name: true,
  price: true,
  originalPrice: true,
  imagesUrl: true,
  isService: true,
  serviceMode: true,
  trackStock: true,
  stock: true,
  isAvailable: true,
  optionNames: true,
  reviews: true,
  rating: true,
  createdAt: true,
} satisfies Prisma.ProductSelect;

type RowSource = Prisma.ProductGetPayload<{ select: typeof ROW_SELECT }>;

function toRow(p: RowSource, sold: Map<string, number>): ShopProductRow {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    price: Number(p.price),
    oldPrice: p.originalPrice === null ? null : Number(p.originalPrice),
    photo: p.imagesUrl[0] ?? null,
    kind: p.isService ? "service" : "product",
    serviceMode: p.serviceMode === "walk_in" || p.serviceMode === "booking" ? p.serviceMode : p.isService ? "booking" : null,
    stock: p.stock,
    stockState: stockState(p),
    visible: p.isAvailable,
    soldIn30: sold.get(p.id) ?? 0,
    options: p.optionNames,
    reviews: p.reviews,
    rating: p.rating === null ? null : Number(p.rating),
    onPromo: p.originalPrice !== null,
  };
}

/** Units sold per product in the last 30 days: Pakalale orders and walk-in sales. */
async function soldLately(shopId: string, productIds?: string[]) {
  const since = new Date(Date.now() - SOLD_DAYS * 86_400_000);
  const only = productIds ? { productId: { in: productIds } } : {};
  const [online, walkIn] = await Promise.all([
    prisma.orderItem.groupBy({ by: ["productId"], where: { ...only, order: { shopId, saleRecordedAt: { gte: since } } }, _sum: { quantity: true } }),
    prisma.walkInSale.groupBy({ by: ["productId"], where: { shopId, ...only, undoneAt: null, createdAt: { gte: since } }, _sum: { quantity: true } }),
  ]);
  const sold = new Map<string, number>();
  for (const r of [...online, ...walkIn]) if (r.productId) sold.set(r.productId, (sold.get(r.productId) ?? 0) + (r._sum.quantity ?? 0));
  return sold;
}

export async function shopProductList(ownerId: string) {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const [rows, sold] = await Promise.all([
    prisma.product.findMany({ where: { shopId: shop.id }, select: ROW_SELECT, orderBy: { createdAt: "desc" } }),
    soldLately(shop.id),
  ]);
  const products = rows.map((p) => toRow(p, sold));
  return {
    shop: { id: shop.id, name: shop.name },
    products,
    counts: {
      all: products.length,
      low: products.filter((p) => p.stockState === "low").length,
      out: products.filter((p) => p.stockState === "out").length,
      hidden: products.filter((p) => !p.visible).length,
    },
  };
}

function optionValues(options: unknown, names: string[]): string[] {
  const list = Array.isArray(options) ? (options as { name?: unknown; value?: unknown }[]) : [];
  return names.map((n) => String(list.find((o) => o?.name === n)?.value ?? ""));
}

export async function shopProductDetail(ownerId: string, productId: string): Promise<ShopProductDetail | null> {
  const shop = await ownShop(ownerId);
  if (!shop || !UUID.test(productId)) return null;
  const p = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id },
    select: {
      ...ROW_SELECT,
      categoryId: true,
      costPrice: true,
      description: true,
      pickupNote: true,
      variants: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, options: true, stock: true } },
      _count: { select: { orderItems: true } },
    },
  });
  if (!p) return null;
  const sold = await soldLately(shop.id, [p.id]);
  const variants = p.variants.map((v) => ({ id: v.id, label: v.label, stock: v.stock, values: optionValues(v.options, p.optionNames) }));
  const optionGroups = p.optionNames.map((name, i) => ({ name, values: [...new Set(variants.map((v) => v.values[i]).filter(Boolean))] }));
  return {
    ...toRow(p, sold),
    categoryId: p.categoryId,
    costPrice: p.costPrice === null ? null : Number(p.costPrice),
    description: p.description,
    photos: p.imagesUrl,
    trackStock: p.trackStock,
    pickupNote: p.pickupNote,
    optionGroups,
    variants,
    hasOrders: p._count.orderItems > 0,
  };
}

async function categoryFor(categoryId: string) {
  const c = await prisma.category.findFirst({ where: { id: categoryId, isActive: true }, select: { id: true, name: true, parent: { select: { name: true } } } });
  // The text column keeps the top-level name, which older pages filter on.
  return c ? { id: c.id, text: c.parent?.name ?? c.name } : null;
}

function productData(input: ShopProductInput) {
  return {
    name: input.name,
    description: input.description,
    price: input.price,
    originalPrice: input.oldPrice,
    costPrice: input.costPrice,
    imagesUrl: input.images,
    isService: input.kind === "service",
    serviceMode: input.serviceMode,
    trackStock: input.trackStock,
    pickupNote: input.pickupNote,
    optionNames: input.options.map((g) => g.name),
    stock: input.stock,
    isAvailable: input.visible,
  };
}

const variantRow = (input: ShopProductInput, v: ProductVariantInput, i: number) => ({
  options: input.options.map((g, j) => ({ name: g.name, value: v.values[j] })) as Prisma.InputJsonValue,
  label: v.values.join(" · "),
  stock: v.stock,
  isAvailable: true,
  sortOrder: i,
});

function changed() {
  invalidateCache("discover:");
  invalidateCache("feed:");
}

export async function createShopProduct(ownerId: string, input: ShopProductInput): Promise<{ id: string; slug: string; postId: string | null } | Fail> {
  const shop = await ownShop(ownerId);
  if (!shop) return { error: "Set up your shop first.", status: 404, code: "NO_SHOP" };
  const category = await categoryFor(input.categoryId);
  if (!category) return { error: "Choose a category from the list.", status: 400 };
  // The id is chosen here so the public address carries it from the start.
  const id = randomUUID();
  const slug = productSlug(input.name, id);
  await prisma.product.create({
    data: {
      id,
      slug,
      shopId: shop.id,
      ...productData(input),
      category: category.text,
      categoryId: category.id,
      variants: { create: input.variants.map((v, i) => variantRow(input, v, i)) },
    },
  });
  changed();
  let postId: string | null = null;
  if (input.postArrival) {
    // The product is saved either way; a post that fails is reported, not undone.
    const post = await createShopPost(ownerId, { kind: "arrival", text: `New in: ${input.name}.`, images: [], showWhole: false, productId: id, promoPrice: null, endsOn: null });
    if ("postId" in post) postId = post.postId;
  }
  return { id, slug, postId };
}

export async function updateShopProduct(ownerId: string, productId: string, input: ShopProductInput): Promise<{ id: string } | Fail> {
  const shop = await ownShop(ownerId);
  if (!shop || !UUID.test(productId)) return { error: "Product not found.", status: 404 };
  const before = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id },
    select: { id: true, slug: true, name: true, price: true, stock: true, isAvailable: true, isService: true, trackStock: true, variants: { select: { id: true, label: true } } },
  });
  if (!before) return { error: "Product not found.", status: 404 };
  const category = await categoryFor(input.categoryId);
  if (!category) return { error: "Choose a category from the list.", status: 400 };

  // Versions are matched by their label so a colour that stays keeps its id:
  // carts and orders that point at it stay right.
  const byLabel = new Map(before.variants.map((v) => [v.label.toLowerCase(), v.id]));
  const keep = new Set<string>();
  await prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id: before.id }, data: { ...productData(input), category: category.text, categoryId: category.id } });
    for (const [i, v] of input.variants.entries()) {
      const row = variantRow(input, v, i);
      const existing = byLabel.get(row.label.toLowerCase());
      if (existing) {
        keep.add(existing);
        await tx.productVariant.update({ where: { id: existing }, data: row });
      } else {
        const created = await tx.productVariant.create({ data: { ...row, productId: before.id }, select: { id: true } });
        keep.add(created.id);
      }
    }
    // Order lines keep their own copy of the label, so old versions can go.
    await tx.productVariant.deleteMany({ where: { productId: before.id, id: { notIn: [...keep] } } });
  });
  changed();
  const shelf = (p: { stock: number; isAvailable: boolean; isService: boolean; trackStock: boolean }) => ({ stock: countsStock(p) ? p.stock : 1, isAvailable: p.isAvailable });
  afterReply(() =>
    alertSavers(
      { id: before.id, slug: before.slug, name: input.name },
      { ...shelf(before), price: before.price },
      { ...shelf({ stock: input.stock, isAvailable: input.visible, isService: input.kind === "service", trackStock: input.trackStock }), price: input.price }
    )
  );
  return { id: before.id };
}

export async function setProductVisible(ownerId: string, productId: string, visible: boolean): Promise<{ id: string; visible: boolean } | Fail> {
  const shop = await ownShop(ownerId);
  if (!shop || !UUID.test(productId)) return { error: "Product not found.", status: 404 };
  const done = await prisma.product.updateMany({ where: { id: productId, shopId: shop.id }, data: { isAvailable: visible } });
  if (!done.count) return { error: "Product not found.", status: 404 };
  changed();
  return { id: productId, visible };
}

/** Quick stock change from the list (− / +). Products with versions change per version on the edit page. */
export async function setProductStock(ownerId: string, productId: string, stock: number): Promise<{ id: string; stock: number } | Fail> {
  const shop = await ownShop(ownerId);
  if (!shop || !UUID.test(productId)) return { error: "Product not found.", status: 404 };
  if (!Number.isInteger(stock) || stock < 0 || stock > 100_000) return { error: "Enter how many you have.", status: 400 };
  const before = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id },
    select: { id: true, slug: true, name: true, price: true, stock: true, isAvailable: true, isService: true, trackStock: true, optionNames: true },
  });
  if (!before) return { error: "Product not found.", status: 404 };
  if (!countsStock(before)) return { error: "This product's stock isn't counted.", status: 400 };
  if (before.optionNames.length) return { error: "Change the stock of each version on the product's page.", status: 400, code: "HAS_VERSIONS" };
  await prisma.product.update({ where: { id: before.id }, data: { stock } });
  changed();
  afterReply(() => alertSavers(before, before, { ...before, stock }));
  return { id: before.id, stock };
}

export async function deleteShopProduct(ownerId: string, productId: string): Promise<{ deleted: true } | Fail> {
  const shop = await ownShop(ownerId);
  if (!shop || !UUID.test(productId)) return { error: "Product not found.", status: 404 };
  const p = await prisma.product.findFirst({ where: { id: productId, shopId: shop.id }, select: { id: true, _count: { select: { orderItems: true } } } });
  if (!p) return { error: "Product not found.", status: 404 };
  // Orders point at the product, so one that has been ordered can only be hidden.
  if (p._count.orderItems) return { error: "People have ordered this product, so it can't be deleted. Hide it instead.", status: 409, code: "HAS_ORDERS" };
  await prisma.product.delete({ where: { id: p.id } });
  changed();
  return { deleted: true };
}

export async function productCategories() {
  return prisma.category.findMany({ where: { parentId: null, isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true } });
}
