// Tiện ích Win32 dùng chung: clipboard, hộp thoại tệp, thư mục, shell, hộp thông báo.
use std::ffi::c_void;
use std::path::PathBuf;
use std::sync::atomic::{AtomicIsize, Ordering};
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::System::Com::CoTaskMemFree;
use windows_sys::Win32::System::DataExchange::*;
use windows_sys::Win32::System::Memory::*;
use windows_sys::Win32::UI::Controls::Dialogs::*;
use windows_sys::Win32::UI::Shell::*;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

pub static MAIN_HWND: AtomicIsize = AtomicIsize::new(0);
pub static SHELL_HWND: AtomicIsize = AtomicIsize::new(0);

pub fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn hwnd(v: isize) -> HWND {
    v as HWND
}

/// Cửa sổ ứng dụng (main hoặc shell) có đang là cửa sổ foreground không.
pub fn foreground_is_ours() -> bool {
    let fg = unsafe { GetForegroundWindow() } as isize;
    let m = MAIN_HWND.load(Ordering::Relaxed);
    let s = SHELL_HWND.load(Ordering::Relaxed);
    fg != 0 && (fg == m || (s != 0 && fg == s))
}

// ---------------------------------------------------------------------------
// Clipboard
// ---------------------------------------------------------------------------

const CF_UNICODETEXT_VAL: u32 = 13;

pub fn clipboard_set(text: &str) {
    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return;
        }
        EmptyClipboard();
        let w = wide(text);
        let bytes = w.len() * 2;
        let h = GlobalAlloc(GMEM_MOVEABLE, bytes);
        if !h.is_null() {
            let p = GlobalLock(h) as *mut u8;
            if !p.is_null() {
                std::ptr::copy_nonoverlapping(w.as_ptr() as *const u8, p, bytes);
                GlobalUnlock(h);
                SetClipboardData(CF_UNICODETEXT_VAL, h);
            }
        }
        CloseClipboard();
    }
}

pub fn clipboard_get() -> String {
    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return String::new();
        }
        let mut out = String::new();
        let h = GetClipboardData(CF_UNICODETEXT_VAL);
        if !h.is_null() {
            let p = GlobalLock(h) as *const u16;
            if !p.is_null() {
                let mut len = 0usize;
                while *p.add(len) != 0 && len < 1_000_000 {
                    len += 1;
                }
                out = String::from_utf16_lossy(std::slice::from_raw_parts(p, len));
                GlobalUnlock(h);
            }
        }
        CloseClipboard();
        out
    }
}

// ---------------------------------------------------------------------------
// Hộp thoại chọn tệp
// ---------------------------------------------------------------------------

fn build_filter(filters: &[(&str, &str)]) -> Vec<u16> {
    let mut out: Vec<u16> = Vec::new();
    for (desc, pattern) in filters {
        out.extend(wide(desc));
        out.pop();
        out.push(0);
        out.extend(wide(pattern));
        out.pop();
        out.push(0);
    }
    out.push(0);
    out
}

/// Hộp thoại mở/lưu tệp chuẩn Windows. `filters`: danh sách (mô tả, mẫu ví dụ "*.json;*.html").
pub fn file_dialog(
    owner: HWND,
    title: &str,
    filters: &[(&str, &str)],
    save: bool,
    default_name: &str,
    default_ext: &str,
) -> Option<PathBuf> {
    unsafe {
        let mut ofn: OPENFILENAMEW = std::mem::zeroed();
        let mut file_buf = vec![0u16; 4096];
        if !default_name.is_empty() {
            let w: Vec<u16> = default_name.encode_utf16().collect();
            let n = w.len().min(file_buf.len() - 1);
            file_buf[..n].copy_from_slice(&w[..n]);
        }
        let filter = build_filter(filters);
        let title_w = wide(title);
        let ext_w = wide(default_ext);

        ofn.lStructSize = std::mem::size_of::<OPENFILENAMEW>() as u32;
        ofn.hwndOwner = owner;
        ofn.lpstrFilter = filter.as_ptr();
        ofn.nFilterIndex = 1;
        ofn.lpstrFile = file_buf.as_mut_ptr();
        ofn.nMaxFile = file_buf.len() as u32;
        ofn.lpstrTitle = title_w.as_ptr();
        if !default_ext.is_empty() {
            ofn.lpstrDefExt = ext_w.as_ptr();
        }
        ofn.Flags = OFN_EXPLORER
            | OFN_PATHMUSTEXIST
            | OFN_NOCHANGEDIR
            | OFN_HIDEREADONLY
            | if save { OFN_OVERWRITEPROMPT | OFN_NOREADONLYRETURN } else { OFN_FILEMUSTEXIST };

        let ok = if save { GetSaveFileNameW(&mut ofn) } else { GetOpenFileNameW(&mut ofn) };
        if ok == 0 {
            return None;
        }
        let len = file_buf.iter().position(|&c| c == 0).unwrap_or(0);
        if len == 0 {
            return None;
        }
        Some(PathBuf::from(String::from_utf16_lossy(&file_buf[..len])))
    }
}

/// Hộp thoại chọn thư mục (SHBrowseForFolder).
pub fn pick_folder(owner: HWND, title: &str) -> Option<PathBuf> {
    unsafe {
        let title_w = wide(title);
        let mut display = [0u16; 260];
        let mut bi: BROWSEINFOW = std::mem::zeroed();
        bi.hwndOwner = owner;
        bi.pszDisplayName = display.as_mut_ptr();
        bi.lpszTitle = title_w.as_ptr();
        bi.ulFlags = BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE | BIF_EDITBOX;
        let pidl = SHBrowseForFolderW(&bi);
        if pidl.is_null() {
            return None;
        }
        let mut path = [0u16; 1024];
        let ok = SHGetPathFromIDListW(pidl, path.as_mut_ptr());
        CoTaskMemFree(pidl as *const c_void);
        if ok == 0 {
            return None;
        }
        let len = path.iter().position(|&c| c == 0).unwrap_or(0);
        if len == 0 {
            return None;
        }
        Some(PathBuf::from(String::from_utf16_lossy(&path[..len])))
    }
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

pub fn shell_open_path(path: &str) -> bool {
    let op = wide("open");
    let file = wide(path);
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), op.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    r as isize > 32
}

pub fn reveal_in_explorer(path: &str) -> bool {
    let p = std::path::Path::new(path);
    if p.is_file() {
        let arg = format!("/select,\"{}\"", path);
        let exe = wide("explorer.exe");
        let args = wide(&arg);
        let r = unsafe { ShellExecuteW(std::ptr::null_mut(), std::ptr::null(), exe.as_ptr(), args.as_ptr(), std::ptr::null(), SW_SHOWNORMAL) };
        r as isize > 32
    } else {
        open_folder(path)
    }
}

pub fn open_folder(dir: &str) -> bool {
    let exe = wide("explorer.exe");
    let args = wide(&format!("\"{}\"", dir));
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), std::ptr::null(), exe.as_ptr(), args.as_ptr(), std::ptr::null(), SW_SHOWNORMAL) };
    r as isize > 32
}

// ---------------------------------------------------------------------------
// MessageBox
// ---------------------------------------------------------------------------

pub fn message_box_yes_no(owner: HWND, text: &str, title: &str) -> bool {
    let t = wide(text);
    let c = wide(title);
    let r = unsafe { MessageBoxW(owner, t.as_ptr(), c.as_ptr(), MB_YESNO | MB_ICONQUESTION | MB_SETFOREGROUND | MB_TOPMOST) };
    r == IDYES
}

pub fn message_box_info(owner: HWND, text: &str, title: &str) {
    let t = wide(text);
    let c = wide(title);
    unsafe {
        MessageBoxW(owner, t.as_ptr(), c.as_ptr(), MB_OK | MB_ICONINFORMATION | MB_SETFOREGROUND | MB_TOPMOST);
    }
}
