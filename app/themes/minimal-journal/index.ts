import { POST_FORMATS, POST_HEADER_TYPES } from "~/lib/post-formats";
import type { CmsTheme } from "~/themes/types";

export const minimalJournalTheme: CmsTheme = {
  id: "minimal-journal",
  name: "Minimal Journal",
  description:
    "Warm, reader-first longform publication inspired by independent newsletters with emerald accents and airy spacing.",
  author: "EdgePress Studio",
  version: "1.0.0",
  previewColors: {
    primary: "#059669",
    accent: "#0d9488",
    background: "#fafaf9",
    surface: "#ffffff",
    text: "#1c1917",
  },
  defaultRadius: "0.625rem",
  layout: {
    containerClass: "max-w-5xl",
    mastheadVariant: "minimal",
    footerVariant: "light",
    cardVariant: "editorial-flat",
  },
  cssVariables: {
    "--cms-bg": "#fafaf9",
    "--cms-surface": "#ffffff",
    "--cms-surface-muted": "#f5f5f4",
    "--cms-border": "#e7e5e4",
    "--cms-text": "#1c1917",
    "--cms-text-muted": "#57534e",
    "--cms-primary": "#059669",
    "--cms-accent": "#0d9488",
    "--cms-radius": "0.625rem",
  },
  supports: {
    darkMode: true,
    customCss: true,
    postHeaders: POST_HEADER_TYPES,
    postFormats: POST_FORMATS,
  },
};
