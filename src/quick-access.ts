import { resolveSmartAddress } from "./smart-address.ts";

export type QuickShortcut = {
  id: string;
  name: string;
  url: string;
};

const maximumNameLength = 48;
const maximumUrlLength = 2048;

export function normalizeQuickShortcut(name: string, value: string, id: string): QuickShortcut | null {
  const normalizedName = name.trim();
  const normalizedValue = value.trim();
  if (
    !id.trim()
    || normalizedName.length === 0
    || normalizedName.length > maximumNameLength
    || normalizedValue.length === 0
    || normalizedValue.length > maximumUrlLength
  ) {
    return null;
  }

  const address = resolveSmartAddress(normalizedValue);
  if (address?.kind !== "url") return null;

  try {
    const url = new URL(address.url);
    if (
      !["http:", "https:"].includes(url.protocol)
      || !url.hostname
      || url.username
      || url.password
    ) {
      return null;
    }

    return { id: id.trim(), name: normalizedName, url: url.toString() };
  } catch {
    return null;
  }
}

export function parseQuickShortcuts(serialized: string): QuickShortcut[] | null {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) return null;

  const shortcuts: QuickShortcut[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    if (
      typeof item !== "object"
      || item === null
      || !("id" in item)
      || !("name" in item)
      || !("url" in item)
      || typeof item.id !== "string"
      || typeof item.name !== "string"
      || typeof item.url !== "string"
    ) {
      return null;
    }
    const shortcut = normalizeQuickShortcut(item.name, item.url, item.id);
    if (!shortcut || ids.has(shortcut.id)) return null;
    ids.add(shortcut.id);
    shortcuts.push(shortcut);
  }
  return shortcuts;
}

export function moveQuickShortcut(
  shortcuts: QuickShortcut[],
  fromIndex: number,
  toIndex: number
): QuickShortcut[] {
  if (
    fromIndex < 0
    || fromIndex >= shortcuts.length
    || toIndex < 0
    || toIndex >= shortcuts.length
    || fromIndex === toIndex
  ) {
    return shortcuts;
  }

  const reordered = [...shortcuts];
  const [moved] = reordered.splice(fromIndex, 1);
  reordered.splice(toIndex, 0, moved);
  return reordered;
}
