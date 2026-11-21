import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeSyncDocuments,
  parseSyncDocument,
  syncAccountMismatch
} from "../src/sync-merge.ts";

test("requires explicit consent before syncing local data to a different account", () => {
  assert.equal(syncAccountMismatch("owner@example.com", "other@example.com"), true);
  assert.equal(syncAccountMismatch("Owner@example.com", "owner@example.com"), false);
  assert.equal(syncAccountMismatch(null, "owner@example.com"), false);
});

test("keeps the newer record when devices changed the same item", () => {
  const merged = mergeSyncDocuments(
    { records: [{ id: "bookmark", updatedAt: 20, value: { title: "new" } }] },
    { records: [{ id: "bookmark", updatedAt: 10, value: { title: "old" } }] }
  );
  assert.deepEqual(merged.records, [
    { id: "bookmark", updatedAt: 20, value: { title: "new" } }
  ]);
});

test("a tombstone wins a timestamp tie so deletions are not resurrected", () => {
  const merged = mergeSyncDocuments(
    { records: [{ id: "bookmark", updatedAt: 20, value: { title: "saved" } }] },
    { records: [{ id: "bookmark", updatedAt: 20, deletedAt: 20, value: null }] }
  );
  assert.deepEqual(merged.records, [
    { id: "bookmark", updatedAt: 20, deletedAt: 20, value: null }
  ]);
});

test("parsing drops malformed entities and merge retains distinct records", () => {
  const parsed = parseSyncDocument({
    records: [
      { id: "ok", updatedAt: 1, value: "kept" },
      { id: "bad", updatedAt: "later", value: "dropped" },
      null
    ]
  });
  const merged = mergeSyncDocuments(parsed, {
    records: [{ id: "other", updatedAt: 2, value: "also kept" }]
  });
  assert.deepEqual(merged.records.map(record => record.id), ["ok", "other"]);
});
