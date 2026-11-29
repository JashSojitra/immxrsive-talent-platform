export const STANDARD_SKILLS = ["Accessibility", "Blender", "C#", "Docker", "FastAPI", "Figma", "JavaScript", "Machine Learning", "Maya", "Meta Quest", "Node.js", "OpenXR", "PostgreSQL", "Python", "React", "RealityKit", "Shader Development", "Swift", "Three.js", "TypeScript", "UX Research", "Unity", "Vision Pro", "WebXR", "Next.js", "SQL", "Java", "C++", "Git", "AWS", "Azure", "Vercel", "Supabase", "MongoDB", "Express", "REST APIs", "LLMs", "RAG", "AI Agents", "PyTorch", "TensorFlow", "Unreal Engine", "Vite", "GSAP", "MapLibre", "Sanity CMS", "Playwright", "UI Design"];
export function skillKey(value: string): string {
  const lower = value.trim().toLowerCase();
  if (lower === "c++") return "cplusplus";
  if (lower === "c#") return "csharp";
  return lower.replace(/[^a-z0-9]/g, "");
}
const aliases: Record<string, string> = { js: "JavaScript", ts: "TypeScript", py: "Python", postgres: "PostgreSQL", psql: "PostgreSQL", node: "Node.js", threejs: "Three.js", ml: "Machine Learning", next: "Next.js", reactjs: "React", expressjs: "Express", unreal: "Unreal Engine", tf: "TensorFlow", rest: "REST APIs", llm: "LLMs", aiagent: "AI Agents" };
export function canonicalSkill(value: string): string {
  const key = skillKey(value);
  return aliases[key] ?? STANDARD_SKILLS.find(name => skillKey(name) === key) ?? value.trim();
}
export function validSkillName(value: string) {
  return value.trim().length > 0 && value.trim().length <= 40 && /[a-z0-9]/i.test(value) && /^[a-z0-9 +#./&()_-]+$/i.test(value);
}
export function uniqueSkillNames(values: string[]) {
  return [...new Map(values.map(value => { const name = canonicalSkill(value); return [skillKey(name), name]; })).values()];
}
