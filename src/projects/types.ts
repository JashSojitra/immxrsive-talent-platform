import type { ProjectDraft } from "./validation";
export type ProjectEditorData = {
  project: { id: string; version: number; publicationStatus: "published" | "unpublished" };
  draft: ProjectDraft;
  /** True while staff have enabled the full player for the current live demo URL. */
  demoTrusted?: boolean;
};
export type ProjectRoleOption = { id: string; name: string };
