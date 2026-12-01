# ImmXrsive World (`/world`)

A standalone, explorable 3D world for events and first meetings. It lives at `/world`, and its 3D code is only loaded on that page. The main navigation (desktop and mobile), homepage hero card and footer link into the world.

## Experience

- **Intro:** a slowly orbiting planet with the title and "Enter the world". The camera then swoops down to Spark.
- **Spark:** an original, gender-neutral guide (a floating ball of energy with an X-shaped core, eyes and a light trail). It is deliberately *not* the Algoma Thunderbird (a sacred Anishinaabe symbol and the university's dodem) or Boomer the Thunderbolt (an official mascot that would need university approval).
- **Places** (`src/components/world/world-content.ts`):
  - **XR Hub** (north pole): what ImmXrsive is. The centrepiece is the official IMMXRSIVE XR icon, built in 3D from the style guide's exact vector paths (`engine/xr-icon.ts`); it turns to face the viewer so it never reads mirrored. (It replaced an earlier abstract \"X\" to avoid any association with the X/Twitter brand.)
  - **24 Queen St E**: Algoma University's Brampton campus with Garden Square, modelled from Google Street View: a cream 11-storey tower with a full-height blue glass bay, a two-storey podium, a green glass canopy and the Algoma University sign band. Other tenants' signs are left blank on purpose.
  - **Stories House**: opens the **student shelf** full screen (see below). The list view keeps the story cards.
  - **Newsstand** (latitude -10, longitude 36): a pink/purple striped kiosk with five curled newspaper slots and an Updates sign. Arrival opens the list of recent published news and events. Select any edition to open The XR Times reader.
  - **Showcase Lab**: the first four published projects staff mark Featured, in display order. Empty exhibit slots say "Coming soon".
  - **Industry Dock**: partners and inquiries (bay, ferry, lighthouse).
  - **Launchpad**: join and sign in, with a real QR code (`public/world/join-qr.svg`).
- **Layout:** the world is a block inside the main site: the normal site header above it (its real height is measured, since the header is sticky with a 32 px portal bar), the site footer below it on scroll. It fills the viewport below the header. The intro uses the site's content column, type tokens (`--step-*`) and `.ui-button` dimensions. The intro offers "Enter the world" and "Back to main site".
- **Controls:** WASD/arrows to move, Shift to boost, Space to hop, E/Enter to go inside, M for the map, Esc to close. Click a building or label to fly there; on touch devices, use the joystick and tap. `turnInput` means "+ = right" everywhere (keys, joystick, autopilot), and Spark banks into the turn. Once the world is mostly scrolled away, keys scroll the page again and rendering pauses. On touch, vertical swipes scroll the page except in map mode.
- **Tour:** the "Tour" button flies to every place with a caption. It also starts by itself after 45 s idle.
- **Kiosk mode:** `/world?kiosk` is full screen without the site header and footer (so it shows its own course-project notice), enters automatically and starts the tour after 25 s idle. Use it at event tables.
- **List view:** the automatic fallback when WebGL is unavailable, also reachable at `/world?list`. The same content without WebGL. It is not advertised in the UI.
- **Quality:** resolution and then bloom drop automatically on slow devices. On a software renderer (SwiftShader, llvmpipe, Microsoft Basic Render Driver: no GPU, a blocklisted GPU, CI runners) the world starts at half resolution with no shadows, bloom or MSAA. `/world?hq` locks full quality (use it for recordings).

## Stories House shelf (`/world/stories-shelf.html`)

An adaptation of ThreeUI's **Complete Shelf** (`complete-shelf-v2.html`, SHA-256 `606f200fed8602c243f40a11c8c364f0e625c57f80e7c97dc76419da207f198e`), taken from the MIT-licensed npm package `@designcodeio/threeui@1.2.0` (© 2026 Meng To; licence in `public/world/THREEUI-LICENSE.txt`). Its scene, shaders, motion and interactions are kept verbatim. `scripts/threeui/adapt-complete-shelf.py` records every change and can regenerate the page from the original HTML:

```
npm pack @designcodeio/threeui@1.2.0 && tar -xzf designcodeio-threeui-1.2.0.tgz
python3 scripts/threeui/adapt-complete-shelf.py package/lib-dist/assets/landing-pages/complete-shelf-v2.html public/world/stories-shelf.html
```

Changes made:
- Seven reserved volumes replace the seven tools. At boot the shelf fetches `/api/world/stories`: up to seven published, approved student stories, padded with **Coming Soon** volumes.
- The tool cover-art atlas was removed. Covers are drawn in code from each volume's colours and motif, and a student photo goes in an arched window.
- The ImmXrsive accent replaces copper, and the editorial copy is rebranded.
- A hover preview card (avatar, name, preview text) for mouse users. On touch devices the selected volume's preview shows in the bottom bar instead.
- Flat-printed cover text instead of the floating foil text, so covers stay readable on any GPU.
- three.js r165 is self-hosted in `public/world/vendor/three-0.165.0` (MIT), so it doesn't depend on a CDN.
- Escape with no open volume tells the parent world to close the shelf, and the world stops rendering while the shelf is open.
- On a software renderer the shelf shows its static catalog: the 3D scene runs at about 1 fps there.

To add a story, publish it through **Updates & Stories** in the admin portal after student approval. The linked portfolio must remain public. The server supplies the student name, headline, avatar, excerpt and article link. The shelf waits at most four seconds for its API, then uses seven built-in Coming Soon volumes if offline. Both the 3D detail panel and static catalog offer **Read the full story**. In the world iframe this sends a same-origin `immxrsive:open-story` message; the parent validates the origin and the `/updates/` article path before navigating.

## Content rules

Everything in `world-content.ts` is real, approved content or an explicit placeholder. Do not add student names, quotes, photos or project claims without approval. Student stories and event/news posts come from published database records. The world route fetches them on the server and passes only public volume/paper fields into the client. The homepage separates student success stories (six) from event/news highlights (four), and the Newsstand lists at most five event/news posts.

## Code map

| File | Purpose |
|---|---|
| `src/app/world/page.tsx` | Route + metadata |
| `src/components/world/WorldExperience.tsx` | UI shell: intro, labels, panels, tour, kiosk, joystick, list view |
| `src/components/world/PlaceContent.tsx` | Place content shared by the panel and the list view |
| `src/components/world/engine/world.ts` | three.js renderer, camera rig, movement, autopilot flight, picking, labels, adaptive quality |
| `src/components/world/engine/terrain.ts` | Planet surface function, water, atmosphere, paths, scatter |
| `src/components/world/engine/buildings.ts` | The seven procedural buildings |
| `src/components/world/engine/spark.ts` | Spark character |
| `src/components/world/engine/sky.ts` | Stars, nebulae, moon, particle ring, drones |
| `scripts/generate-world-qr.ts` | Regenerates the QR code (`npx tsx scripts/generate-world-qr.ts [url]`) |

All geometry is generated in code: no paid 3D services and no external model files. `three` (MIT) is the only new runtime dependency.

## Visual pipeline

- Multisampled HDR composer: bloom → output → colour grade (purple-lifted shadows, gentle S-curve, vignette, fine grain).
- A key light follows the camera so whatever you look at is lit from the upper left, with soft PCF shadows near Spark.
- A holographic grid and a pulse that ripples out from the hub on the planet. Paths carry light flowing outward. Fireflies, slow clouds, twinkling stars and a fresnel glass shell on Spark.
- Environment-map reflections (PMREM) were tried and dropped: they rendered lit materials black on software/older GPUs, a risk for event laptops and projectors.
- Adaptive quality ladder: lower resolution → shadows off → bloom off.

## Credits

- The magnetic dock (`WorldDock.tsx`) and the kinetic title reveal are native reimplementations inspired by [Componentry](https://componentry.dev) (MIT, © 2026 Harsh Jadhav). No Componentry source is copied, and no Tailwind/shadcn was added.
- The world reuses the three.ui-derived architecture already documented in `docs/threeui-kage-provenance.md`: a full-viewport WebGL scene behind semantic DOM, damping, adaptive pixel ratio, reduced motion and explicit cleanup.

## Tests

- `tests/unit/world-controls.test.ts`: real keyboard/joystick steering, banking, Hop and autopilot arrival/facing, with GPU rendering mocked
- `tests/unit/world-content.test.ts`: content integrity, no invented content
- `tests/unit/world-software-renderer.test.ts`: software-renderer detection (world and shelf)
- `tests/frontend/world-list-view.test.tsx`: accessible list view
- `tests/browser/world.spec.ts`: `/world` intro inside the site chrome, kiosk mode, and the list fallback on desktop and 390 px


## Newsstand and The XR Times reader

The rack and panel use the same five latest published news or event posts. The rack uses curled, fanned sheets with a separate 512 × 704 canvas per filled slot. Each sheet prints the masthead, category, Toronto publication date and headline immediately. When a cover thumbnail loads, its sheet repaints once. Cover thumbnails use the bounded, same-origin `/media/<id>?variant=directory` WebP variant. Empty slots share a texture and read **More news soon**. Hovering a sheet or focusing its card lifts it on devices with motion enabled. The rack adds no lights and stays below 500 triangles.

Selecting a sheet or card (including in list view) pauses the world and opens a full-screen modal with a sandboxed iframe. The reader uses ThreeUI’s Original **3D Paper** shader, glass and drag-to-turn motion. The iframe receives bounded article text as query parameters. It renders a static article when running in list mode, on software renderers or when the GPU scene fails. The **Back to the world** action and Escape close the reader and restore focus. **Read the full story** asks the parent to navigate. The parent verifies the sandbox’s opaque origin, exact iframe window, per-open channel and selected `/updates/<slug>` path.

Regenerate `public/world/news-paper.html` with `python3 scripts/threeui/adapt-3d-paper.py`. The adapter verifies the Original HTML’s SHA-256 in the supplied bundle before applying its changes. The reader keeps bundled three.js r149, uses system fonts and enforces a CSP with hashes for the embedded scripts and stylesheet. See the [third-party notices](../../third_party/NOTICES.md).

`tests/frontend/newsstand.test.tsx` covers the rack budget, printed labels, empty slots and reduced-motion lift. `tests/unit/world-paper.test.ts` covers deterministic generation, the static article and its message boundary. `tests/unit/world-updates.test.ts` covers the published-article projection and Toronto date format.

## Published Stories House exterior

The exterior reads `/api/world/stories`, sharing the shelf's publication and consent filtering. Its first two front frames use the two most recent published stories; empty or photo-less slots display the official neutral XR mark. A failed fetch retains the server-provided snapshot. Clicking a filled frame, or focusing its matching link in Places and pressing Enter, navigates through the same same-origin story validation as the shelf. The no-WebGL list and software-rendered shelf still expose the published stories. See [profile-and-stories-polish.md](profile-and-stories-polish.md) for migration and regression evidence.


## Featured Showcase Lab

The world route uses the public project directory's Featured fields and publication gates, shared with the homepage WorkIndex and `/showcase`. The server selects up to four projects by display order, with ties resolved in directory order (title, then ID). Each project includes a title, a summary of up to 240 characters, its domain and technology tags, and its first directory screenshot thumbnail if available. The thumbnail variant is a WebP bounded to 640 pixels per side.

The lab draws the project title and exhibit number onto the existing four canvas textures, with text-only placeholders for unused slots. The textures are created once and shared by each panel's two faces. The 3D scene makes no project image requests. Clicking or tapping a filled panel opens the same-origin project detail page. Each filled exhibit has a keyboard-accessible link in Places. The Showcase panel and list fallback show the same projects and links, with “Featured work coming soon” for an empty collection.

`tests/integration/public-directory.test.ts` covers publication, staff ordering and the four-project limit. The world controls, Showcase exhibit and list view tests cover the 3D link destinations, canvas labels and accessible fallback.
