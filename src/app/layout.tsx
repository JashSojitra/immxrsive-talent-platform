import { Jersey_10, Martian_Mono, Mona_Sans } from "next/font/google";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ProjectDisclaimer } from "@/components/brand/BrandLogo";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { FloatingCollaboration } from "@/components/layout/FloatingCollaboration";
import { SiteFooter } from "@/components/layout/SiteFooter";

import "./globals.css";

const monaSans = Mona_Sans({ subsets: ["latin"], display: "swap", axes: ["wdth"], variable: "--font-mona-sans", fallback: ["Arial", "sans-serif"] });
const jersey = Jersey_10({ subsets: ["latin"], display: "swap", weight: "400", variable: "--font-jersey-10", fallback: ["Arial", "sans-serif"] });
const martianMono = Martian_Mono({ subsets: ["latin"], display: "swap", variable: "--font-martian-mono", fallback: ["ui-monospace", "monospace"] });

export const metadata: Metadata = {
  title: {
    default: "ImmXrsive Talent & Industry Platform",
    template: "%s | ImmXrsive",
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/branding/immxrsive-icon-tile.svg", type: "image/svg+xml" }],
    apple: "/branding/immxrsive-icon-180.png",
  },
  description: "The National Centre of Excellence for Immersive Technology at Algoma University: discover student work across immersive technology, software, design, spatial computing and AI, and propose a collaboration.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${monaSans.variable} ${jersey.variable} ${martianMono.variable}`}>
      <body>
        <noscript><style>{`[data-motion-static] { opacity: 1 !important; transform: none !important; clip-path: none !important; } [data-skiper="28"] > div { height: auto !important; } [data-skiper="28"] > div > div { position: static !important; } [data-skiper="47"] .swiper-wrapper { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 20px; } [data-skiper="47"] .swiper-button-next, [data-skiper="47"] .swiper-button-prev { display: none; }`}</style></noscript>
        <SiteHeader />
        <div id="site-content" className="site-content" tabIndex={-1}>{children}<FloatingCollaboration /></div>
        <SiteFooter />
        <ProjectDisclaimer />
      </body>
    </html>
  );
}
