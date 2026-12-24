import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const userRoles = ["admin", "editor", "author"] as const;
export type UserRole = (typeof userRoles)[number];

export const articleStatuses = [
  "draft",
  "review",
  "scheduled",
  "published",
  "archived",
] as const;
export type ArticleStatus = (typeof articleStatuses)[number];

export const pageTemplates = [
  "default",
  "full_width",
  "landing",
  "contact",
] as const;
export type PageTemplate = (typeof pageTemplates)[number];

export const pageStatuses = ["draft", "published"] as const;
export type PageStatus = (typeof pageStatuses)[number];

export const menuLocations = ["header", "footer", "social"] as const;
export type MenuLocation = (typeof menuLocations)[number];

export const homepageBlockTypes = [
  "breaking_bar",
  "hero_spotlight",
  "category_grid",
  "latest_stream",
  "video_strip",
  "photo_gallery",
  "ad_slot",
  "newsletter_cta",
  "poll",
  "quote_callout",
  "author_spotlight",
  "topic_hubs",
  "cta_banner",
  "editors_picks_mosaic",
  "magazine_feature_split",
  "compact_news_list",
  "opinion_columns",
] as const;
export type HomepageBlockType = (typeof homepageBlockTypes)[number];

export const contactStatuses = ["unread", "read", "archived"] as const;
export type ContactStatus = (typeof contactStatuses)[number];

export const newsletterStatuses = ["active", "unsubscribed"] as const;
export type NewsletterStatus = (typeof newsletterStatuses)[number];

export const commentStatuses = ["approved", "pending", "hidden"] as const;
export type CommentStatus = (typeof commentStatuses)[number];

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: userRoles }).notNull().default("author"),
  avatarMediaId: integer("avatar_media_id"),
  bio: text("bio"),
  socialLinksJson: text("social_links_json"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    color: text("color"),
    icon: text("icon"),
    parentId: integer("parent_id").references(
      (): AnySQLiteColumn => categories.id,
      { onDelete: "set null" },
    ),
    sortOrder: integer("sort_order").notNull().default(0),
    showInNav: integer("show_in_nav", { mode: "boolean" })
      .notNull()
      .default(true),
    externalId: text("external_id"),
  },
  (table) => [
    index("categories_parent_id_idx").on(table.parentId),
    index("categories_external_id_idx").on(table.externalId),
  ],
);

export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
});

export const media = sqliteTable(
  "media",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    r2Key: text("r2_key").notNull().unique(),
    variantsJson: text("variants_json"),
    url: text("url").notNull(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    width: integer("width"),
    height: integer("height"),
    altText: text("alt_text"),
    caption: text("caption"),
    uploadedBy: integer("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("media_uploaded_by_idx").on(table.uploadedBy)],
);

export const articles = sqliteTable(
  "articles",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    subtitle: text("subtitle"),
    excerpt: text("excerpt"),
    contentJson: text("content_json").notNull(),
    contentHtml: text("content_html").notNull(),
    coverMediaId: integer("cover_media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: articleStatuses })
      .notNull()
      .default("draft"),
    publishedAt: integer("published_at", { mode: "timestamp" }),
    scheduledAt: integer("scheduled_at", { mode: "timestamp" }),
    authorId: integer("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    primaryCategoryId: integer("primary_category_id").references(
      () => categories.id,
      { onDelete: "set null" },
    ),
    isBreaking: integer("is_breaking", { mode: "boolean" })
      .notNull()
      .default(false),
    isFeatured: integer("is_featured", { mode: "boolean" })
      .notNull()
      .default(false),
    videoUrl: text("video_url"),
    viewCount: integer("view_count").notNull().default(0),
    readingTimeMin: integer("reading_time_min").notNull().default(1),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    ogMediaId: integer("og_media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    externalId: text("external_id"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("articles_status_published_at_idx").on(
      table.status,
      table.publishedAt,
    ),
    index("articles_primary_category_idx").on(table.primaryCategoryId),
    index("articles_author_idx").on(table.authorId),
    index("articles_scheduled_at_idx").on(table.status, table.scheduledAt),
    index("articles_external_id_idx").on(table.externalId),
  ],
);

export const articleCategories = sqliteTable(
  "article_categories",
  {
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.articleId, table.categoryId] })],
);

export const articleTags = sqliteTable(
  "article_tags",
  {
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.articleId, table.tagId] })],
);

export const articleRevisions = sqliteTable(
  "article_revisions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    contentJson: text("content_json").notNull(),
    savedBy: integer("saved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("article_revisions_article_id_idx").on(table.articleId)],
);

export const pages = sqliteTable(
  "pages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    template: text("template", { enum: pageTemplates })
      .notNull()
      .default("default"),
    contentJson: text("content_json").notNull(),
    contentHtml: text("content_html").notNull(),
    status: text("status", { enum: pageStatuses }).notNull().default("draft"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    externalId: text("external_id"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("pages_external_id_idx").on(table.externalId)],
);

export const menus = sqliteTable("menus", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  location: text("location", { enum: menuLocations }).notNull().unique(),
  name: text("name").notNull(),
});

export const menuItems = sqliteTable(
  "menu_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    menuId: integer("menu_id")
      .notNull()
      .references(() => menus.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    urlOrRef: text("url_or_ref").notNull(),
    target: text("target").notNull().default("_self"),
    parentId: integer("parent_id").references(
      (): AnySQLiteColumn => menuItems.id,
      { onDelete: "cascade" },
    ),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("menu_items_menu_id_idx").on(table.menuId)],
);

export const homepageBlocks = sqliteTable(
  "homepage_blocks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    type: text("type", { enum: homepageBlockTypes }).notNull(),
    title: text("title"),
    configJson: text("config_json").notNull().default("{}"),
    sortOrder: integer("sort_order").notNull().default(0),
    isEnabled: integer("is_enabled", { mode: "boolean" })
      .notNull()
      .default(true),
  },
  (table) => [index("homepage_blocks_sort_order_idx").on(table.sortOrder)],
);

export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const contactSubmissions = sqliteTable(
  "contact_submissions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    status: text("status", { enum: contactStatuses })
      .notNull()
      .default("unread"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("contact_submissions_status_idx").on(table.status)],
);

export const newsletterSubscribers = sqliteTable("newsletter_subscribers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  status: text("status", { enum: newsletterStatuses })
    .notNull()
    .default("active"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const redirects = sqliteTable("redirects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  fromPath: text("from_path").notNull().unique(),
  toPath: text("to_path").notNull(),
  statusCode: integer("status_code").notNull().default(301),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const comments = sqliteTable(
  "comments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    parentId: integer("parent_id").references(
      (): AnySQLiteColumn => comments.id,
      { onDelete: "cascade" },
    ),
    authorName: text("author_name").notNull(),
    authorEmail: text("author_email").notNull(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    content: text("content").notNull(),
    likesCount: integer("likes_count").notNull().default(0),
    status: text("status", { enum: commentStatuses })
      .notNull()
      .default("approved"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("comments_article_id_idx").on(table.articleId),
    index("comments_parent_id_idx").on(table.parentId),
    index("comments_status_idx").on(table.status),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Tag = typeof tags.$inferSelect;
export type Media = typeof media.$inferSelect;
export type Article = typeof articles.$inferSelect;
export type NewArticle = typeof articles.$inferInsert;
export type ArticleRevision = typeof articleRevisions.$inferSelect;
export type Page = typeof pages.$inferSelect;
export type Menu = typeof menus.$inferSelect;
export type MenuItem = typeof menuItems.$inferSelect;
export type HomepageBlock = typeof homepageBlocks.$inferSelect;
export type SiteSetting = typeof siteSettings.$inferSelect;
export type ContactSubmission = typeof contactSubmissions.$inferSelect;
export type NewsletterSubscriber = typeof newsletterSubscribers.$inferSelect;
export type Redirect = typeof redirects.$inferSelect;
export type Comment = typeof comments.$inferSelect;
