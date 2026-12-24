import type { HomepageBlockType } from "~/db/schema";

export interface HomepageBlockPreset {
  type: HomepageBlockType;
  title: string;
  configJson: string;
  sortOrder: number;
  isEnabled: boolean;
}

/**
 * Curated magazine homepage block arrangement following editorial rhythm:
 * Ticker -> Hero -> Quick Wire -> Ad -> Tech Split -> Dark Video Band ->
 * Editors' Mosaic -> Arabic RTL Section -> Opinion -> Latest + Sidebar ->
 * Culture Grid -> Newsletter CTA.
 */
export const PRO_HOMEPAGE_BLOCKS: readonly HomepageBlockPreset[] = [
  {
    type: "breaking_bar",
    title: "Breaking News",
    configJson: JSON.stringify({ limit: 5 }),
    sortOrder: 1,
    isEnabled: true,
  },
  {
    type: "hero_spotlight",
    title: "Featured Spotlight",
    configJson: JSON.stringify({ limit: 3 }),
    sortOrder: 2,
    isEnabled: true,
  },
  {
    type: "compact_news_list",
    title: "News Wire",
    configJson: JSON.stringify({ limit: 6 }),
    sortOrder: 3,
    isEnabled: true,
  },
  {
    type: "ad_slot",
    title: "Header Leaderboard",
    configJson: JSON.stringify({ slotKey: "headerSlotId", format: "horizontal" }),
    sortOrder: 4,
    isEnabled: true,
  },
  {
    type: "magazine_feature_split",
    title: "Technology & AI",
    configJson: JSON.stringify({ categorySlug: "technology", limit: 5 }),
    sortOrder: 5,
    isEnabled: true,
  },
  {
    type: "video_strip",
    title: "Video Reports",
    configJson: JSON.stringify({ limit: 4 }),
    sortOrder: 6,
    isEnabled: true,
  },
  {
    type: "editors_picks_mosaic",
    title: "Editors' Picks",
    configJson: JSON.stringify({ limit: 6 }),
    sortOrder: 7,
    isEnabled: true,
  },
  {
    type: "category_grid",
    title: "القسم العربي",
    configJson: JSON.stringify({ categorySlug: "arabic", limit: 4 }),
    sortOrder: 8,
    isEnabled: true,
  },
  {
    type: "opinion_columns",
    title: "Opinion & Analysis",
    configJson: JSON.stringify({ limit: 3 }),
    sortOrder: 9,
    isEnabled: true,
  },
  {
    type: "latest_stream",
    title: "Latest Stories",
    configJson: JSON.stringify({ limit: 8 }),
    sortOrder: 10,
    isEnabled: true,
  },
  {
    type: "category_grid",
    title: "Culture & Lifestyle",
    configJson: JSON.stringify({ categorySlug: "culture", limit: 4 }),
    sortOrder: 11,
    isEnabled: true,
  },
  {
    type: "newsletter_cta",
    title: "Daily Editorial Briefing",
    configJson: JSON.stringify({
      subtitle:
        "Verified reporting in English and Arabic delivered every morning.",
    }),
    sortOrder: 12,
    isEnabled: true,
  },
];
