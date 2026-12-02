import type { ElementContent, Root, RootContent } from "hast";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { publicContactSafeUrl } from "@/lib/public-contact";
import { articleSlug, safeImageUrl, youtubeId } from "./policy";
import styles from "./updates.module.css";

function headingText(node: ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type !== "element") return "";
  if (node.tagName === "img") return String(node.properties.alt ?? "");
  return node.children.map(headingText).join("");
}

function articleSections() {
  return (tree: Root) => {
    const ids = new Set<string>();
    let section = 0;
    function visit(node: RootContent) {
      if (node.type !== "element") return;
      if (node.tagName === "h2") {
        const label = node.children.map(headingText).join("");
        section++;
        const base = `section-${articleSlug(label) || section}`;
        let id = base;
        for (let suffix = 2; ids.has(id); suffix++) id = `${base}-${suffix}`;
        ids.add(id);
        node.properties.id = id;
        node.properties.dataSectionNumber = String(section).padStart(2, "0");
      }
      node.children.forEach(visit);
    }
    tree.children.forEach(visit);
  };
}

export function Markdown({ body, numberedSections = false }: { body: string; numberedSections?: boolean }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={numberedSections ? [articleSections] : []} skipHtml components={{
    h2: ({ node, id, children }) => {
      const number = node?.properties.dataSectionNumber;
      return <h2 id={id} className={number ? styles.sectionHeading : undefined}>
        {typeof number === "string" && <span className={styles.sectionNumber} aria-hidden="true">{number}</span>}
        {number ? <span>{children}</span> : children}
      </h2>;
    },
    p: ({ node, children }) => {
      // Only a standalone HTTPS YouTube URL becomes an embed, never a code example or labeled link.
      const start = node?.position?.start.offset;
      const end = node?.position?.end.offset;
      const source = start !== undefined && end !== undefined ? body.slice(start, end) : "";
      const id = /^https:\/\/\S+$/.test(source) ? youtubeId(source) : null;
      return id ? <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title="YouTube video" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen style={{ width: "100%", aspectRatio: "16 / 9", border: 0 }} /> : <p>{children}</p>;
    },
    // eslint-disable-next-line @next/next/no-img-element
    img: ({ src, alt }) => typeof src === "string" && safeImageUrl(src) && publicContactSafeUrl(src) ? <img src={src} alt={alt || ""} loading="lazy" style={{ maxWidth: "100%" }} /> : null,
    a: ({ href, children }) => href && publicContactSafeUrl(href) ? <a href={href} rel="noopener noreferrer">{children}</a> : <>{children}</>,
  }}>{body}</ReactMarkdown>;
}
