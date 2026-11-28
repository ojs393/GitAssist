//! Resolve a macOS `.app` / project icon for a working-copy path and cache a PNG.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::SystemTime;

use gitassist_gateway::Paths;

/// Desktop.app name candidates derived from a repo folder name (no machine-specific list).
fn desktop_aliases(repo_name: &str) -> Vec<String> {
    let n = repo_name.trim();
    if n.is_empty() {
        return Vec::new();
    }
    let lower = n.to_ascii_lowercase().replace(['_', ' '], "-");
    let spaced = lower.replace('-', " ");
    let mut out = vec![
        n.to_string(),
        spaced.clone(),
        title_case_words(&spaced),
        lower.replace('-', ""),
    ];
    // Drop common suffixes so `my-app-mstr` still finds `My App.app`.
    for suffix in ["-mstr", "-master", "-main", "-web", "-app", "-desktop"] {
        if let Some(base) = lower.strip_suffix(suffix) {
            if !base.is_empty() {
                let base_spaced = base.replace('-', " ");
                out.push(base_spaced.clone());
                out.push(title_case_words(&base_spaced));
            }
        }
    }
    out.sort();
    out.dedup();
    out
}

fn title_case_words(s: &str) -> String {
    s.split_whitespace()
        .map(|w| {
            let mut c = w.chars();
            match c.next() {
                None => String::new(),
                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn mtime(p: &Path) -> Option<SystemTime> {
    fs::metadata(p).ok()?.modified().ok()
}

fn candidate_apps(home: &Path, repo: &Path, name: &str) -> Vec<PathBuf> {
    let mut apps = Vec::new();
    let desktop = home.join("Desktop");
    let applications = home.join("Applications");
    for alias in desktop_aliases(name) {
        for root in [&desktop, &applications] {
            apps.push(root.join(format!("{alias}.app")));
        }
    }
    // Bundles living inside the repo (or next to it).
    for alias in desktop_aliases(name) {
        apps.push(repo.join(format!("{alias}.app")));
        apps.push(repo.join("desktop").join(format!("{alias}.app")));
        apps.push(repo.join("macos").join(format!("{alias}.app")));
        if let Some(parent) = repo.parent() {
            apps.push(parent.join(format!("{alias}.app")));
        }
    }
    apps
}

fn icon_in_app(app: &Path) -> Option<PathBuf> {
    let res = app.join("Contents/Resources");
    if !res.is_dir() {
        return None;
    }
    let plist = app.join("Contents/Info.plist");
    if let Ok(out) = Command::new("/usr/bin/plutil")
        .args(["-extract", "CFBundleIconFile", "raw", "-o", "-", &plist.to_string_lossy()])
        .output()
    {
        if out.status.success() {
            let mut name = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !name.is_empty() {
                if !name.ends_with(".icns") && !name.ends_with(".png") {
                    let icns = res.join(format!("{name}.icns"));
                    let png = res.join(format!("{name}.png"));
                    if icns.is_file() {
                        return Some(icns);
                    }
                    if png.is_file() {
                        return Some(png);
                    }
                    name.push_str(".icns");
                }
                let p = res.join(&name);
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }
    for cand in [
        "AppIcon.png",
        "icon.png",
        "AppIcon.icns",
        "icon.icns",
        "AppIcon.icns",
    ] {
        let p = res.join(cand);
        if p.is_file() {
            return Some(p);
        }
    }
    // First .icns / large png in Resources.
    let mut best: Option<PathBuf> = None;
    if let Ok(rd) = fs::read_dir(&res) {
        for e in rd.flatten() {
            let p = e.path();
            let name = p.file_name()?.to_string_lossy().to_ascii_lowercase();
            if name.ends_with(".icns") || name == "icon.png" || name == "appicon.png" {
                best = Some(p);
                break;
            }
        }
    }
    best
}

fn icon_in_repo(repo: &Path) -> Option<PathBuf> {
    let rels = [
        "docs/assets/logo.png",
        "docs/assets/app-icon.png",
        "docs/assets/icon.png",
        "resources/icon.png",
        "build/icon.png",
        "app-icon.png",
        "icon.png",
        "assets/icon.png",
        "desktop/icons/AppIcon.icns",
        "dist/icons/icon-256.png",
        "dist/icons/icon-192.png",
        "extensions/chromium/icons/icon-128.png",
    ];
    for r in rels {
        let p = repo.join(r);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

fn cache_dir(paths: &Paths) -> PathBuf {
    let d = paths.data_dir.join("app-icons");
    let _ = fs::create_dir_all(&d);
    gitassist_gateway::secure::lock_dir(&d);
    d
}

fn cache_key(repo: &Path) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut h = DefaultHasher::new();
    repo.to_string_lossy().hash(&mut h);
    format!("{:016x}.png", h.finish())
}

fn render_to_png(src: &Path, dest: &Path) -> bool {
    if let Some(parent) = dest.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext == "png" {
        return fs::copy(src, dest).is_ok();
    }
    // sips converts .icns → png on macOS.
    Command::new("/usr/bin/sips")
        .args(["-s", "format", "png", "--out"])
        .arg(dest)
        .arg(src)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .is_some()
        && dest.is_file()
}

fn find_source(home: &Path, repo: &Path) -> Option<PathBuf> {
    let name = repo.file_name()?.to_string_lossy().into_owned();
    for app in candidate_apps(home, repo, &name) {
        if app.is_dir() {
            if let Some(icon) = icon_in_app(&app) {
                return Some(icon);
            }
        }
    }
    // Loose Desktop match: strip spaces/case.
    let desktop = home.join("Desktop");
    if let Ok(rd) = fs::read_dir(desktop) {
        let want = name.to_ascii_lowercase().replace(['_', '-', ' '], "");
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("app") {
                continue;
            }
            let stem = p
                .file_stem()
                .map(|s| s.to_string_lossy().to_ascii_lowercase().replace(['_', '-', ' '], ""))
                .unwrap_or_default();
            if stem == want || stem.contains(&want) || want.contains(&stem) {
                if let Some(icon) = icon_in_app(&p) {
                    return Some(icon);
                }
            }
        }
    }
    icon_in_repo(repo)
}

/// Ensure a PNG cache exists for this repo; return absolute path when available.
/// Re-checks Desktop / in-repo icons every call so a newly added `.app` shows up
/// on the next Overview refresh without waiting for a restart.
pub fn resolve_icon_png(paths: &Paths, home: &Path, repo: &Path) -> Option<PathBuf> {
    let src = find_source(home, repo)?;
    let dest = cache_dir(paths).join(cache_key(repo));
    let needs = match (mtime(&src), mtime(&dest)) {
        (Some(s), Some(d)) => s > d || fs::metadata(&dest).map(|m| m.len()).unwrap_or(0) == 0,
        _ => true,
    };
    if needs && !render_to_png(&src, &dest) {
        return None;
    }
    dest.is_file().then_some(dest)
}

/// data:image/png;base64,… for the UI (empty string when none).
pub fn icon_data_url(paths: &Paths, home: &Path, repo: &Path) -> Option<String> {
    let png = resolve_icon_png(paths, home, repo)?;
    let bytes = fs::read(png).ok()?;
    let b64 = base64_encode(&bytes);
    Some(format!("data:image/png;base64,{b64}"))
}

fn base64_encode(data: &[u8]) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(T[((n >> 18) & 63) as usize] as char);
        out.push(T[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            T[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            T[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

/// Refresh icons for every known repo (startup). Returns how many PNGs were written/updated.
pub fn refresh_all(paths: &Paths, home: &Path) -> usize {
    let map = gitassist_gateway::registry::load(paths);
    let mut n = 0;
    for rec in map.values() {
        let repo = Path::new(&rec.path);
        if let Some(src) = find_source(home, repo) {
            let dest = cache_dir(paths).join(cache_key(repo));
            let needs = match (mtime(&src), mtime(&dest)) {
                (Some(s), Some(d)) => s > d || !dest.is_file(),
                _ => true,
            };
            if needs && render_to_png(&src, &dest) {
                n += 1;
            }
        }
    }
    n
}
