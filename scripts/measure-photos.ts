/**
 * Fills the media table for photos uploaded before it existed: asks Cloudinary
 * for each post's and product's photo size and main colour. Nothing is uploaded
 * again, and photos already measured are skipped, so it is safe to run twice.
 *
 *   npx tsx scripts/measure-photos.ts          (shows what it would measure)
 *   npx tsx scripts/measure-photos.ts --yes    (saves the sizes)
 */
import "dotenv/config";
import cloudinary from "../src/lib/cloudinary";
import { isPlainCloudinaryImage } from "../src/lib/cdnImage";
import { mainColour } from "../src/lib/cloudinary";
import { saveMedia } from "../src/lib/media";
import { prisma } from "../src/lib/prisma";

/** ".../upload/v123/pakalale/demo/shoe.jpg" → "pakalale/demo/shoe" */
function publicId(url: string): string | null {
  if (!isPlainCloudinaryImage(url) || url.split("/")[3] !== process.env.CLOUDINARY_CLOUD_NAME) return null;
  const match = url.match(/\/image\/upload\/(?:v\d+\/)?(.+)\.[a-z0-9]+$/i);
  return match ? decodeURIComponent(match[1]) : null;
}

async function main() {
  const [posts, products, measured] = await Promise.all([
    prisma.feedPost.findMany({ select: { imagesUrl: true } }),
    prisma.product.findMany({ select: { imagesUrl: true } }),
    prisma.media.findMany({ select: { url: true } }),
  ]);
  const done = new Set(measured.map((m) => m.url));
  const urls = [...new Set([...posts, ...products].flatMap((row) => row.imagesUrl))].filter((url) => !done.has(url));
  const todo = urls.flatMap((url) => {
    const id = publicId(url);
    return id ? [{ url, id }] : [];
  });
  console.log(`${done.size} already measured, ${todo.length} to measure, ${urls.length - todo.length} not our Cloudinary photos (skipped)`);
  if (!process.argv.includes("--yes")) return;

  let saved = 0;
  const queue = [...todo];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        const info = await cloudinary.api.resource(next.id, { colors: true });
        await saveMedia(next.url, info.width, info.height, mainColour(info.colors));
        saved += 1;
      } catch (error) {
        console.error(`skipped ${next.id}:`, (error as { error?: { message?: string } }).error?.message ?? error);
      }
    }
  };
  // A few at a time: Cloudinary limits how often its admin API is asked.
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log(`measured ${saved} of ${todo.length}`);
}

main().finally(() => prisma.$disconnect());
