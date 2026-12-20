import { POSTS, type Post } from "@/lib/site";

export const PAGE_SIZE = 6;

export type GalleryPost = Post & { likes?: number; comments?: number };

export type GalleryPage = {
  posts: GalleryPost[];
  nextCursor: string | null;
  source: "instagram" | "fallback";
};

/** Shape of one item from Instagram's /me/media endpoint (only the fields we request). */
export type InstagramMedia = {
  id: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  like_count?: number;
  comments_count?: number;
};

const FALLBACK_TITLE = "Creación Yas&Rose";
const STATIC_PREFIX = "static:";

/** Instagram posts have no title: use the first line of the caption, without hashtags. */
export function titleFromCaption(caption: string | undefined): string {
  const firstLine = (caption ?? "")
    .split("\n")
    .map((line) =>
      line
        .replace(/[#@][\p{L}\p{N}_.]+/gu, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .find((line) => line.length > 0);
  if (!firstLine) return FALLBACK_TITLE;
  const sentence = firstLine.split(/(?<=[.!?…])\s/)[0] ?? firstLine;
  return sentence.length > 60 ? `${sentence.slice(0, 57).trimEnd()}…` : sentence;
}

export function mapMedia(item: InstagramMedia): GalleryPost | null {
  const image =
    item.media_type === "VIDEO" ? item.thumbnail_url : (item.media_url ?? item.thumbnail_url);
  if (!image || !item.permalink) return null;
  const post: GalleryPost = {
    id: item.id,
    image,
    title: titleFromCaption(item.caption),
    caption: item.caption?.trim() ?? "",
    permalink: item.permalink,
  };
  if (typeof item.like_count === "number") post.likes = item.like_count;
  if (typeof item.comments_count === "number") post.comments = item.comments_count;
  return post;
}

export const isStaticCursor = (cursor: string | null) => cursor?.startsWith(STATIC_PREFIX) ?? false;

export function staticPage(cursor: string | null): GalleryPage {
  const parsed = cursor && isStaticCursor(cursor) ? Number(cursor.slice(STATIC_PREFIX.length)) : 0;
  const offset = Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
  const end = offset + PAGE_SIZE;
  return {
    posts: POSTS.slice(offset, end),
    nextCursor: end < POSTS.length ? `${STATIC_PREFIX}${end}` : null,
    source: "fallback",
  };
}

export const pagesToLoad = (page: number) => Math.max(1, page) + 1;

export const RENEW_WITHIN_DAYS = 14;

export function needsRenewal(expiresAt: string | null, now: number): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() - now <= RENEW_WITHIN_DAYS * 24 * 3600 * 1000;
}
