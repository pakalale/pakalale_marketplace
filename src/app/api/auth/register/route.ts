import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { createEmailToken, normalizeEmail, MIN_PASSWORD_LENGTH, EMAIL_PATTERN } from "@/lib/authTokens";
import { appUrl, emailVerificationEnabled, sendVerificationEmail } from "@/lib/email";
import { safeNextPath } from "@/lib/authRedirect";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { password, firstName, lastName, role, phone, location, shop } = body;
    const email = normalizeEmail(body.email);

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
    }
    if (!email || typeof password !== "string" || !firstName || !lastName || !["customer", "shop_owner"].includes(role)) {
      return NextResponse.json({ error: "All fields are required" }, { status: 400 });
    }
    if (
      role === "shop_owner" &&
      (!shop ||
        typeof shop !== "object" ||
        typeof shop.name !== "string" ||
        !shop.name.trim() ||
        typeof shop.description !== "string" ||
        !shop.description.trim() ||
        typeof shop.locationId !== "string" ||
        !shop.locationId.trim())
    ) {
      return NextResponse.json({ error: "Shop name, description, and a marketplace location are required" }, { status: 400 });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` }, { status: 400 });
    }

    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const verificationRequired = emailVerificationEnabled();
    const verification = verificationRequired ? createEmailToken() : null;
    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash: hashedPassword,
          firstName,
          lastName,
          role: role === "shop_owner" ? "ShopOwner" : "Customer",
          phone: typeof phone === "string" ? phone : "",
          location: typeof location === "string" ? location : "",
          authProvider: "email",
          emailVerifiedAt: verificationRequired ? null : now,
          ...(verification ? { emailVerificationSentAt: now } : {}),
        },
      });

      if (verification) {
        await tx.authToken.create({
          data: {
            userId: user.id,
            purpose: "EmailVerification",
            tokenHash: verification.hash,
            expiresAt: new Date(now.getTime() + 24 * 60 * 60_000),
          },
        });
      }

      let shopData: { id: string; name: string } | null = null;
      if (role === "shop_owner" && shop) {
        const requestedLocation = typeof shop.locationId === "string" ? shop.locationId.trim() : "";
        const locationRecord = requestedLocation
          ? await tx.location.findFirst({
              where: {
                OR: [
                  { slug: requestedLocation },
                  ...(UUID_PATTERN.test(requestedLocation) ? [{ id: requestedLocation }] : []),
                ],
              },
              include: { parent: { include: { parent: true } } },
            })
          : null;
        if (
          !locationRecord ||
          locationRecord.locationType !== "Area" ||
          locationRecord.status !== "Active" ||
          locationRecord.parent?.locationType !== "Cluster" ||
          locationRecord.parent.status !== "Active" ||
          locationRecord.parent.parent?.locationType !== "Province" ||
          locationRecord.parent.parent.status !== "Active"
        ) {
          throw new Error("registration_location_invalid");
        }

        const createdShop = await tx.shop.create({
          data: {
            name: shop.name.trim(),
            description: shop.description,
            ownerId: user.id,
            locationId: locationRecord?.id,
            status: "Pending",
            contactPhone: typeof phone === "string" ? phone : "",
            contactEmail: email,
            contactWhatsapp: typeof phone === "string" ? phone : null,
            specialties: Array.isArray(shop.specialties)
              ? shop.specialties.filter((value: unknown): value is string => typeof value === "string")
              : [],
          },
          select: { id: true, name: true },
        });
        shopData = createdShop;
      }

      if (role === "customer") {
        await tx.notification.createMany({
          data: [
            {
              userId: user.id,
              type: "System",
              title: "Welcome to Pakalale!",
              message: `Hey ${firstName}! Start by browsing shops near you or searching for products. Tap the search bar to get started.`,
              actionUrl: "/customer",
            },
            {
              userId: user.id,
              type: "Shop",
              title: "Discover Nearby Shops",
              message: "Browse verified shops in your area. Find the best deals on products you love.",
              actionUrl: "/markets",
            },
          ],
        });
      } else {
        await tx.notification.create({
          data: {
            userId: user.id,
            type: "System",
            title: "Shop Owner Welcome!",
            message: `Welcome ${firstName}! Your shop is being reviewed. You'll be notified once verified. Start adding products right away.`,
            actionUrl: "/shop",
          },
        });
      }

      return { user, shopData };
    });

    const { user, shopData } = result;
    if (shopData) {
      invalidateCache("shops:");
      invalidateCache("loc:");
    }

    if (verification) {
      const verifyUrl = new URL(`${appUrl(request)}/verify-email`);
      verifyUrl.searchParams.set("token", verification.token);
      const next = safeNextPath(body.next);
      if (next) verifyUrl.searchParams.set("next", next);
      await sendVerificationEmail(user.email, user.firstName, verifyUrl.toString());
    }


    return NextResponse.json(
      {
        message: "Account created successfully",
        verificationRequired,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
        },
        shop: shopData ? { id: shopData.id, name: shopData.name } : null,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "registration_location_invalid") {
      return NextResponse.json({ error: "Select an active location under a cluster and province" }, { status: 400 });
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }
    console.error("Registration error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
