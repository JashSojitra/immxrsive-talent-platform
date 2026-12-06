import sharp from "sharp";
import { and, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { getRuntimeDatabase } from "@/db/runtime";
import { adminIdentity } from "@/admin/service";
import { publicArticleVisibility } from "@/updates/story-visibility";
import { articles, articleStudents, mediaAssets, studentProfiles } from "@/db/schema";
import { adminProjectDetails, projectScreenshots, projects } from "@/db/schema";
import { getAuthenticatedRequestUser } from "@/auth/server";
import { authorizeScreenshots } from "@/projects/screenshots";
export const runtime = "nodejs";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });
  const [m] = await getRuntimeDatabase().select().from(mediaAssets).where(eq(mediaAssets.id, id));
  if (!m) return new Response(null, { status: 404 });
  let screenshotPublic = false;
  if (m.kind === "project_screenshot") {
    const db = getRuntimeDatabase();
    const [link] = await db.select({ projectId: projects.id, publication: projects.publicationStatus, mode: projects.managementMode, lifecycle: adminProjectDetails.lifecycle }).from(projectScreenshots).innerJoin(projects, eq(projects.id, projectScreenshots.projectId)).leftJoin(adminProjectDetails, eq(adminProjectDetails.projectId, projects.id)).where(and(eq(projectScreenshots.mediaId, id), isNull(projects.deletedAt)));
    if (!link) return new Response(null, { status: 404 });
    screenshotPublic = link.publication === "published" && (link.mode !== "ADMIN_MANAGED" || link.lifecycle === "published");
    if (!screenshotPublic) {
      const actor = await getAuthenticatedRequestUser(request);
      if (!actor) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
      try { await db.transaction(tx => authorizeScreenshots(tx, link.projectId, actor.id, false)); } catch { return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } }); }
    }
  }
  let storyPhotoPublic = false;
  if (m.kind === "featured_person") {
    const db = getRuntimeDatabase();
    const [story] = await db.select({ id: articles.id }).from(articles)
      .leftJoin(studentProfiles, eq(studentProfiles.id, articles.studentProfileId))
      .where(and(eq(articles.featuredPersonMediaId, id), eq(articles.category, "student_success"),
        publicArticleVisibility, or(isNull(studentProfiles.id), eq(studentProfiles.publicationStatus, "unpublished")))).limit(1);
    const [tag] = await db.select({ id: articles.id }).from(articleStudents).innerJoin(articles, eq(articles.id, articleStudents.articleId)).leftJoin(studentProfiles, eq(studentProfiles.id, articles.studentProfileId)).where(and(eq(articleStudents.mediaId, id), publicArticleVisibility)).limit(1);
    storyPhotoPublic = Boolean(story || tag);
    if (!storyPhotoPublic) {
      const actor = await getAuthenticatedRequestUser(request);
      if (!actor) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
      try { await adminIdentity(db, actor.id); }
      catch { return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } }); }
    }
  }
  const searchParams = new URL(request.url).searchParams;
  const thumbnail = searchParams.get("variant") === "directory";
  // "still" serves the first frame, for viewers who prefer reduced motion.
  const still = thumbnail && searchParams.get("still") === "1";
  if (thumbnail && m.kind !== "avatar" && m.kind !== "project_screenshot" && m.kind !== "article_cover") {
    return new Response(null, { status: 404 });
  }
  const etag = `"${m.sha256}${thumbnail ? still ? "-directory-still-v2" : "-directory-v2" : ""}"`;
  const headers = { "Content-Type": thumbnail ? "image/webp" : m.mime, ETag: etag, "Cache-Control": (m.kind === "project_screenshot" || m.kind === "featured_person") ? (screenshotPublic || storyPhotoPublic) ? "public, max-age=0, must-revalidate" : "private, no-store" : "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" };
  if (request.headers.get("if-none-match")?.split(",").map(v => v.trim().replace(/^W\//, "")).includes(etag)) return new Response(null, { status: 304, headers });
  if (thumbnail) {
    try {
      const size = m.kind === "avatar" ? 128 : 640;
      const animated = !still && m.kind !== "avatar" && ((await sharp(m.bytes, { animated: false }).metadata()).pages ?? 1) > 1;
      const source = sharp(m.bytes, { limitInputPixels: 40_000_000, animated });
      const bytes = await (animated ? source : source.rotate())
        .resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality: 75, ...(animated ? { loop: 0 } : {}) }).toBuffer();
      return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Length": String(bytes.length) } });
    } catch {
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
  }
  return new Response(new Uint8Array(m.bytes), { headers: { ...headers, "Content-Length": String(m.byteSize) } });
}
