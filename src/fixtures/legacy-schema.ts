import { z } from "zod";
import { AVAILABILITY_VALUES } from "./schema";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const label = z.string().trim().min(1).max(300);
const detail = z.string().trim().max(6000).default("");
const date = z.iso.date().nullish();
const links = z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,50}$/), z.string().max(2048)).default({});
const legacyId = z.object({ legacy_id: id }).or(
  z.object({ id }).transform(({ id: legacy_id }) => ({ legacy_id })),
);
const availability = z.enum(AVAILABILITY_VALUES);
const student = z.object({
  name: label,
  email: z.string().trim().toLowerCase().pipe(z.email()).nullish(),
  status: z.enum(["current", "alumni"]),
  publication: z.enum(["published", "unpublished", "retired"]),
  availability: availability.transform(value => [value]).or(z.array(availability)).nullish().transform(values => [...new Set(values)]),
  skills: z.array(label).default([]),
  availability_confirmed: date,
  claimed: z.boolean().default(false),
  possible_duplicate_of: id.optional(),
  headline: detail,
  program: detail,
  links,
}).and(legacyId);
const project = z.object({
  title: label,
  description: detail,
  domain: detail,
  repository: z.string().max(2048).nullish(),
  contributors: z.array(z.object({ role: label }).and(
    z.object({ student_legacy_id: id }).or(
      z.object({ student_id: id }).transform(({ student_id: student_legacy_id }) => ({ student_legacy_id })),
    ),
  )),
  demo_url: z.string().max(2048).nullish(),
  technologies: z.array(label).default([]),
  links,
}).and(legacyId);
const company = z.object({
  name: label.max(160),
  domain: z.string().trim().max(253).nullish(),
  description: detail,
  sector: z.string().trim().max(200).default(""),
  location: z.string().trim().max(300).default(""),
  possible_duplicate_of: id.optional(),
}).and(legacyId);
const collaboration = z.object({
  legacy_id: id,
  company_legacy_id: id,
  title: label.max(200),
  description: detail,
  outcome: detail,
  year: z.number().int().min(1900).max(2200).nullish(),
  date,
  status: z.enum(["past", "current"]),
  visibility: z.enum(["public", "limited", "private"]),
  project_legacy_ids: z.array(id),
});

export const legacyExportSchema = z.object({
  students: z.array(student),
  projects: z.array(project),
  companies: z.array(company),
  collaborations: z.array(collaboration).default([]),
});

export const legacyRequestSchema = z.object({
  dryRun: z.boolean(),
  source: z.unknown(),
}).strict();
