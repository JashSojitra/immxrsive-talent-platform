import { ArticleCover } from "./Cover";
import Image from "next/image";
import Link from "next/link";
import type { PublicArticle } from "./service";
import { categoryLabel } from "./policy";
import styles from "./updates.module.css";
export function ArticleCard({ article }: { article: PublicArticle }) {
  return <article className={styles.card}>
    <Link href={`/updates/${article.slug}`} tabIndex={-1} aria-hidden="true"><ArticleCover article={article} /></Link>
    <div className={styles.cardBody}><div className={styles.meta}><span>{categoryLabel[article.category]}</span>{article.publishedAt && <time dateTime={new Date(article.publishedAt).toISOString()}>{new Date(article.publishedAt).toLocaleDateString("en-CA", { timeZone: "America/Toronto" })}</time>}</div><h2 className="ui-card-title"><Link href={`/updates/${article.slug}`}>{article.title}</Link></h2>{article.student && <p className={styles.storySubject}>
      {article.student.avatarMediaId && <Image src={`/media/${article.student.avatarMediaId}`} alt="" width={48} height={48} className="ui-avatar" unoptimized />}
      <span>{article.student.id ? <Link href={`/students/${article.student.id}`}>{article.student.name}</Link> : article.student.name}{article.student.headline && <small>{article.student.headline}</small>}</span>
    </p>}<p>{article.excerpt}</p></div>
  </article>;
}
