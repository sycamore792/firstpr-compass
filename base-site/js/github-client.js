// Read-only access to GitHub's public REST API and raw files, with a small tab cache.
// This module never sends anything but GET requests, and never sends credentials.

/**
 * A cache that lives as long as the browser tab, in sessionStorage when it is available
 * and in memory otherwise (for example in the action bridge's frame or under Node).
 */
export class TabCache {
  /**
   * Prefix for every key this site stores.
   */
  static PREFIX = "firstpr-compass:cache:";

  /**
   * Entries kept in memory when sessionStorage cannot be used.
   */
  static memory = new Map();

  /**
   * Return the storage to use, or null when only memory works.
   *
   * :return: sessionStorage or null.
   */
  static storage() {
    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage) {
        return sessionStorage;
      }
    } catch (error) {
      // Some browsers refuse storage in third-party frames.
    }
    return null;
  }

  /**
   * Read a fresh entry.
   *
   * :param key: The cache key.
   * :param ttlMs: How old an entry may be, in milliseconds.
   * :return: The cached value and its age, or null.
   */
  static get(key, ttlMs) {
    let entry = null;
    const store = TabCache.storage();
    try {
      const text = store ? store.getItem(TabCache.PREFIX + key) : null;
      entry = text ? JSON.parse(text) : TabCache.memory.get(key) || null;
    } catch (error) {
      entry = TabCache.memory.get(key) || null;
    }
    if (!entry) {
      return null;
    }
    const age = GitHubClient.clock() - entry.at;
    if (age < 0 || age > ttlMs) {
      return null;
    }
    return { value: entry.value, ageSeconds: Math.round(age / 1000) };
  }

  /**
   * Store a value.
   *
   * :param key: The cache key.
   * :param value: Plain JSON data.
   */
  static set(key, value) {
    const entry = { at: GitHubClient.clock(), value: value };
    TabCache.memory.set(key, entry);
    const store = TabCache.storage();
    try {
      if (store) {
        store.setItem(TabCache.PREFIX + key, JSON.stringify(entry));
      }
    } catch (error) {
      // A full or refused store keeps the memory copy.
    }
  }

  /**
   * Forget every cached entry (tests use this).
   */
  static clear() {
    TabCache.memory.clear();
  }
}

/**
 * Read-only GitHub client.
 */
export class GitHubClient {
  static API = "https://api.github.com";
  static RAW = "https://raw.githubusercontent.com";
  static SEARCH_TTL_MS = 5 * 60 * 1000;
  static ISSUE_TTL_MS = 5 * 60 * 1000;
  static GUIDE_TTL_MS = 30 * 60 * 1000;

  /**
   * The newest rate-limit figures GitHub sent, by resource ("search", "core").
   */
  static rateLimits = {};

  /**
   * The current time in milliseconds. Tests replace it.
   *
   * :return: Milliseconds since the epoch.
   */
  static clock() {
    return Date.now();
  }

  /**
   * Send one GET request. Tests replace globalThis.fetch.
   *
   * :param url: The address.
   * :param accept: The Accept header.
   * :return: A promise of the Response.
   */
  static send(url, accept) {
    return globalThis.fetch(url, {
      method: "GET",
      credentials: "omit",
      headers: { Accept: accept },
    });
  }

  /**
   * Remember the rate-limit headers of a response.
   *
   * :param response: The Response.
   */
  static noteRateLimit(response) {
    const headers = response.headers;
    if (!headers || typeof headers.get !== "function") {
      return;
    }
    const resource = headers.get("x-ratelimit-resource");
    const remaining = headers.get("x-ratelimit-remaining");
    if (!resource || remaining === null) {
      return;
    }
    const reset = Number(headers.get("x-ratelimit-reset"));
    GitHubClient.rateLimits[resource] = {
      remaining: Number(remaining),
      limit: Number(headers.get("x-ratelimit-limit")),
      resetAt: Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toISOString() : null,
    };
  }

  /**
   * Work out how many seconds to wait after a rate-limited response.
   *
   * :param response: The Response.
   * :return: Seconds, at least 1, or null when GitHub did not say.
   */
  static retryAfter(response) {
    const headers = response.headers;
    if (!headers || typeof headers.get !== "function") {
      return null;
    }
    const after = Number(headers.get("retry-after"));
    if (Number.isFinite(after) && after > 0) {
      return Math.ceil(after);
    }
    const reset = Number(headers.get("x-ratelimit-reset"));
    if (Number.isFinite(reset) && reset > 0) {
      return Math.max(1, Math.ceil(reset - GitHubClient.clock() / 1000));
    }
    return null;
  }

  /**
   * GET a JSON document from the API, from the tab cache when fresh.
   *
   * :param path: The path after the API root, with its query.
   * :param ttlMs: How long a cached answer stays fresh.
   * :param kind: "search" or "read", for the rate-limit message.
   * :return: A promise of {ok: true, data, fromCache} or {ok: false, reason, rateLimited,
   *   retryAfterSeconds, status}.
   */
  static async getJson(path, ttlMs, kind) {
    const url = GitHubClient.API + path;
    const cached = TabCache.get(url, ttlMs);
    if (cached) {
      return { ok: true, data: cached.value, fromCache: true, cacheAgeSeconds: cached.ageSeconds };
    }
    let response;
    try {
      response = await GitHubClient.send(url, "application/vnd.github+json");
    } catch (error) {
      return { ok: false, reason: "Could not reach GitHub. Check your connection, or whether a browser extension blocks api.github.com.", status: 0 };
    }
    GitHubClient.noteRateLimit(response);
    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }
    if (response.ok && data) {
      TabCache.set(url, data);
      return { ok: true, data: data, fromCache: false };
    }
    return GitHubClient.failure(response, data, kind);
  }

  /**
   * Describe a failed API response in words a visitor can act on.
   *
   * :param response: The Response.
   * :param data: Its parsed body, or null.
   * :param kind: "search" or "read".
   * :return: {ok: false, reason, rateLimited, retryAfterSeconds, status}.
   */
  static failure(response, data, kind) {
    const message = data && typeof data.message === "string" ? data.message : "";
    const remaining = response.headers && typeof response.headers.get === "function"
      ? response.headers.get("x-ratelimit-remaining")
      : null;
    const limited = response.status === 429
      || (response.status === 403 && (remaining === "0" || /rate limit/i.test(message)));
    if (limited) {
      const wait = GitHubClient.retryAfter(response);
      const budget = kind === "search"
        ? "GitHub allows about 10 searches a minute without login"
        : "GitHub allows about 60 reads an hour without login";
      return {
        ok: false,
        rateLimited: true,
        retryAfterSeconds: wait,
        status: response.status,
        reason: `GitHub's rate limit was reached (${budget}). ${wait ? `Try again in about ${wait} seconds.` : "Try again in a minute."} Results you already saw stay cached in this tab.`,
      };
    }
    if (response.status === 404) {
      return { ok: false, status: 404, reason: "GitHub has no such issue or repository, or it is not public." };
    }
    if (response.status === 422) {
      return { ok: false, status: 422, reason: `GitHub could not run this search${message ? `: ${message}` : "."}` };
    }
    return { ok: false, status: response.status, reason: `GitHub answered with HTTP ${response.status}${message ? `: ${message}` : "."}` };
  }

  /**
   * GET a raw file from a repository's default branch.
   *
   * :param repo: "owner/name".
   * :param path: The file's path in the repository.
   * :return: A promise of {ok: true, text} , {ok: false, missing: true} or {ok: false, reason}.
   */
  static async getRaw(repo, path) {
    const url = `${GitHubClient.RAW}/${repo}/HEAD/${path}`;
    const cached = TabCache.get(url, GitHubClient.GUIDE_TTL_MS);
    if (cached) {
      return cached.value;
    }
    let response;
    try {
      response = await GitHubClient.send(url, "text/plain");
    } catch (error) {
      return { ok: false, reason: "Could not reach raw.githubusercontent.com." };
    }
    let result;
    if (response.ok) {
      result = { ok: true, text: await response.text() };
    } else if (response.status === 404) {
      result = { ok: false, missing: true };
    } else {
      return { ok: false, reason: `raw.githubusercontent.com answered with HTTP ${response.status}.` };
    }
    TabCache.set(url, result);
    return result;
  }
}
