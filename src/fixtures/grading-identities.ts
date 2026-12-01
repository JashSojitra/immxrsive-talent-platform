import legacy from "../../data/fixtures/final/legacy_export.json";
import scale from "../../data/fixtures/final/scale_fixture.json";

type FixtureIdentity = { id?: string; legacy_id?: string };
const scaleEntities: Partial<Record<keyof typeof legacy, FixtureIdentity[]>> = scale;
const gradingEntities = ["students", "projects", "companies", "collaborations"] as const;

export const gradingIdentities = Object.fromEntries(gradingEntities.map(entity => [
  entity,
  [...legacy[entity], ...(scaleEntities[entity] ?? [])].map((row: FixtureIdentity) => row.legacy_id ?? row.id!),
])) as Record<typeof gradingEntities[number], string[]>;
