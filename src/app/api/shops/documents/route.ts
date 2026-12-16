import { NextRequest, NextResponse } from "next/server";
import cloudinary from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { documentUrls, signedDocumentUrl } from "@/lib/shopVerification";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sniffContentType(buf: Buffer, headerType: string | null, url: string): string {
  if (buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF") {
    return "application/pdf";
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  if (headerType && headerType !== "application/octet-stream") {
    return headerType;
  }
  if (/\.pdf(\?|$)/i.test(url)) return "application/pdf";
  if (/\.png(\?|$)/i.test(url)) return "image/png";
  if (/\.(jpe?g)(\?|$)/i.test(url)) return "image/jpeg";
  if (/\.webp(\?|$)/i.test(url)) return "image/webp";
  return "application/octet-stream";
}

function parseCloudinaryAssetUrl(docUrl: string): {
  resourceType: "image" | "raw" | "video";
  deliveryType: "upload" | "authenticated" | "private";
  publicIdWithExt: string;
} | null {
  try {
    const parsed = new URL(docUrl);
    if (!parsed.hostname.includes("cloudinary.com")) return null;
    const match = parsed.pathname.match(/\/(image|raw|video)\/(upload|authenticated|private)\/(.+)$/);
    if (!match) return null;

    const resourceType = match[1] as "image" | "raw" | "video";
    const deliveryType = match[2] as "upload" | "authenticated" | "private";
    let rest = decodeURIComponent(match[3]);

    // Strip any transformation segments before the version segment (e.g. q_auto,f_auto/v1234/...).
    const versionIdx = rest.search(/(?:^|\/)v\d+\//);
    if (versionIdx !== -1) {
      rest = rest.slice(versionIdx).replace(/^\/?v\d+\//, "");
    }

    return { resourceType, deliveryType, publicIdWithExt: rest };
  } catch {
    return null;
  }
}

function documentFetchOptions(range: string | null, ifRange: string | null): RequestInit {
  const headers = new Headers();
  if (range) headers.set("Range", range);
  if (ifRange) headers.set("If-Range", ifRange);
  return { headers };
}

async function fetchDocumentWithCloudinaryFallback(
  docUrl: string,
  range: string | null,
  ifRange: string | null
): Promise<Response> {
  const options = documentFetchOptions(range, ifRange);
  const res = await fetch(docUrl, options);
  if (res.ok) return res;

  // Cloudinary blocks direct CDN PDF/raw delivery (401 deny/ACL failure) unless
  // fetched via a signed private_download_url against api.cloudinary.com.
  const parsed = parseCloudinaryAssetUrl(docUrl);
  if (!parsed) return res;

  const { resourceType, deliveryType, publicIdWithExt } = parsed;
  const extMatch = publicIdWithExt.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : "";
  const strippedId = publicIdWithExt.replace(/\.[^.]+$/, "");
  const expiresAt = Math.floor(Date.now() / 1000) + 120;

  const candidates: Array<{ publicId: string; format: string }> =
    resourceType === "raw"
      ? [
          // Raw Cloudinary assets store the extension inside public_id and expect empty format.
          { publicId: publicIdWithExt, format: "" },
          ...(ext ? [{ publicId: strippedId, format: ext }] : []),
        ]
      : [
          { publicId: strippedId, format: ext },
          ...(ext ? [{ publicId: publicIdWithExt, format: "" }] : []),
        ];

  for (const candidate of candidates) {
    try {
      const signedUrl = cloudinary.utils.private_download_url(
        candidate.publicId,
        candidate.format,
        {
          resource_type: resourceType,
          type: deliveryType,
          expires_at: expiresAt,
        }
      );
      const signedRes = await fetch(signedUrl, options);
      if (signedRes.ok) return signedRes;
    } catch {
      // Try next candidate
    }
  }

  // Last resort for extensionless image/raw assets: inspect exact public_id & format via Admin API.
  if (!ext) {
    try {
      const info = await cloudinary.api.resource(publicIdWithExt, {
        resource_type: resourceType,
        type: deliveryType,
      });
      if (info?.public_id) {
        const signedUrl = cloudinary.utils.private_download_url(
          info.public_id,
          resourceType === "raw" ? "" : info.format || "",
          {
            resource_type: resourceType,
            type: deliveryType,
            expires_at: expiresAt,
          }
        );
        const signedRes = await fetch(signedUrl, options);
        if (signedRes.ok) return signedRes;
      }
    } catch {
      // Fall through to original error response
    }
  }

  return res;
}

async function createStreamedDocumentResponse(
  upstream: Response,
  docUrl: string,
  download: boolean,
  range: string | null
): Promise<NextResponse> {
  const reader = upstream.body?.getReader();
  let firstChunk: Uint8Array | undefined;
  let done = true;

  if (reader) {
    const first = await reader.read();
    firstChunk = first.value;
    done = first.done;
  }

  const rangeStartsAtBeginning = !range || /^bytes=0-/.test(range);
  const prefix = rangeStartsAtBeginning && firstChunk ? Buffer.from(firstChunk) : Buffer.alloc(0);
  const contentType = sniffContentType(
    prefix,
    upstream.headers.get("content-type"),
    docUrl
  );
  const extension =
    contentType === "application/pdf"
      ? "pdf"
      : contentType.startsWith("image/")
      ? contentType.split("/")[1].replace("jpeg", "jpg")
      : "bin";
  let firstChunkPending = Boolean(firstChunk);
  const body = reader
    ? new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (firstChunkPending) {
            firstChunkPending = false;
            if (firstChunk) controller.enqueue(firstChunk);
            return;
          }
          if (done) {
            controller.close();
            return;
          }

          try {
            const next = await reader.read();
            if (next.done) {
              done = true;
              controller.close();
            } else {
              controller.enqueue(next.value);
            }
          } catch (error) {
            controller.error(error);
          }
        },
        cancel(reason) {
          return reader.cancel(reason);
        },
      })
    : null;
  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="verification-document.${extension}"`,
    "Cache-Control": "private, no-store",
  });

  for (const header of ["content-range", "accept-ranges", "etag", "last-modified"]) {
    const value = upstream.headers.get(header);
    if (value) headers.set(header, value);
  }
  if (!upstream.headers.get("content-encoding")) {
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers.set("content-length", contentLength);
  }

  return new NextResponse(body, { status: upstream.status, headers });
}

/**
 * Authenticated document proxy for shop verification files.
 * Allows only the shop owner or an admin to view/open/download documents
 * registered on that shop (prevents SSRF and fixes inline PDF/image viewing).
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const shopId = searchParams.get("shopId");
    const docUrl = searchParams.get("url");
    const download = searchParams.get("download") === "1";

    if (!shopId || !docUrl || !UUID_PATTERN.test(shopId)) {
      return NextResponse.json({ error: "Valid shopId and url are required" }, { status: 400 });
    }

    const shop = await prisma.shop.findUnique({
      where: { id: shopId },
      select: { ownerId: true, verificationDocuments: true },
    });
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const isOwner = shop.ownerId === session.id;
    if (session.role !== "admin" && !isOwner) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const allowedUrls = documentUrls(shop.verificationDocuments);
    if (!allowedUrls.includes(docUrl)) {
      return NextResponse.json({ error: "Document not found on shop" }, { status: 404 });
    }

    const range = request.headers.get("range");
    const ifRange = request.headers.get("if-range");
    // Private (authenticated) uploads open only through a freshly signed link.
    const signed = signedDocumentUrl(docUrl);
    const upstream = signed ? await fetch(signed, documentFetchOptions(range, ifRange)) : await fetchDocumentWithCloudinaryFallback(docUrl, range, ifRange);
    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Could not retrieve document (${upstream.status})` },
        { status: 502 }
      );
    }

    return createStreamedDocumentResponse(upstream, docUrl, download, range);
  } catch (error) {
    console.error("Shop document proxy error:", error);
    return NextResponse.json({ error: "Failed to load document" }, { status: 500 });
  }
}
