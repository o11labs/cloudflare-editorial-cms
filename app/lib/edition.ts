export type CmsEdition = "core" | "pro";

export const CMS_PRODUCT = {
  name: "EdgePress",
  version: "1.0.0",
  edition: "core" as CmsEdition,
  license: "MIT",
} as const;

export const PRO_MODULE_KEYS = [
  "memberships_stripe",
  "newsletter_campaigns",
  "custom_post_types",
  "sponsor_ad_manager",
  "editorial_workflows_pro",
  "ai_automation_pro",
] as const;

export type ProModuleKey = (typeof PRO_MODULE_KEYS)[number];

export interface ProModuleDescriptor {
  key: ProModuleKey;
  name: string;
  description: string;
}

export const PRO_MODULES: readonly ProModuleDescriptor[] = [
  {
    key: "memberships_stripe",
    name: "Paid Memberships & Stripe Paywalls",
    description:
      "Tiered reader subscriptions, metered free-article limits, member-only stories, and Stripe Customer Portal.",
  },
  {
    key: "newsletter_campaigns",
    name: "Newsletter Broadcasts & Digests",
    description:
      "Compose and send full HTML issue campaigns and automated weekly digests via Resend or Postmark with open/click analytics.",
  },
  {
    key: "custom_post_types",
    name: "Custom Post Types & Fields",
    description:
      "Create structured Directories, Events, Jobs, and Product Listings with custom field schemas and templates.",
  },
  {
    key: "sponsor_ad_manager",
    name: "Direct Sponsor & Ad Manager",
    description:
      "Sell direct sponsorships with scheduled flight dates, impression/click tracking, and native sponsor cards.",
  },
  {
    key: "editorial_workflows_pro",
    name: "Editorial Approvals & Contributor Payouts",
    description:
      "Multi-step editorial sign-off, internal draft review notes, and per-article/view writer payout tracking.",
  },
  {
    key: "ai_automation_pro",
    name: "Bulk AI Translation & SEO Suite",
    description:
      "One-click full-article English ↔ Arabic translation, automated internal link suggestions, and bulk SEO optimization.",
  },
];

export function isProModuleEnabled(
  _key: ProModuleKey,
  env?: { EDGEPRESS_LICENSE_KEY?: string },
): boolean {
  return Boolean(
    env?.EDGEPRESS_LICENSE_KEY &&
      env.EDGEPRESS_LICENSE_KEY.trim().length > 0 &&
      CMS_PRODUCT.edition !== "core",
  );
}
