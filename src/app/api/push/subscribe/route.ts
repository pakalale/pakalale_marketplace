import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pushEndpointSchema, pushSubscriptionSchema } from "@/lib/pushSubscription";
import { getSessionUser } from "@/lib/session";

const MAX_DEVICES = 10;

/** Save this device for the signed-in user. */
export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

    const parsed = pushSubscriptionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });

    const { endpoint, keys } = parsed.data;
    const device = {
      userId: session.id,
      p256dh: keys.p256dh,
      auth: keys.auth,
      userAgent: request.headers.get("user-agent")?.slice(0, 255) ?? null,
    };
    // A known endpoint moves to the current user: on a shared phone, the last
    // person's notifications must stop when someone else signs in.
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, ...device },
      update: device,
    });

    const extra = await prisma.pushSubscription.findMany({
      where: { userId: session.id },
      orderBy: { updatedAt: "desc" },
      skip: MAX_DEVICES,
      select: { id: true },
    });
    if (extra.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map(({ id }) => id) } } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Push subscribe error:", error);
    return NextResponse.json({ error: "Could not turn on notifications" }, { status: 500 });
  }
}

/**
 * Forget this device. It works without a session because it also runs at logout
 * and after a session expires. The endpoint is a long random address known only
 * to the device and us, so having it is proof enough.
 */
export async function DELETE(request: NextRequest) {
  try {
    const parsed = pushEndpointSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });

    await prisma.pushSubscription.deleteMany({ where: { endpoint: parsed.data.endpoint } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Push unsubscribe error:", error);
    return NextResponse.json({ error: "Could not turn off notifications" }, { status: 500 });
  }
}
