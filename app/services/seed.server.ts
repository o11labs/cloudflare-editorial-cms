import { asc } from "drizzle-orm";
import type { Database } from "~/db/client";
import {
  articleCategories,
  articles,
  articleTags,
  categories,
  type HomepageBlockType,
  homepageBlocks,
  type MenuLocation,
  menuItems,
  menus,
  type PageTemplate,
  pages,
  siteSettings,
  tags,
  users,
} from "~/db/schema";
import { hashPassword } from "~/lib/auth.server";

export interface SeedDemoOptions {
  adminEmail?: string;
  adminPassword?: string;
}

type ContentBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "blockquote"; text: string }
  | { type: "bulletList"; items: string[] };

interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  text?: string;
}

interface RenderedContent {
  contentJson: string;
  contentHtml: string;
  plainText: string;
  readingTimeMin: number;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderRichContent(blocks: ContentBlock[]): RenderedContent {
  const tipTapNodes: TipTapNode[] = [];
  const htmlParts: string[] = [];
  const plainParts: string[] = [];

  for (const block of blocks) {
    if (block.type === "paragraph") {
      tipTapNodes.push({
        type: "paragraph",
        content: [{ type: "text", text: block.text }],
      });
      htmlParts.push(`<p>${escapeHtml(block.text)}</p>`);
      plainParts.push(block.text);
    } else if (block.type === "heading") {
      tipTapNodes.push({
        type: "heading",
        attrs: { level: block.level },
        content: [{ type: "text", text: block.text }],
      });
      htmlParts.push(`<h${block.level}>${escapeHtml(block.text)}</h${block.level}>`);
      plainParts.push(block.text);
    } else if (block.type === "blockquote") {
      tipTapNodes.push({
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: block.text }],
          },
        ],
      });
      htmlParts.push(`<blockquote><p>${escapeHtml(block.text)}</p></blockquote>`);
      plainParts.push(block.text);
    } else {
      tipTapNodes.push({
        type: "bulletList",
        content: block.items.map((item) => ({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: item }],
            },
          ],
        })),
      });
      const listHtml = block.items
        .map((item) => `<li><p>${escapeHtml(item)}</p></li>`)
        .join("");
      htmlParts.push(`<ul>${listHtml}</ul>`);
      plainParts.push(block.items.join(" "));
    }
  }

  const plainText = plainParts.join("\n\n");
  const wordCount = plainText.trim().split(/\s+/).filter(Boolean).length;

  return {
    contentJson: JSON.stringify({ type: "doc", content: tipTapNodes }),
    contentHtml: htmlParts.join("\n"),
    plainText,
    readingTimeMin: Math.max(1, Math.ceil(wordCount / 200)),
  };
}

const SEED_CATEGORIES = [
  {
    name: "Breaking & News",
    slug: "breaking-news",
    description: "Urgent dispatches, live policy updates, and verified global developments.",
    color: "#dc2626",
    icon: "zap",
    sortOrder: 1,
    showInNav: true,
  },
  {
    name: "Trending",
    slug: "trending",
    description: "Most-read investigations, conversations, and viral reporting.",
    color: "#ea580c",
    icon: "trending-up",
    sortOrder: 2,
    showInNav: true,
  },
  {
    name: "Technology",
    slug: "technology",
    description: "Edge computing, artificial intelligence, and digital infrastructure.",
    color: "#0f766e",
    icon: "cpu",
    sortOrder: 3,
    showInNav: true,
  },
  {
    name: "Culture & Lifestyle",
    slug: "culture-lifestyle",
    description: "Design, cinema, architecture, and contemporary civic life.",
    color: "#7c3aed",
    icon: "sparkles",
    sortOrder: 4,
    showInNav: true,
  },
  {
    name: "Sports",
    slug: "sports",
    description: "Tactical breakdowns, tournament coverage, and athlete profiles.",
    color: "#2563eb",
    icon: "trophy",
    sortOrder: 5,
    showInNav: true,
  },
  {
    name: "Videos",
    slug: "videos",
    description: "Short-form explainers, field reports, and newsroom briefings.",
    color: "#db2777",
    icon: "play-circle",
    sortOrder: 6,
    showInNav: true,
  },
  {
    name: "القسم العربي",
    slug: "arabic",
    description: "تغطيات وتقارير حصرية باللغة العربية في التقنية والاقتصاد والثقافة.",
    color: "#059669",
    icon: "globe",
    sortOrder: 7,
    showInNav: true,
  },
] as const;

const SEED_TAGS = [
  { name: "Viral", slug: "viral" },
  { name: "AI", slug: "ai" },
  { name: "Editorial", slug: "editorial" },
  { name: "Featured", slug: "featured" },
  { name: "Analysis", slug: "analysis" },
  { name: "Middle East", slug: "middle-east" },
] as const;

interface SeedArticleDef {
  title: string;
  slug: string;
  subtitle: string;
  excerpt: string;
  primaryCategorySlug: string;
  categorySlugs: string[];
  tagSlugs: string[];
  isBreaking: boolean;
  isFeatured: boolean;
  videoUrl: string | null;
  viewCount: number;
  hoursAgo: number;
  seoTitle: string;
  seoDescription: string;
  blocks: ContentBlock[];
}

const SEED_ARTICLES: SeedArticleDef[] = [
  {
    title: "Edge-First Newsrooms: How Cloudflare Workers Reshape Global Publishing",
    slug: "edge-first-newsrooms-cloudflare-workers",
    subtitle: "Moving editorial infrastructure closer to readers across continents",
    excerpt:
      "Independent publications are replacing monolithic origin servers with distributed SQLite databases and edge-rendered templates.",
    primaryCategorySlug: "breaking-news",
    categorySlugs: ["breaking-news", "trending", "technology"],
    tagSlugs: ["editorial", "featured", "analysis"],
    isBreaking: true,
    isFeatured: true,
    videoUrl: null,
    viewCount: 1840,
    hoursAgo: 1,
    seoTitle: "Edge-First Newsrooms and Cloudflare Workers Publishing",
    seoDescription:
      "How distributed edge runtimes and D1 databases cut newsroom latency while keeping editorial workflows simple.",
    blocks: [
      {
        type: "paragraph",
        text: "When breaking news hits, traditional content management stacks often buckle under origin bottlenecks and stale page caches. Edge-first newsrooms flip that model by executing rendering and database reads at points of presence near the reader.",
      },
      {
        type: "heading",
        level: 2,
        text: "Why instant publishing matters on breaking stories",
      },
      {
        type: "paragraph",
        text: "Editors updating a developing dispatch cannot wait minutes for static site rebuilds. By combining Cloudflare Workers, D1 with FTS5 full-text indexing, and targeted KV cache invalidation, corrections go live globally in under a second.",
      },
      {
        type: "blockquote",
        text: "Speed without editorial rigor is noise; rigor without speed misses the public conversation.",
      },
      {
        type: "bulletList",
        items: [
          "Sub-50ms Time to First Byte for cached category and article routes",
          "Immediate cache purge whenever an editor updates a headline or body",
          "Built-in bilingual LTR and RTL layout support without duplicate templates",
        ],
      },
    ],
  },
  {
    title: "Inside the Next Wave of Arabic-First AI Models and News Automation",
    slug: "next-wave-arabic-first-ai-models",
    subtitle: "From dialect-aware transcription to verification workflows in modern desks",
    excerpt:
      "Regional media labs are training compact language models tailored for Modern Standard Arabic and local dialects.",
    primaryCategorySlug: "technology",
    categorySlugs: ["technology", "trending"],
    tagSlugs: ["ai", "featured", "analysis"],
    isBreaking: false,
    isFeatured: true,
    videoUrl: null,
    viewCount: 1420,
    hoursAgo: 4,
    seoTitle: "Arabic-First AI Models in Modern Newsrooms",
    seoDescription:
      "How media organizations evaluate dialect accuracy, factuality, and editorial oversight for Arabic AI tooling.",
    blocks: [
      {
        type: "paragraph",
        text: "For years, multilingual publishing teams treated automated transcription and search indexing as an afterthought outside English. That gap is narrowing rapidly as specialized Arabic benchmarks mature.",
      },
      {
        type: "heading",
        level: 2,
        text: "Human-in-the-loop editorial standards",
      },
      {
        type: "paragraph",
        text: "Leading desks enforce strict boundaries: machine assistance can summarize public filings or index archives, while human reporters retain full authorship and source verification.",
      },
      {
        type: "bulletList",
        items: [
          "Normalized Unicode search across Arabic diacritics and Latin script",
          "Automated audio transcription for parliamentary and press briefings",
          "Clear reader disclosure whenever synthetic translation tools assist",
        ],
      },
    ],
  },
  {
    title: "الذكاء الاصطناعي في غرف الأخبار العربية: تحولات التحرير الرقمي",
    slug: "arabic-newsrooms-ai-transformation",
    subtitle: "كيف توازن المؤسسات الصحفية بين سرعة النشر ودقة التحقق الميداني",
    excerpt:
      "دراسة معمقة حول توظيف أدوات الذكاء الاصطناعي في الأرشفة والبحث الفوري دون المساس بالمعايير المهنية.",
    primaryCategorySlug: "technology",
    categorySlugs: ["technology", "breaking-news"],
    tagSlugs: ["ai", "analysis", "middle-east"],
    isBreaking: false,
    isFeatured: true,
    videoUrl: null,
    viewCount: 1295,
    hoursAgo: 6,
    seoTitle: "الذكاء الاصطناعي في غرف الأخبار العربية",
    seoDescription:
      "تحليل لتجارب التحول الرقمي في الصحافة العربية وأفضل ممارسات التحقق والتحرير.",
    blocks: [
      {
        type: "paragraph",
        text: "تشهد غرف الأخبار العربية تحولاً متسارعاً نحو البنية السحابية الموزعة، حيث لم يعد كافياً الاعتماد على أنظمة نشر تقليدية بطيئة الاستجابة في لحظات الذروة الإخبارية.",
      },
      {
        type: "heading",
        level: 2,
        text: "البحث الدلالي والأرشفة متعددة اللغات",
      },
      {
        type: "paragraph",
        text: "تتيح محركات البحث المدمجة مثل FTS5 الوصول الفوري إلى آلاف المواد المنشورة باللغتين العربية والإنجليزية، مع دعم كامل لاتجاه النص من اليمين إلى اليسار وتجربة قراءة مريحة على الهواتف.",
      },
      {
        type: "blockquote",
        text: "التقنية تمنح المحرر وقتاً أطول للتحقيق الميداني المتعمق بدلاً من الأعمال الروتينية المتكررة.",
      },
    ],
  },
  {
    title: "Video Briefing: Building Sub-50ms Live Coverage From Cairo to London",
    slug: "video-briefing-sub-50ms-live-coverage",
    subtitle: "A behind-the-scenes walkthrough of our distributed editorial workflow",
    excerpt:
      "Watch how field correspondents file drafts, attach optimized media assets, and push live updates from the edge.",
    primaryCategorySlug: "videos",
    categorySlugs: ["videos", "technology"],
    tagSlugs: ["viral", "featured"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    viewCount: 980,
    hoursAgo: 9,
    seoTitle: "Video Briefing: Sub-50ms Live Editorial Coverage",
    seoDescription:
      "Field reporting and edge media delivery walkthrough across regional newsrooms.",
    blocks: [
      {
        type: "paragraph",
        text: "Field reporting often happens over congested mobile networks. Lightweight editorial dashboards and direct-to-object-storage uploads ensure photographers and video producers never lose a deadline.",
      },
      {
        type: "heading",
        level: 2,
        text: "Key highlights in this briefing",
      },
      {
        type: "bulletList",
        items: [
          "Pre-signed media uploads straight to R2 object storage",
          "Scheduled embargoes published automatically by cron triggers",
          "Responsive video embeds tuned for low-bandwidth readers",
        ],
      },
    ],
  },
  {
    title: "تقرير مصور: كيف تعيد المبادرات الثقافية تشكيل المشهد الإبداعي في العالم العربي",
    slug: "arabic-cultural-initiatives-video-report",
    subtitle: "جولة في مساحات الفنون المستقلة والمكتبات المجتمعية في عدة عواصم",
    excerpt:
      "توثق عدستنا تجارب جيل جديد من المبدعين الذين يبنون منصات ثقافية مفتوحة تجمع بين التراث والتصميم المعاصر.",
    primaryCategorySlug: "videos",
    categorySlugs: ["videos", "culture-lifestyle"],
    tagSlugs: ["viral", "middle-east"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: "https://www.youtube.com/watch?v=YE7VzlLtp-4",
    viewCount: 845,
    hoursAgo: 12,
    seoTitle: "تقرير مصور حول المبادرات الثقافية العربية",
    seoDescription:
      "مشاهدات ميدانية من الفضاءات الثقافية المستقلة والمشاريع الإبداعية الجديدة.",
    blocks: [
      {
        type: "paragraph",
        text: "في أحياء تاريخية أُعيد تأهيلها بعناية، تتحول البيوت القديمة إلى استوديوهات للتصميم والطباعة المستقلة وورش الكتابة الإبداعية.",
      },
      {
        type: "paragraph",
        text: "يستعرض هذا التقرير المصور نماذج تمويل مجتمعية تعتمد على الفعاليات المفتوحة والشراكات المحلية لضمان الاستمرارية الثقافية.",
      },
    ],
  },
  {
    title: "Slow Journalism in a Fast Feed: Designing Reading Experiences That Last",
    slug: "slow-journalism-designing-reading-experiences",
    subtitle: "Why typography, whitespace, and calm hierarchy still win reader loyalty",
    excerpt:
      "Cluttered layouts erode trust. Editorial product teams are returning to crisp typographic discipline and thoughtful pacing.",
    primaryCategorySlug: "culture-lifestyle",
    categorySlugs: ["culture-lifestyle"],
    tagSlugs: ["editorial", "viral"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 730,
    hoursAgo: 18,
    seoTitle: "Slow Journalism and Calm Editorial Typography",
    seoDescription:
      "Design principles for readable, trustworthy online magazines.",
    blocks: [
      {
        type: "paragraph",
        text: "Readers arrive on an article page looking for clarity, not a wall of competing pop-ups. Generous line height, disciplined measure, and logical directional spacing create space for deep reading.",
      },
      {
        type: "blockquote",
        text: "Good editorial design disappears behind the prose, letting the reporting carry the room.",
      },
      {
        type: "paragraph",
        text: "Using CSS logical properties ensures that bilingual publications preserve identical rhythm and alignment whether a story flows left-to-right or right-to-left.",
      },
    ],
  },
  {
    title: "Tactical Evolution: Why Pressing Metrics Dominate Modern Football Analytics",
    slug: "tactical-evolution-pressing-metrics-football",
    subtitle: "How tracking data changed midfield recruitment across top leagues",
    excerpt:
      "Coaches now measure territorial control and counter-pressing triggers within seconds of the final whistle.",
    primaryCategorySlug: "sports",
    categorySlugs: ["sports", "trending"],
    tagSlugs: ["viral", "analysis"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 1110,
    hoursAgo: 24,
    seoTitle: "Pressing Metrics in Modern Football Analytics",
    seoDescription:
      "Exploring PPDA, high turnovers, and midfield pressing structures.",
    blocks: [
      {
        type: "paragraph",
        text: "Traditional box-score statistics rarely capture why a compact midfield suffocates a possession-heavy opponent. Spatial tracking models fill that blind spot.",
      },
      {
        type: "heading",
        level: 2,
        text: "Three metrics scouts watch closely",
      },
      {
        type: "bulletList",
        items: [
          "Passes allowed per defensive action (PPDA) in the buildup third",
          "High turnovers leading to shots within ten seconds",
          "Compactness distance between defensive and forward lines",
        ],
      },
    ],
  },
  {
    title: "مستقبل الطاقة المتجددة في الشرق الأوسط: قراءة في مشاريع الشبكات الذكية",
    slug: "renewable-energy-smart-grids-middle-east",
    subtitle: "استثمارات التخزين الكهربائي والربط الإقليمي تدخل مرحلة التنفيذ الواسع",
    excerpt:
      "تتجه مشاريع الطاقة الشمسية الكبرى نحو دمج بطاريات التخزين والشبكات الذكية لتأمين الأحمال في ساعات الذروة.",
    primaryCategorySlug: "breaking-news",
    categorySlugs: ["breaking-news", "trending"],
    tagSlugs: ["editorial", "middle-east"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 920,
    hoursAgo: 30,
    seoTitle: "مستقبل الطاقة المتجددة والشبكات الذكية في الشرق الأوسط",
    seoDescription:
      "قراءة تحليلية لمشاريع الطاقة النظيفة وتطوير شبكات النقل الكهربائي.",
    blocks: [
      {
        type: "paragraph",
        text: "لم يعد التحدي الرئيسي في مشاريع الطاقة المتجددة هو خفض تكلفة التوليد فحسب، بل موازنة الشبكات الكهربائية خلال فترات التقلب اليومي والموسمي.",
      },
      {
        type: "paragraph",
        text: "وتشير البيانات الحديثة إلى أن عقود التخزين واسعة النطاق باتت عنصراً أساسياً في خطط البنية التحتية للطاقة حتى عام 2030.",
      },
    ],
  },
  {
    title: "How Global Ports Are Deploying Autonomous Logistics and Private 5G",
    slug: "global-ports-autonomous-logistics-5g",
    subtitle: "Maritime hubs accelerate turnaround times with real-time edge telemetry",
    excerpt:
      "Major shipping terminals across the Mediterranean and Red Sea are cutting vessel wait times using private wireless networks and automated cranes.",
    primaryCategorySlug: "breaking-news",
    categorySlugs: ["breaking-news", "technology"],
    tagSlugs: ["analysis", "featured"],
    isBreaking: true,
    isFeatured: false,
    videoUrl: null,
    viewCount: 1120,
    hoursAgo: 14,
    seoTitle: "Global Ports Deploying Autonomous Logistics and Private 5G",
    seoDescription:
      "Inside the digital modernization of maritime freight hubs across Europe and the Middle East.",
    blocks: [
      {
        type: "paragraph",
        text: "Across major maritime corridors, port operators are shifting from legacy batch scheduling to continuous telemetry fed by private wireless towers and low-latency edge gateways mounted along every berth.",
      },
      {
        type: "heading",
        level: 2,
        text: "Faster customs clearance and lower idle emissions",
      },
      {
        type: "paragraph",
        text: "By synchronizing container manifests with automated gantry movements before a vessel arrives, terminals shave hours off turnaround windows while reducing diesel idling inside port zones.",
      },
      {
        type: "paragraph",
        text: "Industry analysts expect interoperability standards between regional ports to remain the decisive factor in capturing global transshipment volume over the next five years.",
      },
    ],
  },
  {
    title: "Modern Design Systems for High-Velocity Digital Magazines",
    slug: "modern-design-systems-digital-magazines",
    subtitle: "Balancing visual hierarchy, readability, and instant Core Web Vitals",
    excerpt:
      "Leading independent publishers are replacing heavy page builders with component-driven design tokens tailored for both mobile feeds and longform reading.",
    primaryCategorySlug: "culture-lifestyle",
    categorySlugs: ["culture-lifestyle", "technology"],
    tagSlugs: ["editorial", "analysis"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 840,
    hoursAgo: 26,
    seoTitle: "Modern Design Systems for Digital Magazines",
    seoDescription:
      "How modular typography, fluid grids, and crisp card hierarchy raise reader engagement.",
    blocks: [
      {
        type: "paragraph",
        text: "Readers judge editorial credibility in the first second a page loads. Clean spacing, intentional contrast, and predictable navigation allow complex reporting to feel effortless on both desktop and phone screens.",
      },
      {
        type: "heading",
        level: 2,
        text: "Designing once for both LTR and RTL editions",
      },
      {
        type: "paragraph",
        text: "Using CSS logical properties paired with harmonious Latin and Arabic typefaces removes the friction of maintaining separate templates, keeping visual polish identical across editions.",
      },
      {
        type: "paragraph",
        text: "Combined with edge caching and lean asset budgets, disciplined design systems routinely lift return readership and newsletter conversions without intrusive pop-ups.",
      },
    ],
  },
  {
    title: "تغطية عاجلة: قمة التحول الرقمي تبحث توسيع شبكات الألياف البحرية",
    slug: "digital-transformation-summit-subsea-cables",
    subtitle: "شراكات إقليمية لربط مراكز البيانات في البحر المتوسط والخليج",
    excerpt:
      "أعلنت هيئات الاتصالات عن مسارات بحرية جديدة تهدف إلى خفض زمن الاستجابة وتعزيز مرونة حركة الإنترنت الإقليمية.",
    primaryCategorySlug: "breaking-news",
    categorySlugs: ["breaking-news", "technology"],
    tagSlugs: ["middle-east", "featured"],
    isBreaking: true,
    isFeatured: true,
    videoUrl: null,
    viewCount: 1510,
    hoursAgo: 3,
    seoTitle: "قمة التحول الرقمي ومشاريع الكابلات البحرية الجديدة",
    seoDescription:
      "تفاصيل المبادرات الإقليمية لتطوير البنية التحتية الرقمية وربط مراكز البيانات.",
    blocks: [
      {
        type: "paragraph",
        text: "ناقش المشاركون في قمة التحول الرقمي خطط مد مسارات جديدة للألياف الضوئية البحرية والبرية لربط الأسواق الناشئة بمراكز الحوسبة السحابية العالمية.",
      },
      {
        type: "heading",
        level: 2,
        text: "أثر المشاريع على سرعة الخدمات السحابية",
      },
      {
        type: "paragraph",
        text: "من المتوقع أن تسهم السعات الجديدة في خفض زمن الوصول لتطبيقات البث والإعلام الرقمي والتجارة الإلكترونية، بما يدعم نمو المنصات المستقلة في المنطقة.",
      },
      {
        type: "paragraph",
        text: "كما شددت الجلسات على أهمية تنويع المسارات لضمان استمرارية الخدمة خلال أعمال الصيانة أو الانقطاعات الطارئة.",
      },
    ],
  },
  {
    title: "العمارة المعاصرة في المدن الساحلية: عودة الفناء المفتوح والضوء الطبيعي",
    slug: "contemporary-coastal-architecture-courtyards",
    subtitle: "معماريون شباب يعيدون توظيف المواد المحلية لمواجهة ارتفاع الحرارة",
    excerpt:
      "تشهد المدن المتوسطية موجة من المشاريع الثقافية التي تمزج بين الحجر الطبيعي والظلال الهندسية لتقليل استهلاك الطاقة.",
    primaryCategorySlug: "culture-lifestyle",
    categorySlugs: ["culture-lifestyle", "trending"],
    tagSlugs: ["editorial", "middle-east"],
    isBreaking: false,
    isFeatured: true,
    videoUrl: null,
    viewCount: 1090,
    hoursAgo: 9,
    seoTitle: "العمارة المعاصرة وعودة الفناء المفتوح في المدن الساحلية",
    seoDescription:
      "جولة في أحدث المشاريع المعمارية والثقافية المستوحاة من التراث المتوسطي.",
    blocks: [
      {
        type: "paragraph",
        text: "بدلاً من الواجهات الزجاجية المكلفة حرارياً، يتبنى الجيل الجديد من المعماريين حلولاً مستوحاة من الأفنية الداخلية والأقواس الحجرية التي توفر تبريداً طبيعياً وإضاءة متوازنة.",
      },
      {
        type: "heading",
        level: 2,
        text: "مساحات عامة تحتضن الفعاليات الثقافية",
      },
      {
        type: "paragraph",
        text: "حوّلت هذه التصميمات المكتبات والمراكز الفنية إلى نقاط التقاء مفتوحة تندمج بسلاسة في النسيج الحضري اليومي.",
      },
      {
        type: "paragraph",
        text: "وتُظهر الدراسات البيئية انخفاضاً ملموساً في تكاليف التشغيل السنوية للمباني التي تعتمد على التهوية المتقاطعة والمواد العازلة المحلية.",
      },
    ],
  },
  {
    title: "تحليل رياضي: كيف غيّرت بيانات التتبع خطط الضغط العالي في البطولات الكبرى",
    slug: "football-analytics-high-pressing-arabic",
    subtitle: "قراءة في مؤشرات استعادة الكرة وسرعة التحول الهجومي",
    excerpt:
      "تعتمد الأجهزة الفنية الحديثة على لوحات بيانات فورية لقياس المسافات بين الخطوط وتحديد لحظات الضغط المثالية خلال المباريات.",
    primaryCategorySlug: "sports",
    categorySlugs: ["sports", "trending"],
    tagSlugs: ["analysis", "viral"],
    isBreaking: false,
    isFeatured: true,
    videoUrl: null,
    viewCount: 1340,
    hoursAgo: 12,
    seoTitle: "تحليل خطط الضغط العالي وبيانات كرة القدم الحديثة",
    seoDescription:
      "كيف توظف الأندية الأوروبية والعربية تحليلات الأداء في إدارة المباريات الحاسمة.",
    blocks: [
      {
        type: "paragraph",
        text: "أصبحت قراءة إيقاع المباراة تعتمد بصورة متزايدة على مؤشرات رقمية دقيقة تقيس سرعة استعادة الكرة ومعدل التمريرات العمودية عقب كل تحول.",
      },
      {
        type: "heading",
        level: 2,
        text: "توازن اللياقة البدنية مع الكثافة التكتيكية",
      },
      {
        type: "paragraph",
        text: "تساعد أنظمة التتبع الفني المدربين على توزيع الجهد بين اللاعبين خلال الأسابيع المزدحمة وتجنب الإرهاق في الدقائق الحاسمة.",
      },
      {
        type: "paragraph",
        text: "ومع توسع تقنيات التصوير عالي التردد، بات بإمكان غرف الأخبار الرياضية تقديم تفسيرات بصرية مبسطة تقرّب التكتيك المعقد من الجمهور.",
      },
    ],
  },
  {
    title: "دليل الحوسبة على الحافة للناشرين: أداء أسرع وتكلفة تشغيل أقل",
    slug: "edge-computing-guide-publishers-arabic",
    subtitle: "تحول المنصات الإخبارية نحو قواعد البيانات الموزعة والتخزين المؤقت الذكي",
    excerpt:
      "كيف تستفيد المواقع الإخبارية العربية من تشغيل التطبيقات على الحافة لضمان سرعة التصفح خلال فترات الذروة الإخبارية.",
    primaryCategorySlug: "technology",
    categorySlugs: ["technology", "trending"],
    tagSlugs: ["ai", "analysis", "featured"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 980,
    hoursAgo: 18,
    seoTitle: "دليل الحوسبة على الحافة للناشرين والمواقع الإخبارية",
    seoDescription:
      "مزايا قواعد البيانات الموزعة والتخزين الذكي في تحسين سرعة واستقرار المنصات الإعلامية.",
    blocks: [
      {
        type: "paragraph",
        text: "تواجه المواقع الإخبارية تحدياً مستمراً عند تصدر الأخبار العاجلة، حيث تتضاعف الزيارات خلال دقائق قليلة مما يضع الخوادم التقليدية تحت ضغط شديد.",
      },
      {
        type: "heading",
        level: 2,
        text: "استجابة فورية في مختلف القارات",
      },
      {
        type: "paragraph",
        text: "بفضل تشغيل صفحات القراءة والبحث بالقرب من المستخدم، يحصل القارئ على تجربة سلسة ومتوازنة سواء تصفح الموقع من القاهرة أو لندن أو دبي.",
      },
      {
        type: "paragraph",
        text: "كما يسهم إبطال الذاكرة المؤقتة الموجه في إظهار التحديثات التحريرية فور نشرها دون التضحية بأداء الموقع الكلي.",
      },
    ],
  },
  {
    title: "مستقبل الاقتصاد الرقمي في العالم العربي 2026",
    slug: "future-arab-digital-economy-2026",
    subtitle: "كيف تعيد المدفوعات الفورية والتجارة العابرة للحدود تشكيل الأسواق الناشئة",
    excerpt:
      "تقرير تحليلي يستعرض نمو الشركات التقنية العربية وتوسع البنية التحتية للمدفوعات السحابية في المنطقة.",
    primaryCategorySlug: "arabic",
    categorySlugs: ["arabic", "trending"],
    tagSlugs: ["middle-east", "analysis", "featured"],
    isBreaking: false,
    isFeatured: true,
    videoUrl: null,
    viewCount: 1640,
    hoursAgo: 4,
    seoTitle: "مستقبل الاقتصاد الرقمي في العالم العربي 2026",
    seoDescription:
      "تحليل معمق لمؤشرات الاقتصاد الرقمي والمدفوعات السحابية في الأسواق العربية.",
    blocks: [
      {
        type: "paragraph",
        text: "يشهد الاقتصاد الرقمي العربي تحولاً متسارعاً مدفوعاً بانتشار المدفوعات الفورية وارتفاع استثمارات البنية التحتية السحابية في العواصم الإقليمية.",
      },
      {
        type: "heading",
        level: 2,
        text: "منصات رقمية بلا حدود جغرافية",
      },
      {
        type: "paragraph",
        text: "تستفيد الشركات الناشئة اليوم من الخدمات الموزعة لتقديم تطبيقات مالية وإعلامية عالية الاعتمادية بتكلفة تشغيلية منخفضة.",
      },
    ],
  },
  {
    title: "الصحافة الاستقصائية في عصر المصادر المفتوحة والتحقق الرقمي",
    slug: "investigative-journalism-osint-arabic",
    subtitle: "أدوات التحقق من الصور والبيانات الجغرافية في غرف الأخبار الحديثة",
    excerpt:
      "تعرف على المنهجيات التي تعتمدها فرق التحقق العربية لفحص الروايات البصرية وبناء تقارير موثقة.",
    primaryCategorySlug: "arabic",
    categorySlugs: ["arabic", "breaking-news"],
    tagSlugs: ["editorial", "analysis"],
    isBreaking: true,
    isFeatured: false,
    videoUrl: null,
    viewCount: 1290,
    hoursAgo: 7,
    seoTitle: "الصحافة الاستقصائية والتحقق الرقمي باللغة العربية",
    seoDescription:
      "دليل عملي لاستخدام المصادر المفتوحة والتحقق البصري في غرف الأخبار العربية.",
    blocks: [
      {
        type: "paragraph",
        text: "أصبحت أدوات التحقق من المصادر المفتوحة ركيزة أساسية في العمل الصحفي المعاصر لضمان دقة المعلومات قبل النشر.",
      },
      {
        type: "heading",
        level: 2,
        text: "توثيق البيانات وبناء الثقة",
      },
      {
        type: "paragraph",
        text: "يعتمد الصحفيون على مطابقة التوقيت الزمني وصور الأقمار الصناعية لتقديم سياق متكامل للقارئ العربي.",
      },
    ],
  },
  {
    title: "تصميم الواجهات العربية: من الخط الكلاسيكي إلى الطباعة الرقمية الحديثة",
    slug: "modern-arabic-typography-digital-design",
    subtitle: "مبادئ القراءة السريعة وتوازن المسافات في المنصات الإخبارية",
    excerpt:
      "كيف تطور التصميم العربي على الويب ليجمع بين وضوح الخطوط الهندسية وراحة القراءة على الهواتف الذكية.",
    primaryCategorySlug: "arabic",
    categorySlugs: ["arabic", "culture-lifestyle"],
    tagSlugs: ["editorial", "featured"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 1120,
    hoursAgo: 10,
    seoTitle: "تصميم الواجهات والطباعة الرقمية العربية",
    seoDescription:
      "معايير تصميم المواقع الإخبارية العربية وتجربة القراءة من اليمين إلى اليسار.",
    blocks: [
      {
        type: "paragraph",
        text: "يمثل التوازن البصري في الواجهات العربية عاملاً حاسماً في بقاء القارئ داخل المقال وإكمال القراءة حتى النهاية.",
      },
      {
        type: "heading",
        level: 2,
        text: "قواعد التباين وارتفاع السطر",
      },
      {
        type: "paragraph",
        text: "تساعد الخطوط الحديثة مثل IBM Plex Sans Arabic على منح العناوين والفقرات إيقاعاً واضحاً ومريحاً للعين.",
      },
    ],
  },
  {
    title: "سباق الحوسبة السحابية وتوطين مراكز البيانات في الشرق الأوسط",
    slug: "cloud-computing-data-centers-middle-east",
    subtitle: "استثمارات بمليارات الدولارات لتقليص زمن الاستجابة ودعم الذكاء الاصطناعي",
    excerpt:
      "نظرة على التوسع المتسارع في مراكز البيانات الإقليمية وأثره المباشر على سرعة المواقع والتطبيقات العربية.",
    primaryCategorySlug: "arabic",
    categorySlugs: ["arabic", "technology"],
    tagSlugs: ["ai", "middle-east"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 1410,
    hoursAgo: 14,
    seoTitle: "مراكز البيانات والحوسبة السحابية في الشرق الأوسط",
    seoDescription:
      "كيف تسهم مراكز البيانات الإقليمية في تسريع الخدمات الرقمية العربية.",
    blocks: [
      {
        type: "paragraph",
        text: "تتسابق كبرى الشركات التقنية لافتتاح مناطق سحابية ونقاط حضور قريبة من المستخدمين في العالم العربي.",
      },
      {
        type: "heading",
        level: 2,
        text: "تقليص زمن الوصول إلى أقل من 30 مللي ثانية",
      },
      {
        type: "paragraph",
        text: "ينعكس قرب الخوادم مباشرة على سرعة تحميل الصفحات وتجربة البث التفاعلي للمحتوى العربي.",
      },
    ],
  },
  {
    title: "كيف تغير المدن الذكية خريطة النقل والطاقة في المنطقة",
    slug: "smart-cities-transport-energy-arab-region",
    subtitle: "من شبكات الاستشعار الحضرية إلى إدارة الأحمال الكهربائية بالذكاء الاصطناعي",
    excerpt:
      "مشاريع التخطيط العمراني الحديثة تدمج البيانات اللحظية لتقليل الازدحام المروري وخفض استهلاك الطاقة.",
    primaryCategorySlug: "arabic",
    categorySlugs: ["arabic", "trending"],
    tagSlugs: ["ai", "analysis"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 890,
    hoursAgo: 20,
    seoTitle: "المدن الذكية والنقل المستدام في العالم العربي",
    seoDescription:
      "تطبيقات الذكاء الاصطناعي في شبكات النقل والطاقة بالمدن العربية الحديثة.",
    blocks: [
      {
        type: "paragraph",
        text: "تعتمد البلديات الحديثة على نماذج التنبؤ المروري وإدارة الطاقة الذكية لتحسين جودة الحياة في الأحياء السكنية.",
      },
    ],
  },
  {
    title: "المحتوى العربي على المنصات السحابية: فرص النمو والتحديات",
    slug: "arabic-content-cloud-platforms-growth",
    subtitle: "نحو منظومة نشر مستدامة تدعم الصحافة المتخصصة والبودكاست والتقارير المصورة",
    excerpt:
      "دراسة ترصد تفضيلات القارئ العربي في النشرات البريدية والمحتوى التفاعلي سريع التحميل.",
    primaryCategorySlug: "arabic",
    categorySlugs: ["arabic", "culture-lifestyle"],
    tagSlugs: ["editorial", "middle-east"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 950,
    hoursAgo: 26,
    seoTitle: "نمو المحتوى العربي الرقمي على المنصات السحابية",
    seoDescription:
      "اتجاهات القراءة والنشرات البريدية في الإعلام العربي الرقمي.",
    blocks: [
      {
        type: "paragraph",
        text: "يزداد إقبال القراء العرب على المنصات المستقلة التي تقدم تحليلات رصينة وتجربة تصفح خالية من الإعلانات المزعجة.",
      },
    ],
  },
  {
    title: "Inside the Economics of Reader-Supported Digital Magazines",
    slug: "economics-reader-supported-digital-magazines",
    subtitle: "Why lean edge-native publications outperform legacy ad-heavy portals",
    excerpt:
      "Lowering infrastructure overhead lets independent editorial teams invest directly in original reporting and design.",
    primaryCategorySlug: "culture-lifestyle",
    categorySlugs: ["culture-lifestyle", "trending"],
    tagSlugs: ["editorial", "analysis"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: null,
    viewCount: 1320,
    hoursAgo: 15,
    seoTitle: "Economics of Reader-Supported Digital Magazines",
    seoDescription:
      "How lean edge architecture supports sustainable independent journalism.",
    blocks: [
      {
        type: "paragraph",
        text: "Modern independent magazines no longer need expensive multi-tier server clusters to handle viral traffic spikes.",
      },
      {
        type: "heading",
        level: 2,
        text: "Sustainable margins through edge efficiency",
      },
      {
        type: "paragraph",
        text: "With serverless databases and KV page caching, editorial studios keep infrastructure predictable while scaling globally.",
      },
    ],
  },
  {
    title: "Zero-Origin Video Workflows: Streaming Field Reports from the Edge",
    slug: "zero-origin-video-workflows-field-reports",
    subtitle: "Delivering crisp visual dispatches without heavy media transcoding pipelines",
    excerpt:
      "Field correspondents are pairing lightweight web players with global edge caching for instant video storytelling.",
    primaryCategorySlug: "videos",
    categorySlugs: ["videos", "technology"],
    tagSlugs: ["featured", "editorial"],
    isBreaking: false,
    isFeatured: false,
    videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    viewCount: 1180,
    hoursAgo: 22,
    seoTitle: "Zero-Origin Video Workflows for Newsrooms",
    seoDescription:
      "How modern newsrooms deliver fast field video reports from the edge.",
    blocks: [
      {
        type: "paragraph",
        text: "Visual storytelling is central to digital journalism, and fast-loading video embeds ensure mobile readers never bounce.",
      },
    ],
  },
];

interface SeedPageDef {
  title: string;
  slug: string;
  template: PageTemplate;
  seoTitle: string;
  seoDescription: string;
  blocks: ContentBlock[];
}

const SEED_PAGES: SeedPageDef[] = [
  {
    title: "About Us",
    slug: "about",
    template: "default",
    seoTitle: "About Our Publication",
    seoDescription: "Learn about our independent bilingual newsroom and mission.",
    blocks: [
      {
        type: "paragraph",
        text: "EdgePress is an independent bilingual editorial publication covering technology, civic affairs, culture, and sports across English and Arabic.",
      },
      {
        type: "heading",
        level: 2,
        text: "Our Mission",
      },
      {
        type: "paragraph",
        text: "We combine rigorous on-the-ground reporting with fast, privacy-respecting web infrastructure built entirely on the edge.",
      },
    ],
  },
  {
    title: "Editorial Policy",
    slug: "editorial-policy",
    template: "default",
    seoTitle: "Editorial Policy & Corrections",
    seoDescription: "Our standards for accuracy, sourcing, independence, and corrections.",
    blocks: [
      {
        type: "paragraph",
        text: "Accuracy, transparency, and independence guide every story we publish. All factual claims are verified by an editor prior to publication.",
      },
      {
        type: "heading",
        level: 2,
        text: "Corrections Policy",
      },
      {
        type: "paragraph",
        text: "When we make an error, we correct the article promptly and include a clear editor's note explaining what changed.",
      },
    ],
  },
  {
    title: "Privacy Policy",
    slug: "privacy",
    template: "default",
    seoTitle: "Privacy Policy",
    seoDescription: "How we handle reader data, newsletter subscriptions, and contact inquiries.",
    blocks: [
      {
        type: "paragraph",
        text: "We respect reader privacy and collect only the minimal information required to deliver newsletter briefings or respond to direct contact messages.",
      },
      {
        type: "bulletList",
        items: [
          "No third-party behavioral tracking scripts on reading pages",
          "Strict HTTP-only authentication cookies for newsroom staff only",
          "One-click unsubscribe support for all newsletter briefings",
        ],
      },
    ],
  },
  {
    title: "Contact Us",
    slug: "contact",
    template: "contact",
    seoTitle: "Contact the Newsroom",
    seoDescription: "Reach our editorial desk for news tips, corrections, or partnerships.",
    blocks: [
      {
        type: "paragraph",
        text: "Have a news tip, correction request, or partnership inquiry? Use the form below to reach our editorial desk directly.",
      },
    ],
  },
];

const SEED_MENUS: Array<{
  location: MenuLocation;
  name: string;
  items: Array<{ label: string; urlOrRef: string; target: string; sortOrder: number }>;
}> = [
  {
    location: "header",
    name: "Main Navigation",
    items: [
      { label: "Home", urlOrRef: "/", target: "_self", sortOrder: 1 },
      { label: "Breaking & News", urlOrRef: "/category/breaking-news", target: "_self", sortOrder: 2 },
      { label: "Technology", urlOrRef: "/category/technology", target: "_self", sortOrder: 3 },
      { label: "Culture", urlOrRef: "/category/culture-lifestyle", target: "_self", sortOrder: 4 },
      { label: "Sports", urlOrRef: "/category/sports", target: "_self", sortOrder: 5 },
      { label: "Videos", urlOrRef: "/category/videos", target: "_self", sortOrder: 6 },
      { label: "القسم العربي", urlOrRef: "/category/arabic", target: "_self", sortOrder: 7 },
      { label: "About", urlOrRef: "/page/about", target: "_self", sortOrder: 8 },
    ],
  },
  {
    location: "footer",
    name: "Footer Navigation",
    items: [
      { label: "About Us", urlOrRef: "/page/about", target: "_self", sortOrder: 1 },
      { label: "Editorial Policy", urlOrRef: "/page/editorial-policy", target: "_self", sortOrder: 2 },
      { label: "Privacy Policy", urlOrRef: "/page/privacy", target: "_self", sortOrder: 3 },
      { label: "Contact", urlOrRef: "/page/contact", target: "_self", sortOrder: 4 },
    ],
  },
  {
    location: "social",
    name: "Social Links",
    items: [
      { label: "X / Twitter", urlOrRef: "https://x.com/editorialcms", target: "_blank", sortOrder: 1 },
      { label: "YouTube", urlOrRef: "https://youtube.com/@editorialcms", target: "_blank", sortOrder: 2 },
      { label: "Instagram", urlOrRef: "https://instagram.com/editorialcms", target: "_blank", sortOrder: 3 },
      { label: "RSS Feed", urlOrRef: "/rss.xml", target: "_self", sortOrder: 4 },
    ],
  },
];

const SEED_HOMEPAGE_BLOCKS: Array<{
  type: HomepageBlockType;
  title: string;
  configJson: string;
  sortOrder: number;
  isEnabled: boolean;
}> = [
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
    type: "editors_picks_mosaic",
    title: "Editors' Picks",
    configJson: JSON.stringify({ limit: 6 }),
    sortOrder: 3,
    isEnabled: true,
  },
  {
    type: "category_grid",
    title: "Technology & AI",
    configJson: JSON.stringify({ categorySlug: "technology", limit: 4 }),
    sortOrder: 4,
    isEnabled: true,
  },
  {
    type: "magazine_feature_split",
    title: "In Focus",
    configJson: JSON.stringify({ categorySlug: "culture", limit: 5 }),
    sortOrder: 5,
    isEnabled: true,
  },
  {
    type: "ad_slot",
    title: "Header Leaderboard",
    configJson: JSON.stringify({ slotKey: "headerSlotId", format: "horizontal" }),
    sortOrder: 6,
    isEnabled: true,
  },
  {
    type: "video_strip",
    title: "Video Reports",
    configJson: JSON.stringify({ limit: 4 }),
    sortOrder: 7,
    isEnabled: true,
  },
  {
    type: "compact_news_list",
    title: "News Wire",
    configJson: JSON.stringify({ limit: 6 }),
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
    title: "القسم العربي",
    configJson: JSON.stringify({ categorySlug: "arabic", limit: 4 }),
    sortOrder: 11,
    isEnabled: true,
  },
  {
    type: "newsletter_cta",
    title: "Daily Editorial Briefing",
    configJson: JSON.stringify({
      subtitle: "Verified reporting in English and Arabic delivered every morning.",
    }),
    sortOrder: 12,
    isEnabled: true,
  },
];

const SEED_SITE_SETTINGS: Array<{ key: string; value: Record<string, unknown> }> = [
  {
    key: "site_info",
    value: {
      title: "EdgePress",
      tagline: "Independent bilingual journalism built for the edge.",
      locale: "en",
      direction: "ltr",
    },
  },
  {
    key: "theme",
    value: {
      preset: "editorial-magazine",
      primaryColor: "#2563eb",
      accentColor: "#e11d48",
      backgroundColor: "#f8fafc",
      surfaceColor: "#ffffff",
      textColor: "#0f172a",
    },
  },
  {
    key: "monetization",
    value: {
      adsenseClientId: "",
      headerSlotId: "",
      sidebarSlotId: "",
      inArticleSlotId: "",
      enabled: false,
    },
  },
  {
    key: "social",
    value: {
      twitter: "https://x.com/editorialcms",
      youtube: "https://youtube.com/@editorialcms",
      instagram: "https://instagram.com/editorialcms",
      facebook: "https://facebook.com/editorialcms",
    },
  },
];

async function resolveAuthorId(
  db: Database,
  options?: SeedDemoOptions,
): Promise<number> {
  const existingUsers = await db
    .select({ id: users.id })
    .from(users)
    .orderBy(asc(users.id))
    .limit(1);

  if (existingUsers.length > 0) {
    return existingUsers[0]!.id;
  }

  const trimmedEmail = options?.adminEmail?.trim().toLowerCase();
  const hasAdminCreds = Boolean(trimmedEmail && options?.adminPassword);

  const [created] = await db
    .insert(users)
    .values({
      email: hasAdminCreds ? trimmedEmail! : "desk@editorial-cms.local",
      name: hasAdminCreds ? "Editorial Admin" : "Layla Haddad",
      slug: hasAdminCreds ? "editorial-admin" : "layla-haddad",
      passwordHash: await hashPassword(
        hasAdminCreds ? options!.adminPassword! : crypto.randomUUID(),
      ),
      role: hasAdminCreds ? "admin" : "author",
      bio: "Senior editor covering technology, policy, and regional reporting.",
      isActive: true,
    })
    .returning({ id: users.id });

  return created.id;
}

/**
 * Populate D1 with idempotent bilingual demo content, menus, pages, homepage blocks, settings, and FTS5 entries.
 */
export async function seedDemoData(
  db: Database,
  d1: D1Database,
  options?: SeedDemoOptions,
): Promise<{ seeded: boolean }> {
  const [existingCategory, existingArticle] = await Promise.all([
    db.select({ id: categories.id }).from(categories).limit(1),
    db.select({ id: articles.id }).from(articles).limit(1),
  ]);

  if (existingCategory.length > 0 || existingArticle.length > 0) {
    return { seeded: false };
  }

  const authorId = await resolveAuthorId(db, options);

  const insertedCategories = await db
    .insert(categories)
    .values([...SEED_CATEGORIES])
    .returning({ id: categories.id, slug: categories.slug });
  const categoryIdBySlug = new Map(
    insertedCategories.map((cat) => [cat.slug, cat.id]),
  );

  await db
    .insert(tags)
    .values([...SEED_TAGS])
    .onConflictDoNothing({ target: tags.slug });
  const allTags = await db
    .select({ id: tags.id, slug: tags.slug })
    .from(tags);
  const tagIdBySlug = new Map(allTags.map((t) => [t.slug, t.id]));

  const nowMs = Date.now();
  const articleCategoryRows: Array<{ articleId: number; categoryId: number }> = [];
  const articleTagRows: Array<{ articleId: number; tagId: number }> = [];
  const ftsEntries: Array<{
    articleId: number;
    title: string;
    excerpt: string;
    plainText: string;
  }> = [];

  for (const def of SEED_ARTICLES) {
    const rendered = renderRichContent(def.blocks);
    const primaryCategoryId = categoryIdBySlug.get(def.primaryCategorySlug) ?? null;
    const publishedAt = new Date(nowMs - def.hoursAgo * 60 * 60 * 1000);

    const [inserted] = await db
      .insert(articles)
      .values({
        title: def.title,
        slug: def.slug,
        subtitle: def.subtitle,
        excerpt: def.excerpt,
        contentJson: rendered.contentJson,
        contentHtml: rendered.contentHtml,
        status: "published",
        publishedAt,
        authorId,
        primaryCategoryId,
        isBreaking: def.isBreaking,
        isFeatured: def.isFeatured,
        videoUrl: def.videoUrl,
        viewCount: def.viewCount,
        readingTimeMin: rendered.readingTimeMin,
        seoTitle: def.seoTitle,
        seoDescription: def.seoDescription,
      })
      .returning({ id: articles.id });

    for (const catSlug of def.categorySlugs) {
      const catId = categoryIdBySlug.get(catSlug);
      if (catId !== undefined) {
        articleCategoryRows.push({ articleId: inserted.id, categoryId: catId });
      }
    }

    for (const tagSlug of def.tagSlugs) {
      const tagId = tagIdBySlug.get(tagSlug);
      if (tagId !== undefined) {
        articleTagRows.push({ articleId: inserted.id, tagId });
      }
    }

    ftsEntries.push({
      articleId: inserted.id,
      title: def.title,
      excerpt: def.excerpt,
      plainText: rendered.plainText,
    });
  }

  if (articleCategoryRows.length > 0) {
    await db
      .insert(articleCategories)
      .values(articleCategoryRows)
      .onConflictDoNothing();
  }

  if (articleTagRows.length > 0) {
    await db.insert(articleTags).values(articleTagRows).onConflictDoNothing();
  }

  if (ftsEntries.length > 0) {
    await d1.batch(
      ftsEntries.map((entry) =>
        d1
          .prepare(
            "INSERT INTO articles_fts (article_id, title, excerpt, plain_text) VALUES (?, ?, ?, ?)",
          )
          .bind(entry.articleId, entry.title, entry.excerpt, entry.plainText),
      ),
    );
  }

  for (const pageDef of SEED_PAGES) {
    const rendered = renderRichContent(pageDef.blocks);
    await db
      .insert(pages)
      .values({
        title: pageDef.title,
        slug: pageDef.slug,
        template: pageDef.template,
        contentJson: rendered.contentJson,
        contentHtml: rendered.contentHtml,
        status: "published",
        seoTitle: pageDef.seoTitle,
        seoDescription: pageDef.seoDescription,
      })
      .onConflictDoNothing({ target: pages.slug });
  }

  const existingMenus = await db
    .select({ id: menus.id, location: menus.location })
    .from(menus);
  const existingLocations = new Set(existingMenus.map((m) => m.location));

  for (const menuDef of SEED_MENUS) {
    if (existingLocations.has(menuDef.location)) {
      continue;
    }
    const [createdMenu] = await db
      .insert(menus)
      .values({ location: menuDef.location, name: menuDef.name })
      .returning({ id: menus.id });

    await db.insert(menuItems).values(
      menuDef.items.map((item) => ({
        menuId: createdMenu.id,
        label: item.label,
        urlOrRef: item.urlOrRef,
        target: item.target,
        sortOrder: item.sortOrder,
      })),
    );
  }

  const existingBlocks = await db
    .select({ id: homepageBlocks.id })
    .from(homepageBlocks)
    .limit(1);
  if (existingBlocks.length === 0) {
    await db.insert(homepageBlocks).values(SEED_HOMEPAGE_BLOCKS);
  }

  for (const setting of SEED_SITE_SETTINGS) {
    await db
      .insert(siteSettings)
      .values({
        key: setting.key,
        valueJson: JSON.stringify(setting.value),
      })
      .onConflictDoNothing({ target: siteSettings.key });
  }

  return { seeded: true };
}

/**
 * Insert any missing SEED_ARTICLES (by slug) into an already-seeded database
 * without modifying or duplicating existing rows.
 */
export async function topUpDemoArticles(
  db: Database,
  d1: D1Database,
): Promise<number> {
  await db
    .insert(categories)
    .values([...SEED_CATEGORIES])
    .onConflictDoNothing({ target: categories.slug });

  await db
    .insert(tags)
    .values([...SEED_TAGS])
    .onConflictDoNothing({ target: tags.slug });

  const existingBlocks = await db
    .select({
      type: homepageBlocks.type,
      title: homepageBlocks.title,
      sortOrder: homepageBlocks.sortOrder,
    })
    .from(homepageBlocks);
  const existingBlockKeys = new Set(
    existingBlocks.map((b) => `${b.type}:${b.title ?? ""}`),
  );
  const existingSingleTypes = new Set(
    existingBlocks
      .filter((b) => b.type !== "category_grid" && b.type !== "ad_slot")
      .map((b) => b.type),
  );
  const maxSortOrder = existingBlocks.reduce(
    (max, b) => Math.max(max, b.sortOrder),
    0,
  );
  const missingBlocks = SEED_HOMEPAGE_BLOCKS.filter((b) => {
    if (b.type !== "category_grid" && b.type !== "ad_slot") {
      return !existingSingleTypes.has(b.type);
    }
    return !existingBlockKeys.has(`${b.type}:${b.title}`);
  });
  if (missingBlocks.length > 0) {
    await db.insert(homepageBlocks).values(
      missingBlocks.map((b, idx) => ({
        ...b,
        sortOrder: maxSortOrder + idx + 1,
      })),
    );
  }

  const existingArticles = await db
    .select({ slug: articles.slug })
    .from(articles);
  const existingSlugs = new Set(existingArticles.map((a) => a.slug));

  const missingDefs = SEED_ARTICLES.filter(
    (def) => !existingSlugs.has(def.slug),
  );
  if (missingDefs.length === 0) {
    return 0;
  }

  const authorId = await resolveAuthorId(db);
  const allCategories = await db
    .select({ id: categories.id, slug: categories.slug })
    .from(categories);
  const categoryIdBySlug = new Map(allCategories.map((c) => [c.slug, c.id]));

  const allTags = await db
    .select({ id: tags.id, slug: tags.slug })
    .from(tags);
  const tagIdBySlug = new Map(allTags.map((t) => [t.slug, t.id]));

  const nowMs = Date.now();
  const catLinks: Array<{ articleId: number; categoryId: number }> = [];
  const tagLinks: Array<{ articleId: number; tagId: number }> = [];
  const ftsEntries: Array<{
    articleId: number;
    title: string;
    excerpt: string;
    plainText: string;
  }> = [];

  for (const def of missingDefs) {
    const rendered = renderRichContent(def.blocks);
    const primaryCategoryId =
      categoryIdBySlug.get(def.primaryCategorySlug) ?? null;
    const publishedAt = new Date(nowMs - def.hoursAgo * 60 * 60 * 1000);

    const [inserted] = await db
      .insert(articles)
      .values({
        title: def.title,
        slug: def.slug,
        subtitle: def.subtitle,
        excerpt: def.excerpt,
        contentJson: rendered.contentJson,
        contentHtml: rendered.contentHtml,
        authorId,
        primaryCategoryId,
        status: "published",
        isFeatured: def.isFeatured,
        isBreaking: def.isBreaking,
        videoUrl: def.videoUrl,
        readingTimeMin: rendered.readingTimeMin,
        viewCount: def.viewCount,
        seoTitle: def.seoTitle,
        seoDescription: def.seoDescription,
        publishedAt,
        createdAt: publishedAt,
        updatedAt: publishedAt,
      })
      .returning({ id: articles.id });

    for (const catSlug of def.categorySlugs) {
      const catId = categoryIdBySlug.get(catSlug);
      if (catId) {
        catLinks.push({ articleId: inserted.id, categoryId: catId });
      }
    }

    for (const tagSlug of def.tagSlugs) {
      const tagId = tagIdBySlug.get(tagSlug);
      if (tagId) {
        tagLinks.push({ articleId: inserted.id, tagId });
      }
    }

    ftsEntries.push({
      articleId: inserted.id,
      title: def.title,
      excerpt: def.excerpt,
      plainText: rendered.plainText,
    });
  }

  if (catLinks.length > 0) {
    await db.insert(articleCategories).values(catLinks).onConflictDoNothing();
  }
  if (tagLinks.length > 0) {
    await db.insert(articleTags).values(tagLinks).onConflictDoNothing();
  }
  if (ftsEntries.length > 0) {
    await d1.batch(
      ftsEntries.map((entry) =>
        d1
          .prepare(
            "INSERT INTO articles_fts (article_id, title, excerpt, plain_text) VALUES (?, ?, ?, ?)",
          )
          .bind(entry.articleId, entry.title, entry.excerpt, entry.plainText),
      ),
    );
  }

  return missingDefs.length;
}
