import styles from "./project-detail.module.css";

export type ProjectStoryContent = { problem?: string; audience?: string; demo?: string; whyXr?: string; outcome?: string; note?: string };

const QUESTIONS: Array<[keyof ProjectStoryContent, string]> = [
  ["problem", "What is the problem?"],
  ["audience", "Who has it?"],
  ["demo", "What do you do in the demo?"],
  ["whyXr", "Why is XR a good way to solve it?"],
  ["outcome", "What could this lead to for a partner?"],
];

/** The five questions every showcase project answers; unanswered ones are left out. */
export function ProjectStory({ story }: { story: ProjectStoryContent }) {
  const answered = QUESTIONS.filter(([key]) => story[key]?.trim());
  if (!answered.length && !story.note?.trim()) return null;
  return <section className={styles.storySection} aria-labelledby="story-title" data-project-section>
    <p className={`ui-eyebrow ${styles.storyEyebrow}`}>Why it matters</p>
    <h2 id="story-title" className={styles.storyTitle}>What this demo is for.</h2>
    <dl className={styles.storyList}>
      {answered.map(([key, question], index) => <div key={key}>
        <dt><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{question}</dt>
        <dd>{story[key]!.trim().split(/\n{2,}/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}</dd>
      </div>)}
    </dl>
    {story.note?.trim() ? <p className={styles.storyNote}><strong>Please note:</strong> {story.note.trim()}</p> : null}
  </section>;
}
