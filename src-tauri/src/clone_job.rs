use serde::Serialize;
use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};
use tauri::{Emitter, State, WebviewWindow};

pub(crate) const CANCELLED: &str = "__clone_cancelled__";
#[derive(Default)]
pub(crate) struct CloneJobs(Mutex<HashMap<String, (String, Arc<AtomicBool>)>>);
impl CloneJobs {
    pub(crate) fn cancel_window(&self, label: &str) {
        if let Ok(jobs) = self.0.lock() {
            if let Some((_, flag)) = jobs.get(label) {
                flag.store(true, Ordering::Relaxed);
            }
        }
    }
}
#[derive(Clone, Debug, Serialize, PartialEq)]
pub(crate) struct Progress {
    id: String,
    stage: &'static str,
    percent: Option<u8>,
    current: Option<u64>,
    total: Option<u64>,
    transfer: Option<String>,
}
impl Progress {
    fn initial(id: &str) -> Self {
        Self {
            id: id.into(),
            stage: "connecting",
            percent: None,
            current: None,
            total: None,
            transfer: None,
        }
    }
}
fn parse(id: &str, line: &str) -> Option<Progress> {
    let line = line.trim().strip_prefix("remote: ").unwrap_or(line.trim());
    let (label, values) = line.split_once(':')?;
    let stage = match label {
        "Enumerating objects" | "Counting objects" => "counting",
        "Compressing objects" => "compressing",
        "Receiving objects" => "receiving",
        "Resolving deltas" => "resolving",
        "Updating files" | "Checking out files" | "Filtering content" => "checkout",
        _ => return None,
    };
    let mut progress = Progress {
        stage,
        ..Progress::initial(id)
    };
    if let Some((number, _)) = values.split_once('%') {
        progress.percent = number
            .trim()
            .parse::<u8>()
            .ok()
            .filter(|value| *value <= 100);
    }
    if let Some((_, rest)) = values.split_once('(') {
        if let Some((counts, tail)) = rest.split_once(')') {
            if let Some((current, total)) = counts.split_once('/') {
                progress.current = current.trim().parse().ok();
                progress.total = total.trim().parse().ok();
            }
            // Only transfer quantities, never raw messages, URLs or credentials.
            let transfer = tail
                .trim()
                .trim_start_matches(',')
                .trim()
                .trim_end_matches(", done.");
            if !transfer.is_empty()
                && transfer.len() < 100
                && transfer.contains("/s")
                && transfer
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b" .,|/".contains(&b))
            {
                progress.transfer = Some(transfer.into());
            }
        }
    }
    Some(progress)
}
struct Parser {
    id: String,
    pending: Vec<u8>,
}
impl Parser {
    fn feed(&mut self, bytes: &[u8]) -> Vec<Progress> {
        let mut updates = Vec::new();
        for &byte in bytes {
            if byte == b'\r' || byte == b'\n' {
                if let Some(progress) = parse(&self.id, &String::from_utf8_lossy(&self.pending)) {
                    updates.push(progress);
                }
                self.pending.clear();
            } else if self.pending.len() < 8192 {
                self.pending.push(byte);
            }
        }
        updates
    }
}

#[tauri::command]
pub async fn clone_setup_project(
    window: WebviewWindow,
    jobs: State<'_, CloneJobs>,
    id: String,
    url: String,
    parent: String,
    name: String,
) -> Result<String, String> {
    let cancelled = Arc::new(AtomicBool::new(false));
    {
        let mut active = jobs.0.lock().map_err(|e| e.to_string())?;
        if active.contains_key(window.label()) {
            return Err(crate::locale::text("setup.clone-busy").into());
        }
        active.insert(window.label().into(), (id.clone(), cancelled.clone()));
    }
    let _ = window.emit("setup-clone-progress", Progress::initial(&id));
    let emitter = window.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut parser = Parser {
            id,
            pending: Vec::new(),
        };
        let mut last = Instant::now() - Duration::from_secs(1);
        let mut stage = "";
        let observer = Box::new(move |bytes: &[u8]| {
            for progress in parser.feed(bytes) {
                if progress.stage != stage
                    || last.elapsed() >= Duration::from_millis(100)
                    || progress.percent == Some(100)
                {
                    stage = progress.stage;
                    last = Instant::now();
                    let _ = emitter.emit("setup-clone-progress", progress);
                }
            }
        });
        crate::setup::clone_into_progress(
            &url,
            std::path::Path::new(&parent),
            &name,
            &cancelled,
            Some(observer),
        )
    })
    .await
    .map_err(|e| e.to_string());
    jobs.0
        .lock()
        .map_err(|e| e.to_string())?
        .remove(window.label());
    result?
}
#[tauri::command]
pub fn cancel_setup_clone(
    window: WebviewWindow,
    jobs: State<'_, CloneJobs>,
    id: String,
) -> Result<(), String> {
    let active = jobs.0.lock().map_err(|e| e.to_string())?;
    if let Some((current, cancelled)) = active.get(window.label()) {
        if current == &id {
            cancelled.store(true, Ordering::Relaxed);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses_split_progress_and_hides_non_progress_messages() {
        let mut parser = Parser {
            id: "test".into(),
            pending: Vec::new(),
        };
        assert!(parser.feed(b"Receiving obj").is_empty());
        let updates = parser.feed(b"ects:  62% (1240/2000), 8.4 MiB | 3.1 MiB/s\rremote: Resolving deltas: 100% (2/2), done.\n");
        assert_eq!(updates.len(), 2);
        assert_eq!(updates[0].stage, "receiving");
        assert_eq!(updates[0].percent, Some(62));
        assert_eq!(updates[0].current, Some(1240));
        assert_eq!(updates[0].total, Some(2000));
        assert!(updates[0].transfer.as_ref().unwrap().contains("MiB/s"));
        assert_eq!(updates[1].stage, "resolving");
        assert!(parse("test", "fatal: https://secret@example.com").is_none());
        assert_eq!(
            parse("test", "Updating files: 100% (4/4), done.")
                .unwrap()
                .stage,
            "checkout"
        );
        assert_eq!(
            parse("test", "Counting objects: 9, done.").unwrap().percent,
            None
        );
    }
}
