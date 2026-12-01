import { expect, test, vi } from "vitest";
import TalentPage from "@/app/talent/page";
import ProjectsPage from "@/app/projects/page";
import PartnersPage from "@/app/partners/page";
import PartnerPage from "@/app/partners/[companyId]/page";
import StudentInquiryPage from "@/app/inquiry/student/[studentId]/page";
import PartnerInquiry from "@/app/inquiry/partner/[companyId]/page";
import robots from "@/app/robots";

vi.mock("server-only", () => ({}));
vi.mock("@/db/runtime", () => ({
  getRuntimeDatabase() { throw new Error("Hidden routes must return before reading the database"); },
}));

test("hidden routes throw Next's 404 without fetching public records", async () => {
  for (const route of [
    TalentPage({ searchParams: Promise.resolve({}) }),
    ProjectsPage({ searchParams: Promise.resolve({}) }),
    PartnersPage(),
    PartnerPage({ params: Promise.resolve({ companyId: "unavailable" }) }),
    StudentInquiryPage({ params: Promise.resolve({ studentId: "S01" }) }),
    PartnerInquiry({ params: Promise.resolve({ companyId: "unavailable" }) }),
  ]) {
    await expect(route).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  }
});

test("robots excludes hidden pathways but allows individual project pages", () => {
  expect(robots().rules).toMatchObject({
    allow: "/",
    disallow: expect.arrayContaining(["/talent", "/projects$", "/partners", "/inquiry/student/", "/inquiry/partner/"]),
  });
});
