import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Links inside portal pages. They do not prefetch: with Next 15.5 in production, a page that prefetched
 * links to dynamic pages (e.g. /app/contacts/[id]) could stall every later refresh of that page — after a
 * form was saved the button stayed on "Saving…" and the page never updated. The sidebar (Nav) still
 * prefetches, and the portal's loading screen keeps navigation feeling instant.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
