import { infiniteQueryOptions } from "@tanstack/react-query";
import { getGalleryPageFn } from "@/lib/instagram.functions";
import { isStaticCursor, staticPage, type GalleryPage } from "@/lib/instagram";

export const galleryQueryOptions = infiniteQueryOptions({
  queryKey: ["gallery"],
  queryFn: async ({ pageParam }): Promise<GalleryPage> => {
    try {
      return await getGalleryPageFn({ data: { cursor: pageParam } });
    } catch (error) {
      console.error(error);
      return !pageParam || isStaticCursor(pageParam)
        ? staticPage(pageParam)
        : { posts: [], nextCursor: null, source: "instagram" };
    }
  },
  initialPageParam: null as string | null,
  getNextPageParam: (last) => last.nextCursor,
  staleTime: 5 * 60_000,
});
