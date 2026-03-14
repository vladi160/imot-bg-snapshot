/**
 * imot-bg-snapshot
 * Fetch a full snapshot of your imot.bg adverts via their Import API.
 *
 * @see https://api.imot.bg/import_api
 */

import * as https from "node:https";
import * as http from "node:http";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ImotBgConfig {
  /** imot.bg import API username */
  username: string;
  /** imot.bg import API password */
  password: string;
  /**
   * Optional HTTP/HTTPS proxy URL.
   * Example: "http://proxy-host:8000" or "http://user:pass@proxy-host:8000"
   * Needed if your server cannot reach api.imot.bg directly.
   */
  proxyUrl?: string;
  /**
   * Maximum number of adverts to fetch.
   * Useful for testing. Set to 0 (default) to fetch everything.
   */
  limit?: number;
  /**
   * Milliseconds to wait between API requests (default: 250).
   * Keeps you well within imot.bg rate limits.
   */
  delay?: number;
  /**
   * Category numbers to fetch (imot.bg `pn` / `rub` values):
   *   1 = Продажба (Sale)
   *   2 = Наем (Rent)
   *   3 = Купува (Buy)
   *   4 = Търси да наеме (Looking to rent)
   *   5 = Заменя (Exchange)
   *   6 = Съквартиранти (Roommates)
   * Default: [1, 2, 3, 4, 5, 6] — all categories
   */
  categories?: number[];
}

/** A single advert picture returned by the load API. */
export interface ImotBgPicture {
  /** Bare filename as stored on imot.bg, e.g. "1a173628449296465_ow.jpg" */
  file: string;
}

/** Full advert detail as returned by POST /adverts/load */
export interface ImotBgAdvert {
  /** imot.bg advert ID (17 chars) */
  ida: string;
  /** imot.bg short code (e.g. "RQAYL9a1") */
  code?: string;
  /** Unix timestamp of last edit — needed to send updates */
  pubtime?: string;
  /** 1 = Sale, 2 = Rent */
  rub?: string;
  /** Property type ID (from catfields dictionary) */
  type_home?: string;
  /** Price as string (e.g. "83573") */
  price?: string;
  /** imot.bg town ID */
  town?: string;
  /** imot.bg district (craion) ID */
  craion?: string;
  /** Sub-district free-text */
  praion?: string;
  /** Area in sqm */
  area?: string;
  /** Yard area in sqm */
  areah?: string;
  /** Floor number */
  er?: string;
  /** Building total floors */
  etmax?: string;
  /** Construction type */
  type_build?: string;
  /** Build year */
  year_build?: string;
  /** Heating/central heating flag */
  tv?: string;
  /** Gas/electricity flag */
  tt?: string;
  /** Description text */
  extinfo?: string;
  /** Feature IDs, e.g. ["53", "80"] */
  extri?: string[];
  /** Phone number */
  phone?: string;
  /** Email */
  email?: string;
  /** Currency (1 = EUR) */
  currency?: string;
  /** Price type (0 = total, 1 = per sqm) */
  price_type?: string;
  /** VAT flag */
  price_dds?: string;
  /** Map coords "lat,lng,1" */
  mraion?: string;
  /** nwclg — works with agents */
  nwclg?: string;
  /** Active status */
  active?: string;
  /** Validity term in days */
  term?: string;
  /** Listing images — normalised to bare filenames */
  picts: ImotBgPicture[];
  /** Thumbnail URL from listing summary */
  pict?: string;
  /** Title from listing summary */
  title?: string;
  /** View count */
  showcnt?: string;
  /** Broker ID */
  brok?: string;
  /** Broker name */
  brokname?: string;
  /** Allow remaining unknown fields */
  [key: string]: unknown;
}

export interface ImotBgSnapshot {
  fetchedAt: string;
  totalAdverts: number;
  adverts: ImotBgAdvert[];
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface ApiResponse {
  status: "success" | "error";
  status_code?: string;
  data: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

async function makeRequest(
  urlStr: string,
  method: "GET" | "POST",
  body: string | undefined,
  proxyUrl: string | undefined
): Promise<ApiResponse> {
  let agent: import("https-proxy-agent").HttpsProxyAgent<string> | undefined;
  if (proxyUrl) {
    const { HttpsProxyAgent } = await import("https-proxy-agent");
    agent = new HttpsProxyAgent(proxyUrl);
  }

  return new Promise((resolve) => {
    const parsed = new URL(urlStr);
    const isHttps = parsed.protocol === "https:";
    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
    };
    if (body) headers["Content-Length"] = String(Buffer.byteLength(body));

    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? "443" : "80"),
      path: parsed.pathname + parsed.search,
      method,
      headers,
      agent,
    };

    const onResponse = (res: import("http").IncomingMessage) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => { raw += chunk; });
      res.on("end", () => {
        try {
          resolve(JSON.parse(raw) as ApiResponse);
        } catch {
          resolve({
            status: "error",
            status_code: String(res.statusCode ?? 0),
            data: { msg: `Non-JSON response (${res.statusCode}): ${raw.slice(0, 300)}` },
          });
        }
      });
    };

    const req = isHttps
      ? https.request(options, onResponse)
      : http.request(options, onResponse);

    req.on("error", (err: Error) =>
      resolve({ status: "error", status_code: "500", data: { msg: err.message } })
    );
    req.setTimeout(30_000, () => {
      req.destroy();
      resolve({ status: "error", status_code: "504", data: { msg: "Request timed out" } });
    });

    if (body) req.write(body);
    req.end();
  });
}

function postForm(
  url: string,
  params: Record<string, unknown>,
  proxyUrl: string | undefined
): Promise<ApiResponse> {
  const body = new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, String(v)])
  ).toString();
  return makeRequest(url, "POST", body, proxyUrl);
}

function getWithParams(
  url: string,
  params: Record<string, string>,
  proxyUrl: string | undefined
): Promise<ApiResponse> {
  const full = `${url}?${new URLSearchParams(params).toString()}`;
  return makeRequest(full, "GET", undefined, proxyUrl);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// imot.bg API calls
// ---------------------------------------------------------------------------

const BASE_URL = "https://api.imot.bg/import_api";

/** Login and return a session token (valid ~5 minutes). */
export async function login(
  username: string,
  password: string,
  proxyUrl?: string
): Promise<string> {
  const res = await postForm(`${BASE_URL}/login`, { username, password }, proxyUrl);
  if (res.status !== "success" || !res.data.token) {
    throw new Error(`imot.bg login failed: ${res.data.msg ?? JSON.stringify(res.data)}`);
  }
  return res.data.token as string;
}

/** Fetch one page of advert summaries for the given category (pn). */
export async function fetchAdvertsPage(
  token: string,
  pn: number,
  page: number,
  proxyUrl?: string
): Promise<Record<string, unknown>[]> {
  const url = `${BASE_URL}/adverts/loadall/${encodeURIComponent(token)}`;
  const res = await getWithParams(url, { pn: String(pn), page: String(page) }, proxyUrl);
  if (res.status !== "success") {
    throw new Error(
      `loadall failed (pn=${pn}, page=${page}): ${res.data.msg ?? JSON.stringify(res.data)}`
    );
  }
  return (res.data.adverts as Record<string, unknown>[] | undefined) ?? [];
}

/** Load full advert details (including picts) for a given ida. */
export async function fetchAdvertDetail(
  token: string,
  ida: string,
  proxyUrl?: string
): Promise<Record<string, unknown> | null> {
  const url = `${BASE_URL}/adverts/load/${encodeURIComponent(token)}`;
  const res = await postForm(url, { ida }, proxyUrl);
  if (res.status !== "success") {
    return null;
  }
  // The API returns all fields flat in data (not nested under data.advert)
  return res.data;
}

// ---------------------------------------------------------------------------
// Normalisation helpers
// ---------------------------------------------------------------------------

function normalisePics(raw: unknown): ImotBgPicture[] {
  const toEntry = (f: unknown): ImotBgPicture | null => {
    let str: string;
    if (typeof f === "object" && f !== null && typeof (f as Record<string, unknown>).file === "string") {
      str = (f as Record<string, unknown>).file as string;
    } else if (typeof f === "string") {
      str = f;
    } else {
      return null;
    }
    str = str.trim();
    if (!str) return null;
    const basename = str.includes("/") ? str.split("/").pop()! : str;
    return { file: basename };
  };

  if (typeof raw === "string") {
    return raw.split("~").map(toEntry).filter((x): x is ImotBgPicture => x !== null);
  }
  if (Array.isArray(raw)) {
    return raw.map(toEntry).filter((x): x is ImotBgPicture => x !== null);
  }
  return [];
}

// ---------------------------------------------------------------------------
// Main fetch function
// ---------------------------------------------------------------------------

export interface FetchProgress {
  /** Called after each page of summaries is fetched */
  onPage?: (category: number, page: number, count: number) => void;
  /** Called before loading each advert's full detail */
  onDetail?: (index: number, total: number, ida: string) => void;
}

/**
 * Fetch a full snapshot of your imot.bg adverts.
 *
 * @example
 * ```ts
 * import { fetchImotBgSnapshot } from "imot-bg-snapshot";
 *
 * const snapshot = await fetchImotBgSnapshot({
 *   username: process.env.IMOT_BG_USERNAME!,
 *   password: process.env.IMOT_BG_PASSWORD!,
 * });
 * console.log(snapshot.totalAdverts);
 * ```
 */
export async function fetchImotBgSnapshot(
  config: ImotBgConfig,
  progress?: FetchProgress
): Promise<ImotBgSnapshot> {
  const {
    username,
    password,
    proxyUrl,
    limit = 0,
    delay = 250,
    categories = [1, 2, 3, 4, 5, 6],
  } = config;

  const token = await login(username, password, proxyUrl);
  const allSummaries: Record<string, unknown>[] = [];

  // ── Step 1: Collect all summaries ──────────────────────────────────────────
  for (const pn of categories) {
    if (limit > 0 && allSummaries.length >= limit) break;

    let page = 1;
    const seenIds = new Set<string>();

    do {
      const pageAdverts = await fetchAdvertsPage(token, pn, page, proxyUrl);

      // imot.bg repeats the last page instead of returning empty — stop on first dupe
      const fresh = pageAdverts.filter(
        (a) => typeof a.ida === "string" && !seenIds.has(a.ida)
      );

      progress?.onPage?.(pn, page, fresh.length);

      if (fresh.length === 0) break;

      for (const a of fresh) seenIds.add(a.ida as string);

      const take = limit > 0 ? Math.min(fresh.length, limit - allSummaries.length) : fresh.length;
      allSummaries.push(...fresh.slice(0, take));
      page++;

      await sleep(delay);
    } while (limit <= 0 || allSummaries.length < limit);
  }

  // Deduplicate across categories
  const seen = new Set<string>();
  const unique = allSummaries.filter((a) => {
    const id = a.ida as string;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  // ── Step 2: Load full details ──────────────────────────────────────────────
  const adverts: ImotBgAdvert[] = [];

  for (let i = 0; i < unique.length; i++) {
    const summary = unique[i];
    const ida = summary.ida as string;

    progress?.onDetail?.(i + 1, unique.length, ida);

    const detail = await fetchAdvertDetail(token, ida, proxyUrl);

    const merged: ImotBgAdvert = {
      ...(summary as Partial<ImotBgAdvert>),
      ...(detail ?? {}),
      ida,
      picts: normalisePics((detail ?? summary).picts),
    };

    adverts.push(merged);
    await sleep(delay);
  }

  return {
    fetchedAt: new Date().toISOString(),
    totalAdverts: adverts.length,
    adverts,
  };
}
