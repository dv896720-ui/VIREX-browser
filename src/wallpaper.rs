// Hình nền desktop Windows thật: đọc đường dẫn từ Windows, giải mã, trích màu chủ đạo, cung cấp ảnh cho UI.
use crate::model::*;
use crate::state::{AppState, WallpaperRt, st, with_state};
use crate::winutil::wide;
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;
use windows_sys::Win32::System::Registry::*;
use windows_sys::Win32::UI::WindowsAndMessaging::SystemParametersInfoW;

const SPI_GETDESKWALLPAPER: u32 = 0x0073;

/// Đường dẫn ảnh nền desktop hiện tại (registry WallPaper / SystemParametersInfo, kèm fallback ảnh transcoded).
pub fn detect_wallpaper_path() -> Option<PathBuf> {
    unsafe {
        let mut buf = [0u16; 1024];
        let ok = SystemParametersInfoW(SPI_GETDESKWALLPAPER, buf.len() as u32, buf.as_mut_ptr() as *mut _, 0);
        if ok != 0 {
            let len = buf.iter().position(|&c| c == 0).unwrap_or(0);
            if len > 0 {
                let s = String::from_utf16_lossy(&buf[..len]);
                let p = PathBuf::from(&s);
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }
    // Fallback: ảnh Windows đã chuyển mã (thường gặp khi dùng ảnh trong Slideshow / Spotlight)
    let appdata = std::env::var("APPDATA").unwrap_or_default();
    let themes = PathBuf::from(&appdata).join("Microsoft").join("Windows").join("Themes");
    let transcoded = themes.join("TranscodedWallpaper");
    if transcoded.is_file() {
        return Some(transcoded);
    }
    let cached = themes.join("CachedFiles");
    if let Ok(rd) = std::fs::read_dir(&cached) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

/// Chế độ tối của Windows (AppsUseLightTheme).
pub fn system_dark_mode() -> bool {
    unsafe {
        let sub = wide("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");
        let mut hkey: HKEY = std::ptr::null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, sub.as_ptr(), 0, KEY_READ, &mut hkey) == 0 {
            let val = wide("AppsUseLightTheme");
            let mut data: u32 = 1;
            let mut len = 4u32;
            let mut ty = 0u32;
            let r = RegQueryValueExW(hkey, val.as_ptr(), std::ptr::null(), &mut ty, &mut data as *mut u32 as *mut u8, &mut len);
            RegCloseKey(hkey);
            if r == 0 {
                return data == 0;
            }
        }
    }
    false
}

fn file_mtime(p: &std::path::Path) -> u64 {
    std::fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn rgb_to_hex(r: u8, g: u8, b: u8) -> String {
    format!("#{:02X}{:02X}{:02X}", r, g, b)
}

fn lum(r: u8, g: u8, b: u8) -> f64 {
    (0.2126 * r as f64 + 0.7152 * g as f64 + 0.0722 * b as f64) / 255.0
}

fn clamp_u8(v: f64) -> u8 {
    v.round().clamp(0.0, 255.0) as u8
}

fn shade(r: u8, g: u8, b: u8, factor: f64) -> (u8, u8, u8) {
    (clamp_u8(r as f64 * factor), clamp_u8(g as f64 * factor), clamp_u8(b as f64 * factor))
}

/// Trích 2..4 màu chủ đạo (sắp xếp sáng → tối) + đo độ sáng trung bình của ảnh.
pub fn extract_palette(img: &image::DynamicImage) -> (Vec<String>, bool) {
    let small = img.resize(48, 48, image::imageops::FilterType::Triangle).to_rgb8();
    let (mut sum_l, mut n) = (0f64, 0u64);
    // gom cụm màu lượng tử 5 bit/kênh
    let mut clusters: HashMap<u32, (u64, u64, u64, u64)> = HashMap::new();
    for p in small.pixels() {
        let (r, g, b) = (p.0[0], p.0[1], p.0[2]);
        sum_l += lum(r, g, b);
        n += 1;
        let key = ((r as u32 >> 3) << 10) | ((g as u32 >> 3) << 5) | (b as u32 >> 3);
        let e = clusters.entry(key).or_insert((0, 0, 0, 0));
        e.0 += 1;
        e.1 += r as u64;
        e.2 += g as u64;
        e.3 += b as u64;
    }
    let avg_l = if n > 0 { sum_l / n as f64 } else { 0.5 };
    let is_light = avg_l > 0.56;

    let mut list: Vec<(u64, u8, u8, u8)> = clusters
        .into_values()
        .map(|(c, sr, sg, sb)| (c, (sr / c) as u8, (sg / c) as u8, (sb / c) as u8))
        .collect();
    list.sort_by(|a, b| b.0.cmp(&a.0));

    let mut picked: Vec<(u8, u8, u8)> = Vec::new();
    let total: u64 = list.iter().map(|x| x.0).sum::<u64>().max(1);
    for (count, r, g, b) in &list {
        // bỏ qua các cụm quá hiếm (<1.2%)
        if *count * 1000 < total * 12 && !picked.is_empty() {
            continue;
        }
        let distinct = picked.iter().all(|&(pr, pg, pb)| {
            let d = (r.abs_diff(pr) as i32).pow(2) + (g.abs_diff(pg) as i32).pow(2) + (b.abs_diff(pb) as i32).pow(2);
            d > 70 * 70
        });
        if distinct {
            picked.push((*r, *g, *b));
            if picked.len() >= 4 {
                break;
            }
        }
    }
    if picked.is_empty() {
        picked.push((51, 102, 204));
    }
    // đảm bảo tối thiểu 2 màu: thêm biến thể sáng/tối
    let base = picked[0];
    if picked.len() < 2 {
        if lum(base.0, base.1, base.2) > 0.5 {
            picked.push(shade(base.0, base.1, base.2, 0.62));
        } else {
            picked.push(shade(base.0, base.1, base.2, 1.35));
        }
    }
    if picked.len() < 3 {
        let b0 = picked[0];
        picked.push(shade(b0.0, b0.1, b0.2, 0.45));
    }

    let mut hex: Vec<(f64, String)> = picked
        .into_iter()
        .map(|(r, g, b)| (lum(r, g, b), rgb_to_hex(r, g, b)))
        .collect();
    // sắp xếp sáng → tối
    hex.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut colors: Vec<String> = hex.into_iter().map(|x| x.1).collect();
    colors.dedup();
    if colors.len() < 2 {
        colors.push("#1B2A4A".into());
    }
    (colors, is_light)
}

fn fallback_colors(accent: &str) -> Vec<String> {
    vec![accent.to_ascii_uppercase(), "#1B2A4A".into()]
}

struct WallpaperComputed {
    rt: WallpaperRt,
    changed: bool,
}

fn compute_wallpaper(
    want: bool,
    accent: &str,
    path: Option<&std::path::Path>,
    current: &WallpaperRt,
    force: bool,
) -> WallpaperComputed {
    let new_path_str = path.map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    let mtime = path.map(file_mtime).unwrap_or(0);
    let file_changed = new_path_str != current.file_path || mtime != current.file_mtime;
    let mut rt = current.clone();

    if !force && !file_changed {
        let mut changed = false;
        let want_active = want && !rt.bytes.is_empty();
        if rt.info.active != want_active {
            rt.info.active = want_active;
            rt.info.url = if want_active {
                Some(format!("virex://wallpaper/current?v={}", rt.info.updated_at))
            } else {
                None
            };
            changed = true;
        }
        if rt.info.colors.is_empty() {
            rt.info.colors = fallback_colors(accent);
            changed = true;
        }
        rt.last_check_ms = now_ms();
        return WallpaperComputed { rt, changed };
    }

    rt.file_path = new_path_str;
    rt.file_mtime = mtime;
    let mut bytes = Vec::new();
    let mut mime = String::new();
    let mut colors = fallback_colors(accent);
    let mut is_light = false;
    let mut got_image = false;

    if let Some(p) = path {
        if let Ok(b) = std::fs::read(p) {
            let fmt = image::guess_format(&b).ok();
            if let Some(fmt) = fmt {
                mime = match fmt {
                    image::ImageFormat::Jpeg => "image/jpeg",
                    image::ImageFormat::Png => "image/png",
                    image::ImageFormat::Bmp => "image/bmp",
                    image::ImageFormat::WebP => "image/webp",
                    image::ImageFormat::Gif => "image/gif",
                    _ => "application/octet-stream",
                }
                .to_string();
            }
            match image::load_from_memory(&b) {
                Ok(img) => {
                    let (c, l) = extract_palette(&img);
                    colors = c;
                    is_light = l;
                    if matches!(
                        fmt,
                        Some(image::ImageFormat::Jpeg)
                            | Some(image::ImageFormat::Png)
                            | Some(image::ImageFormat::Bmp)
                            | Some(image::ImageFormat::WebP)
                            | Some(image::ImageFormat::Gif)
                    ) {
                        bytes = b;
                        if mime.is_empty() {
                            mime = "image/jpeg".into();
                        }
                        got_image = true;
                    }
                }
                Err(e) => {
                    eprintln!("[virex] cannot decode wallpaper: {e}");
                }
            }
        }
    }

    rt.bytes = if got_image { bytes } else { Vec::new() };
    rt.mime = mime;
    let has_img = !rt.bytes.is_empty();
    if !has_img {
        colors = fallback_colors(accent);
        is_light = false;
    }
    let changed = file_changed || force || rt.info.colors != colors || rt.info.updated_at == 0;
    rt.info = WallpaperInfo {
        active: want && has_img,
        url: if want && has_img {
            Some(format!("virex://wallpaper/current?v={}", now_ms()))
        } else {
            None
        },
        colors,
        is_light,
        updated_at: if changed { now_ms() } else { rt.info.updated_at },
    };
    rt.last_check_ms = now_ms();
    WallpaperComputed { rt, changed }
}

/// Reload wallpaper on a worker thread so CEF/UI is not blocked by image decode.
pub fn refresh_wallpaper_async() {
    std::thread::spawn(|| {
        let (want, accent, current) = {
            let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
            (g.data.settings.desktop_wallpaper, g.data.settings.accent.clone(), g.wp.clone())
        };
        let path = detect_wallpaper_path();
        let computed = compute_wallpaper(want, &accent, path.as_deref(), &current, true);
        if computed.changed {
            with_state(|s| {
                s.wp = computed.rt;
                s.emit_wallpaper();
            });
        }
    });
}

/// Reload wallpaper synchronously when the caller must block until it is ready.
pub fn refresh_wallpaper(st: &mut AppState, force: bool) -> bool {
    let path = detect_wallpaper_path();
    let computed = compute_wallpaper(
        st.data.settings.desktop_wallpaper,
        &st.data.settings.accent,
        path.as_deref(),
        &st.wp,
        force,
    );
    st.wp = computed.rt;
    computed.changed
}

/// Kiểm tra nhanh (chỉ stat tệp) xem hình nền desktop có đổi không — dùng cho timer.
pub fn poll_wallpaper(st: &mut AppState) {
    let path = detect_wallpaper_path();
    let (p, m) = match &path {
        Some(p) => (p.to_string_lossy().to_string(), file_mtime(p)),
        None => (String::new(), 0),
    };
    if p != st.wp.file_path || m != st.wp.file_mtime {
        if refresh_wallpaper(st, false) {
            st.emit_wallpaper();
        }
    } else if st.wp.info.colors.is_empty() || (st.data.settings.desktop_wallpaper && !st.wp.info.active && !st.wp.bytes.is_empty()) {
        if refresh_wallpaper(st, true) {
            st.emit_wallpaper();
        }
    }
}
