export interface PublicTranslations {
  home: string;
  searchPlaceholder: string;
  searchStoriesPlaceholder: string;
  darkMode: string;
  lightMode: string;
  breaking: string;
  topDispatches: string;
  viewAll: string;
  allVideos: string;
  videoReports: string;
  photoGallery: string;
  latestStories: string;
  morningBriefing: string;
  dailyBriefing: string;
  emailPlaceholder: string;
  subscribe: string;
  subscribing: string;
  subscribed: string;
  subscribeError: string;
  sections: string;
  publication: string;
  rssFeed: string;
  editorialDesk: string;
  video: string;
  minRead: (min: number) => string;
  minShort: (min: number) => string;
  sponsored: string;
  openNav: string;
  closeNav: string;
  poweredBy: (title: string, year: number) => string;
  aboutAuthor: string;
  tableOfContents: string;
  relatedStories: string;
  copyLink: string;
  copied: string;
  saveStory: string;
  saved: string;
  trendingNow: string;
  exploreTopics: string;
  watchReport: string;
  featuredVideo: string;
  live: string;
  editionSwitchLabel: string;
}

const EN: PublicTranslations = {
  home: "Home",
  searchPlaceholder: "Search...",
  searchStoriesPlaceholder: "Search stories...",
  darkMode: "Dark mode",
  lightMode: "Light mode",
  breaking: "Breaking",
  topDispatches: "Top Dispatches",
  viewAll: "View all",
  allVideos: "All videos",
  videoReports: "Video Reports",
  photoGallery: "Photo Gallery",
  latestStories: "Latest Stories",
  morningBriefing: "Morning Briefing",
  dailyBriefing: "Daily Briefing",
  emailPlaceholder: "you@example.com",
  subscribe: "Subscribe",
  subscribing: "Subscribing...",
  subscribed: "You are subscribed to the daily briefing.",
  subscribeError: "Could not subscribe. Please check your email address.",
  sections: "Sections",
  publication: "Publication",
  rssFeed: "RSS Feed",
  editorialDesk: "Editorial Desk",
  video: "Video",
  minRead: (min) => `${min} min read`,
  minShort: (min) => `${min} min`,
  sponsored: "Sponsored",
  openNav: "Open navigation",
  closeNav: "Close navigation",
  poweredBy: (title, year) => `© ${year} ${title}. All rights reserved.`,
  aboutAuthor: "About the Author",
  tableOfContents: "Table of Contents",
  relatedStories: "Related Stories",
  copyLink: "Copy Link",
  copied: "Copied",
  saveStory: "Save",
  saved: "Saved",
  trendingNow: "Trending Now",
  exploreTopics: "Explore Sections",
  watchReport: "Watch Report",
  featuredVideo: "Featured Video",
  live: "Breaking",
  editionSwitchLabel: "العربية",
};

const AR: PublicTranslations = {
  home: "الرئيسية",
  searchPlaceholder: "بحث...",
  searchStoriesPlaceholder: "ابحث في المقالات...",
  darkMode: "الوضع الليلي",
  lightMode: "الوضع النهاري",
  breaking: "عاجل",
  topDispatches: "أبرز التقارير",
  viewAll: "عرض الكل",
  allVideos: "كل الفيديوهات",
  videoReports: "تقارير مصورة",
  photoGallery: "معرض الصور",
  latestStories: "أحدث المقالات",
  morningBriefing: "النشرة الصباحية",
  dailyBriefing: "اشترك في النشرة اليومية",
  emailPlaceholder: "أدخل بريدك الإلكتروني",
  subscribe: "اشترك",
  subscribing: "جاري الإرسال...",
  subscribed: "شكراً لاشتراكك في النشرة اليومية.",
  subscribeError: "تعذر الاشتراك. تحقق من البريد الإلكتروني.",
  sections: "الأقسام",
  publication: "المؤسسة",
  rssFeed: "خلاصة RSS",
  editorialDesk: "هيئة التحرير",
  video: "فيديو",
  minRead: (min) => `${min} د قراءة`,
  minShort: (min) => `${min} د`,
  sponsored: "إعلان",
  openNav: "فتح القائمة",
  closeNav: "إغلاق القائمة",
  poweredBy: (title, year) => `© ${year} ${title}. جميع الحقوق محفوظة.`,
  aboutAuthor: "عن الكاتب",
  tableOfContents: "محتويات المقال",
  relatedStories: "مقالات ذات صلة",
  copyLink: "نسخ الرابط",
  copied: "تم النسخ",
  saveStory: "حفظ",
  saved: "محفوظ",
  trendingNow: "الأكثر قراءة",
  exploreTopics: "تصفح الأقسام",
  watchReport: "شاهد التقرير",
  featuredVideo: "فيديو مميز",
  live: "عاجل",
  editionSwitchLabel: "EN",
};

export function getPublicTranslations(locale?: string): PublicTranslations {
  return locale?.startsWith("ar") ? AR : EN;
}

export function isArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function parseLocaleOverride(request?: Request): "en" | "ar" | null {
  if (!request) return null;
  try {
    const langParam = new URL(request.url).searchParams
      .get("lang")
      ?.trim()
      .toLowerCase();
    if (langParam === "en" || langParam === "ar") {
      return langParam;
    }
  } catch {
    // Ignore malformed URLs.
  }

  const cookieHeader = request.headers.get("Cookie");
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)cms_lang=(en|ar)(?:;|$)/i);
  if (match && match[1]) {
    const val = match[1].toLowerCase();
    if (val === "en" || val === "ar") {
      return val;
    }
  }

  return null;
}

export function applyLocaleOverride<
  T extends { siteInfo: { locale: string; direction: "ltr" | "rtl" } },
>(settings: T, request?: Request): T {
  const override = parseLocaleOverride(request);
  if (!override) return settings;
  return {
    ...settings,
    siteInfo: {
      ...settings.siteInfo,
      locale: override,
      direction: override === "ar" ? "rtl" : "ltr",
    },
  };
}

export function filterArticlesByEdition<T extends { title: string }>(
  items: T[],
  locale: string,
): T[] {
  if (items.length === 0) return items;
  const isAr = locale.startsWith("ar");
  const filtered = isAr
    ? items.filter((item) => isArabicText(item.title))
    : items.filter((item) => !isArabicText(item.title));
  return filtered.length > 0 ? filtered : items;
}

const CATEGORY_AR_BY_SLUG: Record<string, string> = {
  "breaking-news": "عاجل وأخبار",
  trending: "الأكثر تداولاً",
  technology: "تقنية",
  "culture-lifestyle": "ثقافة وأسلوب حياة",
  sports: "رياضة",
  videos: "فيديو",
};

const CATEGORY_AR_BY_NAME: Record<string, string> = {
  "Breaking & News": "عاجل وأخبار",
  Trending: "الأكثر تداولاً",
  Technology: "تقنية",
  "Culture & Lifestyle": "ثقافة وأسلوب حياة",
  Culture: "ثقافة وأسلوب حياة",
  Sports: "رياضة",
  Videos: "فيديو",
};

export function localizeCategoryName(
  name: string,
  locale: string,
  slug?: string,
): string {
  if (!locale.startsWith("ar")) return name;
  if (slug && CATEGORY_AR_BY_SLUG[slug]) {
    return CATEGORY_AR_BY_SLUG[slug]!;
  }
  return CATEGORY_AR_BY_NAME[name] ?? name;
}

const MENU_LABEL_AR: Record<string, string> = {
  Home: "الرئيسية",
  "Breaking & News": "عاجل وأخبار",
  Technology: "تقنية",
  Culture: "ثقافة",
  "Culture & Lifestyle": "ثقافة وأسلوب حياة",
  Sports: "رياضة",
  Videos: "فيديو",
  Trending: "الأكثر تداولاً",
  About: "من نحن",
  "About Us": "من نحن",
  "Editorial Policy": "السياسة التحريرية",
  "Privacy Policy": "سياسة الخصوصية",
  Contact: "تواصل معنا",
  "Contact Us": "تواصل معنا",
  "RSS Feed": "خلاصة RSS",
};

export function localizeMenuLabel(label: string, locale: string): string {
  if (!locale.startsWith("ar")) return label;
  return MENU_LABEL_AR[label] ?? label;
}

const BLOCK_TITLE_AR: Record<string, string> = {
  "Breaking News": "أخبار عاجلة",
  "Featured Spotlight": "أبرز التغطيات",
  "Technology & AI": "التقنية والذكاء الاصطناعي",
  "Video Reports": "تقارير مصورة",
  "Latest Stories": "أحدث المقالات",
  "Daily Editorial Briefing": "النشرة البريدية اليومية",
};

export function localizeBlockTitle(
  title: string | null | undefined,
  locale: string,
  fallback: string,
): string {
  const clean = title?.trim();
  if (!locale.startsWith("ar")) {
    return clean || fallback;
  }
  if (!clean) return fallback;
  return BLOCK_TITLE_AR[clean] ?? clean;
}

export function localizeTagline(tagline: string, locale: string): string {
  if (
    locale.startsWith("ar") &&
    tagline === "Independent bilingual journalism built for the edge."
  ) {
    return "صحافة رقمية مستقلة ثنائية اللغة مبنية على الحافة.";
  }
  return tagline;
}
