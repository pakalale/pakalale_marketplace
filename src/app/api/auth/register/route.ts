import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { createEmailToken, normalizeEmail, MIN_PASSWORD_LENGTH, EMAIL_PATTERN } from "@/lib/authTokens";
import { appUrl, emailVerificationEnabled, sendVerificationEmail } from "@/lib/email";
import { safeNextPath } from "@/lib/authRedirect";

import { MARKET_WHERE } from "@/lib/markets";

/** "Dee Classic" → ["Dee", "Classic"]; one word leaves the last name empty. */
function splitName(name: string): [string, string] {
  const parts = name.trim().replace(/\s+/g, " ").split(" ");
  return [parts[0] ?? "", parts.slice(1).join(" ")];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { password, role, phone, shop } = body;
    const email = normalizeEmail(body.email);
    // The redesigned form asks for one "Your name"; older clients send both parts.
    const [firstName, lastName] = typeof body.name === "string"
      ? splitName(body.name)
      : [typeof body.firstName === "string" ? body.firstName.trim() : "", typeof body.lastName === "string" ? body.lastName.trim() : ""];
    let location = typeof body.location === "string" ? body.location : "";

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
    }
    if (!firstName) return NextResponse.json({ error: "Enter your name" }, { status: 400 });
    if (firstName.length > 60 || lastName.length > 60) return NextResponse.json({ error: "Use a shorter name" }, { status: 400 });
    if (!email || typeof password !== "string" || !["customer", "shop_owner"].includes(role)) {
      return NextResponse.json({ error: "All fields are required" }, { status: 400 });
    }
    // Nearest market: saved as its slug, which the Near me feed reads.
    if (typeof body.marketSlug === "string" && body.marketSlug) {
      const market = await prisma.location.findFirst({ where: { ...MARKET_WHERE, slug: body.marketSlug }, select: { slug: true } });
      if (!market) return NextResponse.json({ error: "Pick a market from the list" }, { status: 400 });
      location = market.slug;
    }
    // A seller can sign up first and open the shop in the next steps
    // (/shop/open). Older clients still send the shop with the account.
    if (
      role === "shop_owner" && shop !== undefined && shop !== null &&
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
          phone: typeof phone === "string" ? phone.trim().slice(0, 20) : "",
          location,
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
      if (role === "shop_owner" && shop && typeof shop === "object") {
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
            title: "Welcome to Pakalale",
            message: shopData
              ? `Welcome ${firstName}! Your shop is open. Add products so buyers can order.`
              : `Welcome ${firstName}! Open your shop to start selling.`,
            actionUrl: shopData ? "/shop/products/new" : "/shop/open",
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
