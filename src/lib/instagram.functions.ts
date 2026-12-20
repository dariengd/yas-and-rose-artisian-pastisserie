import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { getGalleryPage } from "./instagram.server";

export const getGalleryPageFn = createServerFn({ method: "GET" })
  .validator((d) => z.object({ cursor: z.string().max(1000).nullable() }).parse(d))
  .handler(async ({ data }) => {
    const page = await getGalleryPage(data.cursor);
    if (page.source === "instagram") setResponseHeader("Cache-Control", "public, max-age=300");
    return page;
  });
