import sharp from "sharp";
import { createHash } from "node:crypto";
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Project screenshots and story images may move; profile photos always stay still. */
export const ANIMATED_IMAGE_KINDS = ["project_screenshot", "article_cover", "article_inline"] as const;
export const MAX_ANIMATION_FRAMES = 300;
const MAX_ANIMATION_PIXELS = 200_000_000;
type ImageKind = "avatar" | "article_cover" | "article_inline" | "project_screenshot" | "featured_person";
export function allowsAnimation(kind: ImageKind) {
  return (ANIMATED_IMAGE_KINDS as readonly string[]).includes(kind);
}
export async function processImage(bytes: Buffer, kind: ImageKind, position: "centre" | "north" | "south" | "east" | "west" = "centre") {
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error("Use an image up to 8 MB.");
  const probe = await sharp(bytes, { limitInputPixels: 40_000_000, animated: false }).metadata();
  if (!["jpeg", "png", "webp", "gif"].includes(probe.format || "")) throw new Error("Use a JPG, PNG, WebP or GIF image.");
  const frames = probe.pages ?? 1;
  const animated = frames > 1 && allowsAnimation(kind);
  if (animated && (frames > MAX_ANIMATION_FRAMES || (probe.width ?? 0) * (probe.pageHeight ?? probe.height ?? 0) * frames > MAX_ANIMATION_PIXELS)) {
    throw new Error("Use a shorter or smaller animation.");
  }
  // Animated GIF/WebP become animated WebP; anything else (including animations on profile photos) keeps its first frame.
  const image = sharp(bytes, { limitInputPixels: 40_000_000, animated });
  const resized = kind === "avatar" || kind === "featured_person"
    ? image.rotate().resize({ width: 512, height: 512, fit: "cover", position })
    : (animated ? image : image.rotate()).resize({ width: kind === "project_screenshot" ? (animated ? 1280 : 1920) : kind === "article_cover" ? 1600 : 1400, withoutEnlargement: true });
  const result = await resized.webp({ quality: animated ? 75 : 84, ...(animated ? { loop: 0, effort: 4 } : {}) }).toBuffer({ resolveWithObject: true });
  if (result.data.length > MAX_IMAGE_BYTES) throw new Error("Use a shorter or smaller animation.");
  // Sharp strips metadata by default; never use keepMetadata/withMetadata here.
  const height = animated ? (result.info.pageHeight ?? result.info.height) : result.info.height;
  return { bytes: result.data, mime: "image/webp", width: result.info.width, height, byteSize: result.data.length, sha256: createHash("sha256").update(result.data).digest("hex") };
}
