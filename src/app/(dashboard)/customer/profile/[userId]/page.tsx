import { redirect } from "next/navigation";
import { LIVE_SHOP } from "@/lib/discover";
import { prisma } from "@/lib/prisma";
import ProfileClient from "./ProfileClient";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * People's profiles. A shop owner's profile link (feed, chat, old pages) now
 * opens their public storefront instead; customers keep this page until the
 * profile redesign (Phase 6).
 */
export default async function ProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  if (UUID.test(userId)) {
    const shop = await prisma.shop.findFirst({ where: { ownerId: userId, ...LIVE_SHOP }, select: { id: true } });
    if (shop) redirect(`/s/${shop.id}`);
  }
  return <ProfileClient />;
}
