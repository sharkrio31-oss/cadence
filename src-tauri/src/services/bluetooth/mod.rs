use crate::models::BluetoothDeviceInfo;

/// Enumerates paired/connected Bluetooth audio devices on Windows.
/// Battery percentages are reported ONLY when Windows explicitly exposes
/// DEVPKEY_Bluetooth_Battery ({104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2).
/// Never fabricates battery values.
pub fn list_bluetooth_audio_devices() -> Vec<BluetoothDeviceInfo> {
    #[cfg(windows)]
    {
        win_bt::enumerate()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

#[cfg(windows)]
mod win_bt {
    use super::*;
    use std::process::Command;
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    pub fn enumerate() -> Vec<BluetoothDeviceInfo> {
        // Query WinRT PnP Bluetooth devices + genuine battery property via PowerShell without popping a console window.
        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$devs = Get-PnpDevice -Class Bluetooth,AudioEndpoint | Where-Object { $_.FriendlyName -and $_.Status -eq 'OK' -and ($_.Class -eq 'Bluetooth' -or $_.InstanceId -like '*BTHENUM*' -or $_.InstanceId -like '*BTHLE*') }
$out = @()
foreach ($d in $devs) {
    if ($d.FriendlyName -match 'Enumerator|Protocol|RFCOMM|Service|Adapter|Generic|LE Device|TDI|Root') { continue }
    $batt = $null
    $p = Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction SilentlyContinue
    if ($p -and $p.Data -ne $null) { $batt = [int]$p.Data }
    $out += [PSCustomObject]@{
        id = $d.InstanceId
        name = $d.FriendlyName
        connected = ($d.Present -eq $true)
        deviceType = if ($d.FriendlyName -match 'AirPods|Buds|Headphone|Headset|WH-|WF-|Beats|Bose|Soundcore|JBL|Sony') { 'headphones' } else { 'audio' }
        battery = $batt
    }
}
$out | ConvertTo-Json -Compress
"#;

        let output = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        let Ok(out) = output else {
            return Vec::new();
        };
        if !out.status.success() {
            return Vec::new();
        }
        let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if text.is_empty() || text == "null" {
            return Vec::new();
        }

        let parsed: Vec<serde_json::Value> = if text.starts_with('[') {
            serde_json::from_str(&text).unwrap_or_default()
        } else if text.starts_with('{') {
            serde_json::from_str::<serde_json::Value>(&text)
                .map(|v| vec![v])
                .unwrap_or_default()
        } else {
            Vec::new()
        };

        let mut seen = std::collections::HashSet::new();
        let mut results = Vec::new();
        for item in parsed {
            let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
            if name.is_empty() || !seen.insert(name.to_lowercase()) {
                continue;
            }
            let id = item.get("id").and_then(|v| v.as_str()).unwrap_or(&name).to_string();
            let connected = item.get("connected").and_then(|v| v.as_bool()).unwrap_or(false);
            let device_type = item.get("deviceType").and_then(|v| v.as_str()).unwrap_or("audio").to_string();
            let battery_percent = item
                .get("battery")
                .and_then(|v| v.as_u64())
                .filter(|&b| b <= 100)
                .map(|b| b as u32);
            let battery_available = battery_percent.is_some();
            let battery_note = if battery_available {
                None
            } else {
                Some("Battery level not exposed by Windows driver for this device".to_string())
            };
            results.push(BluetoothDeviceInfo {
                id,
                name,
                connected,
                device_type,
                battery_percent,
                battery_available,
                battery_note,
            });
        }
        results
    }
}
