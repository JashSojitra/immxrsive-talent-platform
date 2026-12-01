import { launch } from "@/config/launch";
import { INDUSTRY_INTAKE_URL } from "@/config/launch";
/**
 * Content for the ImmXrsive World (/world).
 *
 * Every entry here is either real, approved content or an explicit "coming soon" slot.
 * Nothing is invented: unknown projects and students show a placeholder instead of copy.
 * The 3D engine and the accessible list view both render from this single source.
 */

export type PlaceId = "hub" | "queen" | "stories" | "showcase" | "dock" | "launchpad" | "newsstand";

export type WorldLink = { label: string; href: string; external?: boolean };

export type StoryCard =
  | { kind: "student"; name: string; role: string; initials: string; photo?: string; preview: string; highlights?: import("@/updates/world-content").StoryHighlight[]; profileHref?: string; href?: string }
  | { kind: "coming-soon" };

export const SHOWCASE_SLOTS = 4;

export type ShowcaseProject = {
  id: string;
  title: string;
  summary: string;
  domain: string;
  tags: string[];
  thumbnail: { url: string; alt: string } | null;
};

export function showcaseProjectHref(id: string) {
  return `/projects/${encodeURIComponent(id)}`;
}

export function exhibitLabel(index: number) {
  return `Exhibit ${String(index + 1).padStart(2, "0")}`;
}

export type Place = {
  id: PlaceId;
  /** Short name shown on the floating label in the world. */
  name: string;
  kicker: string;
  title: string;
  body: string;
  /** Position on the planet: latitude/longitude in degrees (north pole = 90). */
  lat: number;
  lon: number;
  links: WorldLink[];
  stories?: StoryCard[];
  papers?: import("@/updates/world-content").NewsPaper[];
  showcase?: ShowcaseProject[];
};

export const WORLD_TITLE = "ImmXrsive World";
/** The Stories House shelf (adapted ThreeUI Complete Shelf, see docs/design/immxrsive-world.md). */
export const STORIES_SHELF_URL = "/world/stories-shelf.html";

const allPlaces: Place[] = [
  { id: "newsstand", name: "Newsstand", kicker: "Updates", title: "Fresh off the press.", body: "Events and news from ImmXrsive.", lat: -10, lon: 36, links: [{ label: "All updates", href: "/updates" }], papers: [] },
  {
    id: "hub",
    name: "XR Hub",
    kicker: "Start here",
    title: "Step into ImmXrsive.",
    body: "ImmXrsive is the National Centre of Excellence for Immersive Technology at Algoma University. This little world is a quick tour of the people, the work and the ways to get involved. Fly to any building to explore.",
    lat: 90,
    lon: 0,
    links: [{ label: "Open the main site", href: "/" }],
  },
  {
    id: "queen",
    name: "24 Queen St E",
    kicker: "Algoma University · Brampton",
    title: "Our home in downtown Brampton.",
    body: "Algoma University's Brampton campus sits at 24 Queen Street East, in the heart of downtown beside Garden Square. It's where the platform and many of these projects started.",
    lat: 38,
    lon: 0,
    links: [{ label: "Algoma University", href: "https://algomau.ca", external: true }],
  },
  {
    id: "stories",
    name: "Stories House",
    kicker: "Student stories",
    title: "The people behind the work.",
    body: "Students share what they built, what they learned and where it took them.",
    lat: 40,
    lon: 72,
    links: [{ label: "Meet all talent", href: "/talent" }],
    stories: [{ kind: "coming-soon" }],
  },
  {
    id: "showcase",
    name: "Showcase Lab",
    kicker: "Selected work",
    title: "Real projects, built by students.",
    body: "A few projects picked for the lab. More exhibits are being prepared.",
    lat: 36,
    lon: 144,
    links: [{ label: "Browse all projects", href: "/projects" }, { label: "XR showcase", href: "/showcase" }],
  },
  {
    id: "dock",
    name: "Industry Dock",
    kicker: "For industry",
    title: "Bring us a real problem.",
    body: "Partners work with students on authentic projects, demos and pilots. Start a conversation and we'll find the right people.",
    lat: 42,
    lon: -144,
    links: [{ label: "Industry partners", href: "/partners" }, { label: "Propose a collaboration", href: INDUSTRY_INTAKE_URL, external: true }],
  },
  {
    id: "launchpad",
    name: "Launchpad",
    kicker: "Join in",
    title: "Your work deserves an audience.",
    body: "Students can build a profile, publish projects and get discovered. Scan the code to open the platform on your phone.",
    lat: 38,
    lon: -72,
    links: [{ label: "Student sign in", href: "/student/sign-in" }, { label: "Discover talent", href: "/talent" }],
  },
];

export const places: readonly Place[] = allPlaces
  .filter(place => launch.showPartnersInWorld || place.id !== "dock")
  .map(place => ({ ...place, links: place.links.filter(({ href }) =>
    (launch.showTalent || href !== "/talent") &&
    (launch.showProjectsDirectory || href !== "/projects") &&
    (launch.showPartners || href !== "/partners")) }));

export const placeById = (id: PlaceId) => places.find(place => place.id === id)!;

/** Order used by the guided tour. */
const fullTour: PlaceId[] = ["hub", "queen", "stories", "newsstand", "showcase", "dock", "launchpad"];
export const tourOrder: readonly PlaceId[] = fullTour.filter(id => places.some(place => place.id === id));

/** Unit vector for a latitude/longitude pair, y-up. */
export function latLonToUnit(lat: number, lon: number): [number, number, number] {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = lon * (Math.PI / 180);
  return [Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta)];
}
