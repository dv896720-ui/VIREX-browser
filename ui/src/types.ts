// VIREX Browser V2.0 — kiểu dữ liệu theo docs/CONTRACT.md (tên trường khớp từng ký tự).

export type ThemeMode = 'light' | 'dark' | 'system' | 'custom';
export type BlurMode = 'off' | 'light' | 'medium' | 'strong' | 'custom';
export type BackdropMode = 'auto' | 'mica' | 'acrylic' | 'off';
export type Density = 'compact' | 'comfortable' | 'spacious';
export type SearchEngine = 'google' | 'bing' | 'brave' | 'duckduckgo' | 'custom';
export type NewtabLayout = 'center' | 'top' | 'minimal';
export type NewtabBackground = 'default' | 'wallpaper' | 'custom' | 'accent';
export type BgFit = 'cover' | 'contain' | 'stretch' | 'center';
export type Language = 'vi' | 'en' | 'ja' | 'zh';

export interface Settings {
  theme: ThemeMode;
  accent: string;
  customBg: string;
  customSurface: string;
  customText: string;
  desktopWallpaper: boolean;
  wallpaperColorsOnly: boolean;
  wallpaperInUi: boolean;
  wallpaperDim: number;
  blur: BlurMode;
  blurIntensity: number;
  backdrop: BackdropMode;
  sidebarVisible: boolean;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  density: Density;
  radius: number;
  shadow: number;
  animations: boolean;
  animationSpeed: number;
  searchEngine: SearchEngine;
  customSearchUrl: string;
  searchSuggestions: boolean;
  bookmarksBar: boolean;
  restoreSession: boolean;
  newtabLayout: NewtabLayout;
  newtabShowClock: boolean;
  newtabShowDate: boolean;
  newtabShowSearch: boolean;
  newtabShowFrequent: boolean;
  newtabShowBookmarks: boolean;
  newtabShowRecent: boolean;
  newtabBackground: NewtabBackground;
  newtabBgImage: string;
  newtabBgFit: BgFit;
  newtabBrightness: number;
  downloadDir: string;
  askDownloadDir: boolean;
  doNotTrack: boolean;
  reducedEffects: boolean;
  hardwareAcceleration: boolean;
  language: Language;
  onboardingDone: boolean;
}

export interface Layout {
  width: number;
  height: number;
  sidebarW: number;
  tabbarH: number;
  toolbarH: number;
  bookmarksH: number;
  content: { x: number; y: number; w: number; h: number };
  maximized: boolean;
  active: boolean;
  dpiScale: number;
}

export interface TabInfo {
  id: string;
  url: string;
  title: string;
  favicon: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  pinned: boolean;
  group: string | null;
  audio: boolean;
  zoom: number;
  internal: boolean;
  error: string | null;
  createdAt: number;
}

export interface TabGroup {
  id: string;
  name: string;
  color: string;
}

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  folderId: string | null;
  createdAt: number;
}

export interface BookmarkFolder {
  id: string;
  name: string;
  createdAt: number;
}

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: number;
}

export type DownloadState = 'progress' | 'paused' | 'done' | 'cancelled' | 'interrupted';

export interface DownloadItem {
  id: string;
  fileName: string;
  path: string;
  url: string;
  received: number;
  total: number;
  state: DownloadState;
  startedAt: number;
  completedAt: number | null;
  speed?: number;
  mime?: string;
}

export interface FreqSite {
  url: string;
  title: string;
  count: number;
  favicon: string | null;
}

export interface WallpaperInfo {
  active: boolean;
  url: string | null;
  colors: string[];
  isLight: boolean;
  updatedAt: number;
}

export interface SystemInfo {
  appVersion: string;
  cefVersion: string;
  chromiumVersion: string;
  os: string;
  osBuild: string;
  isWin11: boolean;
  dataDir: string;
  defaultDownloadDir: string;
  effectiveBackdrop: 'mica' | 'acrylic' | 'none';
  hardwareAccelerationActive: boolean;
}

export interface ContextMenuItem {
  id: string;
  type: 'item' | 'separator';
  labelKey?: string;
  label?: string;
  shortcut?: string;
  enabled?: boolean;
  danger?: boolean;
}

export interface SuggestItem {
  kind: 'search' | 'url' | 'history' | 'bookmark' | 'remote';
  title: string;
  subtitle?: string;
  url?: string;
}

export interface PermissionEntry {
  origin: string;
  permissions: Record<string, 'allow' | 'deny'>;
  updatedAt: number;
}

export interface BootstrapData {
  settings: Settings;
  bookmarks: Bookmark[];
  folders: BookmarkFolder[];
  history: HistoryEntry[];
  downloads: DownloadItem[];
  tabs: TabInfo[];
  activeTabId: string;
  groups: TabGroup[];
  closedCount: number;
  layout: Layout;
  wallpaper: WallpaperInfo;
  frequent: FreqSite[];
  system: SystemInfo;
  dataVersion: number;
}

export type ClearType = 'cache' | 'cookies' | 'history' | 'downloads' | 'storage';
export type ClearRange = 'hour' | 'day' | 'week' | 'all';
export type JsDialogKind = 'alert' | 'confirm' | 'prompt';

// ---- Sự kiện Rust → JS ----
export type VirexEvent =
  | { type: 'tabs'; tabs: TabInfo[]; activeId: string; groups: TabGroup[]; closedCount: number }
  | { type: 'layout'; layout: Layout }
  | { type: 'settings'; settings: Settings }
  | { type: 'wallpaper'; wallpaper: WallpaperInfo }
  | { type: 'bookmarks'; bookmarks: Bookmark[]; folders: BookmarkFolder[] }
  | { type: 'history'; history: HistoryEntry[] }
  | { type: 'downloads'; downloads: DownloadItem[] }
  | { type: 'frequent'; frequent: FreqSite[] }
  | { type: 'jsdialog'; kind: JsDialogKind; message: string; defaultValue: string }
  | { type: 'findResult'; matches: number; activeMatch: number }
  | { type: 'toast'; level: 'info' | 'success' | 'error'; message: string }
  | { type: 'pageContextMenu'; menuId: string; x: number; y: number; items: ContextMenuItem[] }
  | { type: 'command'; command: 'focusAddress' | 'openFind' | 'openMenu' | 'openSettings'; section?: string };

export interface SettingsResult {
  settings: Settings;
  layout: Layout;
  wallpaper: WallpaperInfo;
}

export interface CefQueryRequest {
  request: string;
  onSuccess: (response: string) => void;
  onFailure: (code: number, message: string) => void;
}

export interface VirexWindow extends Window {
  cefQuery?: (req: CefQueryRequest) => void;
  __virexEvent?: (json: string) => void;
  __virexMock?: boolean;
  __virexRealBridge?: boolean;
}
