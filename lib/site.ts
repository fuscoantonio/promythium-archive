/* What makes a copy of this site its own. The archive's name and tagline are the workspace's name and
   description, set in promythium; everything here is optional, and what is unset is not shown. Read at build time: README.md. */
const text = (v: string | undefined) => v?.trim() || null;
const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export const SITE_URL = (text(process.env.NEXT_PUBLIC_SITE_URL) ?? "http://localhost:3000").replace(/\/$/, "");
/* A palette of globals.css, violet or amber; without one, or with a name it does not have, the default green. */
export const THEME = text(process.env.NEXT_PUBLIC_THEME);
export const ABOUT = text(process.env.NEXT_PUBLIC_ABOUT);
export const CONTACT_EMAIL = text(process.env.NEXT_PUBLIC_CONTACT_EMAIL);
export const SUPPORT_URL = text(process.env.NEXT_PUBLIC_SUPPORT_URL);
/* Whose footage it is, drawn on a share card. */
export const CREDIT = text(process.env.NEXT_PUBLIC_CREDIT);
/* Words the threads and statistics pages start from. */
export const STARTER_WORDS = list(process.env.NEXT_PUBLIC_STARTER_WORDS);
/* Several shows in one archive: an episode belongs to the first of these its title contains. */
export const SERIES = list(process.env.NEXT_PUBLIC_SERIES);
export const PRODUCT_URL = "https://github.com/fuscoantonio/promythium";

/* Cards are cached for a year by the edge, browsers and chat apps, so a changed card needs a new address:
   bump this whenever what a card draws changes. */
export const CARD_VERSION = "2";
