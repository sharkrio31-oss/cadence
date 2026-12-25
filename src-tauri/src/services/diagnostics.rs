use crate::models::{AudioFrame, ProcessDiagnostics};

pub fn collect_diagnostics(window_labels: Vec<String>, audio: &AudioFrame) -> ProcessDiagnostics {
    let (mem_mb, cpu_ms) = query_process_stats();
    ProcessDiagnostics {
        main_working_set_mb: mem_mb,
        main_cpu_time_ms: cpu_ms,
        active_windows: window_labels.len(),
        window_labels,
        audio_process_us: audio.process_us,
        audio_active: audio.active,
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
