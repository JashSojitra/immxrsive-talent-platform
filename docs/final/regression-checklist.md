# Final regression checklist

Record the candidate commit, environment, browser, viewport and reviewer for the run. In Result, record pass/fail and a short evidence reference for each step. Use an isolated candidate with disposable accounts and fixtures for state-changing checks. Repeat interactive steps using the keyboard, including visible focus, labelled controls and error recovery.

| Journey | Step | Check | Result |
| --- | --- | --- | --- |
| Employer | 1 | Open `/talent` at desktop and 390 CSS px. Search and filter by relevant skills and current availability, then page through results. Check that stale availability does not count as actively seeking. | |
| Employer | 2 | Open a matching student's public portfolio and follow a project link. Inspect project evidence and attributed contributions. Check public HTML and API payloads for absence of private fixture fields. | |
| Employer | 3 | Open the contextual project inquiry. Submit once with a missing required field to check labelled errors, then send a valid test inquiry and confirm its recorded source. | |
| Student | 1 | Sign in through GitHub at `/student/sign-in`. Complete affiliation verification and check a returning alumnus can sign in with stored verification. | |
| Student | 2 | Edit and preview a profile at `/student/profile/edit` at 390 CSS px. Use a controlled theme and check focus and labels. Publish and verify the public projection as a second signed-in user. | |
| Student | 3 | Try claiming an unowned fixture profile with a different verified address in a separate account. Verify the request goes to staff review and the profile owner does not change. | |
| Student | 4 | Create or update a project, publish it, invite a verified contributor and confirm a single shared project URL. Simulate a GitHub import failure and check manual editing still works. | |
| Student | 5 | Change a published profile to alumni, switch availability to Showcase Only, then retire it. Check its disappearance from talent discovery and confirm the shared project and verified history remain available to other participants. | |
| Contributor | 1 | Sign in separately and open `/student/project-invitations`. Accept the invitation and verify the relationship appears on the original project. | |
| Contributor | 2 | Edit your own contribution statement and review the permitted public projection. Verify direct requests to modify another contributor's statement or restricted project fields are denied. | |
| Contributor | 3 | Withdraw your contribution and check that the other contributor's evidence and project URL still work. | |
| Staff | 1 | As a separate XR administrator, dry-run the legacy import, compare expected findings, apply, and repeat. Check identities, relationships and collaboration visibility. Verify a nonstaff request is rejected. | |
| Staff | 2 | Review a submitted project verification request and confirm the official marker only after approval. Create or edit a company and a historical collaboration. Verify nonstaff public and signed-in payloads omit private details and respect limited visibility. | |
| Staff | 3 | Resolve or recover an imported profile claim at `/admin/profile-claims`. Verify authorization, the stable profile ID and the audit trail. | |
| Staff | 4 | Use **Merge duplicates** (`/admin/merge-duplicates`) and **Maintainer recovery** (`/admin/maintainer-recovery`). Verify transferred relationships, 308 responses from prior public URLs, and preserved contributor history and project URL. | |
| Staff | 5 | Reproduce a controlled integration failure, locate sanitized context in **Diagnostics** (`/admin/diagnostics`), and correlate with server logs using the request ID when available. | |
| Public Visitor | 1 | Browse `/projects` and inspect initial listing network requests. Open a project with known demo and fallback evidence. Confirm no playable runtime or permission prompt before launch. | |
| Public Visitor | 2 | Launch an available demo with the keyboard, inspect the frame boundary, exit and continue navigating. Verify that raw embed markup cannot be saved as demo configuration. | |
| Public Visitor | 3 | Open a project with an unavailable, archived or replaced build and follow its fallback. Try a failed or slow launch in a separate case and verify the project, recovery actions and navigation remain usable. | |
