import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { toClientUser } from "@/lib/authUser";
import { getCached, setCache, invalidateCache } from "@/lib/cache";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    if (!userId || !UUID_PATTERN.test(userId)) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const session = await getSessionUser(request);
    if (session?.id === userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
      return NextResponse.json({ user: toClientUser(user) });
    }

    const cacheKey = `profile:${userId}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        role: true,
        isVerified: true,
        location: true,
        showMarketOnProfile: true,
        bio: true,
        createdAt: true,
      },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const result = {
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        avatar: user.avatarUrl,
        role: user.role === "ShopOwner" ? "shop_owner" : "customer",
        isVerified: user.isVerified,
        // Privacy: "Show my nearest market on my profile".
        location: user.showMarketOnProfile ? user.location : null,
        bio: user.bio,
        createdAt: user.createdAt.toISOString(),
      },
    };
    setCache(cacheKey, result, 30_000); // 30s cache
    return NextResponse.json(result);
  } catch (error) {
    console.error("Profile GET error:", error);
    return NextResponse.json({ error: "Failed to fetch profile" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    const body = await request.json();
    const { userId, ...updateData } = body;

    if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }
    if (session.id !== userId && session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Only allow updating certain fields
    const allowedFields = ["firstName", "lastName", "phone", "location", "defaultAddress", "bio", "avatar", "latitude", "longitude", "lastActiveAt"];
    const safeUpdate: {
      firstName?: string;
      lastName?: string;
      phone?: string;
      location?: string;
      defaultAddress?: string;
      bio?: string;
      avatarUrl?: string;
      latitude?: number | undefined;
      longitude?: number | undefined;
    } = {};
    for (const field of allowedFields) {
      const value = updateData[field];
      if (typeof value !== "string" && typeof value !== "number") continue;
      if (field === "avatar") safeUpdate.avatarUrl = value as string;
      else if (field === "latitude") safeUpdate.latitude = typeof value === "number" ? value : undefined;
      else if (field === "longitude") safeUpdate.longitude = typeof value === "number" ? value : undefined;
      else (safeUpdate as Record<string, string | number | undefined>)[field] = value;
    }
    const user = await prisma.user.update({ where: { id: userId }, data: safeUpdate });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    invalidateCache(`profile:${userId}`);
    return NextResponse.json({
      user: toClientUser(user),
    });
  } catch (error) {
    console.error("Profile PUT error:", error);
    return NextResponse.json({ error: "Failed to update profile" }, { status: 500 });
  }
}
