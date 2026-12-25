use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;

use chrono::Utc;
use parking_lot::Mutex;
use tauri::{AppHandle, Emitter};

use crate::events::EVT_KEYBOARD_TICK;
use crate::models::KeyboardTickEvent;

/// Privacy-first opt-in key-press counter.
/// Strictly counts key-down events and timestamps to estimate WPM and trigger
/// optional tactile audio profiles. NEVER reads, inspects, logs, or stores
/// vkCode, scanCode, characters, key sequences, or clipboard data.
pub struct KeyboardService {
    enabled: Arc<AtomicBool>,
    count: Arc<AtomicU64>,
    timestamps: Arc<Mutex<VecDeque<i64>>>,
    stop_tx: Arc<Mutex<Option<u32>>>, // Windows thread id for WM_QUIT
}

impl KeyboardService {
    pub fn new() -> Self {
        Self {
            enabled: Arc::new(AtomicBool::new(false)),
            count: Arc::new(AtomicU64::new(0)),
            timestamps: Arc::new(Mutex::new(VecDeque::with_capacity(256))),
            stop_tx: Arc::new(Mutex::new(None)),
        }
    }

    pub fn set_enabled(&self, enabled: bool, app: AppHandle) {
        if enabled {
            if self.enabled.swap(true, Ordering::SeqCst) {
                return;
            }
            let flag = self.enabled.clone();
            let count = self.count.clone();
            let timestamps = self.timestamps.clone();
            let stop_slot = self.stop_tx.clone();
            thread::Builder::new()
                .name("cadence-key-counter".to_string())
                .spawn(move || {
                    #[cfg(windows)]
                    win_hook::run_hook(app, flag, count, timestamps, stop_slot);
                    #[cfg(not(windows))]
                    {
                        let _ = (app, flag, count, timestamps, stop_slot);
                    }
                })
                .ok();
        } else {
            self.enabled.store(false, Ordering::SeqCst);
            #[cfg(windows)]
            if let Some(tid) = self.stop_tx.lock().take() {
                win_hook::post_quit(tid);
            }
        }
    }

    pub fn get_stats(&self) -> KeyboardTickEvent {
        let count = self.count.load(Ordering::Relaxed);
        let now = Utc::now().timestamp_millis();
        let wpm = compute_wpm(&mut self.timestamps.lock(), now);
        KeyboardTickEvent {
            count,
            wpm,
            timestamp_ms: now,
        }
    }

    pub fn reset_count(&self) {
        self.count.store(0, Ordering::Relaxed);
        self.timestamps.lock().clear();
    }
}

impl Drop for KeyboardService {
    fn drop(&mut self) {
        self.enabled.store(false, Ordering::SeqCst);
        #[cfg(windows)]
        if let Some(tid) = self.stop_tx.lock().take() {
            win_hook::post_quit(tid);
        }
    }
}

fn compute_wpm(window: &mut VecDeque<i64>, now_ms: i64) -> u32 {
    // 10-second rolling window for responsive WPM (5 key presses = 1 word)
    let cutoff = now_ms - 10_000;
    while let Some(&front) = window.front() {
        if front < cutoff {
            window.pop_front();
        } else {
            break;
        }
    }
    let presses_per_min = window.len() as f64 * 6.0;
    (presses_per_min / 5.0).round().clamp(0.0, 260.0) as u32
}

#[cfg(windows)]
mod win_hook {
    use super::*;
    use once_cell::sync::OnceCell;
    use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GetMessageW, PostThreadMessageW, SetWindowsHookExW,
        TranslateMessage, UnhookWindowsHookEx, HHOOK, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_QUIT,
        WM_SYSKEYDOWN,
    };

    struct HookCtx {
        app: AppHandle,
        enabled: Arc<AtomicBool>,
        count: Arc<AtomicU64>,
        timestamps: Arc<Mutex<VecDeque<i64>>>,
    }

    static HOOK_CTX: OnceCell<Mutex<Option<HookCtx>>> = OnceCell::new();

    unsafe extern "system" fn ll_keyboard_proc(
        n_code: i32,
        w_param: WPARAM,
        l_param: LPARAM,
    ) -> LRESULT {
        // Privacy guarantee: we do NOT dereference l_param (KBDLLHOOKSTRUCT) at all.
        // No virtual key code, scan code, or character is ever read.
        if n_code >= 0 && (w_param.0 as u32 == WM_KEYDOWN || w_param.0 as u32 == WM_SYSKEYDOWN) {
            if let Some(slot) = HOOK_CTX.get() {
                if let Some(ref ctx) = *slot.lock() {
                    if ctx.enabled.load(Ordering::Relaxed) {
                        let c = ctx.count.fetch_add(1, Ordering::Relaxed) + 1;
                        let now = Utc::now().timestamp_millis();
                        let wpm = {
                            let mut q = ctx.timestamps.lock();
                            q.push_back(now);
                            compute_wpm(&mut q, now)
                        };
                        let _ = ctx.app.emit(
                            EVT_KEYBOARD_TICK,
                            &KeyboardTickEvent {
                                count: c,
                                wpm,
                                timestamp_ms: now,
                            },
                        );
                    }
                }
            }
        }
        CallNextHookEx(HHOOK(std::ptr::null_mut()), n_code, w_param, l_param)
    }

    pub fn run_hook(
        app: AppHandle,
        enabled: Arc<AtomicBool>,
        count: Arc<AtomicU64>,
        timestamps: Arc<Mutex<VecDeque<i64>>>,
        stop_slot: Arc<Mutex<Option<u32>>>,
    ) {
        let cell = HOOK_CTX.get_or_init(|| Mutex::new(None));
        *cell.lock() = Some(HookCtx {
            app,
            enabled: enabled.clone(),
            count,
            timestamps,
        });

        unsafe {
            let tid = GetCurrentThreadId();
            *stop_slot.lock() = Some(tid);

            let Ok(hook) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(ll_keyboard_proc), None, 0) else {
                *stop_slot.lock() = None;
                *cell.lock() = None;
                enabled.store(false, Ordering::SeqCst);
                return;
            };

            let mut msg = MSG::default();
            while enabled.load(Ordering::Relaxed) && GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            let _ = UnhookWindowsHookEx(hook);
            *stop_slot.lock() = None;
            *cell.lock() = None;
        }
    }

    pub fn post_quit(tid: u32) {
        unsafe {
            let _ = PostThreadMessageW(tid, WM_QUIT, WPARAM(0), LPARAM(0));
        }
    }
}
