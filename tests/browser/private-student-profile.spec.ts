import { launch } from "../../src/config/launch";
import { expectFocusRing, pressControl, tabTo, typeAt } from "./keyboard";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { betterAuth } from "better-auth";

import { createDatabase } from "../../src/db/client";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
  inquiries,
  studentAffiliations,
} from "../../src/db/schema";
import { importFixtureData } from "../../src/fixtures/import";
import { loadFixtureSource } from "../../src/fixtures/load";
import { validateFixtureData } from "../../src/fixtures/schema";

const applicationOrigin = "http://127.0.0.1:3100";
const browserAuthSecret = "browser-test-secret-with-at-least-thirty-two-characters";

test("verified student creates and returns to a private profile draft", async ({ page }) => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required for browser profile tests.");
  const connection = createDatabase(databaseUrl);
  const suffix = `${Date.now()}-${test.info().project.name}`;
  const email = `profile-${suffix}@example.test`;
  let userId: string | undefined;
  let inquiryId: string | undefined;

  try {
    await importFixtureData(connection.db, validateFixtureData(await loadFixtureSource()));
    const testAuth = betterAuth({
      baseURL: applicationOrigin,
      secret: browserAuthSecret,
      database: drizzleAdapter(connection.db, {
        provider: "pg",
        schema: {
          user: authUsers,
          session: authSessions,
          account: authAccounts,
          verification: authVerifications,
        },
      }),
      emailAndPassword: { enabled: true },
      advanced: { cookiePrefix: "immxrsive" },
    });
    const signUp = await testAuth.handler(new Request(`${applicationOrigin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: applicationOrigin },
      body: JSON.stringify({
        name: "Browser Profile Student",
        email,
        password: "browser-only-test-password-with-sufficient-length",
      }),
    }));
    expect(signUp.status).toBe(200);
    const body = await signUp.json() as { user: { id: string } };
    userId = body.user.id;
    await connection.db.insert(studentAffiliations).values({
      userId,
      institutionalEmail: `profile-${suffix}@algomau.ca`,
      verifiedAt: new Date(),
    });
    const sessionCookie = signUp.headers.getSetCookie().map(parseCookie)
      .find((cookie) => cookie.name.includes("session_token"));
    if (!sessionCookie) throw new Error("Better Auth did not return a session cookie.");
    await page.context().addCookies([{
      ...sessionCookie, url: applicationOrigin, httpOnly: true, sameSite: "Lax",
    }]);

    await page.goto("/student/profile/edit");
    await expect(page.getByRole("heading", { name: "Shape your professional profile." })).toBeVisible();
    const headline = page.getByLabel("Professional headline");
    await typeAt(page, headline, "Browser-only private XR profile");
    await expectFocusRing(headline);
    await typeAt(page, page.getByRole("textbox", { name: "Public location", exact: true }), "Sault Ste. Marie, ON");
    await typeAt(page, page.getByLabel("Program"), "Computer Science");
    await tabTo(page, page.getByLabel("Student status"));
    await page.keyboard.press("c");
    await expect(page.getByLabel("Student status")).toHaveValue("current");
    await typeAt(page, page.getByLabel("Biography"), "A private profile draft created by the browser suite.");
    await typeAt(page, page.getByRole("combobox", { name: "Skills", exact: true }), "Unity");
    await page.keyboard.press("Enter");
    await pressControl(page, page.getByRole("checkbox", { name: "Internship" }), "Space");
    await pressControl(page, page.getByRole("button", { name: "Create private draft" }));
    await expect(page.getByText("Private draft saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Professional headline"))
      .toHaveValue("Browser-only private XR profile");
    await typeAt(page, page.getByLabel("Professional headline"), "Browser private XR profile updated");
    await pressControl(page, page.getByRole("button", { name: "Save changes" }));
    await expect(page.getByText("Private draft saved.")).toBeVisible();

    const linkedIn = page.getByLabel("LinkedIn URL (staff only)");
    await typeAt(page, linkedIn, "http://linkedin.com/in/synthetic-fixture");
    await pressControl(page, page.getByRole("button", { name: "Save changes" }));
    await expect(linkedIn).toHaveAttribute("aria-invalid", "true");
    await expect(linkedIn).toHaveAccessibleDescription("Enter a complete HTTPS URL.");
    await typeAt(page, linkedIn, "");
    await expect(linkedIn).toHaveValue("");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await page.reload();

    await page.getByLabel("PDF resume").setInputFiles(
      "data/fixtures/r2/resume_clean_single_column.pdf",
    );
    await page.getByRole("button", { name: "Review resume" }).click();
    await expect.poll(() => page.locator("textarea").evaluateAll((elements) =>
      elements.map((element) => (element as HTMLTextAreaElement).value))).toContain(
      "BSc Computer Science - Algoma University",
    );
    await expect.poll(() => page.locator("textarea").evaluateAll((elements) =>
      elements.map((element) => (element as HTMLTextAreaElement).value))).toContain(
      "XR Lab Assistant - Built and tested immersive training prototypes.",
    );
    const applyResume = page.getByRole("button", { name: "Apply approved changes" });
    await applyResume.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Approved resume candidates were saved to your private draft.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Education entry 1"))
      .toHaveValue("BSc Computer Science - Algoma University");
    await expect(page.getByLabel("Experience entry 1"))
      .toHaveValue("XR Lab Assistant - Built and tested immersive training prototypes.");

    const publicSearch = await page.request.get(
      "/api/v1/talent?q=%22Browser%20private%20XR%20profile%20updated%22",
    );
    expect(publicSearch.status()).toBe(200);
    expect(await publicSearch.json()).toMatchObject({ items: [], count: 0 });

    await page.getByRole("radio", { name: /Editorial/ }).check();
    await page.getByRole("radio", { name: /Topographic contours/ }).check();
    const moveSkillsUp = page.getByRole("button", { name: "Move Skills up" });
    await moveSkillsUp.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("checkbox", { name: /^Show availability/ }).check();
    await page.getByRole("checkbox", { name: /^Show location/ }).check();
    await page.getByRole("checkbox", { name: /^Show education/ }).check();
    await page.getByRole("checkbox", { name: /^Show experience/ }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Private draft saved.")).toBeVisible();

    await page.getByRole("link", { name: "Preview saved public profile" }).click();
    await expect(page.getByText("Private preview — not public")).toBeVisible();
    await expect(page.locator("main#profile-content")).toHaveAttribute("data-preset", "editorial");
    await expect(page.locator('[data-media="contours"]')).toBeAttached();
    await expect(page.getByRole("heading", { name: "Browser Profile Student", exact: true }))
      .toBeVisible();
    await expect(page.getByText("Sault Ste. Marie, ON")).toBeVisible();
    await expect(page.getByText("BSc Computer Science - Algoma University")).toBeVisible();
    const previewHeadingIds = await page.getByRole("heading", { level: 2 })
      .evaluateAll((headings) => headings.map((heading) => heading.id));
    expect(previewHeadingIds.indexOf("capabilities-title"))
      .toBeLessThan(previewHeadingIds.indexOf("about-title"));
    const privateResponse = await page.request.get("/api/v1/student/profile/me");
    const privateBody = await privateResponse.json() as { profile: { id: string } };
    const publicId = privateBody.profile.id;
    expect((await page.request.get(`/api/v1/students/${publicId}`)).status()).toBe(404);
    const rejectedInquiry = await page.request.post("/api/v1/inquiries", { data: {
      sourceType: "student", sourceId: publicId, companyName: "Browser Employer",
      contactName: "Browser Contact", contactEmail: "employer@example.test",
      description: "This request must not be accepted for an unpublished profile.",
    } });
    expect(rejectedInquiry.status()).toBe(404);
    await pressControl(page, page.getByRole("link", { name: "Return to editor" }));

    page.once("dialog", (dialog) => dialog.accept());
    await pressControl(page, page.getByRole("button", { name: "Publish profile" }));
    await expect(page.getByText("Profile published. It is now available in public discovery."))
      .toBeVisible();
    const publishedSearch = await page.request.get(
      "/api/v1/talent?q=%22Browser%20private%20XR%20profile%20updated%22",
    );
    expect(await publishedSearch.json()).toMatchObject({
      items: [expect.objectContaining({ id: publicId })], count: 1,
    });
    if (launch.showTalent) {
      await page.goto("/talent");
      await typeAt(page, page.getByRole("searchbox", { name: "Search talent", exact: true }), '"Browser private XR profile updated"');
      await pressControl(page, page.getByRole("button", { name: "Submit talent search" }));
      await pressControl(page, page.getByRole("link", { name: "View Browser Profile Student's profile" }));
      await expect(page).toHaveURL(`/students/${publicId}`);
      await expect(page.locator("main#profile-content")).toHaveAttribute("data-preset", "editorial");
      await expect(page.locator('[data-media="contours"]')).toBeAttached();
      await expect(page.getByRole("heading", { name: "Browser Profile Student", exact: true }))
        .toBeVisible();
      await expect(page.getByRole("link", { name: /employer inquiry for browser profile student/i }))
        .toHaveAttribute("href", `/inquiry/student/${publicId}`);
      await expect(page.getByText(/No public projects are connected/)).toBeVisible();
      await pressControl(page, page.getByRole("link", { name: /employer inquiry for browser profile student/i }));
      await expect(page.getByRole("heading", {
        level: 1, name: "Browser Profile Student", exact: true,
      })).toBeVisible();
      await expect(page.getByRole("form", { name: /employer inquiry about browser profile student/i }))
        .toBeVisible();
      await expect(page.getByLabel(/inquiry description/i))
        .toHaveValue(/Browser private XR profile updated/);
      const contextId = page.getByText(publicId, { exact: true });
      const candidateName = page.getByRole("heading", {
        level: 1, name: "Browser Profile Student", exact: true,
      });
      await expect(contextId).toBeVisible();
      await expect.poll(async () => {
        const [idBox, nameBox] = await Promise.all([
          contextId.boundingBox(),
          candidateName.boundingBox(),
        ]);
        if (!idBox || !nameBox) return false;
        const separatedHorizontally = idBox.x + idBox.width <= nameBox.x;
        const separatedVertically = idBox.y + idBox.height <= nameBox.y;
        return separatedHorizontally || separatedVertically;
      }).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
      await typeAt(page, page.getByLabel(/company name/i), "Browser Employer");
      await typeAt(page, page.getByLabel(/contact name/i), "Browser Contact");
      await typeAt(page, page.getByLabel(/contact email/i), "employer@example.test");
      await typeAt(page, page.getByLabel(/inquiry description/i), "We would like to discuss this student's XR work and an internship opportunity.");
      const submitted = page.waitForResponse((response) =>
        response.url().endsWith("/api/v1/inquiries") && response.request().method() === "POST");
      await pressControl(page, page.getByRole("button", { name: /submit inquiry/i }));
      const response = await submitted;
      expect(response.status()).toBe(201);
      const confirmation = await response.json() as { id: string };
      inquiryId = confirmation.id;
      await expect(page.getByText("Inquiry received")).toBeVisible();
      const [persisted] = await connection.db.select().from(inquiries).where(eq(inquiries.id, inquiryId));
      expect(persisted).toMatchObject({
        studentProfileId: publicId, studentId: null, projectId: null,
        sourceId: publicId, sourceName: "Browser Profile Student", sourceUrl: `/students/${publicId}`,
      });
      // A published flag alone cannot make an unverified account an inquiry source.
      const [affiliation] = await connection.db.select().from(studentAffiliations)
        .where(eq(studentAffiliations.userId, userId));
      await connection.db.delete(studentAffiliations).where(eq(studentAffiliations.userId, userId));
      try {
        const unverified = await page.request.post("/api/v1/inquiries", { data: {
          sourceType: "student", sourceId: publicId, companyName: "Browser Employer",
          contactName: "Browser Contact", contactEmail: "employer@example.test",
          description: "A published profile without verified affiliation must reject this inquiry.",
        } });
        expect(unverified.status()).toBe(404);
        expect(await connection.db.select({ id: inquiries.id }).from(inquiries)
          .where(eq(inquiries.studentProfileId, publicId))).toEqual([{ id: inquiryId }]);
      } finally {
        await connection.db.insert(studentAffiliations).values(affiliation);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
      await page.goBack();
      await expect(page).toHaveURL(`/students/${publicId}`);
    } else {
      expect((await page.goto("/talent"))?.status()).toBe(404);
      expect((await page.goto(`/inquiry/student/${publicId}`))?.status()).toBe(404);
      await page.goto(`/students/${publicId}`);
      await expect(page.getByRole("heading", { name: "Browser Profile Student", exact: true })).toBeVisible();
    }


    await page.goto("/student/profile/edit");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Unpublish profile" }).click();
    await expect(page.getByText("Profile unpublished. Your maintained private data is preserved."))
      .toBeVisible();
    const lateInquiry = await page.request.post("/api/v1/inquiries", { data: {
      sourceType: "student", sourceId: publicId, companyName: "Browser Employer",
      contactName: "Browser Contact", contactEmail: "employer@example.test",
      description: "A formerly published profile must reject a stale inquiry form submission.",
    } });
    expect(lateInquiry.status()).toBe(404);
    expect((await page.request.get(`/api/v1/students/${publicId}`)).status()).toBe(404);
    const unpublishedSearch = await page.request.get(
      "/api/v1/talent?q=%22Browser%20private%20XR%20profile%20updated%22",
    );
    expect(await unpublishedSearch.json()).toMatchObject({ items: [], count: 0 });
    await expect(page.getByLabel("Education entry 1"))
      .toHaveValue("BSc Computer Science - Algoma University");
    if (test.info().project.name === "mobile-390") {
      expect(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(390);
    }
  } finally {
    if (inquiryId) await connection.db.delete(inquiries).where(eq(inquiries.id, inquiryId));
    if (userId) await connection.db.delete(authUsers).where(eq(authUsers.id, userId));
    await connection.client.end();
  }
});

function parseCookie(value: string) {
  const firstSegment = value.split(";", 1)[0];
  const separator = firstSegment.indexOf("=");
  return { name: firstSegment.slice(0, separator), value: firstSegment.slice(separator + 1) };
}
