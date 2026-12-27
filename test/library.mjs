/* What the recorded library holds: 24 episodes of the 1954 "Sherlock Holmes" television series.
   Re-recording from another library starts here. */
export const WS = process.env.RENDER_WORKSPACE ?? "demo";
/* An episode with chapters, its named voices, and a time inside its first window of transcript. */
export const EPISODE = "4U-274KpdmQ";
export const EPISODE_AT = 600;
export const SPEAKER = "Sherlock Holmes";
/* Said more than once in one line of that episode. */
export const COMMON = "mr";
/* Two of its chapters: one in a recorded stretch of transcript, one in a stretch left out on purpose. */
export const CHAPTER = 973;
export const CHAPTER_ABSENT = 1360;
/* A topic with a page of its own in the lore, said and seen across episodes. */
export const QUERY = "poison";
export const QUERY_LORE = { slug: "poison", name: "Poison" };
export const OTHER_QUERY = "murder";
/* Three episodes aired in these days. */
export const DAYS = { from: "1954-10-18", to: "1954-11-01" };
/* Enough episodes for more people than the recap has chips. */
export const MANY_DAYS = { from: "1954-10-18", to: "1955-01-31" };
