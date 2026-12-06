// @vitest-environment jsdom
import "./setup";
vi.mock("@/components/project-editor/ScreenshotsEditor", () => ({ ScreenshotsEditor: () => null }));
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ProjectDemo } from "@/components/project-detail/ProjectDemo";
import { AdminExperience } from "@/admin/Experience";
import { EmbedTester } from "@/components/project-editor/EmbedTester";
import { ProjectEditor } from "@/components/project-editor/ProjectEditor";
import { emptyContent } from "@/admin/policy";
const navigation = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));

const demo = "https://project-sync-phi-ebon.vercel.app/";
const playable = [{ type: "playable", label: "Live demo", url: demo }, { type: "video", label: "Walkthrough", url: "https://example.com/v.mp4" }];
const mobile = (matches: boolean) => { window.matchMedia = ((query: string) => ({ matches, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia; };
const originalMatchMedia = window.matchMedia;
afterEach(() => { window.matchMedia = originalMatchMedia; });

describe("demo player tiers and modes", () => {
  test("a staff-trusted demo gets the trusted sandbox; untrusted stays scripts-only", () => {
    const { unmount } = render(<ProjectDemo autoStart={false} title="SYNC" assets={playable} demo={{ displayMode: "embed", trusted: true }} />);
    fireEvent.click(screen.getByRole("button", { name: /Play Demo/ }));
    const frame = screen.getByTitle("SYNC playable demo");
    expect(frame.getAttribute("sandbox")?.split(" ").sort()).toEqual(["allow-downloads", "allow-forms", "allow-popups", "allow-popups-to-escape-sandbox", "allow-same-origin", "allow-scripts"]);
    expect(frame.getAttribute("allow")).toMatch(/^fullscreen; xr-spatial-tracking; camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; usb 'none'$/);
    unmount();
    render(<ProjectDemo autoStart={false} title="SYNC" assets={playable} demo={{ displayMode: "embed", trusted: false }} />);
    fireEvent.click(screen.getByRole("button", { name: /Play Demo/ }));
    expect(screen.getByTitle("SYNC playable demo")).toHaveAttribute("sandbox", "allow-scripts");
  });
  test("the reviewed course fixture on this origin is never given its own origin, even if marked trusted", () => {
    render(<ProjectDemo autoStart={false} title="Fixture" assets={[{ type: "playable", label: "Fixture", url: "/fixtures/r3/working_demo.html" }]} demo={{ displayMode: "embed", trusted: true }} />);
    fireEvent.click(screen.getByRole("button", { name: /Play Demo/ }));
    expect(screen.getByTitle("Fixture playable demo")).toHaveAttribute("sandbox", "allow-scripts");
  });
  test("fullscreen is requested on the frame element by the page, with a plain fallback message", async () => {
    render(<ProjectDemo autoStart={false} title="SYNC" assets={playable} />);
    fireEvent.click(screen.getByRole("button", { name: /Play Demo/ }));
    const frame = screen.getByTitle("SYNC playable demo") as HTMLIFrameElement & { requestFullscreen: () => Promise<void> };
    frame.requestFullscreen = vi.fn().mockResolvedValue(undefined);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Fullscreen" })); });
    expect(frame.requestFullscreen).toHaveBeenCalled();
    frame.requestFullscreen = vi.fn().mockRejectedValue(new Error("denied"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Fullscreen" })); });
    expect(screen.getByRole("status")).toHaveTextContent("Full screen is not available");
    expect(screen.getByRole("link", { name: /Open Externally/ })).toBeVisible();
  });
  test("external mode never loads a frame and keeps a working external button", () => {
    const { container } = render(<ProjectDemo autoStart={false} title="SYNC" assets={playable} demo={{ displayMode: "external", trusted: false }} />);
    expect(screen.queryByRole("button", { name: /Play Demo/ })).not.toBeInTheDocument(); expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("link", { name: /Open Externally/ })).toHaveAttribute("href", demo);
    expect(screen.getByRole("status")).toHaveTextContent("external launch");
  });
  test("video mode opens the walkthrough first; static mode shows no player", () => {
    const { container, unmount } = render(<ProjectDemo autoStart={false} title="SYNC" assets={playable} demo={{ displayMode: "video", trusted: false }} />);
    expect(container.querySelector("video")).toHaveAttribute("preload", "none");
    expect(screen.queryByRole("button", { name: /Play Demo/ })).not.toBeInTheDocument();
    unmount();
    const fixed = render(<ProjectDemo autoStart={false} title="SYNC" assets={playable} demo={{ displayMode: "static", trusted: false }} />);
    expect(fixed.container.querySelector("iframe")).toBeNull(); expect(screen.queryByRole("button", { name: /Play Demo/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Externally/ })).toBeVisible();
  });
  test("small screens offer external launch first", () => {
    mobile(true);
    render(<ProjectDemo autoStart={false} title="SYNC" assets={playable} />);
    const actions = screen.getAllByRole("link").concat(screen.getAllByRole("button"));
    const external = screen.getByRole("link", { name: /Open Externally/ }); const play = screen.getByRole("button", { name: /Play Demo/ });
    expect(actions.length).toBeGreaterThan(1);
    expect(external.compareDocumentPosition(play) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("status")).toHaveTextContent("On a phone, Open Externally usually works best");
  });
  test("admin experiences use the same tiers", () => {
    render(<AdminExperience autoStart={false} content={{ ...emptyContent, title: "Admin demo", demoMode: "embed", liveUrl: demo }} trusted />);
    fireEvent.click(screen.getByRole("button", { name: "Launch embedded experience" }));
    expect(document.querySelector("iframe")?.getAttribute("sandbox")).toContain("allow-same-origin");
  });
});

describe("test embed", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn()));
  test("explains an embeddable result and previews in the reported tier", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ outcome: "embeddable", tier: "standard", status: 200 }));
    render(<EmbedTester url={demo} projectId="p1" />);
    await userEvent.click(screen.getByRole("button", { name: "Test embed" }));
    expect(await screen.findByText("It can be embedded.")).toBeVisible();
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string)).toEqual({ url: demo, projectId: "p1" });
    expect(screen.getByTitle("Embed test preview")).toHaveAttribute("sandbox", "allow-scripts");
    expect(screen.getByRole("link", { name: "Open in a new tab" })).toHaveAttribute("href", demo);
  });
  test("explains a refusal in plain words and offers no preview", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ outcome: "refused", tier: "standard", blockedBy: "x-frame-options" }));
    render(<EmbedTester url={demo} />);
    await userEvent.click(screen.getByRole("button", { name: "Test embed" }));
    expect(await screen.findByText(/refuses to be shown inside other websites/)).toBeVisible();
    expect(screen.getByText("External — open it in a new tab", { selector: "em" })).toBeVisible();
    expect(screen.queryByTitle("Embed test preview")).toBeNull();
  });
  test("server errors and network failures keep the editor usable", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ outcome: "error", tier: "standard", problem: "http-error", status: 404 }));
    render(<EmbedTester url={demo} />);
    await userEvent.click(screen.getByRole("button", { name: "Test embed" }));
    expect(await screen.findByText(/answered with an error \(404\)/)).toBeVisible();
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    await userEvent.click(screen.getByRole("button", { name: "Test embed" }));
    expect(await screen.findByText(/could not be tested/)).toBeVisible();
  });
});

describe("student editor demo fields", () => {
  test("repository, live demo and display mode are separate, with guide links and a repository warning", async () => {
    render(<ProjectEditor initialData={null} roles={[{ id: "xr-developer", name: "XR Developer" }]} />);
    expect(screen.getByText(/GitHub repository URL/, { selector: "strong" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Live demo URL (optional)"), { target: { value: "https://github.com/JashSojitra/canon-dna" } });
    expect(screen.getByRole("note")).toHaveTextContent("looks like a GitHub repository page");
    fireEvent.change(screen.getByLabelText("Live demo URL (optional)"), { target: { value: "https://canon-dna.vercel.app/" } });
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByRole("button", { name: "Test embed" })).toBeEnabled();
    await userEvent.selectOptions(screen.getByLabelText("How visitors see your demo"), "external");
    expect(screen.getByText(/opens your site in a new tab/)).toBeVisible();
    for (const href of ["/help/projects#deploy", "/help/projects#repository", "/help/projects#no-embed"]) expect(document.querySelector(`a[href="${href}"]`)).not.toBeNull();
    // The live demo never appears as a generic media row.
    await userEvent.click(screen.getByRole("button", { name: "Add media link" }));
    expect(screen.getByLabelText("Media 1 type")).toHaveValue("fallback_link");
    expect(screen.queryByRole("option", { name: /Playable/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Live demo URL (optional)"), { target: { value: "" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Test embed" })).toBeNull());
  });
});
