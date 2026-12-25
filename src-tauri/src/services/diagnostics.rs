use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;

use chrono::Local;
use once_cell::sync::Lazy;
use parking_lot::Mutex;

use crate::models::{AudioFrame, ProcessDiagnostics};

static DIAG_LOCK: Lazy<Mutex<()>> = Lazy::new(|| Mutex::new(()));

pub fn diag_log_path() -> PathBuf {
    let dir = directories::ProjectDirs::from("com", "cadence", "Cadence")
        .map(|d| d.data_dir().to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));
    let _ = fs::create_dir_all(&dir);
    dir.join("diag_trace.log")
}

/// Appends a timestamped runtime trace line to `%LOCALAPPDATA%/cadence/Cadence/data/diag_trace.log`.
/// Auto-truncates if > 2 MiB so diagnostics never consume significant disk space.
pub fn diag_append(tag: &str, msg: &str) {
    let _g = DIAG_LOCK.lock();
    let path = diag_log_path();
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > 2 * 1024 * 1024 {
            let _ = fs::write(&path, b"--- rotated ---\n");
        }
    }
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&path) {
        let ts = Local::now().format("%H:%M:%S%.3f");
        let _ = writeln!(f, "[{ts}] [{tag}] {msg}");
    }
}

pub fn collect_diagnostics(window_labels: Vec<String>, audio: &AudioFrame) -> ProcessDiagnostics {
    let (mem_mb, cpu_ms) = query_process_stats();
    ProcessDiagnostics {
        main_working_set_mb: mem_mb,
        main_cpu_time_ms: cpu_ms,
        active_windows: window_labels.len(),
        window_labels,
        audio_process_us: audio.process_us,
        audio_active: audio.active,
        audio_endpoint: audio.endpoint_name.clone(),
        audio_capture_latency_ms: audio.capture_latency_ms,
        os_uptime_hint_ms: current_uptime_ms(),
    }
}

#[cfg(windows)]
fn query_process_stats() -> (f64, u64) {
    use std::mem;
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes};

    unsafe {
        let h = GetCurrentProcess();
        let mut pmc: PROCESS_MEMORY_COUNTERS = mem::zeroed();
        pmc.cb = mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        let mem_mb = if GetProcessMemoryInfo(h, &mut pmc, pmc.cb).is_ok() {
            (pmc.WorkingSetSize as f64) / (1024.0 * 1024.0)
        } else {
            0.0
        };

        let mut creation = FILETIME::default();
        let mut exit = FILETIME::default();
        let mut kernel = FILETIME::default();
        let mut user = FILETIME::default();
        let cpu_ms = if GetProcessTimes(h, &mut creation, &mut exit, &mut kernel, &mut user).is_ok() {
            let kt = ((kernel.dwHighDateTime as u64) << 32) | kernel.dwLowDateTime as u64;
            let ut = ((user.dwHighDateTime as u64) << 32) | user.dwLowDateTime as u64;
            (kt + ut) / 10_000
        } else {
            0
        };
        ( (mem_mb * 100.0).round() / 100.0, cpu_ms )
    }
}

#[cfg(not(windows))]
fn query_process_stats() -> (f64, u64) {
    (0.0, 0)
}

#[cfg(windows)]
fn current_uptime_ms() -> u64 {
    chrono::Utc::now().timestamp_millis().max(0) as u64
}

#[cfg(not(windows))]
fn current_uptime_ms() -> u64 {
    0
}
