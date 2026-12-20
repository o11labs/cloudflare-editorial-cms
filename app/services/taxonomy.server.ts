import { and, asc, desc, eq } from "drizzle-orm";
import type { Database } from "~/db/client";
import {
  categories,
  homepageBlocks,
  menuItems,
  menus,
  pages,
  siteSettings,
  tags,
  type Category,
  type HomepageBlock,
  type HomepageBlockType,
  type Menu,
  type MenuItem,
  type MenuLocation,
  type Page,
  type PageStatus,
  type PageTemplate,
  type Tag,
} from "~/db/schema";
import { sanitizeArticleHtml } from "~/lib/sanitize.server";
import { generateUniqueSlug } from "~/lib/slug";

export interface CategoryUpsertInput {
  id?: number;
  name: string;
  slug?: string;
  description?: string | null;
  color?: string | null;
  icon?: string | null;
  parentId?: number | null;
  sortOrder?: number;
  showInNav?: boolean;
  externalId?: string | null;
}

export interface TagUpsertInput {
  id?: number;
  name: string;
  slug?: string;
}

export interface PageUpsertInput {
  id?: number;
  title: string;
  slug?: string;
  template?: PageTemplate;
  contentJson: string;
  contentHtml: string;
  status?: PageStatus;
  seoTitle?: string | null;
  seoDescription?: string | null;
  externalId?: string | null;
}

export interface MenuItemInput {
  label: string;
  urlOrRef: string;
  target?: string;
  parentId?: number | null;
  sortOrder?: number;
}

export interface HomepageBlockInput {
  type: HomepageBlockType;
  title?: string | null;
  configJson?: string;
  sortOrder?: number;
  isEnabled?: boolean;
}

export type SiteSettingsMap = Record<string, unknown>;

// --- Categories ---

export async function listCategories(db: Database): Promise<Category[]> {
  return db
    .select()
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.id));
}

export async function upsertCategory(
  db: Database,
  input: CategoryUpsertInput,
): Promise<Category> {
  const slug = await generateUniqueSlug(
    db,
    "categories",
    input.slug?.trim() || input.name,
    input.id,
  );

  if (input.id !== undefined) {
    const [updated] = await db
      .update(categories)
      .set({
        name: input.name,
        slug,
        description: input.description ?? null,
        color: input.color ?? null,
        icon: input.icon ?? null,
        parentId: input.parentId ?? null,
        sortOrder: input.sortOrder ?? 0,
        showInNav: input.showInNav ?? true,
        externalId: input.externalId ?? null,
      })
      .where(eq(categories.id, input.id))
      .returning();

    if (!updated) {
      throw new Error(`Category ${input.id} not found`);
    }
    return updated;
  }

  const [created] = await db
    .insert(categories)
    .values({
      name: input.name,
      slug,
      description: input.description ?? null,
      color: input.color ?? null,
      icon: input.icon ?? null,
      parentId: input.parentId ?? null,
      sortOrder: input.sortOrder ?? 0,
      showInNav: input.showInNav ?? true,
      externalId: input.externalId ?? null,
    })
    .returning();

  return created;
}

export async function deleteCategory(db: Database, id: number): Promise<void> {
  await db.delete(categories).where(eq(categories.id, id));
}

// --- Tags ---

export async function listTags(db: Database): Promise<Tag[]> {
  return db.select().from(tags).orderBy(asc(tags.name), asc(tags.id));
}

export async function upsertTag(
  db: Database,
  input: TagUpsertInput,
): Promise<Tag> {
  const slug = await generateUniqueSlug(
    db,
    "tags",
    input.slug?.trim() || input.name,
    input.id,
  );

  if (input.id !== undefined) {
    const [updated] = await db
      .update(tags)
      .set({ name: input.name, slug })
      .where(eq(tags.id, input.id))
      .returning();
    if (!updated) {
      throw new Error(`Tag ${input.id} not found`);
    }
    return updated;
  }

  const [created] = await db
    .insert(tags)
    .values({ name: input.name, slug })
    .returning();

  return created;
}

export async function deleteTag(db: Database, id: number): Promise<void> {
  await db.delete(tags).where(eq(tags.id, id));
}

// --- Pages ---

export async function listPages(
  db: Database,
  status?: PageStatus,
): Promise<Page[]> {
  const query = db.select().from(pages);
  if (status) {
    return query
      .where(eq(pages.status, status))
      .orderBy(desc(pages.updatedAt), asc(pages.id));
  }
  return query.orderBy(desc(pages.updatedAt), asc(pages.id));
}

export async function getPageBySlug(
  db: Database,
  slug: string,
  includeDrafts = false,
): Promise<Page | null> {
  const condition = includeDrafts
    ? eq(pages.slug, slug)
    : and(eq(pages.slug, slug), eq(pages.status, "published"));

  const [row] = await db.select().from(pages).where(condition).limit(1);
  return row ?? null;
}

export async function upsertPage(
  db: Database,
  input: PageUpsertInput,
): Promise<Page> {
  const slug = await generateUniqueSlug(
    db,
    "pages",
    input.slug?.trim() || input.title,
    input.id,
  );
  const cleanHtml = sanitizeArticleHtml(input.contentHtml);

  if (input.id !== undefined) {
    const [updated] = await db
      .update(pages)
      .set({
        title: input.title,
        slug,
        template: input.template ?? "default",
        contentJson: input.contentJson,
        contentHtml: cleanHtml,
        status: input.status ?? "draft",
        seoTitle: input.seoTitle ?? null,
        seoDescription: input.seoDescription ?? null,
        externalId: input.externalId ?? null,
        updatedAt: new Date(),
      })
      .where(eq(pages.id, input.id))
      .returning();

    if (!updated) {
      throw new Error(`Page ${input.id} not found`);
    }
    return updated;
  }

  const [created] = await db
    .insert(pages)
    .values({
      title: input.title,
      slug,
      template: input.template ?? "default",
      contentJson: input.contentJson,
      contentHtml: cleanHtml,
      status: input.status ?? "draft",
      seoTitle: input.seoTitle ?? null,
      seoDescription: input.seoDescription ?? null,
      externalId: input.externalId ?? null,
    })
    .returning();

  return created;
}

export async function deletePage(db: Database, id: number): Promise<void> {
  await db.delete(pages).where(eq(pages.id, id));
}

// --- Menus ---

export async function getMenuByLocation(
  db: Database,
  location: MenuLocation,
): Promise<{ menu: Menu; items: MenuItem[] } | null> {
  const [menu] = await db
    .select()
    .from(menus)
    .where(eq(menus.location, location))
    .limit(1);

  if (!menu) return null;

  const items = await db
    .select()
    .from(menuItems)
    .where(eq(menuItems.menuId, menu.id))
    .orderBy(asc(menuItems.sortOrder), asc(menuItems.id));

  return { menu, items };
}

export async function saveMenu(
  db: Database,
  location: MenuLocation,
  items: MenuItemInput[],
  name?: string,
): Promise<{ menu: Menu; items: MenuItem[] }> {
  let [menu] = await db
    .select()
    .from(menus)
    .where(eq(menus.location, location))
    .limit(1);

  if (!menu) {
    const defaultName =
      name ?? `${location.charAt(0).toUpperCase()}${location.slice(1)} Menu`;
    [menu] = await db
      .insert(menus)
      .values({ location, name: defaultName })
      .returning();
  } else if (name && name !== menu.name) {
    [menu] = await db
      .update(menus)
      .set({ name })
      .where(eq(menus.id, menu.id))
      .returning();
  }

  await db.delete(menuItems).where(eq(menuItems.menuId, menu.id));

  let savedItems: MenuItem[] = [];
  if (items.length > 0) {
    savedItems = await db
      .insert(menuItems)
      .values(
        items.map((item, idx) => ({
          menuId: menu.id,
          label: item.label,
          urlOrRef: item.urlOrRef,
          target: item.target ?? "_self",
          parentId: item.parentId ?? null,
          sortOrder: item.sortOrder ?? idx,
        })),
      )
      .returning();
  }

  return { menu, items: savedItems };
}

// --- Homepage Blocks ---

export async function listHomepageBlocks(
  db: Database,
  onlyEnabled = false,
): Promise<HomepageBlock[]> {
  const query = db.select().from(homepageBlocks);
  if (onlyEnabled) {
    return query
      .where(eq(homepageBlocks.isEnabled, true))
      .orderBy(asc(homepageBlocks.sortOrder), asc(homepageBlocks.id));
  }
  return query.orderBy(asc(homepageBlocks.sortOrder), asc(homepageBlocks.id));
}

export async function saveHomepageBlocks(
  db: Database,
  blocks: HomepageBlockInput[],
): Promise<HomepageBlock[]> {
  await db.delete(homepageBlocks);

  if (blocks.length === 0) {
    return [];
  }

  return db
    .insert(homepageBlocks)
    .values(
      blocks.map((block, idx) => ({
        type: block.type,
        title: block.title ?? null,
        configJson: block.configJson ?? "{}",
        sortOrder: block.sortOrder ?? idx,
        isEnabled: block.isEnabled ?? true,
      })),
    )
    .returning();
}

// --- Site Settings ---

export async function getSiteSettings(db: Database): Promise<SiteSettingsMap> {
  const rows = await db.select().from(siteSettings);
  const result: SiteSettingsMap = {};

  for (const row of rows) {
    try {
      result[row.key] = JSON.parse(row.valueJson) as unknown;
    } catch {
      result[row.key] = row.valueJson;
    }
  }

  return result;
}

export async function updateSiteSettings(
  db: Database,
  key: string,
  value: unknown,
): Promise<void> {
  const valueJson = JSON.stringify(value);
  await db
    .insert(siteSettings)
    .values({
      key,
      valueJson,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: {
        valueJson,
        updatedAt: new Date(),
      },
    });
}
