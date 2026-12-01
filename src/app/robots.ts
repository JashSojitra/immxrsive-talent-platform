import { launch } from "@/config/launch";
import type { MetadataRoute } from "next";
import { siteUrl } from "@/updates/policy";
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/student$", "/student/", "/api", ...(launch.showTalent ? [] : ["/talent", "/inquiry/student/"]), ...(launch.showProjectsDirectory ? [] : ["/projects$"]), ...(launch.showPartners ? [] : ["/partners", "/inquiry/partner/"])] }, sitemap: `${siteUrl}/sitemap.xml` }; }
