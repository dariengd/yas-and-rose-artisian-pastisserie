import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ upserts: [] as Record<string, unknown>[] }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
      upsert: async (row: Record<string, unknown>) => {
        store.upserts.push(row);
        return { error: null };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

import { getGalleryPage, refreshInstagramToken } from "@/lib/instagram.server";

const ACCOUNT = "17840000000000001";
const BUSINESS = "550000000000001";

const media = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: String(i),
    media_type: "IMAGE",
    media_url: `https://cdn/${i}.jpg`,
    permalink: `https://www.instagram.com/p/${i}/`,
    caption: `Dulce ${i}`,
  }));

type Handler = (url: URL, init?: RequestInit) => Response;

function stubGraph(routes: Record<string, Handler>) {
  const calls: { path: string; url: URL; init: RequestInit | undefined }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace("/v27.0/", "");
    calls.push({ path, url, init });
    if (url.origin !== "https://graph.facebook.com")
      return new Response("wrong host", { status: 500 });
    if (path === "me/assigned_instagram_accounts") {
      return Response.json({
        data: [
          { id: "1", username: "someone_else" },
          { id: ACCOUNT, username: "yas_and_rose_" },
        ],
      });
    }
    const handler = routes[path];
    return handler ? handler(url, init) : new Response("not found", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

beforeEach(() => {
  process.env["INSTAGRAM_ACCESS_TOKEN"] = "test-token";
  store.upserts.length = 0;
});
afterEach(() => {
  delete process.env["INSTAGRAM_ACCESS_TOKEN"];
  delete process.env["META_APP_SECRET"];
  vi.unstubAllGlobals();
});

describe("getGalleryPage", () => {
  it("looks up the Instagram account, then asks it for 6 posts and follows cursor paging", async () => {
    const calls = stubGraph({
      [`${ACCOUNT}/media`]: () =>
        Response.json({
          data: media(6),
          paging: { cursors: { after: "CUR2" }, next: "https://next" },
        }),
    });

    const page = await getGalleryPage("CUR1");

    expect(calls.map((c) => c.path)).toEqual([
      "me/assigned_instagram_accounts",
      `${ACCOUNT}/media`,
    ]);
    expect(calls[1]!.url.searchParams.get("limit")).toBe("6");
    expect(calls[1]!.url.searchParams.get("after")).toBe("CUR1");
    expect(page.posts).toHaveLength(6);
    expect(page.nextCursor).toBe("CUR2");
    expect(page.source).toBe("instagram");
  });

  it("ends paging when Instagram reports no next page", async () => {
    stubGraph({
      [`${ACCOUNT}/media`]: () =>
        Response.json({ data: media(2), paging: { cursors: { after: "X" } } }),
    });
    expect((await getGalleryPage(null)).nextCursor).toBeNull();
  });

  it("shows the built-in posts when Instagram can't be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 500 })),
    );
    const page = await getGalleryPage(null);
    expect(page.source).toBe("fallback");
    expect(page.posts).toHaveLength(6);
  });

  it("shows the built-in posts when no access key is set", async () => {
    delete process.env["INSTAGRAM_ACCESS_TOKEN"];
    const page = await getGalleryPage(null);
    expect(page.source).toBe("fallback");
    expect(page.posts.length).toBeGreaterThan(0);
  });
});

describe("refreshInstagramToken", () => {
  const inDays = (days: number) => Math.floor(Date.now() / 1000) + days * 24 * 3600;
  const routes = (expiresAt: number, renewedExpiresAt = 0): Record<string, Handler> => ({
    app: () => Response.json({ id: "999" }),
    me: () => Response.json({ client_business_id: BUSINESS }),
    debug_token: (url) =>
      Response.json({
        data: {
          is_valid: true,
          expires_at:
            url.searchParams.get("input_token") === "new-token" ? renewedExpiresAt : expiresAt,
        },
      }),
    [`${BUSINESS}/system_user_access_tokens`]: () => Response.json({ access_token: "new-token" }),
  });

  it("cannot tell the expiry without the Meta app secret, and renews nothing", async () => {
    const calls = stubGraph(routes(0));
    expect(await refreshInstagramToken()).toEqual({ status: "expiry-unknown" });
    expect(calls.some((c) => c.path.endsWith("system_user_access_tokens"))).toBe(false);
  });

  it("leaves a key that never expires alone", async () => {
    process.env["META_APP_SECRET"] = "app-secret";
    const calls = stubGraph(routes(0));
    expect(await refreshInstagramToken()).toEqual({ status: "never-expires" });
    expect(calls.find((c) => c.path === "debug_token")?.url.searchParams.get("access_token")).toBe(
      "999|app-secret",
    );
    expect(calls.some((c) => c.path.endsWith("system_user_access_tokens"))).toBe(false);
    expect(store.upserts.at(-1)).toMatchObject({
      access_token: "test-token",
      expires_at: null,
      instagram_account_id: ACCOUNT,
    });
  });

  it("does not renew while the real expiry is far away", async () => {
    process.env["META_APP_SECRET"] = "app-secret";
    const expires = inDays(40);
    const calls = stubGraph(routes(expires));
    expect(await refreshInstagramToken()).toEqual({
      status: "valid",
      expiresAt: new Date(expires * 1000).toISOString(),
    });
    expect(calls.some((c) => c.path.endsWith("system_user_access_tokens"))).toBe(false);
  });

  it("renews a key close to its real expiry and stores the new one with its expiry", async () => {
    process.env["META_APP_SECRET"] = "app-secret";
    const renewedExpiry = inDays(60);
    const calls = stubGraph(routes(inDays(5), renewedExpiry));
    const result = await refreshInstagramToken();
    const expiresAt = new Date(renewedExpiry * 1000).toISOString();
    expect(result).toEqual({ status: "renewed", expiresAt });
    const renewal = calls.find((c) => c.path.endsWith("system_user_access_tokens"));
    expect(renewal?.init?.method).toBe("POST");
    expect(String(renewal?.init?.body)).toMatch(/appsecret_proof=[0-9a-f]{64}/);
    expect(store.upserts.at(-1)).toMatchObject({
      access_token: "new-token",
      expires_at: expiresAt,
      client_business_id: BUSINESS,
    });
  });

  it("fails when Meta says the key is no longer valid", async () => {
    process.env["META_APP_SECRET"] = "app-secret";
    stubGraph({ ...routes(0), debug_token: () => Response.json({ data: { is_valid: false } }) });
    await expect(refreshInstagramToken()).rejects.toThrow(/no longer valid/);
  });
});
