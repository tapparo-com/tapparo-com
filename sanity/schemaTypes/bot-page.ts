import {
  defineArrayMember,
  defineField,
  defineType,
  type ValidationContext,
} from "sanity";
import { DocumentTextIcon } from "@sanity/icons";
import { publishedDocumentId, validateBotPageRoute } from "@/lib/urls";

export async function validateBotPageRoutes(
  value: unknown,
  context: ValidationContext,
): Promise<true | string> {
  const document = context.document;
  if (!document?._id) return true;
  const routes = [
    document.route,
    ...(Array.isArray(document.aliases) ? document.aliases : []),
  ];
  const paths = routes.filter(
    (route): route is string => typeof route === "string" && !!route,
  );
  if (paths.some((path) => validateBotPageRoute(path) !== true)) return true;
  if (new Set(paths).size !== paths.length)
    return "Each address must be different. Remove the repeated address.";
  const matches = await context
    .getClient({ apiVersion: "2025-03-01" })
    .fetch<{ _id: string }[]>(
      `*[_type == "settingsLlms" && (route in $routes || count(aliases[@ in $routes]) > 0)]{_id}`,
      { routes: paths },
      { perspective: "raw", useCdn: false },
    );
  return (
    matches.every(
      (match) =>
        publishedDocumentId(match._id) === publishedDocumentId(document._id),
    ) ||
    "Another Bot Page already uses this address, possibly in an unpublished draft. Choose a different address."
  );
}

export const botPage = defineType({
  // Retain the original type so the existing LLM document and its content stay intact.
  name: "settingsLlms",
  title: "Bot Page",
  type: "document",
  icon: DocumentTextIcon,
  groups: [
    { name: "content", title: "Content", default: true },
    { name: "discovery", title: "Search & discovery" },
  ],
  fields: [
    defineField({
      name: "title",
      title: "Name in Sanity",
      type: "string",
      group: "content",
      description:
        "A name to help you find this page in Sanity, such as 'AI information'. Add any heading you want visitors to see in the content below.",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "route",
      title: "Web address",
      type: "string",
      group: "content",
      description:
        "The part after tapparo.com, for example /llms.txt or /menu.md. Start with / and end with .txt or .md. If you change this later, add the old address below to keep existing links working.",
      validation: (rule) => [
        rule.required().custom(validateBotPageRoute),
        rule.custom(validateBotPageRoutes),
      ],
    }),
    defineField({
      name: "aliases",
      title: "Other addresses (optional)",
      type: "array",
      group: "content",
      description:
        "Extra addresses that open the same text, such as /llm.txt. You can also keep an old address here after changing the main one. Leave empty if you only need one address.",
      of: [
        defineArrayMember({
          type: "string",
          validation: (rule) => rule.custom(validateBotPageRoute),
        }),
      ],
      validation: (rule) => [rule.unique(), rule.custom(validateBotPageRoutes)],
    }),
    defineField({
      name: "content",
      title: "Content (text or Markdown)",
      type: "text",
      rows: 25,
      group: "content",
      description:
        "Paste the full text, including Markdown headings and links. Formatting and line breaks stay as entered. Update facts here too when they change elsewhere on the website. Publish when ready; changes may take about a minute to appear. To add a link at the bottom of the website, select this page under Navigation → Footer → Pages.",
    }),
    defineField({
      name: "noIndex",
      title: "Hide from search results",
      type: "boolean",
      group: "discovery",
      initialValue: false,
      description:
        "Ask search engines to leave this page out of their results. The page remains public and can still be read by people and AI tools.",
    }),
    defineField({
      name: "includeInSitemap",
      title: "Include in sitemap",
      type: "boolean",
      group: "discovery",
      initialValue: false,
      description:
        "Add this page to the list of pages shared with search engines. Usually leave this off for files such as llms.txt. Pages hidden from search results are left out.",
    }),
  ],
  preview: {
    select: { title: "title", subtitle: "route" },
    prepare({ title, subtitle }) {
      return {
        title: title || "Untitled Bot Page",
        subtitle: subtitle || "Add a web address before publishing",
      };
    },
  },
});
