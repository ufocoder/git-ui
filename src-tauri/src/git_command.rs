use crate::{locale, process, terminal_log};
use std::path::Path;

pub(crate) const SEARCH_CANCELLED: &str = "__history_search_cancelled__";

enum GitCommandError {
    TimedOut,
    Cancelled,
    Process(std::io::Error),
    Exit { code: Option<i32>, stderr: String },
}

impl GitCommandError {
    fn user_message(&self) -> String {
        match self {
            Self::TimedOut => locale::text("git.network-timeout").into(),
            Self::Cancelled => SEARCH_CANCELLED.into(),
            Self::Process(error) => locale::format("error.start-git", &[("e", error.to_string())]),
            Self::Exit { stderr, .. } if missing_lfs(stderr) => {
                locale::text("error.git-lfs-missing").into()
            }
            Self::Exit { stderr, .. } => {
                locale::format("error.git", &[("p1", stderr.trim().to_owned())])
            }
        }
    }
}

fn missing_lfs(stderr: &str) -> bool {
    stderr.lines().any(|line| {
        line.contains("git-lfs")
            && (line.contains("command not found")
                || line.contains("not a git command")
                || line.contains("not found in PATH")
                || line.contains("not recognized as an internal or external command"))
    })
}

pub(super) fn git(path: &Path, args: &[&str]) -> Result<String, String> {
    Ok(String::from_utf8_lossy(&git_bytes(path, args)?).into_owned())
}

pub(super) fn git_bytes(path: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    run(path, args, None, &[], None, None).map_err(|error| error.user_message())
}

pub(super) fn git_with_input(
    path: &Path,
    args: &[&str],
    input: &str,
    env: &[(&str, &str)],
) -> Result<String, String> {
    let bytes = run(path, args, Some(input), env, None, None).map_err(|error| error.user_message())?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

pub(super) fn git_cancellable(
    path: &Path,
    args: &[&str],
    cancelled: &std::sync::atomic::AtomicBool,
) -> Result<String, String> {
    run(path, args, None, &[], Some(cancelled), None)
        .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
        .map_err(|error| error.user_message())
}

pub(crate) fn git_streaming(
    path: &Path,
    args: &[&str],
    cancelled: &std::sync::atomic::AtomicBool,
    observer: process::StderrObserver,
) -> Result<(), String> {
    run(path, args, None, &[("LC_ALL", "C"), ("LANG", "C")], Some(cancelled), Some(observer))
        .map(|_| ()).map_err(|error| error.user_message())
}

fn run(
    path: &Path,
    args: &[&str],
    input: Option<&str>,
    env: &[(&str, &str)],
    cancelled: Option<&std::sync::atomic::AtomicBool>,
    observer: Option<process::StderrObserver>,
) -> Result<Vec<u8>, GitCommandError> {
    let log_id = terminal_log::begin(path, args);
    // Large immutable branch snapshots can exceed the OS argument-size limit.
    let mut arguments = args.to_vec();
    let mut revisions = Vec::new();
    if (args.first() == Some(&"log") || args.get(1) == Some(&"log")) && args.len() > 1000 {
        let boundary = arguments
            .iter()
            .position(|arg| *arg == "--")
            .unwrap_or(arguments.len());
        let mut index = 0;
        arguments.retain(|arg| {
            let is_revision = index < boundary
                && [40, 64].contains(&arg.len())
                && arg.bytes().all(|byte| byte.is_ascii_hexdigit());
            index += 1;
            if is_revision {
                revisions.push(*arg);
            }
            !is_revision
        });
        if !revisions.is_empty() {
            arguments.insert(2, "--stdin");
        }
    }
    let mut command = process::background("git");
    command
        .arg("-C")
        .arg(path)
        .args(&arguments)
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .env_remove("GIT_COMMON_DIR")
        .envs(env.iter().copied())
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true");
    #[cfg(target_os = "macos")]
    {
        // Finder launches with a shorter PATH than a login shell.
        let inherited = std::env::var_os("PATH").unwrap_or_default();
        let mut paths: Vec<_> = std::env::split_paths(&inherited).collect();
        for directory in ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"] {
            let directory = std::path::PathBuf::from(directory);
            if !paths.contains(&directory) {
                paths.push(directory);
            }
        }
        if let Ok(path) = std::env::join_paths(paths) {
            command.env("PATH", path);
        }
    }
    let input = input
        .map(str::to_owned)
        .or_else(|| (!revisions.is_empty()).then(|| revisions.join("\n") + "\n"));
    let network = args
        .iter()
        .any(|arg| matches!(*arg, "fetch" | "push" | "pull" | "ls-remote" | "clone"));
    let never_cancelled = std::sync::atomic::AtomicBool::new(false);
    let output = if network && cancelled.is_none() && observer.is_none() {
        process::output_with_timeout(&mut command, input, std::time::Duration::from_secs(120))
    } else if network || observer.is_some() {
        process::output_streaming(&mut command, input, cancelled.unwrap_or(&never_cancelled),
            network.then_some(std::time::Duration::from_secs(120)), observer)
    } else if let Some(cancelled) = cancelled {
        process::output_cancellable(&mut command, input, cancelled)
    } else if let Some(input) = input {
        use std::io::Write;
        use std::process::Stdio;
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        command.spawn().and_then(|mut child| {
            // Drain output while writing, including when Git exits before reading stdin.
            let writer = child
                .stdin
                .take()
                .map(|mut stdin| std::thread::spawn(move || stdin.write_all(input.as_bytes())));
            let output = child.wait_with_output();
            if let Some(writer) = writer {
                let written = writer
                    .join()
                    .map_err(|_| std::io::Error::other("Git stdin writer failed"))?;
                if output.as_ref().is_ok_and(|output| output.status.success()) {
                    written?;
                }
            }
            output
        })
    } else {
        command.output()
    }
    .map_err(|error| {
        if cancelled.is_some() && error.kind() == std::io::ErrorKind::Interrupted {
            return GitCommandError::Cancelled;
        }
        let error = if error.kind() == std::io::ErrorKind::TimedOut {
            GitCommandError::TimedOut
        } else {
            GitCommandError::Process(error)
        };
        terminal_log::finish(path, log_id, error.user_message(), false, None);
        error
    })?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    // Remote URLs can contain credentials. Keep their stdout out of the terminal log.
    let combined = if args.starts_with(&["remote", "get-url"]) || stdout.is_empty() {
        stderr.to_string()
    } else if stderr.is_empty() {
        stdout.to_string()
    } else {
        format!("{}\n{}", stdout.trim_end(), stderr)
    };
    let status = output.status;
    let failure = (!status.success()
        && !(args.contains(&"--no-index") && status.code() == Some(1)))
    .then(|| GitCommandError::Exit {
        code: status.code(),
        stderr: stderr.into_owned(),
    });
    let exit_code = match &failure {
        Some(GitCommandError::Exit { code, .. }) => *code,
        _ => status.code(),
    };
    terminal_log::finish(path, log_id, combined, status.success(), exit_code);
    match failure {
        Some(error) => Err(error),
        None => Ok(output.stdout),
    }
}

#[cfg(test)]
mod network_tests {
    use super::*;
    use crate::tests::{TempRepo, commit_file};
    use std::{
        io::{Read, Write},
        net::TcpListener,
        sync::{
            Arc,
            atomic::{AtomicBool, Ordering},
        },
        time::Duration,
    };

    #[test]
    fn http_authentication_failure_preserves_head_index_and_worktree() {
        let repo = TempRepo::new();
        repo.init();
        commit_file(&repo, "base\n", "base");
        std::fs::write(repo.0.join("file.txt"), "keep\n").unwrap();
        let head = git(&repo.0, &["rev-parse", "HEAD"]).unwrap();
        let index = git(&repo.0, &["ls-files", "--stage"]).unwrap();
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = server.local_addr().unwrap();
        server.set_nonblocking(true).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let finished = stop.clone();
        let thread = std::thread::spawn(move || {
            while !finished.load(Ordering::Relaxed) {
                if let Ok((mut stream, _)) = server.accept() {
                    stream
                        .set_read_timeout(Some(Duration::from_secs(2)))
                        .unwrap();
                    let mut request = [0; 8192];
                    let _ = stream.read(&mut request);
                    let _ = stream.write_all(b"HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm=\"test\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                } else {
                    std::thread::sleep(Duration::from_millis(5));
                }
            }
        });
        let result = git(
            &repo.0,
            &[
                "-c",
                "credential.helper=",
                "-c",
                "core.askPass=",
                "ls-remote",
                &format!("http://{address}/repo.git"),
            ],
        );
        stop.store(true, Ordering::Relaxed);
        thread.join().unwrap();
        assert!(result.is_err());
        assert_eq!(git(&repo.0, &["rev-parse", "HEAD"]).unwrap(), head);
        assert_eq!(git(&repo.0, &["ls-files", "--stage"]).unwrap(), index);
        assert_eq!(
            std::fs::read_to_string(repo.0.join("file.txt")).unwrap(),
            "keep\n"
        );
    }

    #[test]
    fn unreachable_ssh_remote_fails_without_prompting_or_changing_files() {
        let repo = TempRepo::new();
        repo.init();
        commit_file(&repo, "base\n", "base");
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let before = git(&repo.0, &["rev-parse", "HEAD"]).unwrap();
        let started = std::time::Instant::now();
        let result = git(
            &repo.0,
            &[
                "-c",
                "core.sshCommand=ssh -F none -o BatchMode=yes -o ConnectTimeout=2 -o ConnectionAttempts=1",
                "ls-remote",
                &format!("ssh://git@127.0.0.1:{port}/repo.git"),
            ],
        );
        assert!(result.is_err());
        assert!(started.elapsed() < Duration::from_secs(10));
        assert_eq!(git(&repo.0, &["rev-parse", "HEAD"]).unwrap(), before);
        assert_eq!(
            std::fs::read_to_string(repo.0.join("file.txt")).unwrap(),
            "base\n"
        );
    }
}
