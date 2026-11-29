use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::git;

const MAX_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Entry {
    pub ts: u64,
    /// `hook:<name>` or `gh`.
    pub source: String,
    pub tab: String,
    /// clean | fixed | warned | blocked | passthrough | bypass | error
    pub outcome: String,
    pub rules: Vec<String>,
    pub messages: Vec<String>,
    pub repo: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
    /// Commit / PR author when known (git author or configured user).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub author: String,
    /// Detected coding agent (cursor, claude, …) when trailers/messages say so.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub agent: String,
    /// Files touched in the staged / checked change (best-effort).
    #[serde(default, skip_serializing_if = "is_zero_u32")]
    pub files: u32,
    #[serde(default, skip_serializing_if = "is_zero_u32")]
    pub additions: u32,
    #[serde(default, skip_serializing_if = "is_zero_u32")]
    pub deletions: u32,
}

fn is_zero_u32(n: &u32) -> bool {
    *n == 0
}

impl Entry {
    pub fn new(source: impl Into<String>, outcome: impl Into<String>) -> Self {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        Self {
            ts,
            source: source.into(),
            outcome: outcome.into(),
            ..Default::default()
        }
    }
}

/// Fills author / agent / diff stats when cheap. Never fails the caller.
pub fn enrich(entry: &mut Entry, body: Option<&str>) {
    if entry.author.is_empty() {
        entry.author = std::env::var("GIT_AUTHOR_NAME")
            .or_else(|_| std::env::var("GIT_COMMITTER_NAME"))
            .ok()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| git::git_opt(&["config", "user.name"]))
            .unwrap_or_default();
    }
    if entry.agent.is_empty() {
        if let Some(agent) = detect_agent(body.unwrap_or(""), &entry.messages) {
            entry.agent = agent;
        }
    }
    if entry.files == 0 && entry.additions == 0 && entry.deletions == 0 {
        if let Some((files, add, del)) = staged_numstat() {
            entry.files = files;
            entry.additions = add;
            entry.deletions = del;
        }
    }
}

fn detect_agent(body: &str, messages: &[String]) -> Option<String> {
    let blob = {
        let mut s = body.to_string();
        for m in messages {
            s.push('\n');
            s.push_str(m);
        }
        s.to_ascii_lowercase()
    };
    const AGENTS: &[(&str, &str)] = &[
        ("claude code", "claude"),
        ("claude.ai", "claude"),
        ("co-authored-by: claude", "claude"),
        ("cursor", "cursor"),
        ("co-authored-by: cursor", "cursor"),
        ("github copilot", "copilot"),
        ("copilot", "copilot"),
        ("openai codex", "codex"),
        ("codex", "codex"),
        ("gemini", "gemini"),
        ("aider", "aider"),
    ];
    for (needle, id) in AGENTS {
        if blob.contains(needle) {
            return Some((*id).into());
        }
    }
    if blob.contains("co-author") || blob.contains("attribution") {
        return Some("agent".into());
    }
    None
}

fn staged_numstat() -> Option<(u32, u32, u32)> {
    let out = git::git_opt(&["diff", "--cached", "--numstat"])?;
    let mut files = 0u32;
    let mut add = 0u32;
    let mut del = 0u32;
    for line in out.lines() {
        let mut cols = line.split('\t');
        let a = cols.next()?.parse::<u32>().unwrap_or(0);
        let d = cols.next()?.parse::<u32>().unwrap_or(0);
        if cols.next().is_none() {
            continue;
        }
        files = files.saturating_add(1);
        add = add.saturating_add(a);
        del = del.saturating_add(d);
    }
    if files == 0 && add == 0 && del == 0 {
        return None;
    }
    Some((files, add, del))
}

/// Appends one JSON line. Logging must never break a commit, so all errors are ignored.
pub fn append(path: &Path, entry: &Entry) {
    let _ = (|| -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
            crate::secure::lock_dir(dir);
        }
        if fs::metadata(path)
            .map(|m| m.len() > MAX_BYTES)
            .unwrap_or(false)
        {
            let one = path.with_extension("log.1");
            let two = path.with_extension("log.2");
            let _ = fs::rename(&one, &two);
            fs::rename(path, &one)?;
        }
        let mut f = OpenOptions::new().create(true).append(true).open(path)?;
        let line = serde_json::to_string(entry).map_err(std::io::Error::other)?;
        crate::secure::lock_file(path);
        writeln!(f, "{line}")
    })();
}

/// Most recent entries first.
pub fn read_recent(path: &Path, limit: usize) -> Vec<Entry> {
    let Ok(s) = fs::read_to_string(path) else {
        return Vec::new();
    };
    s.lines()
        .rev()
        .filter_map(|l| serde_json::from_str(l).ok())
        .take(limit)
        .collect()
}
