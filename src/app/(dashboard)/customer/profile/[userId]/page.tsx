import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LIVE_SHOP } from "@/lib/discover";
import { prisma } from "@/lib/prisma";
import { PublicProfile } from "@/components/account/PublicProfile";

export const metadata: Metadata = { title: "Profile · Pakalale" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A person's profile. A shop owner's profile is their shop, so links from the feed or chat open that. */
export default async function ProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  if (UUID.test(userId)) {
    const shop = await prisma.shop.findFirst({ where: { ownerId: userId, ...LIVE_SHOP }, select: { id: true } });
    if (shop) redirect(`/s/${shop.id}`);
  }
  return <PublicProfile userId={userId} area="customer" />;
}
