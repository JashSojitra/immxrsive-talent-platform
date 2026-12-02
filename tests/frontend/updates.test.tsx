// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Markdown } from "@/updates/Markdown";
import { ArticleEditor } from "@/updates/Editor";
import { TaggedStudents } from "@/updates/TaggedStudents";
import { ArticleCard } from "@/updates/Cards";
import { emptyArticle } from "@/updates/policy";
vi.mock("next/navigation",()=>({useRouter:()=>({replace:vi.fn(),refresh:vi.fn()}),useSearchParams:()=>new URLSearchParams()}));
test("editor generates an editable slug, previews copy, and limits event fields",()=>{
  render(<ArticleEditor />); fireEvent.change(screen.getByLabelText("Title"),{target:{value:"A real event"}}); expect(screen.getByLabelText("Slug")).toHaveValue("a-real-event"); expect(screen.getByRole("heading",{name:"A real event"})).toBeVisible(); expect(screen.queryByLabelText("Event date")).toBeNull();
  fireEvent.change(screen.getByLabelText("Category"),{target:{value:"event"}}); expect(screen.getByLabelText("Event date")).toBeVisible(); fireEvent.change(screen.getByLabelText("Slug"),{target:{value:"custom"}}); fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Changed title"}}); expect(screen.getByLabelText("Slug")).toHaveValue("custom");
  fireEvent.change(screen.getByLabelText("Category"),{target:{value:"student_success"}}); expect(screen.getByRole("checkbox",{name:/Consent handled by staff via email/})).toBeChecked(); expect(screen.queryByLabelText("Event date")).toBeNull();
});
test("cards link to the article and show category and excerpt",()=>{
  render(<ArticleCard article={{...emptyArticle, taggedStudents: [], student: null,id:"test",title:"Test event",slug:"test-event",category:"event",excerpt:"An honest excerpt",publishedAt:new Date("2026-11-26"),updatedAt:new Date()}} />);
  expect(screen.getByRole("link",{name:"Test event"})).toHaveAttribute("href","/updates/test-event"); expect(screen.getAllByText("Events")).toHaveLength(2); expect(screen.getByText("An honest excerpt")).toBeVisible();
});


test("coverless cards and article heroes use the branded cover without a fake photo",()=>{
  const post={...emptyArticle, taggedStudents: [], student: null,id:"coverless",title:"Test coverless",slug:"test-coverless",publishedAt:new Date(),updatedAt:new Date()};
  const {container}=render(<ArticleCard article={post} />);
  expect(container.querySelector('img[src="/branding/immxrsive-icon-reverse.svg"]')).not.toBeNull();
  expect(container.querySelector('img[src^="/media/"]')).toBeNull();
});

test("article section numbers are sequential, hidden from assistive technology, and anchor IDs are unique", () => {
  render(<Markdown numberedSections body={`## Café *stories*

https://youtu.be/abcdefghijk

## Café stories

## Café stories 2

### Further reading

## 🌍`} />);
  const headings = screen.getAllByRole("heading", { level: 2 });
  expect(headings.map(heading => heading.id)).toEqual([
    "section-cafe-stories", "section-cafe-stories-2", "section-cafe-stories-2-2", "section-4",
  ]);
  expect(headings.map(heading => heading.querySelector('[aria-hidden="true"]')?.textContent))
    .toEqual(["01", "02", "03", "04"]);
  expect(screen.getAllByRole("heading", { name: "Café stories" })).toHaveLength(2);
  expect(screen.getByRole("heading", { level: 3 })).not.toHaveAttribute("id");
  expect(screen.getByTitle("YouTube video")).toBeInTheDocument();
});

test("shows draft errors beside the actions and keeps the edits available for retry", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: { message: "Choose a different slug." } }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ ...emptyArticle, id: "draft", status: "draft", version: 1 }));
  vi.spyOn(globalThis, "fetch").mockImplementation(fetch);
  render(<ArticleEditor />);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Draft fixture" } });
  const save = screen.getByRole("button", { name: "Save draft" });
  fireEvent.click(save);
  expect(save).toBeDisabled();
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a different slug.");
  expect(screen.getByLabelText("Title")).toHaveValue("Draft fixture");
  fireEvent.click(save);
  expect(await screen.findByText("Saved: draft")).toBeVisible();
});

test("unchecked email consent blocks staff publishing inline before sending a request", () => {
  const fetch = vi.fn();
  vi.spyOn(globalThis, "fetch").mockImplementation(fetch);
  render(<ArticleEditor />);
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: "student_success" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Consent handled by staff via email/ }));
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(screen.getByRole("alert")).toHaveTextContent("before publishing");
  expect(fetch).not.toHaveBeenCalled();
});

test("public chips use public profile links and plain names for off-platform students", () => {
  render(<TaggedStudents students={[
    { id: "profile", name: "Linked fixture", headline: "Hidden headline", avatarMediaId: "photo" },
    { id: null, featuredPersonId: "person", name: "Off-platform fixture", headline: "Hidden role", avatarMediaId: null },
  ]} />);
  expect(screen.getByRole("link", { name: "Linked fixture" })).toHaveAttribute("href", "/students/profile");
  expect(screen.getByText("Off-platform fixture").closest("a")).toBeNull();
  expect(screen.queryByText(/Hidden/)).toBeNull();
});
