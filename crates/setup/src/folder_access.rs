//! Remembers when the user has successfully opened a macOS-protected folder
//! (Documents / Desktop / Downloads / …) via Find. Background list refreshes stay
//! out of those trees until then, so TCC does not re-prompt on every Overview load.

use std::fs;
use std::path::{Path, PathBuf};

use gitassist_gateway::Paths;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct FolderAccess {
    pub documents: bool,
    pub desktop: bool,
    pub downloads: bool,
    /// Absolute roots the user explicitly searched (Find). Any repo under these
    /// is safe to refresh without a fresh TCC prompt.
    pub roots: Vec<String>,
    pub updated: u64,
}

fn file(paths: &Paths) -> PathBuf {
    paths.data_dir.join("folder-access.json")
}

pub fn load(paths: &Paths) -> FolderAccess {
    fs::read_to_string(file(paths))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save(paths: &Paths, access: &FolderAccess) {
    if let Ok(s) = serde_json::to_string_pretty(access) {
        let _ = gitassist_core::config::write_atomic(&file(paths), s.as_bytes());
    }
}

fn push_root(access: &mut FolderAccess, root: &Path) -> bool {
    let Ok(canon) = root.canonicalize() else {
        let s = root.to_string_lossy().to_string();
        if access.roots.iter().any(|r| r == &s) {
            return false;
        }
        access.roots.push(s);
        return true;
    };
    let s = canon.to_string_lossy().to_string();
    if access.roots.iter().any(|r| {
        Path::new(r)
            .canonicalize()
            .map(|p| p == canon)
            .unwrap_or(r == &s)
    }) {
        return false;
    }
    access.roots.push(s);
    true
}

fn root_covers(root: &Path, folder: &Path) -> bool {
    root == folder || root.starts_with(folder)
}

/// Mark a root the user explicitly searched (or successfully refreshed).
pub fn note_user_root(paths: &Paths, home: &Path, root: &Path) {
    // Only persist when Find targeted a TCC-protected tree. Searching ~/code or
    // $HOME must not unlock Documents/Desktop for background refresh.
    let protected = crate::repos::in_protected_folder(root, home)
        || root_covers(root, &home.join("Documents"))
        || root_covers(root, &home.join("Desktop"))
        || root_covers(root, &home.join("Downloads"));
    if !protected {
        return;
    }

    let mut a = load(paths);
    let mut changed = push_root(&mut a, root);
    if root_covers(root, &home.join("Documents")) && !a.documents {
        a.documents = true;
        changed = true;
    }
    if root_covers(root, &home.join("Desktop")) && !a.desktop {
        a.desktop = true;
        changed = true;
    }
    if root_covers(root, &home.join("Downloads")) && !a.downloads {
        a.downloads = true;
        changed = true;
    }
    if changed {
        a.updated = gitassist_gateway::registry::now();
        save(paths, &a);
    }
}

fn under_granted_root(access: &FolderAccess, repo: &Path) -> bool {
    access.roots.iter().any(|r| {
        let root = Path::new(r);
        repo.starts_with(root)
            || root
                .canonicalize()
                .ok()
                .zip(repo.canonicalize().ok())
                .is_some_and(|(a, b)| b.starts_with(a))
    })
}

/// Whether background refresh may touch this path without a new TCC prompt.
pub fn allows(paths: &Paths, home: &Path, repo: &Path) -> bool {
    if !crate::repos::in_protected_folder(repo, home) {
        return true;
    }
    let a = load(paths);
    if under_granted_root(&a, repo) {
        return true;
    }
    if repo.starts_with(home.join("Documents")) {
        return a.documents;
    }
    if repo.starts_with(home.join("Desktop")) {
        return a.desktop;
    }
    if repo.starts_with(home.join("Downloads")) {
        return a.downloads;
    }
    // Pictures / Movies / iCloud / … — never probe until the user Finds that tree.
    false
}
