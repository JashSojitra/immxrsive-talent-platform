// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ArticleEditor } from "@/updates/Editor";
import { ArticleCard } from "@/updates/Cards";
import { emptyArticle } from "@/updates/policy";
vi.mock("next/navigation",()=>({useRouter:()=>({replace:vi.fn(),refresh:vi.fn()})}));
test("editor generates an editable slug, previews copy, and limits event fields",()=>{
  render(<ArticleEditor />); fireEvent.change(screen.getByLabelText("Title"),{target:{value:"A real event"}}); expect(screen.getByLabelText("Slug")).toHaveValue("a-real-event"); expect(screen.getByRole("heading",{name:"A real event"})).toBeVisible(); expect(screen.queryByLabelText("Event date")).toBeNull();
  fireEvent.change(screen.getByLabelText("Category"),{target:{value:"event"}}); expect(screen.getByLabelText("Event date")).toBeVisible(); fireEvent.change(screen.getByLabelText("Slug"),{target:{value:"custom"}}); fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Changed title"}}); expect(screen.getByLabelText("Slug")).toHaveValue("custom");
  fireEvent.change(screen.getByLabelText("Category"),{target:{value:"student_success"}}); expect(screen.getByRole("button",{name:"Request student approval"})).toBeVisible(); expect(screen.queryByLabelText("Event date")).toBeNull();
});
test("publishing without approval asks for confirmation and surfaces server rejection", async () => {
  const profileId = "00000000-0000-4000-8000-000000000001";
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({
    error: { message: "The linked student must have a published profile." },
  }, { status: 422 }));
  render(<ArticleEditor initial={{
    ...emptyArticle, id: "fixture-story", version: 1, status: "draft", studentApprovedAt: null, studentNote: "",
    studentProfileId: profileId, category: "student_success", title: "Fixture story",
  }} initialProfile={{ id: profileId, name: "Fixture student", status: "unpublished" }} />);
  const publish = screen.getByRole("button", { name: "Publish", exact: true });
  fireEvent.click(publish);
  expect(confirm).toHaveBeenCalledWith("Publish without student approval?");
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(publish);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The linked student must have a published profile."));
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([
  ["Save draft", "Describe the cover image."],
  ["Archive", "This post changed. Reload before saving."],
])("%s keeps entered copy and announces a rejected action", async (action, message) => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({
    error: { message: "Rejected", details: [{ message }] },
  }, { status: 422 }));
  render(<ArticleEditor />);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Keep this draft" } });
  fireEvent.click(screen.getByRole("button", { name: action, exact: true }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
  expect(screen.getByLabelText("Title")).toHaveValue("Keep this draft");
});

test("cards link to the article and show category and excerpt",()=>{
  render(<ArticleCard article={{...emptyArticle, student: null,id:"test",title:"Test event",slug:"test-event",category:"event",excerpt:"An honest excerpt",publishedAt:new Date("2026-11-26"),updatedAt:new Date()}} />);
  expect(screen.getByRole("link",{name:"Test event"})).toHaveAttribute("href","/updates/test-event"); expect(screen.getAllByText("Events")).toHaveLength(2); expect(screen.getByText("An honest excerpt")).toBeVisible();
});


test("coverless cards and article heroes use the branded cover without a fake photo",()=>{
  const post={...emptyArticle, student: null,id:"coverless",title:"Test coverless",slug:"test-coverless",publishedAt:new Date(),updatedAt:new Date()};
  const {container}=render(<ArticleCard article={post} />);
  expect(container.querySelector('img[src="/branding/immxrsive-icon-reverse.svg"]')).not.toBeNull();
  expect(container.querySelector('img[src^="/media/"]')).toBeNull();
});
