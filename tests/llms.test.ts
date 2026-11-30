import assert from "node:assert/strict";
import { before, test } from "node:test";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import type { ValidationContext } from "sanity";
import {
  botPageResponse,
  botPageSitemapEntries,
  resolveBotPage,
} from "@/lib/bot-pages";
import type { BotPage } from "@/lib/content";
import { validateBotPageRoute } from "@/lib/urls";
import { config, middleware } from "@/middleware";
import { validateBotPageRoutes } from "@/sanity/schemaTypes/bot-page";

const page: BotPage = {
  _id: "llm-overview",
  _updatedAt: "2026-11-30T10:00:00Z",
  route: "/llms.txt",
  aliases: ["/llm.txt"],
  content:
    "\n# Tapparo – München\r\n\r\n> Caffè & focaccia  \r\n\r\n## Menu\n- [Menu](https://tapparo.com/menu)\n\n    indented text\n<script>literal text</script>\n",
};
let client: typeof import("@/sanity/lib/client").client;
let get: typeof import("@/app/api/bot-pages/[...path]/route").GET;

before(async () => {
  process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ||= "test-project";
  process.env.NEXT_PUBLIC_SANITY_DATASET ||= "development";
  ({ client } = await import("@/sanity/lib/client"));
  ({ GET: get } = await import("@/app/api/bot-pages/[...path]/route"));
});

function request(path: string) {
  return get(new Request(`https://tapparo.com${path}`), {
    params: Promise.resolve({ path: path.slice(1).split("/") }),
  });
}

test("Bot Pages: custom routes and aliases preserve exact Markdown and UTF-8 bytes", async (t) => {
  const fetch = t.mock.method(client, "fetch", async () => [page]);
  for (const path of ["/llms.txt", "/llm.txt"]) {
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("content-type"),
      "text/plain; charset=utf-8",
    );
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("cache-control"), "no-cache");
    assert.equal(
      response.headers.get("link"),
      '<https://tapparo.com/llms.txt>; rel="canonical"',
    );
    assert.equal(
      response.headers.get("last-modified"),
      "Mon, 30 Nov 2026 10:00:00 GMT",
    );
    assert.equal(await response.text(), page.content);
  }
  assert.equal(client.config().perspective, "published");
  assert.deepEqual(
    fetch.mock.calls.map((call) => call.arguments[1]),
    [{ route: "/llms.txt" }, { route: "/llm.txt" }],
  );
});

test("Bot Pages: missing, empty, invalid and ambiguous files return plain-text 404", async (t) => {
  for (const pages of [
    [],
    [{ ...page, content: null }],
    [{ ...page, content: "" }],
    [{ ...page, content: " \n\t" }],
    [{ ...page, route: "/api/secret.txt" }],
    [page, { ...page, _id: "duplicate" }],
  ]) {
    const fetch = t.mock.method(client, "fetch", async () => pages);
    const response = await request("/llms.txt");
    assert.equal(response.status, 404);
    assert.equal(
      response.headers.get("content-type"),
      "text/plain; charset=utf-8",
    );
    assert.equal(await response.text(), "Not found\n");
    fetch.mock.restore();
  }
  t.mock.method(client, "fetch", async () => {
    throw new Error("must not query invalid paths");
  });
  assert.equal((await request("/robots.txt")).status, 404);
});

test("Bot Pages: CMS outages propagate instead of becoming false 404s", async (t) => {
  t.mock.method(client, "fetch", async () => {
    throw new Error("CMS unavailable");
  });
  await assert.rejects(() => request("/llms.txt"), /CMS unavailable/);
});

test("Bot Pages: rewrites cover nested text/Markdown paths without intercepting system routes", () => {
  for (const path of [
    "/llms.txt",
    "/llm.txt",
    "/llms-full.txt",
    "/menu.md",
    "/guides/catering.md",
    "/.well-known/security.txt",
  ]) {
    assert.equal(validateBotPageRoute(path), true, path);
    assert.equal(
      unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: path }),
      true,
      path,
    );
    const response = middleware(
      new NextRequest(`https://tapparo.com${path}?x=AbC`),
    );
    assert.equal(
      response.headers.get("x-middleware-rewrite"),
      `https://tapparo.com/api/bot-pages${path}?x=AbC`,
    );
  }
  for (const path of [
    "/menu",
    "/robots.txt",
    "/sitemap.xml",
    "/studio/export.txt",
    "/api/data.md",
    "/order.txt",
    "/order/file.txt",
    "/_next/file.txt",
    "/_vercel/file.md",
    "/LLMS.txt",
    "/llms.txt/",
    "/foo//bar.txt",
    "/../secret.txt",
    "/.well-known/../secret.txt",
    "/file.html",
    "/foo%2fbar.txt",
    "/file.txt?x=1",
    "/file.txt#part",
    "//evil.test/file.txt",
  ]) {
    assert.notEqual(validateBotPageRoute(path), true, path);
    if (new URL(`https://tapparo.com${path}`).pathname !== path) continue;
    assert.equal(
      middleware(new NextRequest(`https://tapparo.com${path}`)).headers.get(
        "x-middleware-rewrite",
      ),
      null,
      path,
    );
  }
});

test("Bot Pages: Markdown MIME type and indexing policy use HTTP headers", () => {
  const previousDataset = process.env.NEXT_PUBLIC_SANITY_DATASET;
  const previousVercel = process.env.VERCEL_ENV;
  try {
    process.env.NEXT_PUBLIC_SANITY_DATASET = "production";
    process.env.VERCEL_ENV = "production";
    const markdown = resolveBotPage(
      [{ ...page, route: "/menu.md" }],
      "/menu.md",
    );
    const response = botPageResponse(markdown);
    assert.equal(
      response.headers.get("content-type"),
      "text/markdown; charset=utf-8",
    );
    assert.equal(response.headers.get("x-robots-tag"), null);
    assert.equal(
      botPageResponse(
        resolveBotPage([{ ...page, noIndex: true }], "/llms.txt"),
      ).headers.get("x-robots-tag"),
      "noindex",
    );
    process.env.VERCEL_ENV = "preview";
    assert.equal(
      botPageResponse(markdown).headers.get("x-robots-tag"),
      "noindex",
    );
    process.env.VERCEL_ENV = "production";
    process.env.NEXT_PUBLIC_SANITY_DATASET = "development";
    assert.equal(
      botPageResponse(markdown).headers.get("x-robots-tag"),
      "noindex",
    );
  } finally {
    if (previousDataset === undefined)
      delete process.env.NEXT_PUBLIC_SANITY_DATASET;
    else process.env.NEXT_PUBLIC_SANITY_DATASET = previousDataset;
    if (previousVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousVercel;
  }
});

test("Bot Pages: sitemap opt-in includes only available, indexable canonical routes", () => {
  const optedIn = { ...page, includeInSitemap: true };
  assert.deepEqual(botPageSitemapEntries([page]), []);
  assert.deepEqual(botPageSitemapEntries([optedIn]), [
    { url: "https://tapparo.com/llms.txt", lastModified: page._updatedAt },
  ]);
  for (const override of [
    { noIndex: true },
    { content: " " },
    { route: "/robots.txt" },
  ]) {
    assert.deepEqual(botPageSitemapEntries([{ ...optedIn, ...override }]), []);
  }
  assert.deepEqual(
    botPageSitemapEntries([
      optedIn,
      { ...page, _id: "conflict", route: "/other.txt", aliases: ["/llms.txt"] },
    ]),
    [],
  );
});

test("Bot Pages: uniqueness checks drafts and aliases while permitting own published/release versions", async () => {
  let matches = [
    { _id: "one" },
    { _id: "drafts.one" },
    { _id: "versions.release.one" },
  ];
  const document = {
    _id: "drafts.one",
    _type: "settingsLlms",
    route: "/llms.txt",
    aliases: ["/llm.txt"],
  };
  const context = {
    document,
    getClient: () => ({
      fetch: async (_query: string, params: unknown, options: unknown) => {
        assert.deepEqual(params, { routes: ["/llms.txt", "/llm.txt"] });
        assert.deepEqual(options, { perspective: "raw", useCdn: false });
        return matches;
      },
    }),
  } as unknown as ValidationContext;
  assert.equal(await validateBotPageRoutes(document.route, context), true);
  matches = [...matches, { _id: "drafts.another" }];
  assert.notEqual(await validateBotPageRoutes(document.route, context), true);
  document.aliases = ["/llms.txt"];
  assert.match(
    String(await validateBotPageRoutes(document.route, context)),
    /different/,
  );
});
