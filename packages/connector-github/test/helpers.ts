import type { HttpGet, HttpResponse } from "../src/index.js";

export const TOKEN = "github_pat_TEST_ONLY_0123456789abcdef";

export interface Canned {
  status?: number;
  body?: unknown;
  text?: string;
  headers?: Record<string, string>;
}

export interface Recorded {
  url: string;
  headers: Record<string, string>;
}

/** Fake HTTP: routes by "pathname + search" and records every call. */
export function fakeHttp(routes: Record<string, Canned | ((url: URL) => Canned)>): {
  http: HttpGet;
  calls: Recorded[];
} {
  const calls: Recorded[] = [];
  const http: HttpGet = async (url, headers) => {
    calls.push({ url, headers });
    const parsed = new URL(url);
    const key = `${parsed.pathname}${parsed.search}`;
    const route = routes[key];
    if (!route) throw new Error(`No route for ${key}`);
    const canned = typeof route === "function" ? route(parsed) : route;
    return toResponse(canned);
  };
  return { http, calls };
}

export function toResponse(canned: Canned): HttpResponse {
  const status = canned.status ?? 200;
  const headers = canned.headers ?? {};
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: async () => canned.body,
    text: async () => canned.text ?? "",
  };
}

export const SHA = "a".repeat(40);
