// Nhúng biểu tượng VIREX (assets/branding/icons/icon.ico) vào tài nguyên Win32 của virex.exe
// để Explorer / thanh tác vụ / thanh tiêu đề hiển thị đúng icon ứng dụng.
use std::path::PathBuf;
use std::process::Command;

fn find_rc() -> Option<PathBuf> {
    if let Ok(p) = std::env::var("RC_EXE") {
        let p = PathBuf::from(p);
        if p.is_file() {
            return Some(p);
        }
    }
    let kits = PathBuf::from(r"C:\Program Files (x86)\Windows Kits\10\bin");
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(vers) = std::fs::read_dir(&kits) {
        for v in vers.flatten() {
            let rc = v.path().join("x64").join("rc.exe");
            if rc.is_file() {
                candidates.push(rc);
            }
        }
    }
    // Ưu tiên SDK mới nhất
    candidates.sort_by(|a, b| b.as_os_str().cmp(a.as_os_str()));
    candidates.into_iter().next()
}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=assets/branding/icons/icon.ico");

    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let ico = manifest.join("assets").join("branding").join("icons").join("icon.ico");
    if !ico.is_file() {
        panic!("[virex] thiếu file icon: {}", ico.display());
    }
    let Some(rc) = find_rc() else {
        panic!("[virex] không tìm thấy rc.exe của Windows SDK");
    };

    let out = PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR"));
    let rc_file = out.join("virex_icon.rc");
    let ico_path = ico.to_string_lossy().replace('\\', "/");
    // ID 1 = IDI_APPLICATION; LoadIconW(hinst, IDI_APPLICATION) sẽ nạp icon này.
    std::fs::write(&rc_file, format!("1 ICON \"{}\"\r\n", ico_path))
        .expect("[virex] không ghi được file .rc");

    let res_file = out.join("virex_icon.res");
    let status = Command::new(&rc)
        .arg("/nologo")
        .arg("/fo")
        .arg(&res_file)
        .arg(&rc_file)
        .status()
        .expect("[virex] không chạy được rc.exe");
    assert!(status.success(), "[virex] rc.exe biên dịch icon thất bại");
    println!("cargo:rustc-link-arg={}", res_file.display());
}
