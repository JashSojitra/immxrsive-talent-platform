# Reviewer test access

Before review, staff should provision the following approved reviewer identities and test data.

| Reviewer identity or scenario | Setup |
| --- | --- |
| Verified student maintainer | Sign in at `/student/sign-in` with the reviewer's GitHub identity and complete institutional verification. Provide an owned editable profile and an eligible student-managed project to publish and submit for staff verification. |
| Verified student contributor | Use a separate verified student identity with a published profile. Give this account a pending invitation to the maintainer's project. |
| Staff administrator | Sign in at `/admin/sign-in` with a separate GitHub identity. A platform super administrator independently verifies the account reference and assigns `xr_admin` at `/admin/settings/access` for import, claim review and staff workflows. |
| Unclaimed-profile scenario | Import and confirm a fixture profile such as LS02 is public and unowned. Provide a verified reviewer identity with no existing profile and a different verified institutional address. Give the reviewer the profile URL and have them request a claim at `/student/profile/claim`. The separate administrator resolves it at `/admin/profile-claims`. |
| Employer and public visitor | Provide public deep links for a published profile, a project with demo and fallback evidence, and a partner. These journeys are available without an account. |

Put the actual access details, scenario URLs, setup and any reset instructions in Moodle Online text under **Reviewer test access**. Keep credentials and verification codes out of the repository. Rehearse exact-email automatic approval and ownership reassignment with isolated test identities on a disposable database.
