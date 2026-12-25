use once_cell::sync::Lazy;
use parking_lot::Mutex;
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewUrl,
    WebviewWindowBuilder,
};

use crate::models::MonitorInfo;
use crate::services::display;
use crate::services::wallpaper::WallpaperHostService;

/// Serializes window creation/visibility transitions so concurrent async calls
/// cannot race on the same WebView2 window label.
static WINDOW_OP_LOCK: Lazy<Mutex<()>> = Lazy::new(|| Mutex::new(()));

fn compute_island_rect(
    mon: Option<&MonitorInfo>,
    width: f64,
    height: f64,
    top_offset: f64,
    position_align: &str,
) -> (i32, i32, u32, u32, f64) {
    let scale = mon.map(|m| m.scale_factor).unwrap_or(1.0);
    let pw = (width * scale).round().max(1.0) as u32;
    let ph = (height * scale).round().max(1.0) as u32;
    let (px, py) = if let Some(m) = mon {
        let x = match position_align {
            "left" => m.work_x + (24.0 * scale).round() as i32,
            "right" => m.work_x + m.work_width - pw as i32 - (24.0 * scale).round() as i32,
            _ => m.work_x + (m.work_width - pw as i32) / 2,
        };
        let y = m.work_y + (top_offset * scale).round() as i32;
        (x, y)
    } else {
        (400, 14)
    };
    (px, py, pw, ph, scale)
}

pub fn find_monitor(monitor_id: Option<&str>) -> Option<MonitorInfo> {
    let monitors = display::enumerate_monitors();
    if let Some(id) = monitor_id {
        if let Some(m) = monitors.iter().find(|m| m.id == id || m.device_name == id) {
            return Some(m.clone());
        }
    }
    monitors
        .iter()
        .find(|m| m.is_primary)
        .cloned()
        .or_else(|| monitors.into_iter().next())
}

pub fn ensure_island_window(
    app: &AppHandle,
    visible: bool,
    width: f64,
    height: f64,
    top_offset: f64,
    position_align: &str,
    always_on_top: bool,
    monitor_id: Option<&str>,
) -> Result<(), String> {
    let _guard = WINDOW_OP_LOCK.lock();
    let mon = find_monitor(monitor_id);
    let label = "island";
    let (px, py, pw, ph, scale) =
        compute_island_rect(mon.as_ref(), width, height, top_offset, position_align);

    if let Some(win) = app.get_webview_window(label) {
        if !visible {
            let _ = win.hide();
            return Ok(());
        }
        let _ = win.set_size(Size::Physical(PhysicalSize::new(pw, ph)));
        let _ = win.set_position(Position::Physical(PhysicalPosition::new(px, py)));
        let _ = win.set_always_on_top(always_on_top);
        let _ = win.show();
        return Ok(());
    }

    if !visible {
        return Ok(());
    }

    let win = WebviewWindowBuilder::new(
        app,
        label,
        WebviewUrl::App("index.html".into()),
    )
    .initialization_script("window.__CADENCE_VIEW__ = 'island';")
    .title("Cadence Island")
    .inner_size(width, height)
    .position(px as f64 / scale, py as f64 / scale)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(always_on_top)
    .skip_taskbar(true)
    .resizable(false)
    .visible(false)
    .build()
    .map_err(|e| format!("Failed to create island window: {e}"))?;

    let _ = win.set_size(Size::Physical(PhysicalSize::new(pw, ph)));
    let _ = win.set_position(Position::Physical(PhysicalPosition::new(px, py)));
    let _ = win.set_always_on_top(always_on_top);
    win.show()
        .map_err(|e| format!("Failed to show island window: {e}"))?;
    Ok(())
}

pub fn resize_island_window(
    app: &AppHandle,
    width: f64,
    height: f64,
    top_offset: f64,
    position_align: &str,
    monitor_id: Option<&str>,
) -> Result<(), String> {
    let Some(win) = app.get_webview_window("island") else {
        return Ok(());
    };
    let mon = find_monitor(monitor_id);
    let (px, py, pw, ph, _scale) =
        compute_island_rect(mon.as_ref(), width, height, top_offset, position_align);
    let _ = win.set_size(Size::Physical(PhysicalSize::new(pw, ph)));
    let _ = win.set_position(Position::Physical(PhysicalPosition::new(px, py)));
    Ok(())
}

pub fn ensure_desktop_overlay(
    app: &AppHandle,
    visible: bool,
    click_through: bool,
    always_on_top: bool,
    monitor_id: Option<&str>,
) -> Result<(), String> {
    let _guard = WINDOW_OP_LOCK.lock();
    let label = "desktop-overlay";
    let mon = find_monitor(monitor_id);

    if let Some(win) = app.get_webview_window(label) {
        if !visible {
            let _ = win.hide();
            return Ok(());
        }
        if let Some(ref m) = mon {
            let _ = win.set_position(Position::Physical(PhysicalPosition::new(m.work_x, m.work_y)));
            let _ = win.set_size(Size::Physical(PhysicalSize::new(
                m.work_width.max(320) as u32,
                m.work_height.max(240) as u32,
            )));
        }
        let _ = win.set_ignore_cursor_events(click_through);
        let _ = win.set_always_on_top(always_on_top);
        win.show()
            .map_err(|e| format!("Failed to show desktop overlay: {e}"))?;
        return Ok(());
    }

    if !visible {
        return Ok(());
    }

    let mut builder = WebviewWindowBuilder::new(
        app,
        label,
        WebviewUrl::App("index.html".into()),
    )
    .initialization_script("window.__CADENCE_VIEW__ = 'desktop-overlay';")
    .title("Cadence Desktop Overlay")
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(always_on_top)
    .skip_taskbar(true)
    .resizable(false)
    .visible(false);

    if let Some(ref m) = mon {
        builder = builder
            .position(m.work_x as f64 / m.scale_factor, m.work_y as f64 / m.scale_factor)
            .inner_size(
                m.work_width.max(320) as f64 / m.scale_factor,
                m.work_height.max(240) as f64 / m.scale_factor,
            );
    }

    let win = builder
        .build()
        .map_err(|e| format!("Failed to create desktop overlay: {e}"))?;

    if let Some(ref m) = mon {
        let _ = win.set_position(Position::Physical(PhysicalPosition::new(m.work_x, m.work_y)));
        let _ = win.set_size(Size::Physical(PhysicalSize::new(
            m.work_width.max(320) as u32,
            m.work_height.max(240) as u32,
        )));
    }
    let _ = win.set_ignore_cursor_events(click_through);
    let _ = win.set_always_on_top(always_on_top);
    win.show()
        .map_err(|e| format!("Failed to show desktop overlay: {e}"))?;
    Ok(())
}

pub fn ensure_beat_glow_window(
    app: &AppHandle,
    enabled: bool,
    monitor_ids: &[String],
) -> Result<(), String> {
    let _guard = WINDOW_OP_LOCK.lock();
    let monitors = display::enumerate_monitors();
    let targets: Vec<MonitorInfo> = if monitor_ids.is_empty() {
        monitors.iter().filter(|m| m.is_primary).cloned().collect()
    } else {
        monitors
            .iter()
            .filter(|m| monitor_ids.iter().any(|id| id == &m.id || id == &m.device_name))
            .cloned()
            .collect()
    };

    // Hide any beat-glow windows no longer targeted
    for (label, win) in app.webview_windows() {
        if label.starts_with("beat-glow-") {
            let keep = enabled
                && targets
                    .iter()
                    .any(|m| sanitize_label("beat-glow-", &m.id) == label);
            if !keep {
                let _ = win.hide();
            }
        }
    }

    if !enabled {
        return Ok(());
    }

    for mon in targets {
        let label = sanitize_label("beat-glow-", &mon.id);
        let mon_id_escaped = serde_json::to_string(&mon.id).unwrap_or_else(|_| "\"\"".to_string());
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.set_position(Position::Physical(PhysicalPosition::new(mon.x, mon.y)));
            let _ = win.set_size(Size::Physical(PhysicalSize::new(
                mon.width as u32,
                mon.height as u32,
            )));
            let _ = win.set_ignore_cursor_events(true);
            let _ = win.set_always_on_top(true);
            let _ = win.show();
            continue;
        }

        let win = WebviewWindowBuilder::new(
            app,
            &label,
            WebviewUrl::App("index.html".into()),
        )
        .initialization_script(&format!(
            "window.__CADENCE_VIEW__ = 'beat-glow'; window.__CADENCE_MONITOR_ID__ = {};",
            mon_id_escaped
        ))
        .title("Cadence Beat Glow")
        .position(mon.x as f64 / mon.scale_factor, mon.y as f64 / mon.scale_factor)
        .inner_size(mon.width as f64 / mon.scale_factor, mon.height as f64 / mon.scale_factor)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .build()
        .map_err(|e| format!("Failed to create beat glow window: {e}"))?;

        let _ = win.set_position(Position::Physical(PhysicalPosition::new(mon.x, mon.y)));
        let _ = win.set_size(Size::Physical(PhysicalSize::new(
            mon.width as u32,
            mon.height as u32,
        )));
        let _ = win.set_ignore_cursor_events(true);
        win.show()
            .map_err(|e| format!("Failed to show beat glow window: {e}"))?;
    }

    Ok(())
}

pub fn ensure_wallpaper_window(
    app: &AppHandle,
    host: &WallpaperHostService,
    enabled: bool,
    monitor_id: Option<&str>,
) -> Result<String, String> {
    let _guard = WINDOW_OP_LOCK.lock();
    if !enabled {
        for (label, win) in app.webview_windows() {
            if label.starts_with("wallpaper-") {
                host.detach(&label);
                let _ = win.close();
            }
        }
        return Ok("stopped".to_string());
    }

    let mon = find_monitor(monitor_id).ok_or_else(|| "No monitors detected".to_string())?;
    let label = sanitize_label("wallpaper-", &mon.id);
    let mon_id_escaped = serde_json::to_string(&mon.id).unwrap_or_else(|_| "\"\"".to_string());

    // Close wallpaper windows on other monitors if switching
    for (existing_label, win) in app.webview_windows() {
        if existing_label.starts_with("wallpaper-") && existing_label != label {
            host.detach(&existing_label);
            let _ = win.close();
        }
    }

    let win = if let Some(existing) = app.get_webview_window(&label) {
        existing
    } else {
        WebviewWindowBuilder::new(
            app,
            &label,
            WebviewUrl::App("index.html".into()),
        )
        .initialization_script(&format!(
            "window.__CADENCE_VIEW__ = 'wallpaper'; window.__CADENCE_MONITOR_ID__ = {};",
            mon_id_escaped
        ))
        .title("Cadence Live Wallpaper")
        .position(mon.x as f64 / mon.scale_factor, mon.y as f64 / mon.scale_factor)
        .inner_size(mon.width as f64 / mon.scale_factor, mon.height as f64 / mon.scale_factor)
        .decorations(false)
        .transparent(false)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .build()
        .map_err(|e| format!("Failed to create wallpaper window: {e}"))?
    };

    #[cfg(windows)]
    {
        let hwnd = win
            .hwnd()
            .map_err(|e| format!("Failed to acquire wallpaper HWND: {e}"))?;
        let mode = host.attach_behind_icons(
            &label,
            hwnd.0 as isize,
            mon.x,
            mon.y,
            mon.width,
            mon.height,
        )?;
        // Only apply layered cursor pass-through on bottom-fallback;
        // WorkerW windows already sit behind SHELLDLL_DefView icons.
        if mode != "workerw" {
            let _ = win.set_ignore_cursor_events(true);
        }
        Ok(mode)
    }

    #[cfg(not(windows))]
    {
        let _ = win.show();
        Ok("windowed".to_string())
    }
}

pub fn ensure_ambient_window(app: &AppHandle, show: bool, monitor_id: Option<&str>) -> Result<(), String> {
    let _guard = WINDOW_OP_LOCK.lock();
    let label = "ambient";
    if !show {
        if let Some(win) = app.get_webview_window(label) {
            let _ = win.hide();
        }
        return Ok(());
    }

    let mon = find_monitor(monitor_id);
    let win = if let Some(existing) = app.get_webview_window(label) {
        existing
    } else {
        let mut builder = WebviewWindowBuilder::new(
            app,
            label,
            WebviewUrl::App("index.html".into()),
        )
        .initialization_script("window.__CADENCE_VIEW__ = 'ambient';")
        .title("Cadence Ambient")
        .decorations(false)
        .transparent(false)
        .always_on_top(true)
        .skip_taskbar(false)
        .resizable(false)
        .visible(false);

        if let Some(ref m) = mon {
            builder = builder
                .position(m.x as f64 / m.scale_factor, m.y as f64 / m.scale_factor)
                .inner_size(m.width as f64 / m.scale_factor, m.height as f64 / m.scale_factor);
        }

        builder
            .build()
            .map_err(|e| format!("Failed to create ambient window: {e}"))?
    };

    if let Some(ref m) = mon {
        let _ = win.set_position(Position::Physical(PhysicalPosition::new(m.x, m.y)));
        let _ = win.set_size(Size::Physical(PhysicalSize::new(
            m.width as u32,
            m.height as u32,
        )));
    }
    let _ = win.set_fullscreen(true);
    win.show()
        .map_err(|e| format!("Failed to show ambient window: {e}"))?;
    let _ = win.set_focus();
    Ok(())
}

pub fn sanitize_label(prefix: &str, raw: &str) -> String {
    let mut s = String::from(prefix);
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            s.push(ch.to_ascii_lowercase());
        } else {
            s.push('_');
        }
    }
    s
}

/// Safe user-level Windows startup helper (HKCU\Software\Microsoft\Windows\CurrentVersion\Run).
/// Requires zero administrator privileges.
pub fn set_autostart_enabled(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::core::PCWSTR;
        use windows::Win32::System::Registry::{
            RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
            KEY_WRITE, REG_SZ,
        };
        let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Run\0"
            .encode_utf16()
            .collect();
        let name: Vec<u16> = "Cadence\0".encode_utf16().collect();
        unsafe {
            let mut hkey = HKEY::default();
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                PCWSTR(subkey.as_ptr()),
                0,
                KEY_WRITE,
                &mut hkey,
            )
            .ok()
            .map_err(|e| format!("Failed to open Run registry key: {e}"))?;

            let res = if enabled {
                let exe = std::env::current_exe()
                    .map_err(|e| format!("Could not determine executable path: {e}"))?;
                let val: Vec<u16> = format!("\"{}\"\0", exe.display()).encode_utf16().collect();
                let bytes = std::slice::from_raw_parts(val.as_ptr() as *const u8, val.len() * 2);
                RegSetValueExW(hkey, PCWSTR(name.as_ptr()), 0, REG_SZ, Some(bytes))
                    .ok()
                    .map_err(|e| format!("Failed to write autostart value: {e}"))
            } else {
                let _ = RegDeleteValueW(hkey, PCWSTR(name.as_ptr()));
                Ok(())
            };
            let _ = RegCloseKey(hkey);
            res
        }
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
        Ok(())
    }
}

pub fn is_autostart_enabled() -> bool {
    #[cfg(windows)]
    {
        use windows::core::PCWSTR;
        use windows::Win32::System::Registry::{
            RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
        };
        let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Run\0"
            .encode_utf16()
            .collect();
        let name: Vec<u16> = "Cadence\0".encode_utf16().collect();
        unsafe {
            let mut hkey = HKEY::default();
            if RegOpenKeyExW(
                HKEY_CURRENT_USER,
                PCWSTR(subkey.as_ptr()),
                0,
                KEY_READ,
                &mut hkey,
            )
            .is_err()
            {
                return false;
            }
            let mut size = 0u32;
            let ok = RegQueryValueExW(
                hkey,
                PCWSTR(name.as_ptr()),
                None,
                None,
                None,
                Some(&mut size),
            )
            .is_ok();
            let _ = RegCloseKey(hkey);
            ok
        }
    }
    #[cfg(not(windows))]
    {
        false
    }
}
