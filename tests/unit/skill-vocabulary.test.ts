import { expect, test } from "vitest";
import { canonicalSkill, skillKey, uniqueSkillNames, validSkillName } from "@/skills/vocabulary";
test("skills normalize aliases, case and punctuation without conflating C languages", () => {
  for (const [input, expected] of [["js", "JavaScript"], ["PYTHON", "Python"], ["py", "Python"], ["psql", "PostgreSQL"], ["Node JS", "Node.js"], ["three-js", "Three.js"], ["ml", "Machine Learning"], ["next.js", "Next.js"]]) expect(canonicalSkill(input)).toBe(expected);
  expect(skillKey("  My-Skill ")).toBe(skillKey("my skill"));
  expect(uniqueSkillNames(["py", "Python", "python"])).toEqual(["Python"]);
  expect(new Set([skillKey("C"), skillKey("C++"), skillKey("C#")]).size).toBe(3);
});
test("custom names are bounded and reject markup, controls and punctuation-only values", () => {
  expect(validSkillName(" Spatial OS / XR+ ")).toBe(true);
  for (const name of ["", "---", "<script>", "x".repeat(41), "skill\nname"]) expect(validSkillName(name)).toBe(false);
});
