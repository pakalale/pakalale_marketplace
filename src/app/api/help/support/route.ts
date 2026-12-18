import { NextResponse } from "next/server";
import { getCached, setCache } from "@/lib/cache";
import { supportContact } from "@/lib/adminInsights";

/** The support number for Help and Contact; null until an admin sets it. */
export async function GET() {
  const cached = getCached("support:contact");
  if (cached) return NextResponse.json(cached);
  try {
    const data = await supportContact();
    setCache("support:contact", data, 60_000);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ phone: null });
  }
}
