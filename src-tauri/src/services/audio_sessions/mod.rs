use crate::models::AudioSessionInfo;

pub fn list_audio_sessions() -> Result<Vec<AudioSessionInfo>, String> {
    #[cfg(windows)]
    {
        win_sessions::list()
    }
    #[cfg(not(windows))]
    {
        Ok(Vec::new())
    }
}

pub fn set_session_volume(session_id: &str, volume: f32) -> Result<(), String> {
    #[cfg(windows)]
    {
        win_sessions::set_volume(session_id, volume.clamp(0.0, 1.0))
    }
    #[cfg(not(windows))]
    {
        let _ = (session_id, volume);
        Ok(())
    }
}

pub fn set_session_mute(session_id: &str, muted: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        win_sessions::set_mute(session_id, muted)
    }
    #[cfg(not(windows))]
    {
        let _ = (session_id, muted);
        Ok(())
    }
}

#[cfg(windows)]
mod win_sessions {
    use super::*;
    use std::path::Path;
    use windows::core::Interface;
    use windows::Win32::Foundation::{CloseHandle, MAX_PATH};
    use windows::Win32::Media::Audio::{
        eConsole, eRender, AudioSessionStateActive, AudioSessionStateExpired,
        AudioSessionStateInactive, IAudioSessionControl, IAudioSessionControl2,
        IAudioSessionEnumerator, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume,
        MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    fn get_enumerator() -> Result<IAudioSessionEnumerator, String> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let dev_enum: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|e| format!("IMMDeviceEnumerator failed: {e}"))?;
            let device = dev_enum
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .map_err(|e| format!("No default render device: {e}"))?;
            let manager: IAudioSessionManager2 = device
                .Activate(CLSCTX_ALL, None)
                .map_err(|e| format!("IAudioSessionManager2 failed: {e}"))?;
            manager
                .GetSessionEnumerator()
                .map_err(|e| format!("GetSessionEnumerator failed: {e}"))
        }
    }

    fn process_exe_name(pid: u32) -> (String, String) {
        if pid == 0 {
            return ("System Sounds".to_string(), "system".to_string());
        }
        unsafe {
            let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
                return (format!("Process {pid}"), format!("pid-{pid}"));
            };
            let mut buf = vec![0u16; MAX_PATH as usize];
            let mut size = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                windows::core::PWSTR(buf.as_mut_ptr()),
                &mut size,
            );
            let _ = CloseHandle(handle);
            if ok.is_ok() && size > 0 {
                let full = String::from_utf16_lossy(&buf[..size as usize]);
                let file = Path::new(&full)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("app.exe")
                    .to_string();
                let stem = Path::new(&file)
                    .file_stem()
                    .and_then(|n| n.to_str())
                    .unwrap_or(&file)
                    .to_string();
                let pretty = prettify_name(&stem);
                (pretty, file)
            } else {
                (format!("Process {pid}"), format!("pid-{pid}"))
            }
        }
    }

    fn prettify_name(stem: &str) -> String {
        match stem.to_lowercase().as_str() {
            "spotify" => "Spotify".to_string(),
            "chrome" => "Google Chrome".to_string(),
            "msedge" => "Microsoft Edge".to_string(),
            "firefox" => "Firefox".to_string(),
            "brave" => "Brave".to_string(),
            "discord" => "Discord".to_string(),
            "vlc" => "VLC Media Player".to_string(),
            "applemusic" => "Apple Music".to_string(),
            "steam" | "steamwebhelper" => "Steam".to_string(),
            _ => {
                let mut chars = stem.chars();
                match chars.next() {
                    Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
                    None => "Application".to_string(),
                }
            }
        }
    }

    pub fn list() -> Result<Vec<AudioSessionInfo>, String> {
        let enumerator = get_enumerator()?;
        let mut results = Vec::new();
        unsafe {
            let count = enumerator
                .GetCount()
                .map_err(|e| format!("GetCount failed: {e}"))?;
            for i in 0..count {
                let Ok(ctl): Result<IAudioSessionControl, _> = enumerator.GetSession(i) else {
                    continue;
                };
                let Ok(ctl2): Result<IAudioSessionControl2, _> = ctl.cast() else {
                    continue;
                };
                let Ok(vol): Result<ISimpleAudioVolume, _> = ctl.cast() else {
                    continue;
                };

                let pid = ctl2.GetProcessId().unwrap_or(0);
                let is_system = ctl2.IsSystemSoundsSession().is_ok();
                let state = match ctl.GetState() {
                    Ok(s) if s == AudioSessionStateActive => "active",
                    Ok(s) if s == AudioSessionStateInactive => "inactive",
                    Ok(s) if s == AudioSessionStateExpired => "expired",
                    _ => "unknown",
                };
                if state == "expired" {
                    continue;
                }

                let id_pwstr = ctl2.GetSessionInstanceIdentifier();
                let id = match id_pwstr {
                    Ok(p) => {
                        let s = p.to_string().unwrap_or_else(|_| format!("pid:{pid}"));
                        CoTaskMemFree(Some(p.0 as *const _));
                        s
                    }
                    Err(_) => format!("pid:{pid}:{i}"),
                };

                let display_pwstr = ctl.GetDisplayName();
                let raw_display = match display_pwstr {
                    Ok(p) => {
                        let s = p.to_string().unwrap_or_default();
                        CoTaskMemFree(Some(p.0 as *const _));
                        s
                    }
                    Err(_) => String::new(),
                };

                let (proc_name, exe_name) = process_exe_name(pid);
                let name = if is_system {
                    "System Sounds".to_string()
                } else if !raw_display.is_empty() && !raw_display.starts_with('@') {
                    raw_display
                } else {
                    proc_name
                };

                let volume = vol.GetMasterVolume().unwrap_or(1.0).clamp(0.0, 1.0);
                let muted = vol.GetMute().map(|b| b.as_bool()).unwrap_or(false);

                results.push(AudioSessionInfo {
                    id,
                    pid,
                    name,
                    exe_name,
                    volume,
                    muted,
                    state: state.to_string(),
                    icon_data_url: None,
                    is_system,
                });
            }
        }
        // Sort: active first, non-system first, alphabetical
        results.sort_by(|a, b| {
            let act = (b.state == "active").cmp(&(a.state == "active"));
            let sys = a.is_system.cmp(&b.is_system);
            act.then(sys).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        Ok(results)
    }

    fn find_volume_by_id(session_id: &str) -> Result<ISimpleAudioVolume, String> {
        let enumerator = get_enumerator()?;
        unsafe {
            let count = enumerator
                .GetCount()
                .map_err(|e| format!("GetCount failed: {e}"))?;
            for i in 0..count {
                let Ok(ctl): Result<IAudioSessionControl, _> = enumerator.GetSession(i) else {
                    continue;
                };
                let Ok(ctl2): Result<IAudioSessionControl2, _> = ctl.cast() else {
                    continue;
                };
                let id = match ctl2.GetSessionInstanceIdentifier() {
                    Ok(p) => {
                        let s = p.to_string().unwrap_or_default();
                        CoTaskMemFree(Some(p.0 as *const _));
                        s
                    }
                    Err(_) => continue,
                };
                if id == session_id {
                    return ctl
                        .cast::<ISimpleAudioVolume>()
                        .map_err(|e| format!("ISimpleAudioVolume cast failed: {e}"));
                }
            }
        }
        Err("Audio session no longer active".to_string())
    }

    pub fn set_volume(session_id: &str, volume: f32) -> Result<(), String> {
        let vol = find_volume_by_id(session_id)?;
        unsafe {
            vol.SetMasterVolume(volume, std::ptr::null())
                .map_err(|e| format!("SetMasterVolume failed: {e}"))
        }
    }

    pub fn set_mute(session_id: &str, muted: bool) -> Result<(), String> {
        let vol = find_volume_by_id(session_id)?;
        unsafe {
            vol.SetMute(muted, std::ptr::null())
                .map_err(|e| format!("SetMute failed: {e}"))
        }
    }
}
