import { launch } from "@/config/launch";
import Link from "next/link";
import { publicArticles } from "@/updates/service";
import { queryRetiredStudentProfile } from "@/db/queries/student-profile";
import { getRuntimeDatabase } from "@/db/runtime";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import styles from "@/components/student-profile/student-profile.module.css";
import { StudentProfileView } from "@/components/student-profile/StudentProfileView";
import { getPublicStudentProfile } from "@/db/public-student-profile";

export const dynamic = "force-dynamic";

type StudentProfilePageProps = {
  params: Promise<{ studentId: string }>;
};

export async function generateMetadata({ params }: StudentProfilePageProps): Promise<Metadata> {
  const { studentId } = await params;
  const profile = await getPublicStudentProfile(studentId);

  if (!profile) {
    return {
      title: "Student profile not available",
      description: "The requested ImmXrsive student profile is not publicly available.",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: profile.name,
    description: `${profile.headline} — ${profile.program}. View verified skills and project evidence on ImmXrsive.`,
  };
}

export default async function StudentProfilePage({ params }: StudentProfilePageProps) {
  const { studentId } = await params;
  const profile = await getPublicStudentProfile(studentId);

  if (!profile) {
    if (await queryRetiredStudentProfile(getRuntimeDatabase(), studentId)) {
      return <main className={styles.page}>
        <section className={styles.inquirySection}>
          <h1 className={`ui-display ${styles.stateTitle}`}>This portfolio has been retired</h1>
          {launch.showTalent && <Link className={styles.inquiryCta} href="/talent">Return to talent</Link>}
        </section>
      </main>;
    }
    notFound();
  }

  const story = (await publicArticles(getRuntimeDatabase(), "student_success")).find(a => a.studentProfileId === studentId);
  return <>{story && <aside style={{ padding: "2rem" }}><Link href={`/updates/${story.slug}`}>Featured story: {story.title}</Link></aside>}<StudentProfileView profile={profile} /></>;
}
