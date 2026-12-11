import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchPreview } from "../src/sources/youtube.ts";
import type { FetchFn } from "../src/http.ts";

const jpeg = (n = 5000) => new Uint8Array(n).fill(0xff);
const img = (n?: number) => new Response(jpeg(n), { status: 200, headers: { "content-type": "image/jpeg" } });
const status = (code: number) => new Response("x", { status: code, headers: { "content-type": "text/html" } });

function fake(byFile: Record<string, () => Response | Promise<Response>>): FetchFn & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (url: string) => {
    calls.push(url);
    const file = url.split("/").at(-1)!;
    const h = byFile[file];
    return h ? h() : status(404);
  }) as FetchFn & { calls: string[] };
  fn.calls = calls;
  return fn;
}

test("maxres 200 → ok/maxres and sends our User-Agent", async () => {
  let ua = "";
  const fn: FetchFn = async (_url, init) => {
    ua = new Headers(init?.headers).get("user-agent") ?? "";
    return img();
  };
  const r = await fetchPreview("8nn9fAr9LCE", fn);
  assert.equal(r.status, "ok");
  assert.equal(r.status === "ok" && r.variant, "maxres");
  assert.match(ua, /^surf-archive\//);
});

test("maxres 404 then hq 200 → ok/hq", async () => {
  const fn = fake({ "hqdefault_live.jpg": () => img() });
  const r = await fetchPreview("8nn9fAr9LCE", fn);
  assert.equal(r.status === "ok" && r.variant, "hq");
  assert.equal(fn.calls.length, 2);
});

test("both 404 → offline", async () => {
  const r = await fetchPreview("8nn9fAr9LCE", fake({}));
  assert.equal(r.status, "offline");
});

test("500, wrong content type, tiny body and timeout → error", async () => {
  assert.equal((await fetchPreview("x", fake({ "maxresdefault_live.jpg": () => status(500) }))).status, "error");
  assert.equal((await fetchPreview("x", fake({ "maxresdefault_live.jpg": () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }) }))).status, "error");
  assert.equal((await fetchPreview("x", fake({ "maxresdefault_live.jpg": () => img(500) }))).status, "error");
  const timeout: FetchFn = async () => {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  };
  const r = await fetchPreview("x", timeout);
  assert.equal(r.status, "error");
  assert.match(r.status === "error" ? r.error : "", /timed out/);
});
