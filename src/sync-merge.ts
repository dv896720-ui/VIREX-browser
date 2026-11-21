export type SyncEntity = {
  id: string;
  updatedAt: number;
  deletedAt?: number;
  value: unknown;
};

export type SyncDocument = {
  records: SyncEntity[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function emptySyncDocument(): SyncDocument {
  return { records: [] };
}

export function syncAccountMismatch(localEmail: string | null, accountEmail: string | null): boolean {
  return Boolean(
    localEmail
    && accountEmail
    && localEmail.toLowerCase() !== accountEmail.toLowerCase()
  );
}

export function parseSyncDocument(value: unknown): SyncDocument {
  if (!isObject(value) || !Array.isArray(value.records)) return emptySyncDocument();
  const records = value.records.filter((record): record is SyncEntity => {
    if (!isObject(record)) return false;
    return typeof record.id === "string"
      && typeof record.updatedAt === "number"
      && Number.isFinite(record.updatedAt)
      && Object.prototype.hasOwnProperty.call(record, "value");
  }).map(record => ({
    id: record.id,
    updatedAt: record.updatedAt,
    ...(typeof record.deletedAt === "number" ? { deletedAt: record.deletedAt } : {}),
    value: record.value
  }));
  return { records };
}

export function mergeSyncDocuments(...documents: SyncDocument[]): SyncDocument {
  const merged = new Map<string, SyncEntity>();
  for (const document of documents) {
    for (const entity of document.records) {
      const existing = merged.get(entity.id);
      if (!existing || entity.updatedAt > existing.updatedAt) {
        merged.set(entity.id, entity);
        continue;
      }
      if (entity.updatedAt < existing.updatedAt) continue;

      const existingDeleted = typeof existing.deletedAt === "number";
      const entityDeleted = typeof entity.deletedAt === "number";
      if (entityDeleted !== existingDeleted) {
        if (entityDeleted) merged.set(entity.id, entity);
        continue;
      }
      const existingValue = JSON.stringify(existing.value) ?? "";
      const entityValue = JSON.stringify(entity.value) ?? "";
      if (entityValue > existingValue) merged.set(entity.id, entity);
    }
  }
  return {
    records: Array.from(merged.values()).sort((left, right) => left.id.localeCompare(right.id))
  };
}

export function sameSyncDocument(left: SyncDocument, right: SyncDocument): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
