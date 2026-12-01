# Release Submission

- Release: FINAL
- Team: team-01
- Project Option: Project 1
- Deployment: https://immxrsive-talent-platform.vercel.app
- Repository: https://github.com/JashSojitra/immxrsive-talent-platform
- Release tag: FINAL-submission
- Commit: a7e2cadc092c2df076196723e7a4a55dd8de434a (deployed PR #39 merge on main; the submission tag identifies the subsequent documentation-only commit)
- Adapter: [evaluation_adapter.json](evaluation_adapter.json)
- Known issues: Duplicate profile candidate, unresolved legacy contributor, and external demo variability. See [launch notes](docs/final/launch-notes.md).
- Test notes: Production migrations are applied and independently verified through all 26 journal entries. The owner confirmed #39 is live and the staff-page legacy import succeeded (talent count 22 → 27; LS02 redirects to its stable UUID). [Release validation](https://github.com/JashSojitra/immxrsive-talent-platform/actions/runs/46547147453) passed on the merged PR's head, 6835983218bfd1b36c460244fd341a88d4af3b1f: migrations, typecheck, lint, unit/frontend, integration, production build and browser tests. Production dry-run re-import counts remain unverified because the CLI blocks the protected production project. Recorded scale measurements and manual team regression sign-off remain outstanding; automated checks do not replace that sign-off.

## Test accounts

Use the roles and scenario setup in [reviewer access](docs/final/reviewer-access.md). Submit actual access details in Moodle Online text under **Reviewer test access**.

## Release-specific evidence

- [Legacy import instructions](docs/final/migration-guide.md)
- [Legacy fixture findings and production report](docs/final/migration-report.md)
- [Release and launch notes](docs/final/launch-notes.md)
- [Scale fixture evidence](docs/final/scale-evidence.md)
- [Team regression checklist](docs/final/regression-checklist.md)

## Operational note

[Deployment, dependencies, diagnostics and post-grading retirement](docs/final/operational-note.md)
