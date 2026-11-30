import type { BotPage } from "@/lib/content";
import { absoluteSiteUrl, validateBotPageRoute } from "@/lib/urls";
import { canIndexSite } from "@/lib/seo";

type PublishedBotPage = BotPage & { route: string; content: string };

export function resolveBotPage(
  pages: BotPage[],
  route: string,
): PublishedBotPage | null {
  if (validateBotPageRoute(route) !== true) return null;
  const matches = pages.filter(
    (page) => page.route === route || page.aliases?.includes(route),
  );
  if (matches.length !== 1) return null;
  const page = matches[0];
  return typeof page.route === "string" &&
    validateBotPageRoute(page.route) === true &&
    typeof page.content === "string" &&
    page.content.trim()
    ? { ...page, route: page.route, content: page.content }
    : null;
}

export function botPageResponse(page: PublishedBotPage | null): Response {
  const headers = new Headers({
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache",
  });
  if (!page) return new Response("Not found\n", { status: 404, headers });
  headers.set(
    "Content-Type",
    page.route.endsWith(".md")
      ? "text/markdown; charset=utf-8"
      : "text/plain; charset=utf-8",
  );
  headers.set("Link", `<${absoluteSiteUrl(page.route)}>; rel="canonical"`);
  if (page.noIndex || !canIndexSite()) headers.set("X-Robots-Tag", "noindex");
  if (page._updatedAt && Number.isFinite(Date.parse(page._updatedAt))) {
    headers.set("Last-Modified", new Date(page._updatedAt).toUTCString());
  }
  return new Response(page.content, { headers });
}

export function botPageSitemapEntries(pages: BotPage[]) {
  return pages.flatMap((page) => {
    if (
      !page.route ||
      !page.includeInSitemap ||
      page.noIndex ||
      !resolveBotPage(pages, page.route)
    )
      return [];
    return [
      {
        url: absoluteSiteUrl(page.route),
        ...(page._updatedAt && Number.isFinite(Date.parse(page._updatedAt))
          ? { lastModified: page._updatedAt }
          : {}),
      },
    ];
  });
}
