/** YouTube links (watch, youtu.be, Shorts, live, embed) play on the page through YouTube's privacy-enhanced player. */
const ID = /^[A-Za-z0-9_-]{11}$/;

export function youtubeVideoId(value: string): string | null {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const [, first, second] = url.pathname.split("/");
    if (first === "watch") id = url.searchParams.get("v");
    else if (["embed", "shorts", "live", "v"].includes(first ?? "")) id = second ?? null;
  }
  return id && ID.test(id) ? id : null;
}

export function youtubeEmbedUrl(value: string): string | null {
  const id = youtubeVideoId(value);
  if (!id) return null;
  const start = (() => { try { return new URL(value).searchParams.get("t") ?? new URL(value).searchParams.get("start"); } catch { return null; } })();
  const seconds = start ? Number.parseInt(start, 10) : NaN;
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1${Number.isFinite(seconds) && seconds > 0 ? `&start=${seconds}` : ""}`;
}

/** 360° videos keep working: YouTube's player handles the drag-to-look controls itself. */
export const YOUTUBE_ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
