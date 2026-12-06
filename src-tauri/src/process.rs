use std::{
    ffi::OsStr,
    process::{Command, Stdio},
};

/// All background commands must use this constructor so Windows never creates
/// a console for each Git invocation. Output remains captured by the caller.
pub(crate) fn background(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    command.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn background_process_has_no_console_and_captures_output() {
        let output = super::background("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", r#"
                Add-Type 'using System; using System.Runtime.InteropServices; public class ConsoleProbe { [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow(); }';
                if ([ConsoleProbe]::GetConsoleWindow() -ne [IntPtr]::Zero) { exit 7 };
                [Console]::Out.Write('captured');
                [Console]::Error.Write('diagnostic');
            "#])
            .output().expect("background process starts");
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        assert_eq!(String::from_utf8_lossy(&output.stdout), "captured");
        assert_eq!(String::from_utf8_lossy(&output.stderr), "diagnostic");
    }
}

/// Capture both output streams while allowing read-only background work to stop.
/// Draining on separate threads prevents Git from blocking on a full pipe.
pub(crate) fn output_cancellable(
    command: &mut Command,
    input: Option<String>,
    cancelled: &std::sync::atomic::AtomicBool,
) -> std::io::Result<std::process::Output> {
    output_streaming(command, input, cancelled, None, None)
}

pub(crate) fn output_with_timeout(
    command: &mut Command,
    input: Option<String>,
    timeout: std::time::Duration,
) -> std::io::Result<std::process::Output> {
    output_streaming(
        command,
        input,
        &std::sync::atomic::AtomicBool::new(false),
        Some(timeout),
        None,
    )
}

pub(crate) type StderrObserver = Box<dyn FnMut(&[u8]) + Send>;

pub(crate) fn output_streaming(
    command: &mut Command,
    input: Option<String>,
    cancelled: &std::sync::atomic::AtomicBool,
    timeout: Option<std::time::Duration>,
    observer: Option<StderrObserver>,
) -> std::io::Result<std::process::Output> {
    use std::{
        io::{Read, Write},
        sync::atomic::Ordering,
        time::Duration,
    };
    let interrupted = || std::io::Error::new(std::io::ErrorKind::Interrupted, "cancelled");
    if cancelled.load(Ordering::Relaxed) {
        return Err(interrupted());
    }
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    if input.is_some() {
        command.stdin(Stdio::piped());
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let started = std::time::Instant::now();
    let mut child = command.spawn()?;
    let stdout = child.stdout.take().expect("piped stdout");
    let stderr = child.stderr.take().expect("piped stderr");
    let read = |mut stream: Box<dyn Read + Send>, mut observer: Option<StderrObserver>| {
        std::thread::spawn(move || {
            let mut data = Vec::new();
            let mut chunk = [0; 4096];
            loop {
                let size = stream.read(&mut chunk)?;
                if size == 0 { break; }
                if let Some(observer) = &mut observer { observer(&chunk[..size]); }
                data.extend_from_slice(&chunk[..size]);
            }
            Ok::<_, std::io::Error>(data)
        })
    };
    let out = read(Box::new(stdout), None);
    let err = read(Box::new(stderr), observer);
    let writer = input.and_then(|input| {
        child
            .stdin
            .take()
            .map(|mut stdin| std::thread::spawn(move || stdin.write_all(input.as_bytes())))
    });
    let status = loop {
        if timeout.is_some_and(|limit| started.elapsed() >= limit) {
            terminate_tree(&mut child);
            break Err(std::io::Error::new(
                std::io::ErrorKind::TimedOut,
                "Git network operation timed out",
            ));
        }
        if cancelled.load(Ordering::Relaxed) {
            terminate_tree(&mut child);
            break Err(interrupted());
        }
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) => std::thread::sleep(Duration::from_millis(10)),
            Err(error) => {
                terminate_tree(&mut child);
                break Err(error);
            }
        }
    };
    let join_error = || std::io::Error::other("Git output reader failed");
    let stdout = out.join().map_err(|_| join_error()).and_then(|value| value);
    let stderr = err.join().map_err(|_| join_error()).and_then(|value| value);
    let written = writer.map(|writer| {
        writer
            .join()
            .map_err(|_| join_error())
            .and_then(|value| value)
    });
    let status = status?;
    if status.success() {
        if let Some(result) = written {
            result?;
        }
    }
    Ok(std::process::Output {
        status,
        stdout: stdout?,
        stderr: stderr?,
    })
}

fn terminate_tree(child: &mut std::process::Child) {
    // Descendants inherit pipes; terminating only Git can leave cancellation stuck.
    #[cfg(unix)]
    let _ = background("kill").args(["-KILL", "--", &format!("-{}", child.id())]).status();
    #[cfg(windows)]
    let _ = background("taskkill").args(["/PID", &child.id().to_string(), "/T", "/F"]).status();
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg(test)]
mod cancellable_tests {
    use super::*;
    use std::{
        sync::{
            Arc,
            atomic::{AtomicBool, Ordering},
        },
        time::{Duration, Instant},
    };
    #[test]
    fn child_fixture() {
        let Ok(mode) = std::env::var("GIT_UI_PROCESS_TEST_CHILD") else {
            return;
        };
        use std::io::Write;
        std::io::stdout()
            .write_all(&vec![b'x'; 256 * 1024])
            .unwrap();
        std::io::stderr()
            .write_all(&vec![b'y'; 256 * 1024])
            .unwrap();
        if mode == "tree" {
            let _descendant = child("wait").stdout(Stdio::inherit()).stderr(Stdio::inherit()).spawn().unwrap();
            writeln!(std::io::stderr(), "descendant-ready").unwrap();
        }
        if mode == "wait" || mode == "tree" {
            std::thread::sleep(Duration::from_secs(30));
        }
    }
    fn child(mode: &str) -> Command {
        let mut command = background(std::env::current_exe().unwrap());
        command
            .args([
                "--exact",
                "process::cancellable_tests::child_fixture",
                "--nocapture",
            ])
            .env("GIT_UI_PROCESS_TEST_CHILD", mode);
        command
    }
    #[test]
    fn captures_output_larger_than_both_pipe_buffers_without_deadlock() {
        let output =
            output_cancellable(&mut child("output"), None, &AtomicBool::new(false)).unwrap();
        assert!(output.status.success());
        assert!(output.stdout.len() >= 256 * 1024);
        assert!(output.stderr.len() >= 256 * 1024);
    }
    #[test]
    fn timeout_reaps_child_and_drains_large_output() {
        let start = Instant::now();
        let error =
            super::output_with_timeout(&mut child("wait"), None, Duration::from_millis(100))
                .unwrap_err();
        assert_eq!(error.kind(), std::io::ErrorKind::TimedOut);
        assert!(start.elapsed() < Duration::from_secs(3));
    }
    #[test]
    fn cancellation_kills_and_reaps_a_running_child() {
        let flag = Arc::new(AtomicBool::new(false));
        let cancel = flag.clone();
        let timer = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(50));
            cancel.store(true, Ordering::Relaxed);
        });
        let start = Instant::now();
        let result = output_cancellable(&mut child("wait"), None, &flag);
        timer.join().unwrap();
        assert_eq!(result.unwrap_err().kind(), std::io::ErrorKind::Interrupted);
        assert!(start.elapsed() < Duration::from_secs(3));
    }
    #[test]
    fn streaming_cancellation_reaps_descendants_that_hold_pipes_open() {
        let flag = Arc::new(AtomicBool::new(false));
        let cancel = flag.clone();
        let mut received = Vec::new();
        let start = Instant::now();
        let result = output_streaming(&mut child("tree"), None, &flag, Some(Duration::from_secs(5)), Some(Box::new(move |chunk| {
            received.extend_from_slice(chunk);
            if received.windows(b"descendant-ready".len()).any(|part| part == b"descendant-ready") {
                cancel.store(true, Ordering::Relaxed);
            }
        })));
        assert_eq!(result.unwrap_err().kind(), std::io::ErrorKind::Interrupted);
        assert!(start.elapsed() < Duration::from_secs(5));
    }

}
