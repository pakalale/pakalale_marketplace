import type { Prisma } from "@prisma/client";
import cloudinary, { uploadToCloudinary } from "@/lib/cloudinary";
import { invalidateCache } from "@/lib/cache";
import { prisma } from "@/lib/prisma";
import { ownShop } from "@/lib/shopHome";

/**
 * Shop verification (Phase 5f). The shop sends four photos (NRC front and
 * back, the shop front with its sign, the owner inside) and, if it has them,
 * business papers. Photos are stored as Cloudinary "authenticated" files, so
 * a link alone never opens them: the owner and admins see them only through
 * /api/shops/documents, which signs a short-lived link (decided 16 Dec).
 *
 * `verification_documents` (JSON) keeps the sent set at the top level, where
 * the admin review reads it, and photos not yet sent under `draft`, so a
 * half-done set survives closing the page. Shops that sent the older set
 * (business licence, tax certificate, national ID) keep it as it is.
 */

export const REQUIRED = ["nrcFront", "nrcBack", "shopFront", "ownerInShop"] as const;
export const OPTIONAL = ["papers"] as const;
export type DocKey = (typeof REQUIRED)[number] | (typeof OPTIONAL)[number];
export const DOC_KEYS: DocKey[] = [...REQUIRED, ...OPTIONAL];
const LEGACY = ["businessLicense", "taxCertificate", "nationalId"] as const;

export const DOC_LABEL: Record<DocKey, string> = {
  nrcFront: "NRC, front",
  nrcBack: "NRC, back",
  shopFront: "Shop front with your sign",
  ownerInShop: "You inside the shop",
  papers: "PACRA certificate or council licence",
};

type Docs = Record<string, unknown>;

function asDocs(value: unknown): Docs {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Docs) : {};
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/** Every document link the shop has, sent or draft, old or new: what the document route may open. */
export function documentUrls(value: unknown): string[] {
  const docs = asDocs(value);
  const draft = asDocs(docs.draft);
  const urls = [...LEGACY, ...DOC_KEYS].flatMap((k) => [str(docs[k]), str(draft[k])]).filter((u): u is string => Boolean(u));
  if (Array.isArray(docs.other)) for (const u of docs.other) if (str(u)) urls.push(u as string);
  return urls;
}

/** Whether a set was sent for checking (old or new kind); drafts don't count. */
export function hasSentDocuments(value: unknown): boolean {
  const docs = asDocs(value);
  return [...LEGACY, ...DOC_KEYS].some((k) => Boolean(str(docs[k]))) || (Array.isArray(docs.other) && docs.other.some((u) => Boolean(str(u))));
}

/**
 * Where a shop's check stands. Shop home, My shop and the Verify page all read
 * this, so they can't disagree (spec §11, "Numbers that don't agree").
 */
export function verifyStateOf(row: { status: string; verificationDocuments: unknown; infoRequestedAt: Date | null }): VerifyState {
  if (row.status === "Verified") return "verified";
  if (row.status === "Suspended") return "suspended";
  if (row.status === "Rejected") return "rejected";
  if (row.infoRequestedAt) return "info_requested";
  if (hasSentDocuments(row.verificationDocuments)) return "in_review";
  const draft = asDocs(asDocs(row.verificationDocuments).draft);
  return DOC_KEYS.some((k) => str(draft[k])) ? "editing" : "not_started";
}

/** What an admin needs before verifying: the four photos, or the full older set. */
export function missingForVerify(value: unknown): string[] {
  const docs = asDocs(value);
  const newMissing = REQUIRED.filter((k) => !str(docs[k]));
  if (newMissing.length === 0) return [];
  const legacyMissing = LEGACY.filter((k) => !str(docs[k]));
  if (legacyMissing.length === 0) return [];
  // Report against whichever set the shop started.
  return REQUIRED.some((k) => str(docs[k])) || !LEGACY.some((k) => str(docs[k])) ? newMissing.map((k) => DOC_LABEL[k]) : [...legacyMissing];
}

export type VerifyState = "not_started" | "editing" | "in_review" | "info_requested" | "rejected" | "verified" | "suspended";

export interface VerificationView {
  shopId: string;
  state: VerifyState;
  /** The photo for each kind: what will be sent (draft first, then what was sent before). */
  photos: Record<DocKey, { url: string; isPdf: boolean } | null>;
  sentAt: string | null;
  /** The admin's words, for a request for more or a rejection. */
  message: string | null;
  legacy: boolean;
}

const isPdf = (url: string) => /\/raw\/|\.pdf(\?|$)/i.test(url);

export async function verificationView(ownerId: string): Promise<VerificationView | null> {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const row = await prisma.shop.findUnique({
    where: { id: shop.id },
    select: { status: true, verificationDocuments: true, infoRequestedAt: true, infoRequestMessage: true, rejectedReason: true, suspendedReason: true },
  });
  if (!row) return null;
  const docs = asDocs(row.verificationDocuments);
  const draft = asDocs(docs.draft);
  const sent = hasSentDocuments(docs);
  const last = await prisma.shopVerificationHistory.findFirst({ where: { shopId: shop.id, action: "Submitted" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const photos = Object.fromEntries(
    DOC_KEYS.map((k) => {
      const url = k === "papers" && draft.noPapers ? null : (str(draft[k]) ?? str(docs[k]));
      return [k, url ? { url, isPdf: isPdf(url) } : null];
    }),
  ) as VerificationView["photos"];
  const state = verifyStateOf(row);
  return {
    shopId: shop.id,
    state,
    photos,
    sentAt: sent ? (last?.createdAt.toISOString() ?? null) : null,
    message: state === "rejected" ? row.rejectedReason : state === "info_requested" ? row.infoRequestMessage : state === "suspended" ? row.suspendedReason : null,
    legacy: LEGACY.some((k) => str(docs[k])) && !REQUIRED.some((k) => str(docs[k])),
  };
}

export class VerifyError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

/** Photos can be added while the shop isn't verified, and not while a sent set waits for checking. */
function canEdit(state: VerifyState) {
  return state === "not_started" || state === "editing" || state === "info_requested" || state === "rejected";
}

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 4 * 1024 * 1024;

function sniff(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | "application/pdf" | null {
  if (buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF") return "application/pdf";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

/** Store one photo (or the papers' PDF) privately and put it in the draft. */
export async function addDocument(ownerId: string, key: string, file: File) {
  if (!DOC_KEYS.includes(key as DocKey)) throw new VerifyError("Unknown photo", 400);
  const view = await verificationView(ownerId);
  if (!view) throw new VerifyError("You don't have a shop yet", 404, "NO_SHOP");
  if (!canEdit(view.state)) throw new VerifyError(view.state === "in_review" ? "Your photos are being checked" : "Your shop is already verified", 409);
  if (file.size > MAX_BYTES) throw new VerifyError("That file is too big. Use one under 4 MB.", 400);
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniff(buf);
  if (!type || (type === "application/pdf" && key !== "papers")) throw new VerifyError(key === "papers" ? "Use a photo or a PDF" : "Use a photo (JPG, PNG or WebP)", 400);

  const result = await uploadToCloudinary(buf, {
    folder: `pakalale/verification/${view.shopId}`,
    resourceType: type === "application/pdf" ? "raw" : "image",
    deliveryType: "authenticated",
    filename: `${key}.${type === "application/pdf" ? "pdf" : IMAGE_TYPES[type]}`,
    mimeType: type,
  });

  // Cloudinary returns a signed link that never expires. Store it unsigned so
  // the saved value alone opens nothing; the documents proxy signs per request.
  const stored = result.url.replace(/\/s--[^/]+--\//, "/");

  // Re-read inside the write so two photos sent together both land.
  await prisma.$transaction(async (tx) => {
    const row = await tx.shop.findUnique({ where: { id: view.shopId }, select: { verificationDocuments: true } });
    const docs = asDocs(row?.verificationDocuments);
    const { noPapers: _flag, ...kept } = asDocs(docs.draft);
    void _flag;
    const draft = { ...kept, [key]: stored };
    await tx.shop.update({ where: { id: view.shopId }, data: { verificationDocuments: { ...docs, draft } as Prisma.InputJsonValue } });
  });
  return verificationView(ownerId);
}

/**
 * Take the optional papers out of what will be sent. A flag rather than a
 * delete, so papers sent before don't come back from the sent set.
 */
export async function removePapers(ownerId: string) {
  const view = await verificationView(ownerId);
  if (!view) throw new VerifyError("You don't have a shop yet", 404, "NO_SHOP");
  if (!canEdit(view.state)) throw new VerifyError("These can't be changed now", 409);
  await prisma.$transaction(async (tx) => {
    const row = await tx.shop.findUnique({ where: { id: view.shopId }, select: { verificationDocuments: true } });
    const docs = asDocs(row?.verificationDocuments);
    const { papers: _gone, ...draft } = asDocs(docs.draft);
    void _gone;
    await tx.shop.update({ where: { id: view.shopId }, data: { verificationDocuments: { ...docs, draft: { ...draft, noPapers: true } } as Prisma.InputJsonValue } });
  });
  return verificationView(ownerId);
}

/** Send the set for checking: the draft (over what was sent before) becomes the sent set. */
export async function submitDocuments(ownerId: string) {
  const view = await verificationView(ownerId);
  if (!view) throw new VerifyError("You don't have a shop yet", 404, "NO_SHOP");
  if (!canEdit(view.state)) throw new VerifyError(view.state === "in_review" ? "Your photos are already being checked" : "Your shop is already verified", 409);
  const missing = REQUIRED.filter((k) => !view.photos[k]);
  if (missing.length) throw new VerifyError(`Add ${missing.map((k) => DOC_LABEL[k]).join(", ")}`, 400, "MISSING");

  const row = await prisma.shop.findUnique({ where: { id: view.shopId }, select: { verificationDocuments: true } });
  const docs = asDocs(row?.verificationDocuments);
  const sent: Docs = {};
  // The older set stays alongside, so nothing an admin saw before disappears.
  for (const k of LEGACY) if (str(docs[k])) sent[k] = docs[k];
  if (Array.isArray(docs.other)) sent.other = docs.other;
  for (const k of DOC_KEYS) if (view.photos[k]) sent[k] = view.photos[k]!.url;
  const again = view.state === "rejected" || view.state === "info_requested";

  await prisma.$transaction(async (tx) => {
    await tx.shop.update({
      where: { id: view.shopId },
      data: {
        verificationDocuments: sent as Prisma.InputJsonValue,
        ...(again ? { status: "Pending", rejectedReason: null, verifiedAt: null, infoRequestedAt: null, infoRequestMessage: null } : {}),
      },
    });
    await tx.shopVerificationHistory.create({
      data: { shopId: view.shopId, action: "Submitted", note: view.state === "info_requested" ? "Sent new photos after a request for more" : view.state === "rejected" ? "Sent new photos after a rejection" : "Sent photos for checking" },
    });
  });
  invalidateCache("shops:");
  invalidateCache(`shop:${view.shopId}`);
  return verificationView(ownerId);
}

/**
 * A short-lived signed link for an "authenticated" Cloudinary file, for the
 * document route. Null for anything else (older public uploads).
 */
export function signedDocumentUrl(url: string): string | null {
  const m = url.match(/res\.cloudinary\.com\/[^/]+\/(image|raw)\/authenticated\/(?:s--[^/]+--\/)?(?:v(\d+)\/)?(.+)$/);
  if (!m) return null;
  const [, resourceType, version, rest] = m;
  const publicId = resourceType === "raw" ? rest : rest.replace(/\.[^./]+$/, "");
  const format = resourceType === "raw" ? undefined : rest.match(/\.([^./]+)$/)?.[1];
  return cloudinary.url(publicId, {
    resource_type: resourceType,
    type: "authenticated",
    sign_url: true,
    secure: true,
    ...(version ? { version } : {}),
    ...(format ? { format } : {}),
  });
}
