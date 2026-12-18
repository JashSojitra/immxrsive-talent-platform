/**
 * Checks a running platform (any host, e.g. the container) for the parts that differ from Vercel:
 * image upload and thumbnail (sharp), resume PDF extraction (pdfjs), and verification email.
 *
 *   PLATFORM_URL=http://localhost:3000 DATABASE_URL=<same database the app uses> \
 *   BETTER_AUTH_SECRET=<same secret the app uses> npx tsx scripts/check-container.ts
 *
 * Set PUBLIC_ORIGIN to the app's BETTER_AUTH_URL when it differs from PLATFORM_URL (e.g. an HTTPS address).
 * It creates one throwaway user (removed again at the end). Use a test database, never production.
 * Optional: MAIL_CHECK_URL = a URL that returns the captured mail as text (a local SMTP catcher's API
 * or a stand-in Resend endpoint), to confirm the verification email left the app. EXPECT_FROM additionally
 * checks the captured message's sender address.
 */
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { createDatabase } from "../src/db/client";
import { assertSafeMigrationTarget } from "../src/db/safety";
import { authAccounts, authSessions, authUsers, authVerifications, mediaAssets, studentAffiliations, studioRoles } from "../src/db/schema";

const base = (process.env.PLATFORM_URL ?? "http://localhost:3000").replace(/\/$/, "");
// The app's public address (its BETTER_AUTH_URL). Differs from PLATFORM_URL when the check talks to the container
// directly while the app is configured for its HTTPS address.
const origin = (process.env.PUBLIC_ORIGIN ?? base).replace(/\/$/, "");
const databaseUrl = process.env.DATABASE_URL; const secret = process.env.BETTER_AUTH_SECRET;
if (!databaseUrl || !secret) throw new Error("DATABASE_URL and BETTER_AUTH_SECRET (the app's own values) are required.");
assertSafeMigrationTarget({ migrationDatabaseUrl: databaseUrl }); // refuses the production database

const results: Array<[string, boolean, string]> = [];
const check = (name: string, ok: boolean, detail: string) => { results.push([name, ok, detail]); console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`); };
const { client, db } = createDatabase(databaseUrl);
const suffix = Date.now();
let userId: string | undefined;

/** A one-page PDF with a skills, education and links section, built by hand so no PDF tool is needed. */
function resumePdf() {
  const lines = ["Container Check", "SKILLS", "Unity, Blender, Python", "EDUCATION", "Algoma University, BSc Computer Science", "https://github.com/immxrsive-example"];
  const text = lines.map((l, i) => `BT /F1 12 Tf 72 ${720 - i * 24} Td (${l}) Tj ET`).join("\n");
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let pdf = "%PDF-1.4\n"; const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

try {
  // A session exactly as the app issues it (same database, same secret, same cookie prefix).
  const auth = betterAuth({ baseURL: origin, secret, database: drizzleAdapter(db, { provider: "pg", schema: { user: authUsers, session: authSessions, account: authAccounts, verification: authVerifications } }), emailAndPassword: { enabled: true }, advanced: { cookiePrefix: "immxrsive" } });
  const signUp = await auth.handler(new Request(`${origin}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: "Container Check", email: `container-check-${suffix}@example.test`, password: `container-check-password-${suffix}` }) }));
  if (signUp.status !== 200) throw new Error(`Could not create the check user (${signUp.status}).`);
  userId = ((await signUp.json()) as { user: { id: string } }).user.id;
  const cookie = signUp.headers.getSetCookie().map(c => c.split(";")[0]).filter(c => c.includes("session_token")).join("; ");
  const headers = { Cookie: cookie, Origin: origin };

  // 1. Verification email through whichever EMAIL_PROVIDER the app is configured with.
  const verify = await fetch(`${base}/api/v1/student/verification/request`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ email: `container-check-${suffix}@algomau.ca` }) });
  let mailDetail = `request answered ${verify.status}`;
  let mailOk = verify.ok;
  if (process.env.MAIL_CHECK_URL) {
    await new Promise(r => setTimeout(r, 1500));
    const captured = await (await fetch(process.env.MAIL_CHECK_URL)).text();
    const arrived = captured.includes(`container-check-${suffix}@algomau.ca`);
    mailOk &&= arrived; mailDetail += arrived ? ", message captured by the receiving server" : ", but no message was captured";
    // EXPECT_FROM: the sender address the captured message must carry (e.g. AFFILIATION_EMAIL_FROM's address).
    const expectFrom = process.env.EXPECT_FROM;
    if (expectFrom && arrived) { const fromOk = captured.includes(expectFrom); mailOk &&= fromOk; mailDetail += fromOk ? `, sent from ${expectFrom}` : `, but not from ${expectFrom}`; }
  }
  check("Verification email", mailOk, mailDetail);

  // 2. Resume PDF extraction (pdfjs worker inside the standalone build).
  await db.insert(studentAffiliations).values({ userId, institutionalEmail: `container-check-${suffix}@algomau.ca`, verifiedAt: new Date() });
  const form = new FormData(); form.append("resume", new Blob([resumePdf()], { type: "application/pdf" }), "resume.pdf");
  const resume = await fetch(`${base}/api/v1/student/profile/resume/extract`, { method: "POST", headers, body: form });
  const extracted = resume.ok ? await resume.json() as { candidates: { unsupportedSkills: string[]; education: Array<{ value: string }>; links: Array<{ url: string }> } } : null;
  const found = extracted ? [...extracted.candidates.unsupportedSkills, ...extracted.candidates.education.map(e => e.value), ...extracted.candidates.links.map(l => l.url)] : [];
  check("Resume PDF extraction", Boolean(extracted && found.some(v => /Blender/.test(v)) && found.some(v => /Algoma/.test(v))), resume.ok ? `found ${found.join(" | ")}` : `answered ${resume.status} ${await resume.text()}`);

  // 3. Image upload (sharp) and its thumbnail; bytes are stored in the database, not on a host's disk.
  await db.insert(studioRoles).values({ userId, role: "xr_admin" });
  const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 40, g: 120, b: 200 } } }).png().toBuffer();
  const upload = await fetch(`${base}/api/media`, { method: "POST", headers: { ...headers, "Content-Type": "image/png", "x-media-kind": "article_cover" }, body: png });
  const media = upload.ok ? await upload.json() as { id: string; width: number; height: number } : null;
  check("Image upload (sharp)", Boolean(media), media ? `stored ${media.width}x${media.height} as ${media.id}` : `answered ${upload.status} ${await upload.text()}`);
  if (media) {
    const [row] = await db.select({ bytes: mediaAssets.bytes }).from(mediaAssets).where(eq(mediaAssets.id, media.id));
    check("Upload stored in the database", Boolean(row?.bytes?.length), `${row?.bytes?.length ?? 0} bytes in media_assets`);
    const thumb = await fetch(`${base}/media/${media.id}?variant=directory`, { headers });
    const meta = thumb.ok ? await sharp(Buffer.from(await thumb.arrayBuffer())).metadata() : null;
    check("Thumbnail", Boolean(meta && thumb.headers.get("content-type") === "image/webp" && (meta.width ?? 0) <= 640), meta ? `${thumb.headers.get("content-type")} ${meta.width}x${meta.height}` : `answered ${thumb.status}`);
    await db.delete(mediaAssets).where(eq(mediaAssets.id, media.id));
  }
} finally {
  if (userId) {
    await db.delete(studioRoles).where(eq(studioRoles.userId, userId)).catch(() => {});
    await db.delete(studentAffiliations).where(eq(studentAffiliations.userId, userId)).catch(() => {});
    await db.delete(authSessions).where(eq(authSessions.userId, userId)).catch(() => {});
    await db.delete(authAccounts).where(eq(authAccounts.userId, userId)).catch(() => {});
    await db.delete(authUsers).where(eq(authUsers.id, userId)).catch(() => {});
  }
  await client.end();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
