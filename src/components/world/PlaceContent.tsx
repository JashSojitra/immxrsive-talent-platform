import Image from "next/image";
import Link from "next/link";
import { formatPaperDate, NEWSSTAND_SLOTS } from "@/updates/world-content";

import { exhibitLabel, showcaseProjectHref, type Place, type WorldLink } from "./world-content";
import styles from "./world.module.css";

function WorldAnchor({ link }: { link: WorldLink }) {
  if (link.external) {
    return <a className={styles.linkButton} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}<span aria-hidden="true"> ↗</span></a>;
  }
  return <Link className={styles.linkButton} href={link.href}>{link.label}<span aria-hidden="true"> →</span></Link>;
}

/** Content for one place. Shared by the in-world panel and the accessible list view. */
export function PlaceContent({ place, headingId, headingLevel = 2, onPaper, onPaperFocus }: {
  place: Place; headingId?: string; headingLevel?: 2 | 3;
  onPaper?: (href: string) => void; onPaperFocus?: (href: string | null) => void;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={styles.placeContent} data-place={place.id}>
      <p className={styles.kicker}>{place.kicker}</p>
      <Heading id={headingId} className={styles.placeTitle} tabIndex={-1}>{place.title}</Heading>
      <p className={styles.placeBody}>{place.body}</p>

      {place.stories && (
        <ul className={styles.cardGrid} aria-label="Student stories">
          {place.stories.map((story, index) => story.kind === "student" ? (
            <li key={story.href ?? `${story.name}-${index}`} className={styles.storyCard}>
              <div className={styles.avatar} aria-hidden="true">{story.photo ? <Image src={story.photo} alt="" width={64} height={64} /> : story.initials}</div>
              <div>
                <p className={styles.cardName}>{story.name}</p>
                <p className={styles.cardMeta}>{story.role}</p>
                {story.profileHref && <Link className={styles.cardLink} href={story.profileHref}>View student portfolio</Link>}
                {!!story.highlights?.length && (
                  <details>
                    <summary>Open highlights</summary>
                    <ul>
                      {story.highlights.map(highlight => (
                        <li key={highlight.href}>
                          {highlight.cover && <Image src={highlight.cover.url} alt={highlight.cover.alt} width={320} height={180} className={styles.storyCover} />}
                          <h4>{highlight.title}</h4>
                          <p>{story.name}</p>
                          {highlight.date && <time dateTime={highlight.date}>{formatPaperDate(highlight.date)}</time>}
                          <p>{highlight.excerpt}</p>
                          <Link className={styles.cardLink} href={highlight.href}>Read the full story <span aria-hidden="true">→</span></Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </li>
          ) : (
            <li key={`soon-${index}`} className={`${styles.storyCard} ${styles.soon}`}>
              <div className={styles.avatar} aria-hidden="true">?</div>
              <div>
                <p className={styles.cardName}>Story coming soon</p>
                <p className={styles.cardMeta}>Another student story is being prepared.</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {place.papers && (
        <section className={styles.cardGrid} aria-label="Newsstand papers">
          {place.papers.length ? place.papers.slice(0, NEWSSTAND_SLOTS).map(paper => (
            <article key={paper.href} className={`${styles.projectCard} ${styles.newsCard}`}>
              {paper.cover && <Image className={styles.newsCover} src={paper.cover.url}
                alt={paper.cover.alt} width={320} height={180} unoptimized />}
              <div className={styles.newsMeta}>
                <span className={styles.newsChip}>{paper.category.toUpperCase()}</span>
                {paper.date && <time dateTime={paper.date}>{formatPaperDate(paper.date)}</time>}
              </div>
              <h3><Link className={styles.newsLink} href={paper.href}
                onFocus={() => onPaperFocus?.(paper.href)} onBlur={() => onPaperFocus?.(null)}
                onClick={event => {
                  if (!onPaper || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  onPaper(paper.href);
                }}>{paper.title}</Link></h3>
              <p className={styles.newsExcerpt}>{paper.excerpt}</p>
            </article>
          )) : <p>News coming soon</p>}
        </section>
      )}
      {place.id === "showcase" && (place.showcase?.length ? (
        <ul className={styles.cardGrid} aria-label="Showcase projects">
          {place.showcase.map((project, index) => (
            <li key={project.id} className={styles.projectCard}>
              <p className={styles.cardIndex}>{exhibitLabel(index)}</p>
              {project.thumbnail && <Image src={project.thumbnail.url} alt={project.thumbnail.alt} width={160} height={100} unoptimized style={{ objectFit: "contain", maxWidth: "100%" }} />}
              <p className={styles.cardName}><Link href={showcaseProjectHref(project.id)}>{project.title}</Link></p>
              <p className={styles.cardMeta}>{project.summary}</p>
              <ul className={styles.tags} aria-label={`${project.title} tags`}>
                {[...new Set([project.domain, ...project.tags].filter(Boolean))].map(tag => <li key={tag}>{tag}</li>)}
              </ul>
            </li>
          ))}
        </ul>
      ) : <p>Featured work coming soon</p>)}

      {place.id === "launchpad" && (
        <figure className={styles.qr}>
          <Image src="/world/join-qr.svg" alt="QR code that opens the ImmXrsive platform" width={148} height={148} unoptimized />
          <figcaption>Scan to open the platform on your phone.</figcaption>
        </figure>
      )}

      {place.links.length > 0 && <div className={styles.links}>{place.links.map(link => <WorldAnchor key={link.href} link={link} />)}</div>}
    </div>
  );
}
