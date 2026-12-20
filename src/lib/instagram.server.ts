import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  PAGE_SIZE,
  isStaticCursor,
  mapMedia,
  needsRenewal,
  staticPage,
  type GalleryPage,
  type GalleryPost,
  type InstagramMedia,
} from "@/lib/instagram";
import { CONTACT } from "@/lib/site";

const GRAPH = "https://graph.facebook.com/v27.0";
const FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,like_count,comments_count";

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");

async function fingerprint(value: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function appSecretProof(token: string, appSecret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(token)));
}

async function graph<T>(
  path: string,
  params: Record<string, string>,
  init?: { method: "POST"; timeoutMs?: number },
): Promise<T> {
  const url = new URL(`${GRAPH}/${path}`);
  const search = new URLSearchParams(params);
  const signal = AbortSignal.timeout(init?.timeoutMs ?? 8000);
  if (!init) url.search = search.toString();
  const response = init
    ? await fetch(url, { method: "POST", body: search, signal })
    : await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(
      `Instagram request to ${path.replace(/\d{6,}/g, "<id>")} failed [${response.status}]: ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
}

async function findInstagramAccountId(token: string): Promise<string> {
  const body = await graph<{ data?: { id: string; username?: string }[] }>(
    "me/assigned_instagram_accounts",
    {
      fields: "id,username",
      access_token: token,
    },
  );
  const accounts = body.data ?? [];
  const wanted = CONTACT.instagramHandle.replace(/^@/, "").toLowerCase();
  const account = accounts.find((a) => a.username?.toLowerCase() === wanted) ?? accounts[0];
  if (!account) throw new Error("The Instagram access key has no Instagram account assigned to it");
  return account.id;
}

type Connection = { token: string; accountId: string; seedFingerprint: string };

async function getConnection(): Promise<Connection | null> {
  const seed = process.env["INSTAGRAM_ACCESS_TOKEN"]?.trim();
  if (!seed) return null;
  const seedFingerprint = await fingerprint(seed);

  let stored: {
    access_token: string;
    seed_fingerprint: string;
    instagram_account_id: string | null;
  } | null = null;
  let storeAvailable = true;
  try {
    const { data, error } = await supabaseAdmin
      .from("instagram_token")
      .select("access_token, seed_fingerprint, instagram_account_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data && data.seed_fingerprint === seedFingerprint) stored = data;
  } catch (error) {
    storeAvailable = false;
    console.error("[instagram] token store unavailable, using the secret as entered:", error);
  }

  const token = stored?.access_token ?? seed;
  if (stored?.instagram_account_id)
    return { token, accountId: stored.instagram_account_id, seedFingerprint };

  const accountId = await findInstagramAccountId(token);
  if (storeAvailable) {
    const now = new Date().toISOString();
    const { error } = stored
      ? await supabaseAdmin
          .from("instagram_token")
          .update({ instagram_account_id: accountId, updated_at: now })
          .eq("id", true)
      : await supabaseAdmin.from("instagram_token").upsert({
          id: true,
          access_token: seed,
          seed_fingerprint: seedFingerprint,
          instagram_account_id: accountId,
          client_business_id: null,
          expires_at: null,
          expiry_checked_at: null,
          refreshed_at: null,
          updated_at: now,
        });
    if (error)
      console.error("[instagram] could not remember the Instagram account:", error.message);
  }
  return { token, accountId, seedFingerprint };
}

async function fetchInstagramPage(
  { token, accountId }: Connection,
  cursor: string | null,
): Promise<GalleryPage> {
  const params: Record<string, string> = {
    fields: FIELDS,
    limit: String(PAGE_SIZE),
    access_token: token,
  };
  if (cursor) params["after"] = cursor;
  const body = await graph<{
    data?: InstagramMedia[];
    paging?: { cursors?: { after?: string }; next?: string };
  }>(`${accountId}/media`, params);
  const posts = (body.data ?? []).map(mapMedia).filter((p): p is GalleryPost => p !== null);
  const after = body.paging?.next ? body.paging.cursors?.after : undefined;
  return { posts, nextCursor: after ?? null, source: "instagram" };
}

export async function getGalleryPage(cursor: string | null): Promise<GalleryPage> {
  if (isStaticCursor(cursor)) return staticPage(cursor);
  try {
    const connection = await getConnection();
    if (!connection)
      return cursor ? { posts: [], nextCursor: null, source: "instagram" } : staticPage(null);
    const page = await fetchInstagramPage(connection, cursor);
    if (!cursor && page.posts.length === 0) return staticPage(null);
    return page;
  } catch (error) {
    console.error("[instagram] could not load posts:", error);
    return cursor ? { posts: [], nextCursor: null, source: "instagram" } : staticPage(null);
  }
}

async function inspectToken(
  token: string,
  appSecret: string,
): Promise<{ valid: boolean; expiresAt: string | null }> {
  const app = await graph<{ id?: string }>("app", { fields: "id", access_token: token });
  if (!app.id) throw new Error("Could not find the Meta app the Instagram access key belongs to");
  const body = await graph<{ data?: { is_valid?: boolean; expires_at?: number } }>("debug_token", {
    input_token: token,
    access_token: `${app.id}|${appSecret}`,
  });
  const expires = body.data?.expires_at ?? 0;
  return {
    valid: body.data?.is_valid === true,
    expiresAt: expires > 0 ? new Date(expires * 1000).toISOString() : null,
  };
}

export type RefreshResult =
  | { status: "not-connected" }
  | { status: "expiry-unknown" }
  | { status: "never-expires" }
  | { status: "valid"; expiresAt: string }
  | { status: "renewed"; expiresAt: string | null };

export async function refreshInstagramToken(): Promise<RefreshResult> {
  const connection = await getConnection();
  if (!connection) return { status: "not-connected" };
  const appSecret = process.env["META_APP_SECRET"]?.trim();
  if (!appSecret) return { status: "expiry-unknown" };
  const { token, seedFingerprint } = connection;

  const inspected = await inspectToken(token, appSecret);
  if (!inspected.valid)
    throw new Error(
      "Meta reports the Instagram access key is no longer valid: a new key must be saved",
    );
  const accountId = await findInstagramAccountId(token);
  const me = await graph<{ client_business_id?: string }>("me", {
    fields: "client_business_id",
    access_token: token,
  });
  const businessId = me.client_business_id ?? null;
  const now = new Date();

  const row = {
    id: true,
    seed_fingerprint: seedFingerprint,
    instagram_account_id: accountId,
    client_business_id: businessId,
    expiry_checked_at: now.toISOString(),
    updated_at: now.toISOString(),
  };

  if (!needsRenewal(inspected.expiresAt, now.getTime())) {
    const { error } = await supabaseAdmin
      .from("instagram_token")
      .upsert({ ...row, access_token: token, expires_at: inspected.expiresAt });
    if (error) throw new Error(`Could not store the Instagram key's expiry: ${error.message}`);
    return inspected.expiresAt
      ? { status: "valid", expiresAt: inspected.expiresAt }
      : { status: "never-expires" };
  }

  if (!businessId)
    throw new Error("Cannot renew the Instagram access key: Meta returned no business for it");
  const renewed = await graph<{ access_token?: string }>(
    `${businessId}/system_user_access_tokens`,
    {
      appsecret_proof: await appSecretProof(token, appSecret),
      access_token: token,
      set_token_expires_in_60_days: "true",
    },
    { method: "POST", timeoutMs: 15000 },
  );
  if (!renewed.access_token) throw new Error("Instagram key renewal returned no key");
  const fresh = await inspectToken(renewed.access_token, appSecret);
  if (!fresh.valid) throw new Error("Meta returned a renewed Instagram key that is not valid");

  const { error } = await supabaseAdmin.from("instagram_token").upsert({
    ...row,
    access_token: renewed.access_token,
    expires_at: fresh.expiresAt,
    refreshed_at: now.toISOString(),
  });
  if (error) throw new Error(`Could not store the renewed Instagram key: ${error.message}`);
  return { status: "renewed", expiresAt: fresh.expiresAt };
}
