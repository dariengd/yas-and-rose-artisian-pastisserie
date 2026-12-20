import { describe, expect, it } from "vitest";
import {
  PAGE_SIZE,
  mapMedia,
  needsRenewal,
  pagesToLoad,
  staticPage,
  titleFromCaption,
} from "@/lib/instagram";
import { POSTS } from "@/lib/site";

describe("gallery paging", () => {
  it("shows 6 posts per page", () => {
    expect(PAGE_SIZE).toBe(6);
  });

  it("loads two pages on landing and one page ahead while paginating", () => {
    expect(pagesToLoad(1)).toBe(2);
    expect(pagesToLoad(2)).toBe(3);
    expect(pagesToLoad(5)).toBe(6);
  });

  it("falls back to the built-in posts in pages of 6", () => {
    const first = staticPage(null);
    expect(first.posts).toHaveLength(6);
    expect(first.source).toBe("fallback");
    const second = staticPage(first.nextCursor);
    expect(second.posts).toHaveLength(POSTS.length - 6);
    expect(second.nextCursor).toBeNull();
  });
});

describe("Instagram post mapping", () => {
  it("uses the cover image for videos and the first caption line as title", () => {
    const post = mapMedia({
      id: "1",
      media_type: "VIDEO",
      media_url: "https://cdn/video.mp4",
      thumbnail_url: "https://cdn/cover.jpg",
      permalink: "https://www.instagram.com/reel/abc/",
      caption: "Croissant bicolor recién horneado. Ven a probarlo\n#benidorm #croissant",
      like_count: 42,
      comments_count: 3,
    });
    expect(post).toMatchObject({
      image: "https://cdn/cover.jpg",
      title: "Croissant bicolor recién horneado.",
      likes: 42,
      comments: 3,
    });
  });

  it("skips items without a picture and titles caption-less posts", () => {
    expect(mapMedia({ id: "2", permalink: "https://www.instagram.com/p/x/" })).toBeNull();
    expect(titleFromCaption("#solo #hashtags")).toBe("Creación Yas&Rose");
  });
});

describe("access key renewal rule", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  const inDays = (days: number) => new Date(now + days * 24 * 3600 * 1000).toISOString();

  it("never renews a key that does not expire", () => {
    expect(needsRenewal(null, now)).toBe(false);
  });

  it("leaves a key alone while its real expiry is far away", () => {
    expect(needsRenewal(inDays(45), now)).toBe(false);
  });

  it("renews a key in its last 14 days", () => {
    expect(needsRenewal(inDays(14), now)).toBe(true);
    expect(needsRenewal(inDays(-1), now)).toBe(true);
  });
});
