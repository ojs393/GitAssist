//! Path guards for Tauri IPC: reject junk before we hand strings to git.

use std::path::{Component, Path, PathBuf};

/// Hard ceiling for any path string accepted from the UI.
pub const MAX_PATH_CHARS: usize = 4096;
/// Cap batch repo probes so a crafted IPC call cannot spawn unbounded work.
pub const MAX_REPO_BATCH: usize = 40;
/// Parallel git probes per batch (still capped by MAX_REPO_BATCH).
pub const MAX_REPO_THREADS: usize = 8;

/// Expand `~/…` and reject dangerous / absurd paths from the webview.
pub fn expand(p: &str) -> Result<PathBuf, String> {
    let p = p.trim();
    if p.is_empty() {
        return Err("path is empty".into());
    }
    if p.len() > MAX_PATH_CHARS {
        return Err("path is too long".into());
    }
    if p.contains('\0') {
        return Err("path contains a null byte".into());
    }
    // Reject UNC / protocol-looking network forms on this IPC surface.
    if p.starts_with("//") || p.starts_with("\\\\") {
        return Err("network paths are not allowed".into());
    }

    let raw = match (p.strip_prefix("~/"), directories::BaseDirs::new()) {
        (Some(rest), Some(b)) => {
            if rest.contains('\0') {
                return Err("path contains a null byte".into());
            }
            b.home_dir().join(rest)
        }
        (Some(_), None) => return Err("home directory is unavailable".into()),
        _ => PathBuf::from(p),
    };

    // Only absolute paths after expansion — relative IPC paths are too easy to misuse.
    if !raw.is_absolute() {
        return Err("path must be absolute".into());
    }

    let cleaned = lexical_clean(&raw);
    if !cleaned.is_absolute() {
        return Err("path escapes the filesystem root".into());
    }
    Ok(cleaned)
}

/// Lexically resolve `.` and `..` without touching the filesystem.
fn lexical_clean(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in path.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                // Never pop the root prefix (e.g. `/` or `C:\`).
                match out.components().next_back() {
                    Some(Component::RootDir) | Some(Component::Prefix(_)) | None => {}
                    Some(_) => {
                        out.pop();
                    }
                }
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Keep only the first `MAX_REPO_BATCH` paths and expand each safely.
pub fn expand_repo_batch(paths_in: Vec<String>) -> Result<Vec<(String, PathBuf)>, String> {
    let mut out = Vec::new();
    for p in paths_in.into_iter().take(MAX_REPO_BATCH) {
        let path = expand(&p)?;
        out.push((p, path));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_and_null() {
        assert!(expand("").is_err());
        assert!(expand("   ").is_err());
        assert!(expand("a\0b").is_err());
    }

    #[test]
    fn rejects_absurd_length() {
        let s = "a".repeat(MAX_PATH_CHARS + 1);
        assert!(expand(&s).is_err());
    }

    #[test]
    fn accepts_normal_absolute() {
        let p = expand("/tmp/repo").unwrap();
        assert_eq!(p, PathBuf::from("/tmp/repo"));
    }

    #[test]
    fn cleans_dotdot_under_absolute() {
        let p = expand("/tmp/a/../b").unwrap();
        assert_eq!(p, PathBuf::from("/tmp/b"));
    }

    #[test]
    fn rejects_relative() {
        assert!(expand("relative/repo").is_err());
        assert!(expand("../escape").is_err());
    }

    #[test]
    fn batch_caps_at_max() {
        let many: Vec<String> = (0..MAX_REPO_BATCH + 10)
            .map(|i| format!("/tmp/r{i}"))
            .collect();
        let got = expand_repo_batch(many).unwrap();
        assert_eq!(got.len(), MAX_REPO_BATCH);
    }

    #[test]
    fn rejects_unc_style() {
        assert!(expand("//evil/share").is_err());
    }

    #[test]
    fn cannot_escape_root_with_dotdot() {
        let p = expand("/../../etc/passwd").unwrap();
        assert_eq!(p, PathBuf::from("/etc/passwd"));
    }
}
