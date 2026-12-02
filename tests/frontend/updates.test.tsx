// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Markdown } from "@/updates/Markdown";
import { ArticleEditor } from "@/updates/Editor";
import { ArticleCard } from "@/updates/Cards";
import { emptyArticle } from "@/updates/policy";
vi.mock("next/navigation",()=>({useRouter:()=>({replace:vi.fn(),refresh:vi.fn()})}));
test("editor generates an editable slug, previews copy, and limits event fields",()=>{
  render(<ArticleEditor />); fireEvent.change(screen.getByLabelText("Title"),{target:{value:"A real event"}}); expect(screen.getByLabelText("Slug")).toHaveValue("a-real-event"); expect(screen.getByRole("heading",{name:"A real event"})).toBeVisible(); expect(screen.queryByLabelText("Event date")).toBeNull();
  fireEvent.change(screen.getByLabelText("Category"),{target:{value:"event"}}); expect(screen.getByLabelText("Event date")).toBeVisible(); fireEvent.change(screen.getByLabelText("Slug"),{target:{value:"custom"}}); fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Changed title"}}); expect(screen.getByLabelText("Slug")).toHaveValue("custom");
  fireEvent.change(screen.getByLabelText("Category"),{target:{value:"student_success"}}); expect(screen.getByRole("button",{name:"Request student approval"})).toBeVisible(); expect(screen.queryByLabelText("Event date")).toBeNull();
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
