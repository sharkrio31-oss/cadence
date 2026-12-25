use crate::models::{AudioEndpointSummary, EnvironmentInfo, GpuInfo, PlaybackState, PlaybackStatus};
use crate::services::display;
use crate::services::wallpaper::WallpaperHostService;

/// Collects a strictly privacy-safe snapshot of the runtime environment for
/// Windows 10 / Windows 11 diagnostics and comparison reports.
/// Never includes song titles, artists, albums, credentials, usernames, or personal file paths.
pub fn collect_environment_info(
    pb: &PlaybackState,
    wallpaper_host_mode: &str,
) -> EnvironmentInfo {
    let (os_name, os_version, build_number, ubr, edition, is_win11) = read_os_details();
    let arch = std::env::consts::ARCH.to_string();
    let webview2_version = read_webview2_version();
    let gpus = read_gpus_from_registry();
    let displays = display::enumerate_monitors();
    let audio_endpoints = enumerate_audio_endpoints();
    let workerw_topology = WallpaperHostService::probe_topology();

    let mut media_apps: Vec<String> = pb
        .sessions
        .iter()
        .map(|s| s.app_name.clone())
        .collect();
    media_apps.sort();
    media_apps.dedup();
    let has_playing_session = pb
        .sessions
        .iter()
        .any(|s| s.status == PlaybackStatus::Playing);

    EnvironmentInfo {
        os_name,
        os_version,
        build_number,
        ubr,
        edition,
        architecture: arch,
        is_windows_11: is_win11,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        tauri_version: "2".to_string(),
        webview2_version,
        gpus,
        displays,
        audio_endpoints,
        workerw_topology,
        wallpaper_host_mode: wallpaper_host_mode.to_string(),
        media_session_count: pb.sessions.len(),
        media_apps,
        has_playing_session,
    }
}

#[cfg(windows)]
fn read_os_details() -> (String, String, u32, u32, String, bool) {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
        REG_DWORD,
    };
    let subkey: Vec<u16> = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\0"
        .encode_utf16()
        .collect();
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(HKEY_LOCAL_MACHINE, PCWSTR(subkey.as_ptr()), 0, KEY_READ, &mut hkey).is_err() {
            return ("Windows".into(), "unknown".into(), 0, 0, "unknown".into(), false);
        }
        let read_str = |name: &str| -> String {
            let wn: Vec<u16> = format!("{name}\0").encode_utf16().collect();
            let mut buf = [0u16; 128];
            let mut len = (buf.len() * 2) as u32;
            if RegQueryValueExW(hkey, PCWSTR(wn.as_ptr()), None, None, Some(buf.as_mut_ptr() as *mut u8), Some(&mut len)).is_ok() {
                let chars = (len as usize / 2).saturating_sub(1);
                String::from_utf16_lossy(&buf[..chars.min(buf.len())])
            } else {
                String::new()
            }
        };
        let read_dword = |name: &str| -> u32 {
            let wn: Vec<u16> = format!("{name}\0").encode_utf16().collect();
            let mut val = 0u32;
            let mut len = std::mem::size_of::<u32>() as u32;
            let mut ty = REG_DWORD;
            if RegQueryValueExW(
                hkey,
                PCWSTR(wn.as_ptr()),
                None,
                Some(&mut ty),
                Some(&mut val as *mut u32 as *mut u8),
                Some(&mut len),
            )
            .is_ok()
            {
                val
            } else {
                0
            }
        };
        let build_s = read_str("CurrentBuild");
        let display_ver = read_str("DisplayVersion");
        let edition = read_str("EditionID");
        let product = read_str("ProductName");
        let ubr = read_dword("UBR");
        let _ = RegCloseKey(hkey);

        let build = build_s.parse::<u32>().unwrap_or(0);
        let is_w11 = build >= 22000;
        let os_name = if is_w11 {
            format!("Windows 11 {} {}", display_ver, edition).trim().to_string()
        } else {
            format!("{} {}", product, display_ver).trim().to_string()
        };
        let os_ver = format!("10.0.{}.{}", build, ubr);
        (os_name, os_ver, build, ubr, edition, is_w11)
    }
}

#[cfg(not(windows))]
fn read_os_details() -> (String, String, u32, u32, String, bool) {
    (std::env::consts::OS.into(), "unknown".into(), 0, 0, "unknown".into(), false)
}

#[cfg(windows)]
fn read_webview2_version() -> String {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE,
        KEY_READ,
    };
    let paths = [
        (HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"),
        (HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"),
        (HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"),
    ];
    let pv_name: Vec<u16> = "pv\0".encode_utf16().collect();
    for (root, path) in paths {
        let wp: Vec<u16> = format!("{path}\0").encode_utf16().collect();
        unsafe {
            let mut hkey = HKEY::default();
            if RegOpenKeyExW(root, PCWSTR(wp.as_ptr()), 0, KEY_READ, &mut hkey).is_ok() {
                let mut buf = [0u16; 64];
                let mut len = (buf.len() * 2) as u32;
                let ok = RegQueryValueExW(
                    hkey,
                    PCWSTR(pv_name.as_ptr()),
                    None,
                    None,
                    Some(buf.as_mut_ptr() as *mut u8),
                    Some(&mut len),
                )
                .is_ok();
                let _ = RegCloseKey(hkey);
                if ok && len > 2 {
                    let chars = (len as usize / 2).saturating_sub(1);
                    let ver = String::from_utf16_lossy(&buf[..chars.min(buf.len())]);
                    if !ver.trim().is_empty() && ver != "0.0.0.0" {
                        return ver;
                    }
                }
            }
        }
    }
    "unknown".to_string()
}

#[cfg(not(windows))]
fn read_webview2_version() -> String {
    "n/a".to_string()
}

/// Fast zero-spawn GPU enumeration straight from Windows Display Adapter registry class.
#[cfg(windows)]
fn read_gpus_from_registry() -> Vec<GpuInfo> {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
    };
    let mut gpus = Vec::new();
    let desc_w: Vec<u16> = "DriverDesc\0".encode_utf16().collect();
    let ver_w: Vec<u16> = "DriverVersion\0".encode_utf16().collect();

    for idx in 0..8u32 {
        let path = format!(
            "SYSTEM\\CurrentControlSet\\Control\\Class\\{{4d36e968-e325-11ce-bfc1-08002be10318}}\\{:04}\0",
            idx
        );
        let wp: Vec<u16> = path.encode_utf16().collect();
        unsafe {
            let mut hkey = HKEY::default();
            if RegOpenKeyExW(HKEY_LOCAL_MACHINE, PCWSTR(wp.as_ptr()), 0, KEY_READ, &mut hkey).is_err() {
                continue;
            }
            let read_s = |val_name: &[u16]| -> String {
                let mut buf = [0u16; 256];
                let mut len = (buf.len() * 2) as u32;
                if RegQueryValueExW(
                    hkey,
                    PCWSTR(val_name.as_ptr()),
                    None,
                    None,
                    Some(buf.as_mut_ptr() as *mut u8),
                    Some(&mut len),
                )
                .is_ok()
                    && len > 2
                {
                    let chars = (len as usize / 2).saturating_sub(1);
                    String::from_utf16_lossy(&buf[..chars.min(buf.len())])
                } else {
                    String::new()
                }
            };
            let name = read_s(&desc_w);
            let driver_version = read_s(&ver_w);
            let _ = RegCloseKey(hkey);
            if !name.trim().is_empty() && !name.contains("Basic Display") {
                gpus.push(GpuInfo {
                    name,
                    driver_version,
                });
            }
        }
    }
    gpus
}

#[cfg(not(windows))]
fn read_gpus_from_registry() -> Vec<GpuInfo> {
    Vec::new()
}

#[cfg(windows)]
fn enumerate_audio_endpoints() -> Vec<AudioEndpointSummary> {
    use windows::Win32::Media::Audio::{
        eConsole, eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ,
    };
    use windows::Win32::UI::Shell::PropertiesSystem::PROPERTYKEY;
    const PKEY_DEVICE_FRIENDLY_NAME: PROPERTYKEY = PROPERTYKEY {
        fmtid: windows::core::GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),
        pid: 14,
    };

    let mut out = Vec::new();
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let Ok(enumerator): Result<IMMDeviceEnumerator, _> =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
        else {
            return out;
        };

        let get_id_str = |dev: &windows::Win32::Media::Audio::IMMDevice| -> String {
            dev.GetId()
                .ok()
                .map(|p| {
                    let s = p.to_string().unwrap_or_default();
                    CoTaskMemFree(Some(p.0 as *const _));
                    s
                })
                .unwrap_or_default()
        };

        let def_console = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .ok()
            .map(|d| get_id_str(&d))
            .unwrap_or_default();
        let def_multi = enumerator
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .ok()
            .map(|d| get_id_str(&d))
            .unwrap_or_default();

        let Ok(col) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) else {
            return out;
        };
        let count = col.GetCount().unwrap_or(0);
        for i in 0..count {
            if let Ok(dev) = col.Item(i) {
                let id = get_id_str(&dev);
                let name = dev
                    .OpenPropertyStore(STGM_READ)
                    .ok()
                    .and_then(|st| {
                        let mut pv = st.GetValue(&PKEY_DEVICE_FRIENDLY_NAME).ok()?;
                        let s = pv.to_string();
                        let _ = windows::Win32::System::Com::StructuredStorage::PropVariantClear(&mut pv);
                        if s.trim().is_empty() { None } else { Some(s) }
                    })
                    .unwrap_or_else(|| "Output Device".to_string());
                out.push(AudioEndpointSummary {
                    name,
                    is_default_console: !def_console.is_empty() && id == def_console,
                    is_default_multimedia: !def_multi.is_empty() && id == def_multi,
                });
            }
        }
    }
    out
}

#[cfg(not(windows))]
fn enumerate_audio_endpoints() -> Vec<AudioEndpointSummary> {
    Vec::new()
}
