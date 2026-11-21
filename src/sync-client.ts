import { invoke } from "@tauri-apps/api/core";
import {
  emptySyncDocument,
  mergeSyncDocuments,
  parseSyncDocument,
  sameSyncDocument,
  syncAccountMismatch,
  type SyncDocument
} from "./sync-merge";

export type SyncGroup = "bookmarks" | "history" | "settings" | "tabs" | "downloads";
export type SyncPhase = "unconfigured" | "signedOut" | "syncing" | "synced" | "error";

export type SyncAccount = {
  email: string;
  name: string;
  pictureUrl: string | null;
};

export type SyncClientState = {
  account: SyncAccount | null;
  phase: SyncPhase;
  message: string;
  lastSyncedAt: number | null;
  configured: boolean;
  accountDataMismatch: boolean;
  enabled: Record<SyncGroup, boolean>;
};

type SyncSnapshot = {
  revision: number;
  updatedAt: string;
  data: unknown;
};

type SyncWriteResult =
  | { kind: "applied"; snapshot: SyncSnapshot }
  | { kind: "conflict"; snapshot: SyncSnapshot };

type LocalSyncData = {
  version: 1;
  accountEmail: string | null;
  enabled: Record<SyncGroup, boolean>;
  revisions: Record<SyncGroup, number>;
  groups: Record<SyncGroup, SyncDocument>;
  lastSyncedAt: number | null;
};

const groups: SyncGroup[] = ["bookmarks", "history", "settings", "tabs", "downloads"];
const syncUrl = (import.meta.env.VITE_VIREX_SYNC_URL as string | undefined)?.trim().replace(/\/+$/, "") ?? "";
const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? "";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function emptyLocalData(): LocalSyncData {
  return {
    version: 1,
    accountEmail: null,
    enabled: {
      bookmarks: true,
      history: true,
      settings: true,
      tabs: false,
      downloads: true
    },
    revisions: {
      bookmarks: 0,
      history: 0,
      settings: 0,
      tabs: 0,
      downloads: 0
    },
    groups: {
      bookmarks: emptySyncDocument(),
      history: emptySyncDocument(),
      settings: emptySyncDocument(),
      tabs: emptySyncDocument(),
      downloads: emptySyncDocument()
    },
    lastSyncedAt: null
  };
}

function parseLocalData(value: unknown): LocalSyncData {
  const result = emptyLocalData();
  if (!isObject(value) || value.version !== 1) return result;

  if (typeof value.accountEmail === "string" || value.accountEmail === null) {
    result.accountEmail = value.accountEmail;
  }
  if (typeof value.lastSyncedAt === "number" && isFinite(value.lastSyncedAt)) {
    result.lastSyncedAt = value.lastSyncedAt;
  }
  if (isObject(value.enabled)) {
    for (const group of groups) {
      if (typeof value.enabled[group] === "boolean") {
        result.enabled[group] = value.enabled[group];
      }
    }
  }
  if (isObject(value.revisions)) {
    for (const group of groups) {
      const revision = value.revisions[group];
      if (typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0) {
        result.revisions[group] = revision;
      }
    }
  }
  if (isObject(value.groups)) {
    for (const group of groups) {
      result.groups[group] = parseSyncDocument(value.groups[group]);
    }
  }
  return result;
}

export class SyncClient {
  private data = emptyLocalData();
  private account: SyncAccount | null = null;
  private phase: SyncPhase = syncUrl && googleClientId ? "signedOut" : "unconfigured";
  private message = "";
  private listeners = new Set<(state: SyncClientState) => void>();
  private syncTimer: number | undefined;
  private retryTimer: number | undefined;
  private retryDelayMs = 5_000;
  private syncPromise: Promise<void> | null = null;
  private syncAgain = false;
  private readonly localReady = this.loadLocalData();

  get configured(): boolean {
    return Boolean(syncUrl && googleClientId);
  }

  getState(): SyncClientState {
    return {
      account: this.account,
      phase: this.phase,
      message: this.message,
      lastSyncedAt: this.data.lastSyncedAt,
      configured: this.configured,
      accountDataMismatch: this.hasAccountDataMismatch(),
      enabled: { ...this.data.enabled }
    };
  }

  getDocument(group: SyncGroup): SyncDocument {
    return this.data.groups[group];
  }

  async waitUntilLoaded(): Promise<void> {
    await this.localReady;
  }

  subscribe(listener: (state: SyncClientState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  async initialize(): Promise<void> {
    try {
      await this.localReady;
      if (!this.configured) {
        this.setState("unconfigured", "Cần cấu hình Google Client ID và VIREX Sync URL.");
        return;
      }

      this.account = await invoke<SyncAccount | null>("get_sync_account", {
        backendUrl: syncUrl
      });
      if (!this.account) {
        this.setState("signedOut", "");
        return;
      }
      if (this.hasAccountDataMismatch()) {
        this.setState("error", "Dữ liệu trên thiết bị thuộc một tài khoản khác. Xác nhận bên dưới nếu muốn chuyển dữ liệu này sang tài khoản hiện tại.");
        return;
      }
      this.resetRevisionsForAccount();
      await this.persist();
      await this.syncNow();
    } catch (error) {
      this.setState("error", `Không thể khởi tạo VIREX Sync: ${String(error)}`);
      if (this.configured) this.scheduleAccountRetry();
    }
  }

  async login(): Promise<void> {
    await this.localReady;
    this.clearRetryTimer();
    if (!this.configured) {
      throw new Error("Hãy cấu hình Google Client ID và VIREX Sync URL trước.");
    }
    try {
      this.account = await invoke<SyncAccount>("login_google", {
        clientId: googleClientId,
        backendUrl: syncUrl
      });
      if (this.hasAccountDataMismatch()) {
        this.setState("error", "Dữ liệu trên thiết bị thuộc một tài khoản khác. Xác nhận bên dưới nếu muốn chuyển dữ liệu này sang tài khoản hiện tại.");
        return;
      }
      this.resetRevisionsForAccount();
      await this.persist();
      this.setState("syncing", "Đăng nhập thành công. Đang đồng bộ dữ liệu…");
      await this.syncNow();
    } catch (error) {
      this.setState("error", String(error));
      throw error;
    }
  }

  async logout(): Promise<void> {
    try {
      await invoke("logout_google", { backendUrl: syncUrl });
    } finally {
      this.account = null;
      this.clearSyncTimer();
      this.clearRetryTimer();
      this.setState(this.configured ? "signedOut" : "unconfigured", "");
    }
  }

  async deleteAccount(): Promise<void> {
    await invoke("delete_virex_account", { backendUrl: syncUrl });
    this.account = null;
    this.clearSyncTimer();
    this.clearRetryTimer();
    this.setState(this.configured ? "signedOut" : "unconfigured", "Đã xóa tài khoản và dữ liệu cloud.");
  }

  async setEnabled(group: SyncGroup, enabled: boolean): Promise<void> {
    await this.localReady;
    this.data.enabled[group] = enabled;
    await this.persist();
    this.notify();
    if (enabled && this.account) this.scheduleSync();
  }

  async put(group: SyncGroup, id: string, value: unknown): Promise<void> {
    await this.localReady;
    const updatedAt = Date.now();
    const records = this.data.groups[group].records.filter(record => record.id !== id);
    records.push({ id, updatedAt, value });
    this.data.groups[group] = { records };
    this.limitGroup(group);
    await this.persist();
    if (this.data.enabled[group] && this.account) this.scheduleSync();
  }

  async remove(group: SyncGroup, id: string): Promise<void> {
    await this.put(group, id, null);
    const entity = this.data.groups[group].records.find(record => record.id === id);
    if (entity) {
      entity.deletedAt = entity.updatedAt;
      await this.persist();
    }
  }

  async syncNow(): Promise<void> {
    await this.localReady;
    if (!this.account || !this.configured || this.hasAccountDataMismatch()) return;
    if (this.syncPromise) {
      this.syncAgain = true;
      return this.syncPromise;
    }

    this.syncPromise = (async () => {
      do {
        this.syncAgain = false;
        const selected = groups.filter(group => this.data.enabled[group]);
        if (selected.length === 0) {
          this.setState("synced", "Không có nhóm dữ liệu được bật để đồng bộ.");
          return;
        }
        this.setState("syncing", "Đang đồng bộ…");
        const remote = await invoke<Record<string, SyncSnapshot>>("fetch_sync_groups", {
          backendUrl: syncUrl,
          groups: selected
        });

        for (const group of selected) {
          await this.syncGroup(group, remote[group]);
        }
        this.data.lastSyncedAt = Date.now();
        await this.persist();
        this.retryDelayMs = 5_000;
        this.clearRetryTimer();
        this.setState("synced", "Đồng bộ hoàn tất.");
      } while (this.syncAgain);
    })()
      .catch(error => {
        this.setState("error", `Đồng bộ thất bại: ${String(error)}`);
        this.scheduleRetry();
      })
      .finally(() => {
        this.syncPromise = null;
      });
    return this.syncPromise;
  }

  private async syncGroup(group: SyncGroup, snapshot: SyncSnapshot | undefined): Promise<void> {
    let remoteData = snapshot ? parseSyncDocument(snapshot.data) : emptySyncDocument();
    let revision = snapshot?.revision ?? 0;
    let merged = mergeSyncDocuments(this.data.groups[group], remoteData);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (sameSyncDocument(merged, remoteData)) {
        this.data.groups[group] = merged;
        this.data.revisions[group] = revision;
        await this.persist();
        return;
      }

      const result = await invoke<SyncWriteResult>("write_sync_group", {
        backendUrl: syncUrl,
        group,
        baseRevision: revision,
        data: merged
      });
      if (result.kind === "applied") {
        this.data.groups[group] = mergeSyncDocuments(merged, this.data.groups[group]);
        this.data.revisions[group] = result.snapshot.revision;
        await this.persist();
        return;
      }

      remoteData = parseSyncDocument(result.snapshot.data);
      revision = result.snapshot.revision;
      merged = mergeSyncDocuments(merged, remoteData, this.data.groups[group]);
    }
    throw new Error(`Nhóm ${group} liên tục xung đột; dữ liệu cục bộ được giữ để thử lại.`);
  }

  private resetRevisionsForAccount() {
    const email = this.account?.email ?? null;
    if (email === this.data.accountEmail) return;
    this.data.accountEmail = email;
    for (const group of groups) this.data.revisions[group] = 0;
  }

  async useLocalDataWithCurrentAccount(): Promise<void> {
    await this.localReady;
    if (!this.account || !this.hasAccountDataMismatch()) {
      throw new Error("Không có xung đột tài khoản cần xác nhận.");
    }
    this.data.accountEmail = this.account.email;
    for (const group of groups) this.data.revisions[group] = 0;
    await this.persist();
    await this.syncNow();
  }

  private hasAccountDataMismatch(): boolean {
    return syncAccountMismatch(this.data.accountEmail, this.account?.email ?? null);
  }

  private limitGroup(group: SyncGroup) {
    const maximum = group === "history" ? 5_000 : group === "downloads" ? 2_000 : 1_000;
    const records = this.data.groups[group].records;
    if (records.length > maximum) {
      this.data.groups[group] = {
        records: records
          .sort((left, right) => right.updatedAt - left.updatedAt)
          .slice(0, maximum)
      };
    }
  }

  private async persist(): Promise<void> {
    await invoke("save_local_sync_data", { data: this.data });
    this.notify();
  }

  private async loadLocalData(): Promise<void> {
    const local = await invoke<unknown>("load_local_sync_data");
    this.data = parseLocalData(local);
    this.notify();
  }

  private scheduleSync() {
    if (this.syncTimer !== undefined) window.clearTimeout(this.syncTimer);
    this.syncTimer = window.setTimeout(() => {
      this.syncTimer = undefined;
      this.syncAgain = this.syncPromise !== null;
      void this.syncNow();
    }, 750);
  }

  private scheduleRetry() {
    if (this.retryTimer !== undefined || !this.account) return;
    const delay = this.retryDelayMs;
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, 5 * 60_000);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = undefined;
      void this.syncNow();
    }, delay);
  }

  private scheduleAccountRetry() {
    if (this.retryTimer !== undefined || !this.configured) return;
    const delay = this.retryDelayMs;
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, 5 * 60_000);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = undefined;
      void this.restoreAccountAndSync();
    }, delay);
  }

  private async restoreAccountAndSync() {
    try {
      this.account = await invoke<SyncAccount | null>("get_sync_account", {
        backendUrl: syncUrl
      });
      if (!this.account) {
        this.setState("signedOut", "");
        return;
      }
      if (this.hasAccountDataMismatch()) {
        this.setState("error", "Dữ liệu trên thiết bị thuộc một tài khoản khác. Xác nhận trong cài đặt tài khoản nếu muốn chuyển dữ liệu này.");
        return;
      }
      this.resetRevisionsForAccount();
      await this.persist();
      await this.syncNow();
    } catch (error) {
      this.setState("error", `Không thể kết nối VIREX Sync: ${String(error)}`);
      this.scheduleAccountRetry();
    }
  }

  private clearSyncTimer() {
    if (this.syncTimer !== undefined) window.clearTimeout(this.syncTimer);
    this.syncTimer = undefined;
  }

  private clearRetryTimer() {
    if (this.retryTimer !== undefined) window.clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  private setState(phase: SyncPhase, message: string) {
    this.phase = phase;
    this.message = message;
    this.notify();
  }

  private notify() {
    const state = this.getState();
    this.listeners.forEach(listener => listener(state));
  }
}
