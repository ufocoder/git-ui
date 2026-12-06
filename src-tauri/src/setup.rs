use std::path::Path;
use tauri::{AppHandle, Manager};

#[tauri::command]
pub fn setup_completed(app: AppHandle) -> Result<bool, String> {
    let file = app.path().app_data_dir().map_err(|e| e.to_string())?.join("setup-completed");
    match std::fs::read_to_string(file) {
        Ok(value) => Ok(value == "1"),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
pub fn complete_setup(app: AppHandle) -> Result<(), String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    std::fs::write(directory.join("setup-completed"), "1").map_err(|e| e.to_string())
}

#[cfg(test)]
fn clone_into(url: &str, parent: &Path, name: &str) -> Result<String, String> {
    clone_into_progress(url, parent, name, &std::sync::atomic::AtomicBool::new(false), None)
}

pub(crate) fn clone_into_progress(url: &str, parent: &Path, name: &str, cancelled: &std::sync::atomic::AtomicBool, observer: Option<crate::process::StderrObserver>) -> Result<String, String> {
    if cancelled.load(std::sync::atomic::Ordering::Relaxed) { return Err(crate::clone_job::CANCELLED.into()); }
    // Reserve a new directory ourselves: never let clone overwrite a user's folder.
    if url.trim().is_empty() || name.trim().is_empty() || name == "." || name == ".."
        || name.contains(['/', '\\', ':']) || name.ends_with(['.', ' '])
    {
        return Err(crate::locale::text("setup.clone-invalid").into());
    }
    let parent = parent.canonicalize().map_err(|e| e.to_string())?;
    let target = parent.join(name);
    std::fs::create_dir(&target).map_err(|e| e.to_string())?;
    // Keep any partial clone after failure; removing it could discard user files.
    let result = crate::git_command::git_streaming(&parent, &["clone", "--progress", "--", url.trim(), name], cancelled, observer.unwrap_or_else(|| Box::new(|_| {})));
    if let Err(error) = result {
        return Err(if error == crate::git_command::SEARCH_CANCELLED { crate::clone_job::CANCELLED.into() } else { error });
    }
    Ok(target.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn clone_preserves_existing_directories_and_rejects_traversal() {
        let root = std::env::temp_dir().join(format!("git-ui-clone-{}", std::process::id()));
        std::fs::create_dir_all(root.join("existing")).unwrap();
        std::fs::write(root.join("existing/keep.txt"), "keep").unwrap();
        for name in ["existing", "../escape", ".", "..", "", "bad/name", "bad\\name"] {
            assert!(clone_into("missing-remote", &root, name).is_err());
        }
        assert_eq!(std::fs::read_to_string(root.join("existing/keep.txt")).unwrap(), "keep");
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn clones_a_local_repository_into_a_new_folder() {
        let root = std::env::temp_dir().join(format!("git-ui-clone-success-{}", std::process::id()));
        std::fs::create_dir_all(root.join("source")).unwrap();
        let source = root.join("source");
        crate::git(&source, &["init"]).unwrap();
        std::fs::write(source.join("file.txt"), "preserved").unwrap();
        crate::git(&source, &["add", "file.txt"]).unwrap();
        crate::git(&source, &["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "commit", "-m", "Initial"]).unwrap();
        let target = clone_into(source.to_str().unwrap(), &root, "destination").unwrap();
        assert_eq!(std::fs::read_to_string(Path::new(&target).join("file.txt")).unwrap(), "preserved");
        assert_eq!(crate::git(&source, &["rev-parse", "HEAD"]).unwrap(), crate::git(Path::new(&target), &["rev-parse", "HEAD"]).unwrap());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn cancellation_keeps_partial_clone_directory_and_existing_files() {
        use std::sync::{Arc, atomic::{AtomicBool, Ordering}};
        let root = std::env::temp_dir().join(format!("git-ui-clone-cancel-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("keep.txt"), "keep").unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/waiting.git", listener.local_addr().unwrap());
        let flag = Arc::new(AtomicBool::new(false));
        let cancel = flag.clone();
        let result = clone_into_progress(&url, &root, "partial", &flag, Some(Box::new(move |_| { cancel.store(true, Ordering::Relaxed); })));
        assert_eq!(result.unwrap_err(), crate::clone_job::CANCELLED);
        assert!(root.join("partial").is_dir());
        assert_eq!(std::fs::read_to_string(root.join("keep.txt")).unwrap(), "keep");
        assert!(clone_into(&url, &root, "partial").is_err());
        std::fs::remove_dir_all(root).unwrap();
    }

}
