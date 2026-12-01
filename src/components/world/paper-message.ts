/** The same-origin reader is served in an opaque-origin sandbox. Bind messages
 * to its WindowProxy and a fresh channel so a different frame cannot act for it. */
export function paperAction(
  event: Pick<MessageEvent, "origin" | "source" | "data">,
  frame: Window | null,
  channel: string,
  href: string,
): "close" | "read" | null {
  if (!frame || event.source !== frame || event.origin !== "null" || !channel) return null;
  const data = event.data;
  if (!data || typeof data !== "object" || data.channel !== channel) return null;
  if (data.type === "immxrsive:paper-close") return "close";
  if (data.type === "immxrsive:paper-read" && data.href === href && /^\/updates\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(href)) return "read";
  return null;
}
