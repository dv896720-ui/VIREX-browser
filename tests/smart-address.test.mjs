import assert from "node:assert/strict";
import test from "node:test";
import { resolveSmartAddress } from "../src/smart-address.ts";

function assertSearch(input, expectedQuery) {
  const result = resolveSmartAddress(input);
  assert.equal(result?.kind, "search");
  assert.equal(new URL(result.url).searchParams.get("q"), expectedQuery);
}

test("searches ordinary names and Vietnamese text", () => {
  assertSearch("TikTok", "TikTok");
  assertSearch("YouTube", "YouTube");
  assertSearch("Google", "Google");
  assertSearch("cách cài Windows 11", "cách cài Windows 11");
  assertSearch("release 2.0 notes", "release 2.0 notes");
  assertSearch("TikTok.com is trending", "TikTok.com is trending");
});

test("opens HTTP(S) URLs and valid domain names directly", () => {
  assert.deepEqual(resolveSmartAddress("  tiktok.com  "), {
    kind: "url",
    url: "https://tiktok.com/"
  });
  assert.deepEqual(resolveSmartAddress("https://google.com"), {
    kind: "url",
    url: "https://google.com/"
  });
  assert.deepEqual(resolveSmartAddress("http://example.com/path?q=hello%20world"), {
    kind: "url",
    url: "http://example.com/path?q=hello%20world"
  });
  assert.deepEqual(resolveSmartAddress("example.com/search?q=hello world"), {
    kind: "url",
    url: "https://example.com/search?q=hello%20world"
  });
  assert.deepEqual(resolveSmartAddress("203.0.113.10:8443"), {
    kind: "url",
    url: "https://203.0.113.10:8443/"
  });
});

test("preserves long URLs with query parameters and fragments", () => {
  const url = `https://example.com/${"segment/".repeat(512)}?q=hello%20world&sort=recent#chapter-2`;
  assert.deepEqual(resolveSmartAddress(url), { kind: "url", url });
});

test("treats localhost and local IP addresses as HTTP addresses", () => {
  assert.deepEqual(resolveSmartAddress("localhost:3000"), {
    kind: "url",
    url: "http://localhost:3000/"
  });
  assert.deepEqual(resolveSmartAddress("127.0.0.1:8080/path?ready=yes"), {
    kind: "url",
    url: "http://127.0.0.1:8080/path?ready=yes"
  });
});

test("search URLs encode the query and reject unsafe or malformed schemes", () => {
  const query = "tìm kiếm có dấu & ký tự?";
  const result = resolveSmartAddress(query);
  assert.equal(result?.kind, "search");
  assert.equal(new URL(result.url).searchParams.get("q"), query);

  assert.equal(resolveSmartAddress("https://"), null);
  assert.equal(resolveSmartAddress("javascript:alert(1)"), null);
  assert.equal(resolveSmartAddress("file:///C:/Windows"), null);
  assert.equal(resolveSmartAddress("   "), null);
});
