import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Context = { params: Promise<{ postId: string }> };

/** Bookmark a post for the Posts tab on the Saved page. Saving twice is fine. */
export async function POST(request: NextRequest, { params }: Context) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Sign in to save posts", code: "AUTH_REQUIRED" }, { status: 401 });
  const { postId } = await params;
  if (!UUID_PATTERN.test(postId)) return NextResponse.json({ error: "Post not found" }, { status: 404 });
  try {
    const post = await prisma.feedPost.findUnique({ where: { id: postId }, select: { id: true } });
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    await prisma.savedPost.upsert({
      where: { userId_postId: { userId: session.id, postId } },
      create: { userId: session.id, postId },
      update: {},
    });
    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Save post error:", error);
    return NextResponse.json({ error: "Couldn't save the post" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Sign in to save posts", code: "AUTH_REQUIRED" }, { status: 401 });
  const { postId } = await params;
  if (!UUID_PATTERN.test(postId)) return NextResponse.json({ error: "Post not found" }, { status: 404 });
  try {
    await prisma.savedPost.deleteMany({ where: { userId: session.id, postId } });
    return NextResponse.json({ saved: false });
  } catch (error) {
    console.error("Unsave post error:", error);
    return NextResponse.json({ error: "Couldn't remove the post from Saved" }, { status: 500 });
  }
}
