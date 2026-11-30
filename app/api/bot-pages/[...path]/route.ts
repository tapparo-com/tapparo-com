import type { BotPage } from "@/lib/content";
import { botPageResponse, resolveBotPage } from "@/lib/bot-pages";
import { validateBotPageRoute } from "@/lib/urls";
import { sanityFetch } from "@/sanity/lib/fetch";
import { BOT_PAGE_QUERY } from "@/sanity/lib/queries";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const route = `/${(await params).path.join("/")}`;
  if (validateBotPageRoute(route) !== true) return botPageResponse(null);
  const pages = await sanityFetch<BotPage[]>({
    query: BOT_PAGE_QUERY,
    params: { route },
    tags: ["settingsLlms"],
  });
  return botPageResponse(resolveBotPage(pages, route));
}
