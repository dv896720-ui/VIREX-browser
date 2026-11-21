import type { SyncClient, SyncClientState, SyncGroup } from "./sync-client";

const groupLabels: Record<SyncGroup, { title: string; description: string }> = {
  bookmarks: { title: "Dấu trang", description: "Các trang bạn đã lưu." },
  history: { title: "Lịch sử", description: "Các trang đã truy cập gần đây." },
  settings: { title: "Cài đặt và giao diện", description: "Theme và hình nền đang dùng." },
  tabs: { title: "Tab đang mở", description: "Khôi phục danh sách tab trên thiết bị khác." },
  downloads: { title: "Lịch sử tải xuống", description: "Chỉ đồng bộ metadata, không đồng bộ file." }
};

const groups: SyncGroup[] = ["bookmarks", "history", "settings", "tabs", "downloads"];

function isSyncGroup(value: string | undefined): value is SyncGroup {
  return groups.some(group => group === value);
}

export function mountAccountSettings(root: HTMLElement, client: SyncClient): void {
  const dialog = document.createElement("dialog");
  dialog.className = "account-overlay";
  dialog.setAttribute("aria-labelledby", "account-title");
  dialog.innerHTML = `
    <section class="account-window">
      <header class="account-header">
        <div>
          <span class="account-eyebrow">VIREX CLOUD</span>
          <h2 id="account-title">VIREX Account</h2>
          <p>Đăng nhập Google để đồng bộ dữ liệu giữa các thiết bị.</p>
        </div>
        <button type="button" class="account-close" data-account-action="close"
          aria-label="Đóng cài đặt tài khoản">×</button>
      </header>

      <section class="account-profile" aria-live="polite">
        <span class="account-avatar" aria-hidden="true">V</span>
        <div class="account-identity">
          <strong class="account-name">Chưa đăng nhập</strong>
          <span class="account-email">Dữ liệu hiện có vẫn được lưu trên thiết bị này.</span>
        </div>
      </section>

      <div class="account-actions">
        <button type="button" class="account-primary" data-account-action="login">
          Đăng nhập bằng Google
        </button>
        <button type="button" class="account-secondary" data-account-action="sync" hidden>
          Đồng bộ ngay
        </button>
        <button type="button" class="account-secondary" data-account-action="transfer" hidden>
          Dùng dữ liệu trên máy cho tài khoản này
        </button>
        <button type="button" class="account-secondary" data-account-action="logout" hidden>
          Đăng xuất
        </button>
      </div>

      <section class="sync-settings">
        <div class="sync-settings-heading">
          <div>
            <h3>Cài đặt đồng bộ</h3>
            <p>Bật hoặc tắt riêng từng nhóm dữ liệu.</p>
          </div>
          <span class="sync-status" data-sync-status>Chưa cấu hình</span>
        </div>
        <p class="sync-message" data-sync-message role="status" aria-live="polite"></p>
        <div class="sync-group-list">
          ${groups.map(group => `
            <label class="sync-group">
              <span>
                <strong>${groupLabels[group].title}</strong>
                <small>${groupLabels[group].description}</small>
              </span>
              <input type="checkbox" data-sync-group="${group}" />
            </label>
          `).join("")}
        </div>
      </section>

      <footer class="account-footer">
        <button type="button" class="account-delete" data-account-action="delete" hidden>
          Xóa tài khoản và dữ liệu cloud…
        </button>
        <span>Phiên đăng nhập được lưu trong Windows Credential Manager.</span>
      </footer>
    </section>
  `;
  root.append(dialog);

  const name = dialog.querySelector<HTMLElement>(".account-name")!;
  const email = dialog.querySelector<HTMLElement>(".account-email")!;
  const avatar = dialog.querySelector<HTMLSpanElement>(".account-avatar")!;
  const status = dialog.querySelector<HTMLSpanElement>("[data-sync-status]")!;
  const message = dialog.querySelector<HTMLParagraphElement>("[data-sync-message]")!;
  const loginButton = dialog.querySelector<HTMLButtonElement>('[data-account-action="login"]')!;
  const syncButton = dialog.querySelector<HTMLButtonElement>('[data-account-action="sync"]')!;
  const transferButton = dialog.querySelector<HTMLButtonElement>('[data-account-action="transfer"]')!;
  const logoutButton = dialog.querySelector<HTMLButtonElement>('[data-account-action="logout"]')!;
  const deleteButton = dialog.querySelector<HTMLButtonElement>('[data-account-action="delete"]')!;
  const toolbarAvatar = root.querySelector<HTMLButtonElement>(".profile-button");

  function render(state: SyncClientState) {
    const labels = {
      unconfigured: "Chưa cấu hình",
      signedOut: "Chưa đăng nhập",
      syncing: "Đang đồng bộ",
      synced: "Đã đồng bộ",
      error: "Lỗi đồng bộ"
    };
    status.textContent = labels[state.phase];
    status.dataset.phase = state.phase;
    message.textContent = state.message || (
      state.phase === "unconfigured"
        ? "Cần cấu hình VITE_GOOGLE_CLIENT_ID và VITE_VIREX_SYNC_URL; máy chủ cũng phải được triển khai."
        : state.phase === "synced" && state.lastSyncedAt
          ? `Lần đồng bộ gần nhất: ${new Date(state.lastSyncedAt).toLocaleString()}`
          : ""
    );
    loginButton.hidden = Boolean(state.account);
    loginButton.disabled = !state.configured || state.phase === "syncing";
    loginButton.textContent = state.configured
      ? "Đăng nhập bằng Google"
      : "Cần cấu hình dịch vụ";
    syncButton.hidden = !state.account;
    syncButton.disabled = state.phase === "syncing";
    transferButton.hidden = !state.accountDataMismatch;
    transferButton.disabled = state.phase === "syncing";
    logoutButton.hidden = !state.account;
    logoutButton.disabled = state.phase === "syncing";
    deleteButton.hidden = !state.account;
    deleteButton.disabled = state.phase === "syncing";
    name.textContent = state.account?.name ?? "Chưa đăng nhập";
    email.textContent = state.account?.email
      ?? "Dữ liệu hiện có vẫn được lưu trên thiết bị này.";
    avatar.replaceChildren();
    avatar.textContent = state.account ? state.account.name.trim().charAt(0).toUpperCase() || "V" : "V";
    if (state.account?.pictureUrl?.startsWith("https://")) {
      const image = document.createElement("img");
      image.alt = "";
      image.src = state.account.pictureUrl;
      image.addEventListener("error", () => image.remove(), { once: true });
      avatar.append(image);
    }
    if (toolbarAvatar) {
      toolbarAvatar.title = state.account
        ? `${state.account.name} · ${state.account.email}`
        : "VIREX Account";
      toolbarAvatar.replaceChildren();
      toolbarAvatar.textContent = state.account
        ? state.account.name.trim().charAt(0).toUpperCase() || "V"
        : "D";
      if (state.account?.pictureUrl?.startsWith("https://")) {
        const image = document.createElement("img");
        image.alt = "";
        image.src = state.account.pictureUrl;
        image.addEventListener("error", () => image.remove(), { once: true });
        toolbarAvatar.append(image);
      }
    }

    dialog.querySelectorAll<HTMLInputElement>("[data-sync-group]").forEach(input => {
      const group = input.dataset.syncGroup;
      if (!isSyncGroup(group)) return;
      input.checked = state.enabled[group];
      input.disabled = state.phase === "syncing";
    });
  }

  client.subscribe(render);

  dialog.addEventListener("change", event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.matches("[data-sync-group]")) return;
    const group = target.dataset.syncGroup;
    if (!isSyncGroup(group)) return;
    void client.setEnabled(group, target.checked).catch(error => {
      message.textContent = `Không thể lưu cài đặt đồng bộ: ${String(error)}`;
      target.checked = !target.checked;
    });
  });

  dialog.addEventListener("click", event => {
    if (event.target === dialog) {
      close();
      return;
    }
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const action = target.closest<HTMLButtonElement>("[data-account-action]")?.dataset.accountAction;
    if (!action) return;
    if (action === "close") {
      close();
    } else if (action === "login") {
      loginButton.disabled = true;
      message.textContent = "Đang mở Google để đăng nhập…";
      void client.login().catch(error => {
        message.textContent = `Đăng nhập thất bại: ${String(error)}`;
      }).finally(() => {
        loginButton.disabled = false;
      });
    } else if (action === "sync") {
      void client.syncNow().catch(error => {
        message.textContent = `Đồng bộ thất bại: ${String(error)}`;
      });
    } else if (action === "transfer") {
      if (!window.confirm("Chuyển dữ liệu đồng bộ đang lưu trên thiết bị này sang tài khoản Google hiện tại? Dữ liệu sẽ được tải lên cloud của tài khoản hiện tại.")) {
        return;
      }
      transferButton.disabled = true;
      void client.useLocalDataWithCurrentAccount().catch(error => {
        message.textContent = `Không thể chuyển dữ liệu: ${String(error)}`;
      }).finally(() => {
        transferButton.disabled = false;
      });
    } else if (action === "logout") {
      logoutButton.disabled = true;
      void client.logout().catch(error => {
        message.textContent = `Đăng xuất có lỗi: ${String(error)}`;
      }).finally(() => {
        logoutButton.disabled = false;
      });
    } else if (action === "delete") {
      if (!window.confirm("Xóa vĩnh viễn tài khoản VIREX và toàn bộ dữ liệu cloud? Dữ liệu cục bộ trên thiết bị này sẽ được giữ lại.")) {
        return;
      }
      deleteButton.disabled = true;
      void client.deleteAccount().catch(error => {
        message.textContent = `Không thể xóa tài khoản: ${String(error)}`;
      }).finally(() => {
        deleteButton.disabled = false;
      });
    }
  });

  dialog.addEventListener("close", () => {
    window.dispatchEvent(new CustomEvent("account-settings-closed"));
  });

  function close() {
    if (dialog.open) dialog.close();
  }

  window.addEventListener("virex-open-account-settings", () => {
    if (!dialog.open) dialog.showModal();
    window.dispatchEvent(new CustomEvent("account-settings-opened"));
    dialog.querySelector<HTMLButtonElement>(".account-close")?.focus();
  });
}
