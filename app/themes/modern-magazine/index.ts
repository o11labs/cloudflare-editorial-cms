import { POST_FORMATS, POST_HEADER_TYPES } from "~/lib/post-formats";
import type { CmsTheme } from "~/themes/types";

export const modernMagazineTheme: CmsTheme = {
  id: "modern-magazine",
  name: "Modern Digital Magazine",
  description:
    "Crisp elevated Bento cards, geometric sans typography, frosted-glass navigation, and dark cinema accents.",
  author: "EdgePress Core",
  version: "2.0.0",
  previewColors: {
    primary: "#2563eb",
    accent: "#e11d48",
    background: "#f8fafc",
    surface: "#ffffff",
    text: "#0f172a",
  },
  defaultRadius: "0.875rem",
  layout: {
    containerClass: "max-w-7xl",
    mastheadVariant: "magazine",
    footerVariant: "dark",
    cardVariant: "elevated",
  },
  cssVariables: {
    "--cms-bg": "#f8fafc",
    "--cms-surface": "#ffffff",
    "--cms-surface-muted": "#f1f5f9",
    "--cms-border": "#e2e8f0",
    "--cms-text": "#0f172a",
    "--cms-text-muted": "#475569",
    "--cms-primary": "#2563eb",
    "--cms-accent": "#e11d48",
    "--cms-radius": "0.875rem",
  },
  supports: {
    darkMode: true,
    customCss: true,
    postHeaders: POST_HEADER_TYPES,
    postFormats: POST_FORMATS,
  },
};
