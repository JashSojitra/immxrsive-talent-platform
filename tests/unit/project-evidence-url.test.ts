import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { DEMO_ALLOW, DEMO_SANDBOX, defaultDisplayMode, demoTier, safeEvidenceUrl, mayEmbedDemo, mayTrustDemo } from "@/projects/evidence-url";
import { projectDraftSchema } from "@/projects/validation";
describe("deployment-compatible evidence boundaries", () => {
  test("any public HTTPS host may be embedded, but never this application's own pages", () => {
    const origin="https://studio.example.com";
    for(const url of ["/fixtures/r3/working_demo.html",`${origin}/fixtures/r3/working_demo.html`,"https://qa.github.io/demo","https://html-classic.itch.zone/html/demo","https://project-sync-phi-ebon.vercel.app/","https://canon-dna.vercel.app/studio","https://team.netlify.app/","https://studio.example.com.evil.com/x"]) expect(mayEmbedDemo(url,origin)).toBe(true);
    for(const url of [`${origin}/student/profile/edit`,`${origin}/fixtures/r3/working_demo.html?x=1`,`${origin}/`,"/fixtures/r3/fallback.svg","javascript:alert(1)","http://example.com/","https://127.0.0.1/","https://localhost/","https://10.0.0.1.nip.io/","https://app.sslip.io/","https://x.localtest.me/","https://example.com:8443/"]) expect(mayEmbedDemo(url,origin)).toBe(false);
  });
  test("the trusted tier is never granted to this origin, relative paths or course fixtures", () => {
    const origin="https://studio.example.com";
    expect(mayTrustDemo("https://canon-dna.vercel.app/",origin)).toBe(true);
    for(const url of ["/fixtures/r3/working_demo.html",`${origin}/fixtures/r3/working_demo.html`,`${origin}/projects/x`,"https://studio.example.com./","javascript:alert(1)","https://127.0.0.1/"]) expect(mayTrustDemo(url,origin)).toBe(false);
    expect(demoTier("https://canon-dna.vercel.app/",true,origin)).toBe("trusted");
    expect(demoTier("https://canon-dna.vercel.app/",false,origin)).toBe("standard");
    expect(demoTier(`${origin}/fixtures/r3/working_demo.html`,true,origin)).toBe("standard");
    expect(DEMO_SANDBOX.standard).toBe("allow-scripts");
    expect(DEMO_SANDBOX.trusted.split(" ").sort()).toEqual(["allow-downloads","allow-forms","allow-popups","allow-popups-to-escape-sandbox","allow-same-origin","allow-scripts"]);
    expect(DEMO_SANDBOX.trusted).not.toMatch(/allow-top-navigation|allow-modals|allow-pointer-lock|allow-storage-access/);
    for (const feature of ["camera","microphone","geolocation","payment","usb"]) for (const tier of ["standard","trusted"] as const) expect(DEMO_ALLOW[tier]).toContain(`${feature} 'none'`);
    expect(DEMO_ALLOW.standard).toContain("fullscreen 'none'"); expect(DEMO_ALLOW.standard).toContain("xr-spatial-tracking 'none'");
    expect(DEMO_ALLOW.trusted).toMatch(/(^|; )fullscreen(;|$)/); expect(DEMO_ALLOW.trusted).toMatch(/(^|; )xr-spatial-tracking(;|$)/);
  });
  test("display mode defaults keep legacy projects' behaviour", () => {
    expect(defaultDisplayMode([{kind:"video"},{kind:"playable"}])).toBe("embed");
    expect(defaultDisplayMode([{type:"video"}])).toBe("video");
    expect(defaultDisplayMode([])).toBe("static");
  });
  test("official fixtures are copied byte-for-byte into public static paths", () => {
    for(const name of ["working_demo.html","fallback.svg"]) expect(readFileSync(`public/fixtures/r3/${name}`)).toEqual(readFileSync(`Release 3 Fixtures-20261030/${name}`));
  });
  test("only exact reviewed relative paths are accepted", () => {
    for(const url of ["/fixtures/r3/working_demo.html","/fixtures/r3/fallback.svg"]) expect(safeEvidenceUrl(url)).toBe(url);
    for(const url of ["//evil.com/x","/student/profile/edit","/fixtures/r3/../working_demo.html","/fixtures/r3/working_demo.html?x=1","data:text/html,test","file:///demo","https://user:pw@host.com/a","https://localhost./x","https://127.0.0.1/x","https://[::1]/x","https://2130706433/x","https://example.local/x"]) expect(safeEvidenceUrl(url)).toBeNull();
  });
  test("structured fixture media persist separately without permitting raw iframe markup", () => {
    expect(projectDraftSchema.parse({title:"Evidence",description:"",domain:"XR",media:[{kind:"playable",url:"/fixtures/r3/working_demo.html",label:"Demo"},{kind:"fallback_image",url:"/fixtures/r3/fallback.svg",label:"Alternate",altText:"Diagram"}]}).media).toHaveLength(2);
    expect(projectDraftSchema.safeParse({title:"Evidence",domain:"XR",media:[{kind:"playable",url:"<iframe src=x>",label:"Unsafe"}]}).success).toBe(false);
  });
});
