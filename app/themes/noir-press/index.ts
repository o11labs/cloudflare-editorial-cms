import { POST_FORMATS, POST_HEADER_TYPES } from "~/lib/post-formats";
import type { CmsTheme } from "~/themes/types";

export const noirPressTheme: CmsTheme = {
  id: "noir-press",
  name: "Noir Press",
  description:
    "High-contrast investigative newsroom aesthetic with sharp editorial geometry, deep slate ink, and amber highlights.",
  author: "EdgePress Studio",
  version: "1.0.0",
  previewColors: {
    primary: "#0f172a",
    accent: "#d97706",
    background: "#f1f5f9",
    surface: "#ffffff",
    text: "#090d16",
  },
  defaultRadius: "0.375rem",
  layout: {
    containerClass: "max-w-7xl",
    mastheadVariant: "broadsheet",
    footerVariant: "ink",
    cardVariant: "bordered",
  },
  cssVariables: {
    "--cms-bg": "#f1f5f9",
    "--cms-surface": "#ffffff",
    "--cms-surface-muted": "#e2e8f0",
    "--cms-border": "#cbd5e1",
    "--cms-text": "#090d16",
    "--cms-text-muted": "#475569",
    "--cms-primary": "#0f172a",
    "--cms-accent": "#d97706",
    "--cms-radius": "0.375rem",
  },
  supports: {
    darkMode: true,
    customCss: true,
    postHeaders: POST_HEADER_TYPES,
    postFormats: POST_FORMATS,
  },
};
