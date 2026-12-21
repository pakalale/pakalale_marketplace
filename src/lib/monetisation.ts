import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/notifications";
import { ShopStatus, SubscriptionStatus } from "@prisma/client";

export interface PlatformConfigValues {
  commissionRate: number;
  serviceFeeFlat: number;
  shopActivationTarget: number;
  noticePeriodDays: number;
  defaultLaunchLocationSlug: string;
}

export interface RevenueConfigurationValues {
  shopCommissionEnabled: boolean;
  shopCommissionRate: number;
  customerCommissionEnabled: boolean;
  customerCommissionRate: number;
  deliveryCommissionEnabled: boolean;
  deliveryCommissionRate: number;
  shopRentalEnabled: boolean;
  rentalPrice: number;
  rentalBillingPeriodDays: number;
}

export const DEFAULT_REVENUE_CONFIGURATION: RevenueConfigurationValues = {
  shopCommissionEnabled: false,
  shopCommissionRate: 0,
  customerCommissionEnabled: false,
  customerCommissionRate: 0,
  deliveryCommissionEnabled: false,
  deliveryCommissionRate: 0,
  shopRentalEnabled: true,
  rentalPrice: 0,
  rentalBillingPeriodDays: 30,
};

export const DEFAULT_PLATFORM_CONFIG: PlatformConfigValues = {
  commissionRate: 0,
  serviceFeeFlat: 0,
  shopActivationTarget: 100,
  noticePeriodDays: 30,
  defaultLaunchLocationSlug: "cbd",
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function toBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  return fallback;
}

/**
 * Platform-wide configuration (commissions, service fee, shop activation
 * target and the subscription notice period).
 */
export async function getPlatformConfig(): Promise<PlatformConfigValues> {
  const row = await prisma.platformConfig.findUnique({ where: { key: "default" } });
  if (!row) return { ...DEFAULT_PLATFORM_CONFIG };
  return {
    commissionRate: row.commissionRate ? Number(row.commissionRate) : 0,
    serviceFeeFlat: row.serviceFeeFlat ? Number(row.serviceFeeFlat) : 0,
    shopActivationTarget: row.shopActivationTarget ?? DEFAULT_PLATFORM_CONFIG.shopActivationTarget,
    noticePeriodDays: row.noticePeriodDays ?? DEFAULT_PLATFORM_CONFIG.noticePeriodDays,
    defaultLaunchLocationSlug: row.defaultLaunchLocationSlug ?? "cbd",
  };
}

/**
 * Revenue module configuration (shop/customer/delivery commissions and the
 * shop rental model).
 */
export async function getRevenueConfiguration(): Promise<RevenueConfigurationValues> {
  const row = await prisma.revenueConfiguration.findUnique({ where: { key: "default" } });
  if (!row) return { ...DEFAULT_REVENUE_CONFIGURATION };
  return {
    shopCommissionEnabled: toBoolean(row.shopCommissionEnabled, DEFAULT_REVENUE_CONFIGURATION.shopCommissionEnabled),
    shopCommissionRate: toNumber(row.shopCommissionRate) ?? DEFAULT_REVENUE_CONFIGURATION.shopCommissionRate,
    customerCommissionEnabled: toBoolean(row.customerCommissionEnabled, DEFAULT_REVENUE_CONFIGURATION.customerCommissionEnabled),
    customerCommissionRate: toNumber(row.customerCommissionRate) ?? DEFAULT_REVENUE_CONFIGURATION.customerCommissionRate,
    deliveryCommissionEnabled: toBoolean(row.deliveryCommissionEnabled, DEFAULT_REVENUE_CONFIGURATION.deliveryCommissionEnabled),
    deliveryCommissionRate: toNumber(row.deliveryCommissionRate) ?? DEFAULT_REVENUE_CONFIGURATION.deliveryCommissionRate,
    shopRentalEnabled: toBoolean(row.shopRentalEnabled, DEFAULT_REVENUE_CONFIGURATION.shopRentalEnabled),
    rentalPrice: toNumber(row.rentalPrice) ?? DEFAULT_REVENUE_CONFIGURATION.rentalPrice,
    rentalBillingPeriodDays: row.rentalBillingPeriodDays ?? DEFAULT_REVENUE_CONFIGURATION.rentalBillingPeriodDays,
  };
}

/**
 * Count of shops that still operate under the free-launch model:
 * shops that are not deleted, rejected or suspended.
 */
export async function countQualifyingShops(): Promise<number> {
  return prisma.shop.count({ where: { status: { notIn: [ShopStatus.Rejected, ShopStatus.Suspended] } } });
}

export async function listQualifyingShops() {
  return prisma.shop.findMany({
    where: { status: { notIn: [ShopStatus.Rejected, ShopStatus.Suspended] } },
    select: { id: true, name: true, ownerId: true, status: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function isShopActivationTriggered(): Promise<boolean> {
  return prisma.shopSubscription.findFirst({
    where: { status: { in: [SubscriptionStatus.NoticePeriod, SubscriptionStatus.Active] } },
    select: { id: true },
  }).then((row) => row !== null);
}

/**
 * Runs the shop activation check. When the configurable target of
 * qualifying shops is reached, every qualifying shop receives a
 * subscription announcement notification and a NoticePeriod
 * subscription record. The check is idempotent: it never creates
 * duplicate announcements or subscription records.
 */
export async function ensureShopActivation(): Promise<{
  activated: boolean;
  alreadyTriggered: boolean;
  target: number;
  qualifyingCount: number;
}> {
  const config = await getPlatformConfig();
  const revenueConfig = await getRevenueConfiguration();
  const shops = await listQualifyingShops();
  if (shops.length < config.shopActivationTarget) {
    return { activated: false, alreadyTriggered: false, target: config.shopActivationTarget, qualifyingCount: shops.length };
  }
  if (await isShopActivationTriggered()) {
    return { activated: true, alreadyTriggered: true, target: config.shopActivationTarget, qualifyingCount: shops.length };
  }

  const now = new Date();
  const noticeEndsAt = new Date(now.getTime() + config.noticePeriodDays * MS_PER_DAY);
  for (const shop of shops) {
    await createNotification({
      userId: shop.ownerId,
      type: "system",
      title: "Shop Rental Subscription Announcement",
      message: `Pakalale is introducing a shop rental subscription model. During the ${config.noticePeriodDays}-day notice period shops remain free and fully operational; after that, shops must pay the configured rental fee of ${revenueConfig.rentalPrice} per billing period of ${revenueConfig.rentalBillingPeriodDays} days. Payment instructions will be provided before the subscription commencement date (${noticeEndsAt.toISOString().slice(0, 10)}).`,
      actionUrl: `/shop/settings`,
      relatedId: shop.id,
    });
    await prisma.shopSubscription.upsert({
      where: { shopId: shop.id },
      update: {},
      create: {
        shopId: shop.id,
        status: SubscriptionStatus.NoticePeriod,
        startedAt: now,
        expiresAt: noticeEndsAt,
        nextPaymentAt: noticeEndsAt,
      },
    });
  }
  return { activated: true, alreadyTriggered: false, target: config.shopActivationTarget, qualifyingCount: shops.length };
}

export async function getShopSubscription(shopId: string) {
  return prisma.shopSubscription.findUnique({
    where: { shopId },
    include: { shop: { select: { id: true, name: true } } },
  });
}

export interface ShopSubscriptionState {
  status: string;
  subscriptionId?: string;
  startedAt?: Date | null;
  expiresAt?: Date | null;
  nextPaymentAt?: Date | null;
  suspendedReason?: string | null;
  outstandingAmount?: number;
  message?: string;
}

/**
 * Effective subscription state for a shop. A NoticePeriod subscription
 * whose notice period has ended is treated as suspended until the shop
 * pays the rental fee.
 */
/** A subscription's status, with an ended notice period counted as Suspended. */
export function effectiveSubscriptionStatus(subscription: { status: SubscriptionStatus; expiresAt: Date | null; nextPaymentAt: Date | null }): SubscriptionStatus {
  if (subscription.status === SubscriptionStatus.NoticePeriod) {
    const noticeEndsAt = subscription.expiresAt ?? subscription.nextPaymentAt ?? null;
    if (!noticeEndsAt || noticeEndsAt.getTime() <= Date.now()) return SubscriptionStatus.Suspended;
  }
  return subscription.status;
}

export async function getShopSubscriptionState(shopId: string): Promise<ShopSubscriptionState> {
  const subscription = await getShopSubscription(shopId);
  if (!subscription) {
    return { status: "Free", message: "Free during the platform growth phase." };
  }
  const status = effectiveSubscriptionStatus(subscription);
  const revenueConfig = await getRevenueConfiguration();
  const outstandingAmount = status === "Suspended" || status === "PaymentPending" || status === "Expired" ? revenueConfig.rentalPrice : 0;
  return {
    status,
    subscriptionId: subscription.id,
    startedAt: subscription.startedAt,
    expiresAt: subscription.expiresAt,
    nextPaymentAt: subscription.nextPaymentAt,
    suspendedReason: subscription.suspendedReason,
    outstandingAmount,
  };
}
