import "server-only";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { adminEvents, adminProjectDetails, projectTechnologies, skills, studentSkills, studentProfileSkills } from "@/db/schema";
import { lockStaff, fail } from "./service";
import { lockSkills } from "@/skills/service";
import { canonicalSkill, skillKey, uniqueSkillNames, validSkillName } from "@/skills/vocabulary";
const commandSchema = z.object({ action: z.enum(["promote", "rename", "merge"]), id: z.string().min(1).max(120), name: z.string().max(40).optional(), targetId: z.string().max(120).optional() }).strict();
export async function adminSkills(db: Database, actor: string) {
  return db.transaction(async tx => {
    await lockStaff(tx, actor);
    return tx.select({ id: skills.id, name: skills.name, isStandard: skills.isStandard,
      usageCount: sql<number>`(select count(*) from student_profile_skills where skill_id = ${skills.id}) + (select count(*) from student_skills where skill_id = ${skills.id}) + (select count(*) from project_technologies where technology_name = ${skills.name}) + (select count(*) from admin_project_details where content->'technologies' ? ${skills.name})`.mapWith(Number),
    }).from(skills).orderBy(skills.name);
  });
}
export async function changeSkill(db: Database, actor: string, raw: unknown) {
  const command = commandSchema.parse(raw);
  await db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    await lockSkills(tx);
    const rows = await tx.select().from(skills);
    const source = rows.find(s => s.id === command.id);
    if (!source) fail("NOT_FOUND", 404);
    if (source.isStandard) fail("STANDARD_SKILL", 422, "Select a custom skill.");
    if (command.action === "promote") {
      await tx.update(skills).set({ isStandard: true }).where(eq(skills.id, source.id));
    } else {
      const target = command.action === "merge" ? rows.find(s => s.id === command.targetId) : null;
      if (command.action === "merge" && (!target || target.id === source.id)) fail("INVALID_TARGET", 422);
      const name = target?.name ?? canonicalSkill(command.name ?? "");
      if (!validSkillName(name)) fail("INVALID_NAME", 422, "Use up to 40 letters, numbers or basic symbols.");
      if (!target && rows.some(s => s.id !== source.id && skillKey(s.name) === skillKey(name))) fail("DUPLICATE_SKILL", 409, "Merge into the existing skill instead.");
      if (target) {
        for (const table of [studentSkills, studentProfileSkills]) {
          const owner = table === studentSkills ? "student_id" : "profile_id";
          await tx.execute(sql`delete from ${table} a using ${table} b where a.skill_id = ${source.id} and b.skill_id = ${target.id} and a.${sql.raw(owner)} = b.${sql.raw(owner)}`);
          await tx.update(table).set({ skillId: target.id }).where(eq(table.skillId, source.id));
        }
      }
      // Technologies store labels, so update both student and staff project paths.
      const technologies = await tx.select().from(projectTechnologies).where(eq(projectTechnologies.technologyName, source.name));
      for (const technology of technologies) {
        const existing = await tx.select().from(projectTechnologies).where(eq(projectTechnologies.projectId, technology.projectId));
        if (name !== source.name && existing.some(t => t.technologyName === name)) await tx.delete(projectTechnologies).where(sql`${projectTechnologies.projectId} = ${technology.projectId} and ${projectTechnologies.technologyName} = ${source.name}`);
        else await tx.update(projectTechnologies).set({ technologyName: name }).where(sql`${projectTechnologies.projectId} = ${technology.projectId} and ${projectTechnologies.technologyName} = ${source.name}`);
      }
      const details = await tx.select().from(adminProjectDetails).where(sql`${adminProjectDetails.content}->'technologies' ? ${source.name}`);
      for (const detail of details) await tx.update(adminProjectDetails).set({ content: { ...detail.content, technologies: uniqueSkillNames(detail.content.technologies.map(n => n === source.name ? name : n)) } }).where(eq(adminProjectDetails.projectId, detail.projectId));
      if (target) await tx.delete(skills).where(eq(skills.id, source.id));
      else await tx.update(skills).set({ name, normalizedName: skillKey(name) }).where(eq(skills.id, source.id));
    }
    await tx.insert(adminEvents).values({ actorUserId: actor, action: `skill_${command.action}`, note: "", snapshot: { previous: source, command } });
  });
  return adminSkills(db, actor);
}
