import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PostView } from "@/components/post/PostView";
import { prisma } from "@/lib/prisma";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadPost(id: string) {
  if (!UUID.test(id)) return null;
  return prisma.feedPost.findUnique({
    where: { id },
    select: {
      id: true,
      content: true,
      imagesUrl: true,
      author: { select: { firstName: true, lastName: true, role: true, shops: { take: 1, select: { name: true } } } },
    },
  });
}

/** Shared links show who posted, the first words and the first photo. */
export async function generateMetadata({ params }: { params: Promise<{ postId: string }> }): Promise<Metadata> {
  const post = await loadPost((await params).postId);
  if (!post) return { title: "Post · Pakalale" };
  const who = post.author.role === "ShopOwner" ? post.author.shops[0]?.name : `${post.author.firstName} ${post.author.lastName}`.trim();
  const title = `${who || "Pakalale"} on Pakalale`;
  const description = post.content.slice(0, 160);
  const images = post.imagesUrl[0] ? [{ url: post.imagesUrl[0] }] : undefined;
  return { title, description, openGraph: { title, description, images, type: "article" }, twitter: { card: images ? "summary_large_image" : "summary", title, description } };
}

/** A post with its comments, public to everyone. */
export default async function PostPage({ params }: { params: Promise<{ postId: string }> }) {
  const post = await loadPost((await params).postId);
  if (!post) notFound();
  return (
    <Suspense>
      <PostView postId={post.id} />
    </Suspense>
  );
}
