import { launch } from "@/config/launch";
import { redirect } from "next/navigation";
export default function Stories() { redirect(launch.showStudentStories ? "/updates?category=student_success" : "/updates"); }
