# Student books and tagged updates

Part 6 of PR #29, on `fix/profile-and-stories-polish`.

## Public behavior

- `/api/world/stories` returns up to seven student books, then Coming Soon placeholders. Each book has a stable public key, student name/role/photo, an optional profile link, and `highlights` containing title, ISO date, excerpt, category and `/updates/[slug]` URL. Entries and books are ordered by their latest published item. Each article appears once per student, even when an attribution resolves to the same profile twice. The existing root `href` and `excerpt` remain as the newest entry for exterior-frame and older shelf callers.
- Student success articles belong to their featured student. News and events belong to tagged students too, with small News/Event labels in their books. Opening a 3D book shows the complete list; the no-WebGL/software catalog opens the same list in a keyboard-accessible native dialog. Escape closes the dialog before returning to the parent world.
- The Newsstand still contains the latest five news/event posts. Homepage Student Stories uses each student's latest student-success highlight, capped at six distinct students; multiple articles from one student cannot crowd out the others.
- Tagged published news/events appear in the linked public profile's Featured in list. Removing a tag removes that association while leaving the Newsstand article intact. Unpublished profiles are not exposed through linked tags.

## Identity and privacy

Staff can pick linked profiles or reuse a featured-person record, or enter a new featured person with optional private Algoma email, photo and recorded consent. Private email matching groups repeated records and links them when a verified profile is available. Same-name people without an email remain distinct; staff reuse the existing featured-person picker to add more highlights for that person. Names alone are never treated as identity.

Public responses use profile/person UUIDs and explicit safe fields; email addresses, matching keys and consent notes stay private. Featured-person details are snapshotted per tag and per article, so draft edits to a shared record cannot change an existing public book's cover. Draft/archived posts never enter a book, and featured-person images are public only while referenced by a published, consented story or tag. Both new tables have RLS and deny anonymous/authenticated Data API access.

## Migration

**Production migration required:** apply `drizzle/20261129195824_student_story_books.sql` after `20261129183922_profile_skills_background.sql`, through the existing migration journal. It adds featured-person identities, the article tag relation and snapshots, and backfills existing stories without rewriting their copy, consent or publication history. Existing private email matches share one identity; email-free legacy articles retain distinct identities until staff choose an existing person in the editor. Existing verified affiliations are reconciled internally without publishing a private profile.

Drizzle metadata now follows timestamp ordering and `drizzle.config.ts` selects timestamp prefixes; this avoids regenerating columns already added by migration 0019. The SQL and journal for 0019 remain unchanged.

No production data write or migration was performed for this addition.

## Evidence

Integration tests cover more than seven articles for one student, seven-book limits, multiple students, tagged news/events in books and profiles, tag removal, drafts, same-name identities, email reconciliation, consent/role validation, RLS and legacy migration preservation. Browser tests publish a tagged news item, exercise both identity types, check photo privacy, open all highlights and navigate to an article, check one homepage tile and Featured in, then remove a tag. Desktop 1440 and mobile 390 screenshots are under [screenshots/profile-and-stories-polish/part6](screenshots/profile-and-stories-polish/part6).
