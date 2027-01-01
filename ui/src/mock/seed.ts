// Dữ liệu mẫu cho chế độ mô phỏng (mock) khi mở dist/index.html bằng trình duyệt thường.
import type {
  Bookmark, BookmarkFolder, DownloadItem, FreqSite, HistoryEntry, PermissionEntry, Settings, TabGroup, TabInfo, WallpaperInfo,
} from '../types';
import { defaultSettings } from '../defaults';

export interface MockData {
  settings: Settings;
  tabs: TabInfo[];
  activeTabId: string;
  groups: TabGroup[];
  closedStack: TabInfo[];
  closedCount: number;
  bookmarks: Bookmark[];
  folders: BookmarkFolder[];
  history: HistoryEntry[];
  downloads: DownloadItem[];
  frequent: FreqSite[];
  permissions: PermissionEntry[];
  wallpaperIndex: number;
  wallpaperUpdatedAt: number;
  appliedHwAccel: boolean;
}

export const WALLPAPER_PALETTES: string[][] = [
  ['#8FB6E8', '#5578B5', '#2C3F63'],
  ['#F3C59A', '#C97F6B', '#4B3350'],
  ['#A9D6C4', '#4E9A8C', '#1F3B45'],
  ['#D7C6F0', '#8B6FC2', '#2F2A52'],
];

/** Vẽ một tấm hình nền phong cảnh đơn giản dạng SVG (data URL) để mock hình nền desktop. */
export function wallpaperSvg(colors: string[], seed: number): string {
  const [c1, c2, c3] = [colors[0] ?? '#8FB6E8', colors[1] ?? '#5578B5', colors[2] ?? '#2C3F63'];
  const sunX = 1080 + ((seed * 173) % 260);
  const sunY = 300 + ((seed * 97) % 120);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="0.55" stop-color="${c1}"/><stop offset="1" stop-color="${c1}"/></linearGradient>
<linearGradient id="h1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient>
<radialGradient id="sun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff7e6" stop-opacity="0.95"/><stop offset="0.5" stop-color="#ffe9c4" stop-opacity="0.55"/><stop offset="1" stop-color="#ffe9c4" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1600" height="1000" fill="url(#sky)"/>
<circle cx="${sunX}" cy="${sunY}" r="230" fill="url(#sun)"/>
<circle cx="${sunX}" cy="${sunY}" r="72" fill="#fff4dc" opacity="0.9"/>
<path d="M0 640 C 220 560 380 600 560 660 C 760 726 940 590 1160 620 C 1340 644 1480 600 1600 560 L1600 1000 L0 1000 Z" fill="${c2}" opacity="0.55"/>
<path d="M0 730 C 260 650 470 700 700 760 C 920 816 1150 700 1380 720 C 1480 728 1550 712 1600 700 L1600 1000 L0 1000 Z" fill="url(#h1)" opacity="0.9"/>
<path d="M0 850 C 300 790 560 840 840 880 C 1100 916 1360 850 1600 820 L1600 1000 L0 1000 Z" fill="${c3}"/>
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/\n/g, ''));
}

export function mockWallpaper(data: Pick<MockData, 'settings' | 'wallpaperIndex' | 'wallpaperUpdatedAt'>): WallpaperInfo {
  const colors = WALLPAPER_PALETTES[data.wallpaperIndex % WALLPAPER_PALETTES.length];
  const active = data.settings.desktopWallpaper;
  return {
    active,
    url: active ? wallpaperSvg(colors, data.wallpaperIndex) : null,
    colors: [...colors],
    isLight: data.wallpaperIndex === 1,
    updatedAt: data.wallpaperUpdatedAt,
  };
}

function tab(partial: Partial<TabInfo> & { id: string; url: string }): TabInfo {
  const internal = partial.url.startsWith('virex://');
  return {
    title: '', favicon: null, loading: false, canGoBack: !internal, canGoForward: false, pinned: false, group: null,
    audio: false, zoom: 1, internal, error: null, createdAt: Date.now(), ...partial,
  };
}

export function seedMockData(now = Date.now()): MockData {
  const min = 60_000, hour = 3_600_000, day = 86_400_000;
  const settings: Settings = {
    ...defaultSettings(),
    onboardingDone: false,
    downloadDir: 'C:\\Users\\Dung\\Downloads',
  };

  const groups: TabGroup[] = [
    { id: 'g-work', name: 'Công việc', color: '#3366CC' },
    { id: 'g-study', name: 'Học tập', color: '#0F8B8D' },
  ];

  const tabs: TabInfo[] = [
    tab({ id: 't-google', url: 'https://www.google.com/', title: 'Google', pinned: true, canGoBack: false, createdAt: now - 5 * hour }),
    tab({ id: 't-vnexpress', url: 'https://vnexpress.net/', title: 'VNExpress - Tin tức Việt Nam', group: 'g-work', createdAt: now - 4.8 * hour }),
    tab({ id: 't-github', url: 'https://github.com/', title: 'GitHub · Nền tảng phát triển phần mềm', group: 'g-work', createdAt: now - 4.6 * hour }),
    tab({ id: 't-settings', url: 'virex://settings/appearance', title: '', internal: true, canGoBack: true, createdAt: now - 3 * hour }),
    tab({ id: 't-newtab', url: 'virex://newtab', title: '', internal: true, canGoBack: false, createdAt: now - 2 * hour }),
  ];

  const folders: BookmarkFolder[] = [
    { id: 'f-work', name: 'Công việc', createdAt: now - 40 * day },
    { id: 'f-study', name: 'Học tập', createdAt: now - 35 * day },
    { id: 'f-fun', name: 'Giải trí', createdAt: now - 30 * day },
  ];

  const bm = (id: string, title: string, url: string, folderId: string | null, ageDays: number): Bookmark =>
    ({ id, title, url, folderId, createdAt: now - ageDays * day });
  const bookmarks: Bookmark[] = [
    bm('b-1', 'VNExpress', 'https://vnexpress.net/', null, 28),
    bm('b-2', 'GitHub', 'https://github.com/', null, 27),
    bm('b-3', 'MDN Web Docs', 'https://developer.mozilla.org/vi/', null, 26),
    bm('b-4', 'Wikipedia tiếng Việt', 'https://vi.wikipedia.org/', null, 25),
    bm('b-5', 'Figma', 'https://www.figma.com/', null, 22),
    bm('b-6', 'YouTube', 'https://www.youtube.com/', null, 20),
    bm('b-7', 'Notion', 'https://www.notion.so/', 'f-work', 18),
    bm('b-8', 'Linear', 'https://linear.app/', 'f-work', 17),
    bm('b-9', 'Jira', 'https://www.atlassian.com/software/jira', 'f-work', 16),
    bm('b-10', 'Coursera', 'https://www.coursera.org/', 'f-study', 15),
    bm('b-11', 'freeCodeCamp', 'https://www.freecodecamp.org/', 'f-study', 14),
    bm('b-12', 'Hacker News', 'https://news.ycombinator.com/', 'f-study', 12),
    bm('b-13', 'Netflix', 'https://www.netflix.com/vn/', 'f-fun', 10),
    bm('b-14', 'Spotify', 'https://open.spotify.com/', 'f-fun', 9),
  ];

  const titles: [string, string][] = [
    ['VNExpress - Tin tức Việt Nam', 'https://vnexpress.net/'],
    ['GitHub', 'https://github.com/'],
    ['Tìm kiếm của Google', 'https://www.google.com/'],
    ['MDN Web Docs', 'https://developer.mozilla.org/vi/'],
    ['Wikipedia tiếng Việt', 'https://vi.wikipedia.org/'],
    ['YouTube', 'https://www.youtube.com/'],
    ['Figma', 'https://www.figma.com/'],
    ['Notion', 'https://www.notion.so/'],
    ['Stack Overflow', 'https://stackoverflow.com/'],
    ['Shopee Việt Nam', 'https://shopee.vn/'],
    ['Báo Tuổi Trẻ', 'https://tuoitre.vn/'],
    ['VnEconomy', 'https://vneconomy.vn/'],
    ['Coursera', 'https://www.coursera.org/'],
    ['freeCodeCamp', 'https://www.freecodecamp.org/'],
    ['Hacker News', 'https://news.ycombinator.com/'],
    ['Netflix', 'https://www.netflix.com/vn/'],
    ['Spotify', 'https://open.spotify.com/'],
    ['Tiki', 'https://tiki.vn/'],
    ['Lazada Việt Nam', 'https://www.lazada.vn/'],
    ['ChatGPT', 'https://chatgpt.com/'],
    ['Gmail', 'https://mail.google.com/'],
    ['Google Maps', 'https://www.google.com/maps'],
    ['DuckDuckGo', 'https://duckduckgo.com/'],
    ['Brave Search', 'https://search.brave.com/'],
  ];
  // Thời điểm truy cập: hôm nay (5), hôm qua (5), tuần này (6), cũ hơn (8)
  const offsets: number[] = [
    12 * min, 48 * min, 95 * min, 150 * min, 220 * min,
    day + 3 * hour, day + 6 * hour, day + 9 * hour, day + 14 * hour, day + 20 * hour,
    2 * day + 2 * hour, 3 * day + 4 * hour, 4 * day + 1 * hour, 5 * day + 7 * hour, 6 * day + 2 * hour, 6 * day + 9 * hour,
    9 * day, 12 * day, 16 * day, 21 * day, 27 * day, 34 * day, 45 * day, 60 * day,
  ];
  const history: HistoryEntry[] = titles.map(([title, url], i) => ({
    id: 'h-' + (i + 1),
    url,
    title,
    visitedAt: now - offsets[i % offsets.length],
  }));

  const downloads: DownloadItem[] = [
    {
      id: 'd-1', fileName: 'virex-setup-2.0.0.exe', path: 'C:\\Users\\Dung\\Downloads\\virex-setup-2.0.0.exe',
      url: 'https://github.com/virex-browser/releases/download/v2.0.0/virex-setup-2.0.0.exe',
      received: 52_400_000, total: 84_200_000, state: 'progress', startedAt: now - 40_000, completedAt: null,
      speed: 4_200_000,
      mime: 'application/vnd.microsoft.portable-executable',
    },
    {
      id: 'd-2', fileName: 'Bao-cao-quy-4-2026.pdf', path: 'C:\\Users\\Dung\\Downloads\\Bao-cao-quy-4-2026.pdf',
      url: 'https://example.com/files/bao-cao-quy-4-2026.pdf',
      received: 1_920_000, total: 4_800_000, state: 'paused', startedAt: now - 3 * hour, completedAt: null,
      speed: 0,
      mime: 'application/pdf',
    },
    {
      id: 'd-3', fileName: 'anh-nen-desktop-4k.jpg', path: 'C:\\Users\\Dung\\Downloads\\anh-nen-desktop-4k.jpg',
      url: 'https://images.example.com/wallpapers/anh-nen-desktop-4k.jpg',
      received: 9_437_184, total: 9_437_184, state: 'done', startedAt: now - day, completedAt: now - day + 95_000,
      speed: 0,
      mime: 'image/jpeg',
    },
    {
      id: 'd-4', fileName: 'hop-dong-mau-2026.docx', path: 'C:\\Users\\Dung\\Downloads\\hop-dong-mau-2026.docx',
      url: 'https://example.com/docs/hop-dong-mau-2026.docx',
      received: 284_672, total: 284_672, state: 'done', startedAt: now - 3 * day, completedAt: now - 3 * day + 12_000,
      speed: 0,
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
    {
      id: 'd-5', fileName: 'video-huong-dan-su-dung.mp4', path: 'C:\\Users\\Dung\\Downloads\\video-huong-dan-su-dung.mp4',
      url: 'https://cdn.example.com/videos/video-huong-dan-su-dung.mp4',
      received: 14_200_000, total: -1, state: 'cancelled', startedAt: now - 5 * day, completedAt: null,
      speed: 0,
      mime: 'video/mp4',
    },
    {
      id: 'd-6', fileName: 'tai-lieu-thiet-ke.zip', path: 'C:\\Users\\Dung\\Downloads\\tai-lieu-thiet-ke.zip',
      url: 'https://example.com/files/tai-lieu-thiet-ke.zip',
      received: 3_100_000, total: 12_800_000, state: 'interrupted', startedAt: now - 6 * day, completedAt: null,
      speed: 0,
      mime: 'application/zip',
    },
  ];

  const frequent: FreqSite[] = [
    { url: 'https://vnexpress.net/', title: 'VNExpress', count: 42, favicon: null },
    { url: 'https://github.com/', title: 'GitHub', count: 37, favicon: null },
    { url: 'https://www.youtube.com/', title: 'YouTube', count: 29, favicon: null },
    { url: 'https://vi.wikipedia.org/', title: 'Wikipedia tiếng Việt', count: 21, favicon: null },
    { url: 'https://www.figma.com/', title: 'Figma', count: 18, favicon: null },
    { url: 'https://stackoverflow.com/', title: 'Stack Overflow', count: 15, favicon: null },
    { url: 'https://shopee.vn/', title: 'Shopee', count: 12, favicon: null },
    { url: 'https://developer.mozilla.org/vi/', title: 'MDN Web Docs', count: 9, favicon: null },
  ];

  const permissions: PermissionEntry[] = [
    { origin: 'https://meet.google.com', permissions: { camera: 'allow', microphone: 'allow', notifications: 'deny' }, updatedAt: now - 2 * day },
    { origin: 'https://vnexpress.net', permissions: { notifications: 'deny' }, updatedAt: now - 5 * day },
    { origin: 'https://www.google.com', permissions: { geolocation: 'allow' }, updatedAt: now - 9 * day },
  ];

  return {
    settings,
    tabs,
    activeTabId: 't-newtab',
    groups,
    closedStack: [],
    closedCount: 0,
    bookmarks,
    folders,
    history,
    downloads,
    frequent,
    permissions,
    wallpaperIndex: 0,
    wallpaperUpdatedAt: now,
    appliedHwAccel: true,
  };
}
