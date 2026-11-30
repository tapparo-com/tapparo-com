import type { MetadataRoute } from "next";
import { absoluteSiteUrl, pathForSlug, validateSlug } from "@/lib/urls";
import { sanityFetch } from "@/sanity/lib/fetch";
import type { BotPage } from "@/lib/content";
import { botPageSitemapEntries } from "@/lib/bot-pages";
import {
  BLOG_LIST_QUERY,
  PAGES_SLUGS_QUERY,
  LEGAL_SLUGS_QUERY,
  BOT_PAGES_QUERY,
} from "@/sanity/lib/queries";

type Entry = { slug: string; _updatedAt?: string };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [pages, posts, legalPages, botPages] = await Promise.all([
    sanityFetch<Entry[]>({
      query: PAGES_SLUGS_QUERY,
      tags: ["page"],
    }),
    sanityFetch<Entry[]>({
      query: BLOG_LIST_QUERY,
      tags: ["post"],
    }),
    sanityFetch<Entry[]>({
      query: LEGAL_SLUGS_QUERY,
      tags: ["legalPage"],
    }),
    sanityFetch<BotPage[]>({
      query: BOT_PAGES_QUERY,
      tags: ["settingsLlms"],
    }),
  ]);

  const entries: MetadataRoute.Sitemap = ["/", "/menu", "/stories"].map(
    (path) => ({
      url: absoluteSiteUrl(path),
    }),
  );
  for (const entry of [
    ...(pages ?? []),
    ...(posts ?? []),
    ...(legalPages ?? []),
  ]) {
    if (validateSlug(entry.slug, "post") !== true) continue;
    entries.push({
      url: absoluteSiteUrl(pathForSlug(entry.slug)),
      ...(entry._updatedAt ? { lastModified: entry._updatedAt } : {}),
    });
  }
  entries.push(...botPageSitemapEntries(botPages ?? []));
  return [...new Map(entries.map((entry) => [entry.url, entry])).values()];
}
