import { expect, test } from "vitest";
import { youtubeEmbedUrl, youtubeVideoId } from "@/projects/youtube";

test("recognises YouTube watch, short, Shorts, live and embed links", () => {
  for (const url of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ", "https://youtube.com/shorts/dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=30", "https://www.youtube.com/live/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"])
    expect(youtubeVideoId(url), url).toBe("dQw4w9WgXcQ");
});

test("uses the privacy-enhanced player and keeps a start time", () => {
  expect(youtubeEmbedUrl("https://youtu.be/dQw4w9WgXcQ?t=42")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&playsinline=1&start=42");
});

test("ignores anything that is not a YouTube video", () => {
  for (const url of ["http://youtu.be/dQw4w9WgXcQ", "https://evil.example/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=short", "https://example.com/video.mp4", "not a url"])
    expect(youtubeEmbedUrl(url), url).toBeNull();
});
