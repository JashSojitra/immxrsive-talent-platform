import Image from "next/image";
import Link from "next/link";
import type { PublicPerson } from "./people";
import styles from "./updates.module.css";

export function TaggedStudents({ students }: { students?: PublicPerson[] }) {
  const visible = students?.filter(student => student.name.trim());
  if (!visible?.length) return null;

  return <ul className={styles.studentChips} aria-label="Tagged students">
    {visible.map(student => {
      const label = <>
        {student.avatarMediaId && <Image src={`/media/${student.avatarMediaId}`} alt="" width={32} height={32} unoptimized />}
        {student.name}
      </>;
      return <li key={student.featuredPersonId ?? student.id}>
        {student.id
          ? <Link className={styles.studentChip} href={`/students/${student.id}`}>{label}</Link>
          : <span className={styles.studentChip}>{label}</span>}
      </li>;
    })}
  </ul>;
}
