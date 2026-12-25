use crate::models::MonitorInfo;

pub fn enumerate_monitors() -> Vec<MonitorInfo> {
    #[cfg(windows)]
    {
        win_display::enumerate()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

pub fn set_monitor_brightness(monitor_id: &str, level: u32) -> Result<u32, String> {
    let clamped = level.min(100);
    #[cfg(windows)]
    {
        win_display::set_brightness(monitor_id, clamped)
    }
    #[cfg(not(windows))]
    {
        let _ = monitor_id;
        Err("Brightness control requires Windows".to_string())
    }
}

#[cfg(windows)]
mod win_display {
    use super::*;
    use std::ffi::OsString;
    use std::mem;
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::Devices::Display::{
        DestroyPhysicalMonitors, GetMonitorBrightness, GetMonitorCapabilities,
        GetNumberOfPhysicalMonitorsFromHMONITOR, GetPhysicalMonitorsFromHMONITOR,
        SetMonitorBrightness, MC_CAPS_BRIGHTNESS, PHYSICAL_MONITOR,
    };
    use windows::Win32::Foundation::{BOOL, LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW,
    };
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::WindowsAndMessaging::MONITORINFOF_PRIMARY;

    struct CollectedMonitor {
        hmon: HMONITOR,
        info: MONITORINFOEXW,
        dpi_x: u32,
    }

    unsafe extern "system" fn monitor_cb(
        hmon: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        data: LPARAM,
    ) -> BOOL {
        let vec = &mut *(data.0 as *mut Vec<CollectedMonitor>);
        let mut info: MONITORINFOEXW = mem::zeroed();
        info.monitorInfo.cbSize = mem::size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(hmon, &mut info as *mut _ as *mut _).as_bool() {
            let mut dx = 96u32;
            let mut dy = 96u32;
            let _ = GetDpiForMonitor(hmon, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
            vec.push(CollectedMonitor {
                hmon,
                info,
                dpi_x: dx.max(96),
            });
        }
        BOOL(1)
    }

    fn utf16_to_string(buf: &[u16]) -> String {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        OsString::from_wide(&buf[..len]).to_string_lossy().to_string()
    }

    fn query_refresh_rate(dev_buf: &[u16]) -> u32 {
        use windows::core::PCWSTR;
        use windows::Win32::Graphics::Gdi::{EnumDisplaySettingsW, DEVMODEW, ENUM_CURRENT_SETTINGS};
        unsafe {
            let mut dm: DEVMODEW = mem::zeroed();
            dm.dmSize = mem::size_of::<DEVMODEW>() as u16;
            if EnumDisplaySettingsW(PCWSTR(dev_buf.as_ptr()), ENUM_CURRENT_SETTINGS, &mut dm).as_bool() {
                dm.dmDisplayFrequency
            } else {
                0
            }
        }
    }

    /// Probes DDC/CI capabilities FIRST — never issues unsupported commands.
    fn query_ddc_brightness(hmon: HMONITOR) -> (bool, Option<u32>, String) {
        unsafe {
            let mut count = 0u32;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut count).is_err() || count == 0 {
                return (false, None, "unsupported".to_string());
            }
            let mut phys = vec![PHYSICAL_MONITOR::default(); count as usize];
            if GetPhysicalMonitorsFromHMONITOR(hmon, &mut phys).is_err() {
                return (false, None, "unsupported".to_string());
            }
            let mut supported = false;
            let mut level = None;
            let mut label = String::new();
            if let Some(pm) = phys.first() {
                let desc_buf = pm.szPhysicalMonitorDescription;
                label = utf16_to_string(&desc_buf);
                let mut caps = 0u32;
                let mut color_temps = 0u32;
                if GetMonitorCapabilities(pm.hPhysicalMonitor, &mut caps, &mut color_temps) == 1
                    && (caps & MC_CAPS_BRIGHTNESS) != 0
                {
                    let mut min_b = 0u32;
                    let mut cur_b = 0u32;
                    let mut max_b = 100u32;
                    if GetMonitorBrightness(pm.hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b) == 1
                        && max_b > min_b
                    {
                        supported = true;
                        let pct = ((cur_b.saturating_sub(min_b)) as f64 / (max_b - min_b) as f64 * 100.0)
                            .round()
                            .clamp(0.0, 100.0) as u32;
                        level = Some(pct);
                    }
                }
            }
            let _ = DestroyPhysicalMonitors(&phys);
            (supported, level, label)
        }
    }

    pub fn enumerate() -> Vec<MonitorInfo> {
        let mut collected: Vec<CollectedMonitor> = Vec::new();
        unsafe {
            let _ = EnumDisplayMonitors(
                HDC::default(),
                None,
                Some(monitor_cb),
                LPARAM(&mut collected as *mut _ as isize),
            );
        }

        let mut out = Vec::with_capacity(collected.len());
        for (idx, cm) in collected.into_iter().enumerate() {
            let dev = utf16_to_string(&cm.info.szDevice);
            let r = cm.info.monitorInfo.rcMonitor;
            let w = cm.info.monitorInfo.rcWork;
            let is_primary = (cm.info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY) != 0;
            let (ddc_ok, ddc_level, ddc_desc) = query_ddc_brightness(cm.hmon);
            let friendly = if !ddc_desc.is_empty() && ddc_desc != "unsupported" {
                ddc_desc
            } else if is_primary {
                format!("Display {} (Primary)", idx + 1)
            } else {
                format!("Display {}", idx + 1)
            };
            let method = if ddc_ok { "ddc-ci" } else { "unsupported" };
            out.push(MonitorInfo {
                id: dev.clone(),
                device_name: dev,
                friendly_name: friendly,
                x: r.left,
                y: r.top,
                width: (r.right - r.left).max(1),
                height: (r.bottom - r.top).max(1),
                work_x: w.left,
                work_y: w.top,
                work_width: (w.right - w.left).max(1),
                work_height: (w.bottom - w.top).max(1),
                scale_factor: cm.dpi_x as f64 / 96.0,
                is_primary,
                refresh_rate_hz: query_refresh_rate(&cm.info.szDevice),
                brightness_supported: ddc_ok,
                brightness_method: method.to_string(),
                brightness: ddc_level,
            });
        }
        // Sort primary first
        out.sort_by(|a, b| b.is_primary.cmp(&a.is_primary).then(a.x.cmp(&b.x)));
        out
    }

    pub fn set_brightness(monitor_id: &str, level_pct: u32) -> Result<u32, String> {
        let mut collected: Vec<CollectedMonitor> = Vec::new();
        unsafe {
            let _ = EnumDisplayMonitors(
                HDC::default(),
                None,
                Some(monitor_cb),
                LPARAM(&mut collected as *mut _ as isize),
            );
        }
        let target = collected
            .into_iter()
            .find(|c| utf16_to_string(&c.info.szDevice) == monitor_id)
            .ok_or_else(|| "Selected monitor not found".to_string())?;

        unsafe {
            let mut count = 0u32;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(target.hmon, &mut count).is_err() || count == 0
            {
                return Err("This display does not expose hardware brightness control (DDC/CI)".to_string());
            }
            let mut phys = vec![PHYSICAL_MONITOR::default(); count as usize];
            if GetPhysicalMonitorsFromHMONITOR(target.hmon, &mut phys).is_err() {
                return Err("Failed to query physical monitor handle".to_string());
            }
            let res = if let Some(pm) = phys.first() {
                let mut caps = 0u32;
                let mut temps = 0u32;
                if GetMonitorCapabilities(pm.hPhysicalMonitor, &mut caps, &mut temps) != 1
                    || (caps & MC_CAPS_BRIGHTNESS) == 0
                {
                    Err("Monitor does not report DDC/CI brightness capability".to_string())
                } else {
                    let mut min_b = 0u32;
                    let mut cur_b = 0u32;
                    let mut max_b = 100u32;
                    if GetMonitorBrightness(pm.hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b)
                        != 1
                        || max_b <= min_b
                    {
                        Err("Unable to read monitor brightness range".to_string())
                    } else {
                        let raw = min_b
                            + ((max_b - min_b) as f64 * (level_pct as f64 / 100.0)).round() as u32;
                        if SetMonitorBrightness(pm.hPhysicalMonitor, raw.clamp(min_b, max_b)) == 1 {
                            Ok(level_pct)
                        } else {
                            Err("DDC/CI SetMonitorBrightness failed on this display".to_string())
                        }
                    }
                }
            } else {
                Err("No physical monitor available".to_string())
            };
            let _ = DestroyPhysicalMonitors(&phys);
            res
        }
    }
}
