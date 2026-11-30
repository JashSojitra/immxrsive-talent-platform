# Final Release Requirements (verbatim from course Moodle, saved 2026-11-30)

Authoritative source for F.01-F.41. Where any prompt summary differs, this file wins.

10. Final Release - Requirements
Project 1 - Final Release Requirements
Production Readiness: Could This Replace the
Existing Site?
Final Release Question
Could this product realistically replace the existing ImmXrsive public site and
continue operating as students, projects, partners, and external systems change?
The Final Release is cumulative. It is not a request to add a large unrelated feature set.
The Final Product Result freezes Friday, November 27, 2026, at 11:59 p.m. Toronto time. Scope
accordingly: this release is cumulative hardening, and the requirement list is long precisely
because almost all of it is work on what already exists.
Core Acceptance Journeys
Employer
Find talent -> inspect evidence -> initiate inquiry
Student
Sign in -> maintain profile -> publish -> add collaborative evidence
Contributor
Accept project relationship -> control own contribution
Staff
Review/verify -> maintain company/collaboration -> resolve exceptional case
Public Visitor
Browse project -> experience demo if possible -> receive useful fallback if notProvided Fixtures
Use, from Final Release Fixtures in the Final Release section:
legacy_export.json  — the legacy data to migrate.
legacy_expected_results.json  — what a correct migration finds in it: the record counts,
the duplicate it must detect, the broken reference it must report, and the profiles that
must remain unclaimed. These are the acceptance criteria for F.01–F.03, not a file to
import.
scale_fixture.json  — the larger dataset for the scale requirements.
Earlier Release 2-4 fixtures remain available for regression and adversarial testing.
The instructor may provide additional hidden legacy records and broken external URLs.
Requirements
A. Legacy Migration and Record Continuity

F.01 - Repeatable Legacy Import - Staff can import the supplied legacy export through a
repeatable migration/import process. The solution must not require manually recreating
every student/project/partner page.

F.02 - Idempotent Re-Import - Re-running the same legacy import does not silently create
duplicate copies of records already imported. The import reports
created/updated/skipped/conflict counts or equivalent evidence.

F.03 - Migration Validation Report - The import identifies malformed/missing references and
conflicts rather than silently discarding or inventing relationships.

F.04 - Shared Project Migration - A legacy project with multiple contributors becomes one
shared project with the intended contributor relationships.

F.05 - Historical Partner/Collaboration Migration - Legacy partner and collaboration history
remains representable as current/past records rather than flattening all partners into a single
current-state flag.

F.06 - Stable Public Identity - Migrated student/project/partner records use stable internal
identifiers. A display-name, GitHub username, repository URL, or company domain change
must not be the sole identity key that destroys record continuity.
B. Legacy Profile Claim and Recovery

F.07 - Imported Profiles Can Be Unclaimed - A migrated public student/alumni profile can
exist before its owner creates an account.

F.08 - Claim Existing Profile - A verified user can request ownership of an imported
unclaimed profile.
Automatic approval is permitted only when the address the user verified under R2.04 is the
same address the legacy record already carried. Every other claim enters staff review.
Matching on name, GitHub handle, or merely holding some approved-domain address is
never sufficient (F.09).

F.09 - Claim Safety - GitHub-name similarity or possession of any Algoma email must not
allow a user to take over an unrelated legacy profile.

F.10 - Staff Claim Resolution - Staff can approve/reject ambiguous claims and
recover/reassign ownership when justified.
C. Alumni, Availability, and Retirement

F.11 - Graduation Does Not Retire Profile - Current student and alumni status are separate
from whether the public portfolio remains visible.

F.12 - Verified Affiliation Persists - A user's previously verified Algoma affiliation does not
expire merely because the user becomes an alumnus. Ordinary alumni sign-in does not
require repeated affiliation verification.

F.13 - Talent Availability State - The platform distinguishes whether a public profile is
actively seeking opportunities from whether the portfolio is publicly visible.
At minimum support: - Active Talent; - Showcase Only.

F.14 - Stale Availability - Availability has a last-confirmed date. For the assessed release,
availability older than 365 days is considered stale and must not be presented as current job-
seeking availability without reconfirmation.

F.15 - Profile Lifecycle - Support at least: - published active/showcase; - unpublished; -
retired/archived.
Retirement/archive is distinct from destructive deletion.

F.16 - Shared History Survives Retirement - Retiring/unpublishing a student's personal
profile does not cascade-delete shared projects or verified historical collaborations needed by
other public records.
D. Duplicate Resolution and Recovery

F.17 - Staff Duplicate Merge - Staff can merge at least duplicate student profiles or duplicate
company records while preserving relevant project/collaboration relationships and preventing
dangling references.

F.18 - Redirect/Continuity After Merge - Where a public URL was reachable before a merge,
visiting it afterwards must still lead the visitor to the surviving record — by redirect, or by a
page that names what happened and links to it. A bare 404, or a page for an unrelated
record, fails. A URL that was never publicly reachable is out of scope.

F.19 - Project Maintainer Recovery - Staff can assign a new maintainer when the previous
maintainer is unavailable without creating a new project or erasing contributor history.
E. Privacy, Security, and Authorization
Regression

F.20 - Server-Side Privacy Regression - Private profile fields and private/limited collaboration
data are absent from every response the server gives a caller who is not entitled to them —
public pages, public API responses, and any authenticated response to a signed-in user who
is not the owner or staff. Omitted from the payload, not hidden by the client.

F.21 - Authorization Regression - Direct requests cannot bypass profile ownership,
contributor-owned statements, project-maintainer restrictions, or staff/admin restrictions.

F.22 - Untrusted Content Regression - Resume content, company website content,
biography/project text, and demo/embed configuration are treated as untrusted input and
cannot directly execute arbitrary script or grant verification/permissions.

F.23 - Secret Handling Regression - Deployment credentials/secrets intended for server-side
use are not committed to public source history or exposed in browser-delivered
configuration.
F. Accessibility, Mobile, and Usability
Regression

F.24 - Core Keyboard Accessibility - The primary employer, student, contributor, and staff
review workflows can be completed using keyboard navigation, with visible focus and
meaningful labels. This covers the controls your application renders; the internals of a third-
party embedded experience are not yours to fix, but reaching, launching and leaving it must
work by keyboard.F.25 - Mobile Public/Student Workflow - At 390 CSS pixels, the core public employer journey
and ordinary student profile/project-maintenance journey remain usable without horizontal-
only interaction or desktop-only controls.

F.26 - Accessible Public Content - Meaningful public images/media have appropriate text
alternatives/labels where applicable, form errors identify the affected control, and controlled
themes cannot remove required focus/label behavior.
This course evaluates selected observable accessibility behavior; it does not ask teams to
claim formal legal/WCAG certification.
G. Scale and Performance Discipline

F.27 - Scale Fixture - Import/use the supplied scale fixture or an equivalent generated dataset
containing at least 200 public/retired student records and 100 projects using the same import
and query paths the product uses for ordinary data. Loading the fixture through a dedicated
code path that ordinary records never take defeats the point of the requirement.

F.28 - Bounded Directory Loading - Loading the talent directory over the scale dataset must
not fetch a number of records that grows with the size of the dataset. Pagination, server-side
filtering, lazy loading or an equivalent approach are all acceptable; the observable test is that
the directory's first load transfers roughly the same amount whether the database holds 20
students or the scale fixture's 220. No resume file, full-size project media asset, or playable
runtime is fetched by that request at all.

F.29 - Heavy Media Deferred - Opening a directory or project listing page must not download
or initialize a playable runtime, a video, or a full-size media asset for any listed item.
Thumbnails and placeholders are expected; the real asset is fetched only when the visitor
opens that item or launches it (F.33). Observable in the browser's network panel.
H. External Failure and Operational
Resilience

F.30 - Integration Failure Isolation - Failure of GitHub import, email verification delivery,
company-site import, an external video, or a playable demo does not make unrelated public
browsing or maintained records unusable.

F.31 - Useful Error and Recovery - Major integration failures provide a human-readable error
and an appropriate retry/manual/fallback path rather than a raw exception or blank screen.

F.32 - Operational Diagnostics - Developers/staff have enough non-public diagnostic
evidence to investigate failed integrations and unexpected server errors, such astimestamped logs and relevant request/integration context without logging sensitive secrets.
I. Advanced Playable/XR Hardening

F.33 - Explicit Launch / Lazy Runtime - A heavy playable experience initializes only after an
intentional visitor action such as Play / Launch , not on ordinary directory/project-page load.

F.34 - Capability/Fallback - When the browser/device cannot use the configured interactive
experience, the visitor receives a clear fallback such as video, screenshots, or project
information instead of raw runtime errors.

F.35 - Permission Timing - Camera, microphone, XR/device, or similar permissions required
by an embedded experience are not requested by the parent site merely from loading the
project page. They occur only after an intentional launch where required.

F.36 - Controlled Embed Boundary - Project owners supply structured values — a URL and its
type — never raw markup. Nothing a project owner enters may run as script in the parent
page's origin. Where an external experience is embedded, it runs isolated from the parent
application, for example in a sandboxed frame, so that it cannot read the visitor's session or
act as them.

F.37 - Broken/Retired Build State - A demo can be marked unavailable/archived/replaced
without deleting the project. A broken build leaves project history and fallback evidence
usable.

F.38 - Failed Launch Isolation - A 404, timeout-like failure, or runtime initialization error in a
demo does not break the parent site's navigation or other project/profile content; the visitor
can exit/close/recover.
J. Final Acceptance and Release Evidence

F.39 - Full Regression - Release 1-4 core user journeys continue working after
migration/hardening changes.

F.40 - Known Issues / Launch Notes - The team provides a concise launch-readiness note
identifying known limitations, migration issues, operational assumptions, and any remaining
risks rather than hiding them.

F.41 - Assessed Version - The evaluated launch candidate is tagged FINAL-submission  or
instructor-approved equivalent.
Explicit Non-Requirements
The Final Release does not require: - native App Store publication; - employer accounts or
internal messaging; - full university SSO integration; - formal legal/security certification; -
universal browser support for every native XR project; - enterprise-scale monitoring
infrastructure.
Final Usability Standard
A product is not launch-ready merely because all data structures exist.
A normal employer, student, contributor, and staff tester should be able to complete their
primary journeys without the development team explaining the internal architecture.
Required Final Submission
Submit: - launch-candidate deployed URL; - repository URL; - FINAL-submission  tag; -
migration command/tool/instructions; - migration result report for supplied legacy fixture; -
release/launch notes and known issues; - Reviewer test access, submitted as described in
Reviewer test access in the Student Course Operations Handbook; - short operational note
covering deployment, external dependencies, and diagnostics; - evidence of scale-fixture test;
- completed team regression checklist; - release_submission.md , from the template in
Submission Templates (Team Project Bootcamp section), with FINAL-submission  as the tag; -
completed evaluation_adapter.json . Start from evaluation_adapter_template.json  in the
same place and extend it with the routes this release adds — the migration entry point, claim
and recovery, alumni/retirement state, and anything added since Release 4. The adapter tells
peer, agent, instructor, and any automated evaluator where your implementation exposes
behaviour these requirements already demand. It is route/setup evidence, not proof that the
behaviour passed, and it does not prescribe your framework, schema, or URL design.
Reviewer test access
Follow Reviewer test access in the Student Course Operations Handbook. Submit the details
in Moodle Online text under Reviewer test access.
