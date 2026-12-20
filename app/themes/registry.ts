import { minimalJournalTheme } from "~/themes/minimal-journal";
import { modernMagazineTheme } from "~/themes/modern-magazine";
import { noirPressTheme } from "~/themes/noir-press";
import type { CmsTheme } from "~/themes/types";

const REGISTERED_THEMES: CmsTheme[] = [
  modernMagazineTheme,
  noirPressTheme,
  minimalJournalTheme,
];

const THEME_MAP = new Map<string, CmsTheme>(
  REGISTERED_THEMES.map((theme) => [theme.id, theme]),
);

const LEGACY_ALIASES: Record<string, string> = {
  "editorial-magazine": "modern-magazine",
  "viral-trend": "noir-press",
};

export function listThemes(): CmsTheme[] {
  return REGISTERED_THEMES;
}

export function resolveThemeId(id: string | null | undefined): string {
  const clean = (id ?? "").trim();
  if (THEME_MAP.has(clean)) return clean;
  if (clean && LEGACY_ALIASES[clean]) return LEGACY_ALIASES[clean]!;
  return "modern-magazine";
}

export function getTheme(id?: string | null): CmsTheme {
  const resolvedId = resolveThemeId(id);
  return THEME_MAP.get(resolvedId) ?? modernMagazineTheme;
}
