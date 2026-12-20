import type { PostFormat, PostHeaderType } from "~/lib/post-formats";

export interface ThemeLayoutConfig {
  containerClass: "max-w-7xl" | "max-w-6xl" | "max-w-5xl";
  mastheadVariant: "magazine" | "broadsheet" | "minimal";
  footerVariant: "dark" | "ink" | "light";
  cardVariant: "elevated" | "bordered" | "editorial-flat";
}

export interface CmsTheme {
  id: string;
  name: string;
  description: string;
  author: string;
  version: string;
  previewColors: {
    primary: string;
    accent: string;
    background: string;
    surface: string;
    text: string;
  };
  defaultRadius: string;
  layout: ThemeLayoutConfig;
  cssVariables: Record<string, string>;
  supports: {
    darkMode: boolean;
    customCss: boolean;
    postHeaders: readonly PostHeaderType[];
    postFormats: readonly PostFormat[];
  };
}
