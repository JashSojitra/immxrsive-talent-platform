import { launch } from "@/config/launch";
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots { const site = siteUrl(); return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/student$", "/student/", "/api", ...(launch.showTalent ? [] : ["/talent", "/inquiry/student/"]), ...(launch.showProjectsDirectory ? [] : ["/projects$"]), ...(launch.showPartners ? [] : ["/partners", "/inquiry/partner/"])] }, sitemap: `${site}/sitemap.xml` }; }
