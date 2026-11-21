import assert from "node:assert/strict";
import test from "node:test";
import {
  moveQuickShortcut,
  normalizeQuickShortcut,
  parseQuickShortcuts
} from "../src/quick-access.ts";

test("normalizes website shortcuts and rejects searches or unsafe addresses", () => {
  assert.deepEqual(normalizeQuickShortcut("  Example  ", "example.com/path", "a"), {
    id: "a",
    name: "Example",
    url: "https://example.com/path"
  });
  assert.equal(normalizeQuickShortcut("Search", "two words", "b"), null);
  assert.equal(normalizeQuickShortcut("Unsafe", "javascript:alert(1)", "c"), null);
  assert.equal(normalizeQuickShortcut("Credential URL", "https://user:pass@example.com", "d"), null);
  assert.equal(normalizeQuickShortcut("  ", "https://example.com", "e"), null);
});

test("rejects malformed or duplicate persisted shortcut data", () => {
  assert.deepEqual(parseQuickShortcuts("[]"), []);
  assert.equal(parseQuickShortcuts("{"), null);
  assert.equal(parseQuickShortcuts('[{"id":"a","name":"A","url":"https://example.com"},{"id":"a","name":"B","url":"https://other.example"}]'), null);
  assert.equal(parseQuickShortcuts('[{"id":"a","name":"A","url":"javascript:alert(1)"}]'), null);
});

test("moves shortcuts without mutating their existing order", () => {
  const shortcuts = [
    { id: "a", name: "A", url: "https://a.example/" },
    { id: "b", name: "B", url: "https://b.example/" },
    { id: "c", name: "C", url: "https://c.example/" }
  ];
  assert.deepEqual(moveQuickShortcut(shortcuts, 0, 2).map(item => item.id), ["b", "c", "a"]);
  assert.deepEqual(shortcuts.map(item => item.id), ["a", "b", "c"]);
  assert.equal(moveQuickShortcut(shortcuts, -1, 0), shortcuts);
});
