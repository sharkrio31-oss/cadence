use std::collections::HashMap;
use std::sync::Arc;
use parking_lot::Mutex;

use crate::models::{AppCapabilities, TaskbarAppearanceStatus};

/// Tracks embedded desktop wallpaper HWNDs so we can safely detach/recover them
/// on exit or Explorer restart without breaking the Windows shell.
pub struct WallpaperHostService {
    attached: Arc<Mutex<HashMap<String, isize>>>,
    host_mode: Arc<Mutex<String>>,
    taskbar_mode: Arc<Mutex<String>>,
}

impl WallpaperHostService {
    pub fn new() -> Self {
        Self {
            attached: Arc::new(Mutex::new(HashMap::new())),
            host_mode: Arc::new(Mutex::new("stopped".to_string())),
            taskbar_mode: Arc::new(Mutex::new("default".to_string())),
        }
    }

    pub fn get_host_mode(&self) -> String {
        self.host_mode.lock().clone()
    }

    pub fn probe_topology() -> String {
        #[cfg(windows)]
        {
            win_wallpaper::probe_topology()
        }
        #[cfg(not(windows))]
        {
            "unsupported".to_string()
        }
    }

    /// Safely embeds a WebView window handle behind desktop icons using WorkerW.
    /// Supports both:
    /// - Windows 10 & Windows 11 21H2–23H2: top-level sibling `WorkerW` behind icon-hosting window
    /// - Windows 11 24H2 (build 26100+): raised-desktop child `WorkerW` inside `Progman` below `SHELLDLL_DefView`
    /// Falls back cleanly to `HWND_BOTTOM` if neither topology is available.
    pub fn attach_behind_icons(
        &self,
        key: &str,
        hwnd_raw: isize,
        screen_x: i32,
        screen_y: i32,
        width: i32,
        height: i32,
    ) -> Result<String, String> {
        #[cfg(windows)]
        {
            let mode = win_wallpaper::attach(hwnd_raw, screen_x, screen_y, width, height)?;
            self.attached.lock().insert(key.to_string(), hwnd_raw);
            *self.host_mode.lock() = mode.clone();
            Ok(mode)
        }
        #[cfg(not(windows))]
        {
            let _ = (key, hwnd_raw, screen_x, screen_y, width, height);
            Ok("unsupported".to_string())
        }
    }

    pub fn detach(&self, key: &str) {
        if let Some(hwnd_raw) = self.attached.lock().remove(key) {
            #[cfg(windows)]
            win_wallpaper::detach(hwnd_raw);
            #[cfg(not(windows))]
            let _ = hwnd_raw;
        }
        if self.attached.lock().is_empty() {
            *self.host_mode.lock() = "stopped".to_string();
        }
    }

    pub fn detach_all(&self) {
        let handles: Vec<isize> = self.attached.lock().drain().map(|(_, h)| h).collect();
        #[cfg(windows)]
        for h in handles {
            win_wallpaper::detach(h);
        }
        #[cfg(not(windows))]
        let _ = handles;
        *self.host_mode.lock() = "stopped".to_string();
    }

    pub fn is_fullscreen_app_active(&self) -> bool {
        #[cfg(windows)]
        {
            win_wallpaper::is_fullscreen_active()
        }
        #[cfg(not(windows))]
        {
            false
        }
    }

    /// Experimental taskbar appearance helper.
    /// Uses undocumented SetWindowCompositionAttribute strictly when explicitly enabled
    /// by the user, with full safe reset to default on disable/exit.
    pub fn set_taskbar_appearance(&self, mode: &str) -> TaskbarAppearanceStatus {
        let normalized = match mode {
            "clear" | "blur" | "tint" => mode,
            _ => "default",
        };
        #[cfg(windows)]
        {
            let res = win_taskbar::apply(normalized);
            if res.supported {
                *self.taskbar_mode.lock() = normalized.to_string();
            }
            res
        }
        #[cfg(not(windows))]
        {
            TaskbarAppearanceStatus {
                supported: false,
                experimental: true,
                mode: "default".to_string(),
                note: "Taskbar appearance requires Windows".to_string(),
            }
        }
    }

    pub fn restore_taskbar(&self) {
        if *self.taskbar_mode.lock() != "default" {
            let _ = self.set_taskbar_appearance("default");
        }
    }
}

impl Drop for WallpaperHostService {
    fn drop(&mut self) {
        self.detach_all();
        self.restore_taskbar();
    }
}

pub fn detect_capabilities() -> AppCapabilities {
    #[cfg(windows)]
    {
        let (os_ver, build) = win_version();
        let is_win11 = build >= 22000;
        AppCapabilities {
            os_version: os_ver,
            build_number: build,
            is_windows_11: is_win11,
            media_sessions_supported: build >= 17763,
            wasapi_loopback_supported: true,
            workerw_wallpaper_supported: true,
            lock_screen_note: "Windows does not allow third-party apps to customize the secure sign-in desktop (Winlogon). Cadence provides a safe in-session Ambient Full-Screen experience instead.".to_string(),
            taskbar_note: if is_win11 {
                "Experimental: uses DWM accent policy on Shell_TrayWnd (no DLL injection). Restores cleanly on exit.".to_string()
            } else {
                "Experimental on Windows 10: uses DWM SetWindowCompositionAttribute on Shell_TrayWnd without Explorer injection. Some builds/themes may ignore blur or reset when hovering.".to_string()
            },
            taskbar_experimental_available: true,
            bluetooth_note: "Connected Bluetooth devices are read via Windows PnP. Battery percentage is displayed only when exposed by DEVPKEY_Bluetooth_Battery.".to_string(),
        }
    }
    #[cfg(not(windows))]
    {
        AppCapabilities {
            os_version: "Non-Windows".to_string(),
            build_number: 0,
            is_windows_11: false,
            media_sessions_supported: false,
            wasapi_loopback_supported: false,
            workerw_wallpaper_supported: false,
            lock_screen_note: "Requires Windows".to_string(),
            taskbar_note: "Requires Windows".to_string(),
            taskbar_experimental_available: false,
            bluetooth_note: "Requires Windows".to_string(),
        }
    }
}

#[cfg(windows)]
fn win_version() -> (String, u32) {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
    };
    let subkey: Vec<u16> = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\0"
        .encode_utf16()
        .collect();
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(subkey.as_ptr()),
            0,
            KEY_READ,
            &mut hkey,
        )
        .is_err()
        {
            return ("Windows".to_string(), 19044);
        }
        let read_str = |name: &str| -> String {
            let wname: Vec<u16> = format!("{}\0", name).encode_utf16().collect();
            let mut buf = [0u16; 128];
            let mut len = (buf.len() * 2) as u32;
            if RegQueryValueExW(
                hkey,
                PCWSTR(wname.as_ptr()),
                None,
                None,
                Some(buf.as_mut_ptr() as *mut u8),
                Some(&mut len),
            )
            .is_ok()
            {
                let chars = (len as usize / 2).saturating_sub(1);
                String::from_utf16_lossy(&buf[..chars.min(buf.len())])
            } else {
                String::new()
            }
        };
        let build_s = read_str("CurrentBuild");
        let display = read_str("DisplayVersion");
        let product = read_str("ProductName");
        let _ = RegCloseKey(hkey);
        let build = build_s.parse::<u32>().unwrap_or(19044);
        let label = if build >= 22000 {
            format!("Windows 11 {} (build {})", display, build)
        } else {
            format!("{} {} (build {})", product, display, build)
        };
        (label, build)
    }
}

#[cfg(windows)]
mod win_wallpaper {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, RECT, WPARAM};
    use windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GetSystemMetrics, GetWindowLongPtrW,
        SendMessageTimeoutW, SetParent, SetWindowLongPtrW, SetWindowPos, ShowWindow,
        SystemParametersInfoW, GWL_EXSTYLE, GWL_STYLE, HWND_BOTTOM, SMTO_NORMAL,
        SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
        SPIF_SENDCHANGE, SPI_SETDESKWALLPAPER, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_SHOWWINDOW,
        SW_SHOWNOACTIVATE, WM_NULL, WS_CAPTION, WS_CHILD, WS_EX_TOOLWINDOW, WS_POPUP,
        WS_THICKFRAME,
    };

    fn wide(s: &str) -> Vec<u16> {
        format!("{}\0", s).encode_utf16().collect()
    }

    unsafe extern "system" fn find_workerw_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let shelldll = wide("SHELLDLL_DefView");
        let p = FindWindowExW(hwnd, HWND(std::ptr::null_mut()), PCWSTR(shelldll.as_ptr()), None);
        if let Ok(def_view) = p {
            if !def_view.0.is_null() {
                let worker_class = wide("WorkerW");
                if let Ok(worker) = FindWindowExW(
                    HWND(std::ptr::null_mut()),
                    hwnd,
                    PCWSTR(worker_class.as_ptr()),
                    None,
                ) {
                    if !worker.0.is_null() {
                        *(lparam.0 as *mut isize) = worker.0 as isize;
                        return BOOL(0); // stop
                    }
                }
            }
        }
        BOOL(1)
    }

    enum WorkerWTarget {
        /// Classic Win10 / Win11 21H2–23H2 top-level sibling WorkerW
        Sibling(HWND),
        /// Windows 11 24H2+ (build 26100+) raised desktop: both SHELLDLL_DefView
        /// and WorkerW are children of Progman.
        ProgmanChild { progman: HWND, def_view: HWND },
    }

    unsafe fn locate_workerw() -> Option<WorkerWTarget> {
        let progman_cls = wide("Progman");
        let progman = FindWindowW(PCWSTR(progman_cls.as_ptr()), None).ok()?;
        if progman.0.is_null() {
            return None;
        }
        // Safe documented message asking Explorer to split desktop wallpaper layer behind icons
        let mut result: usize = 0;
        let _ = SendMessageTimeoutW(
            progman,
            0x052C,
            WPARAM(0xD),
            LPARAM(0x1),
            SMTO_NORMAL,
            1000,
            Some(&mut result),
        );
        let _ = SendMessageTimeoutW(progman, WM_NULL, WPARAM(0), LPARAM(0), SMTO_NORMAL, 250, None);

        // 1. Check classic top-level sibling WorkerW (Win10 / Win11 21H2–23H2)
        let mut worker_raw: isize = 0;
        let _ = EnumWindows(
            Some(find_workerw_cb),
            LPARAM(&mut worker_raw as *mut _ as isize),
        );
        if worker_raw != 0 {
            return Some(WorkerWTarget::Sibling(HWND(worker_raw as *mut _)));
        }

        // 2. Windows 11 24H2+ raised-desktop check: SHELLDLL_DefView directly under Progman
        let shelldll = wide("SHELLDLL_DefView");
        if let Ok(def_view) = FindWindowExW(progman, HWND(std::ptr::null_mut()), PCWSTR(shelldll.as_ptr()), None) {
            if !def_view.0.is_null() {
                return Some(WorkerWTarget::ProgmanChild { progman, def_view });
            }
        }
        None
    }

    pub fn probe_topology() -> String {
        unsafe {
            match locate_workerw() {
                Some(WorkerWTarget::Sibling(_)) => "win10-sibling".to_string(),
                Some(WorkerWTarget::ProgmanChild { .. }) => "win11-progman-child".to_string(),
                None => "none".to_string(),
            }
        }
    }

    /// Computes child coordinates relative to parent origin (handles negative monitor offsets cleanly).
    pub(crate) fn compute_local_coords(
        screen_x: i32,
        screen_y: i32,
        parent_left: i32,
        parent_top: i32,
    ) -> (i32, i32) {
        (screen_x - parent_left, screen_y - parent_top)
    }

    pub fn attach(
        hwnd_raw: isize,
        screen_x: i32,
        screen_y: i32,
        width: i32,
        height: i32,
    ) -> Result<String, String> {
        use windows::Win32::UI::WindowsAndMessaging::GetWindowRect;
        let hwnd = HWND(hwnd_raw as *mut _);
        unsafe {
            if let Some(target) = locate_workerw() {
                let (parent, insert_after, label) = match target {
                    WorkerWTarget::Sibling(w) => (w, HWND(std::ptr::null_mut()), "workerw"),
                    WorkerWTarget::ProgmanChild { progman, def_view } => {
                        (progman, def_view, "workerw-progman-child")
                    }
                };

                let mut pr = RECT::default();
                let (parent_left, parent_top) = if GetWindowRect(parent, &mut pr).is_ok() {
                    (pr.left, pr.top)
                } else {
                    (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN))
                };
                let (local_x, local_y) = compute_local_coords(screen_x, screen_y, parent_left, parent_top);

                let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
                let new_style = (style & !((WS_CAPTION.0 | WS_THICKFRAME.0 | WS_POPUP.0) as isize))
                    | (WS_CHILD.0 as isize);
                SetWindowLongPtrW(hwnd, GWL_STYLE, new_style);

                let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style | (WS_EX_TOOLWINDOW.0 as isize));

                let prev = SetParent(hwnd, parent);
                if prev.is_ok() {
                    // For Win11 24H2 ProgmanChild, insert directly AFTER SHELLDLL_DefView
                    // in Z-order so desktop icons stay cleanly above the live wallpaper!
                    let _ = SetWindowPos(
                        hwnd,
                        insert_after,
                        local_x,
                        local_y,
                        width,
                        height,
                        SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                    );
                    let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                    return Ok(label.to_string());
                }
            }

            // Safe fallback: bottom-most borderless window if neither WorkerW topology exists
            let _ = SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                screen_x,
                screen_y,
                width,
                height,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            Ok("bottom-fallback".to_string())
        }
    }

    pub fn detach(hwnd_raw: isize) {
        let hwnd = HWND(hwnd_raw as *mut _);
        unsafe {
            let _ = SetParent(hwnd, HWND(std::ptr::null_mut()));
            let _ = (SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, RECT::default());
            // Notify Explorer to repaint desktop wallpaper cleanly
            let _ = SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, None, SPIF_SENDCHANGE);
        }
    }

    pub fn is_fullscreen_active() -> bool {
        use windows::Win32::UI::WindowsAndMessaging::{
            GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId,
        };
        unsafe {
            let Ok(state) = SHQueryUserNotificationState() else {
                return false;
            };
            // Only genuine exclusive D3D fullscreen games should pause the live wallpaper.
            // QUNS_BUSY fires falsely for normal desktops, maximized apps, and Cadence's
            // own 1920x1080 transparent overlay windows!
            if state != QUNS_RUNNING_D3D_FULL_SCREEN {
                return false;
            }
            let fg = GetForegroundWindow();
            if fg.0.is_null() {
                return false;
            }
            let mut fg_pid = 0u32;
            GetWindowThreadProcessId(fg, Some(&mut fg_pid));
            if fg_pid == std::process::id() {
                return false;
            }
            let mut cls_buf = [0u16; 64];
            let len = GetClassNameW(fg, &mut cls_buf) as usize;
            let cls = String::from_utf16_lossy(&cls_buf[..len]);
            if cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" {
                return false;
            }
            let mut r = RECT::default();
            if GetWindowRect(fg, &mut r).is_ok() {
                let w = r.right - r.left;
                let h = r.bottom - r.top;
                let sw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
                let sh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
                if w < 640 || h < 480 || (sw > 0 && sh > 0 && w < 640) {
                    return false;
                }
            }
            true
        }
    }
}

#[cfg(windows)]
mod win_taskbar {
    use super::*;
    use std::ffi::c_void;
    use windows::core::{PCSTR, PCWSTR};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::LibraryLoader::{GetModuleHandleA, GetProcAddress};
    use windows::Win32::UI::WindowsAndMessaging::FindWindowW;

    #[repr(C)]
    struct AccentPolicy {
        accent_state: u32,
        accent_flags: u32,
        gradient_color: u32,
        animation_id: u32,
    }

    #[repr(C)]
    struct WindowCompositionAttribData {
        attribute: u32,
        data: *mut c_void,
        size_of_data: usize,
    }

    type SetWcaFn = unsafe extern "system" fn(HWND, *mut WindowCompositionAttribData) -> i32;

    pub fn apply(mode: &str) -> TaskbarAppearanceStatus {
        unsafe {
            let cls: Vec<u16> = "Shell_TrayWnd\0".encode_utf16().collect();
            let Ok(tray) = FindWindowW(PCWSTR(cls.as_ptr()), None) else {
                return TaskbarAppearanceStatus {
                    supported: false,
                    experimental: true,
                    mode: "default".to_string(),
                    note: "Could not locate Shell_TrayWnd.".to_string(),
                };
            };
            if tray.0.is_null() {
                return TaskbarAppearanceStatus {
                    supported: false,
                    experimental: true,
                    mode: "default".to_string(),
                    note: "Taskbar window handle unavailable.".to_string(),
                };
            }
            let Ok(user32) = GetModuleHandleA(PCSTR(b"user32.dll\0".as_ptr())) else {
                return TaskbarAppearanceStatus {
                    supported: false,
                    experimental: true,
                    mode: "default".to_string(),
                    note: "user32.dll unavailable.".to_string(),
                };
            };
            let Some(proc_addr) = GetProcAddress(user32, PCSTR(b"SetWindowCompositionAttribute\0".as_ptr())) else {
                return TaskbarAppearanceStatus {
                    supported: false,
                    experimental: true,
                    mode: "default".to_string(),
                    note: "SetWindowCompositionAttribute not available on this Windows build.".to_string(),
                };
            };
            let set_wca: SetWcaFn = std::mem::transmute(proc_addr);

            // ABGR colors
            let mut policy = match mode {
                "clear" => AccentPolicy {
                    accent_state: 2, // ACCENT_ENABLE_TRANSPARENTGRADIENT
                    accent_flags: 2,
                    gradient_color: 0x0100_0000,
                    animation_id: 0,
                },
                "blur" => AccentPolicy {
                    accent_state: 3, // ACCENT_ENABLE_BLURBEHIND
                    accent_flags: 2,
                    gradient_color: 0x6610_1218,
                    animation_id: 0,
                },
                "tint" => AccentPolicy {
                    accent_state: 4, // ACCENT_ENABLE_ACRYLICBLURBEHIND
                    accent_flags: 2,
                    gradient_color: 0x9916_131d,
                    animation_id: 0,
                },
                _ => AccentPolicy {
                    accent_state: 0, // ACCENT_DISABLED
                    accent_flags: 0,
                    gradient_color: 0,
                    animation_id: 0,
                },
            };

            let mut data = WindowCompositionAttribData {
                attribute: 19, // WCA_ACCENT_POLICY
                data: &mut policy as *mut _ as *mut c_void,
                size_of_data: std::mem::size_of::<AccentPolicy>(),
            };
            let ok = set_wca(tray, &mut data) != 0;
            TaskbarAppearanceStatus {
                supported: ok,
                experimental: true,
                mode: if ok { mode.to_string() } else { "default".to_string() },
                note: if ok {
                    "Experimental appearance applied via DWM accent policy (no DLL injection). Restores to default on exit.".to_string()
                } else {
                    "Windows rejected the experimental taskbar accent policy on this build.".to_string()
                },
            }
        }
    }
}


#[cfg(all(test, windows))]
mod tests {
    use super::win_wallpaper::compute_local_coords;

    #[test]
    fn test_compute_local_coords_mixed_monitors() {
        // Primary monitor at (0,0) on single display
        assert_eq!(compute_local_coords(0, 0, 0, 0), (0, 0));
        // Secondary monitor to the LEFT (-1920, 0) with virtual origin (-1920, 0)
        assert_eq!(compute_local_coords(-1920, 0, -1920, 0), (0, 0));
        assert_eq!(compute_local_coords(0, 0, -1920, 0), (1920, 0));
        // Vertically stacked display with negative top offset
        assert_eq!(compute_local_coords(0, 0, 0, -1080), (0, 1080));
    }
}
