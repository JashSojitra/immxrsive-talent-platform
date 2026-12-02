import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import RootLayout from "@/app/layout";

vi.mock("next/font/google", () => ({
  Mona_Sans: vi.fn(() => ({ variable: "mona-variable" })),
  Jersey_10: vi.fn(() => ({ variable: "jersey-variable" })),
  Martian_Mono: vi.fn(() => ({ variable: "martian-variable" })),
}));
vi.mock("@/components/brand/BrandLogo", () => ({ ProjectDisclaimer: () => null }));
vi.mock("@/components/layout/SiteHeader", () => ({ SiteHeader: () => null }));
vi.mock("@/components/layout/FloatingCollaboration", () => ({ FloatingCollaboration: () => null }));
vi.mock("@/components/layout/SiteFooter", () => ({ SiteFooter: () => null }));

test("the font variables are available to the whole document", () => {
  const html = renderToStaticMarkup(<RootLayout><main /></RootLayout>);
  expect(html).toContain('<html lang="en" class="mona-variable jersey-variable martian-variable">');
});
