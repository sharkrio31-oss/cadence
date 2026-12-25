use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackStatus {
    Playing,
    Paused,
    Stopped,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorPalette {
    pub dominant: String,
    pub accent: String,
    pub secondary: String,
    pub dark: String,
    pub light: String,
    pub is_dark: bool,
}

impl Default for ColorPalette {
    fn default() -> Self {
        Self {
            dominant: "#4f6bff".to_string(),
            accent: "#8b5cf6".to_string(),
            secondary: "#06b6d4".to_string(),
            dark: "#0c1020".to_string(),
            light: "#e2e8f0".to_string(),
            is_dark: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
    pub position_ms: u64,
    pub position_updated_at_ms: i64,
    pub playback_rate: f64,
    pub status: PlaybackStatus,
    pub source_app_id: String,
    pub source_app_name: String,
    pub artwork_data_url: Option<String>,
    pub palette: ColorPalette,
    pub can_seek: bool,
    pub can_next: bool,
    pub can_previous: bool,
    pub can_play_pause: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSessionInfo {
    pub id: String,
    pub app_name: String,
    pub title: String,
    pub artist: String,
    pub status: PlaybackStatus,
    pub is_current: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub track: Option<Track>,
    pub sessions: Vec<MediaSessionInfo>,
    pub preferred_session_id: Option<String>,
    pub available: bool,
    pub error: Option<String>,
}

impl Default for PlaybackState {
    fn default() -> Self {
        Self {
            track: None,
            sessions: Vec::new(),
            preferred_session_id: None,
            available: false,
            error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricWord {
    pub text: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub index: usize,
    pub time_ms: u64,
    pub end_time_ms: Option<u64>,
    pub text: String,
    pub words: Vec<LyricWord>,
    pub has_word_timing: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LyricsSource {
    LrclibCache,
    LrclibApi,
    UserImport,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LyricsStatus {
    SyncedWord,
    SyncedLine,
    Plain,
    Instrumental,
    NotFound,
    Error,
    Loading,
    Idle,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsResult {
    pub track_key: String,
    pub lrclib_id: Option<i64>,
    pub status: LyricsStatus,
    pub source: LyricsSource,
    pub has_word_sync: bool,
    pub lines: Vec<LyricLine>,
    pub plain_lyrics: Option<String>,
    pub offset_ms: i64,
    pub raw_lrc: Option<String>,
    pub error_message: Option<String>,
    pub fetched_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsSearchCandidate {
    pub id: i64,
    pub track_name: String,
    pub artist_name: String,
    pub album_name: Option<String>,
    pub duration: Option<f64>,
    pub instrumental: bool,
    pub has_synced: bool,
    pub has_word_sync: bool,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioFrame {
    pub rms: f32,
    pub bass: f32,
    pub mid: f32,
    pub high: f32,
    pub beat: bool,
    pub beat_strength: f32,
    pub spectrum: Vec<f32>,
    pub is_synthetic: bool,
    pub active: bool,
    pub error: Option<String>,
    #[serde(default)]
    pub process_us: u64,
    #[serde(default)]
    pub endpoint_name: Option<String>,
    #[serde(default)]
    pub capture_latency_ms: f32,
}

impl Default for AudioFrame {
    fn default() -> Self {
        Self {
            rms: 0.0,
            bass: 0.0,
            mid: 0.0,
            high: 0.0,
            beat: false,
            beat_strength: 0.0,
            spectrum: vec![0.0; 24],
            is_synthetic: false,
            active: false,
            error: None,
            process_us: 0,
            endpoint_name: None,
            capture_latency_ms: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessDiagnostics {
    pub main_working_set_mb: f64,
    pub main_cpu_time_ms: u64,
    pub active_windows: usize,
    pub window_labels: Vec<String>,
    pub audio_process_us: u64,
    pub audio_active: bool,
    #[serde(default)]
    pub audio_endpoint: Option<String>,
    #[serde(default)]
    pub audio_capture_latency_ms: f32,
    pub os_uptime_hint_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuInfo {
    pub name: String,
    pub driver_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioEndpointSummary {
    pub name: String,
    pub is_default_console: bool,
    pub is_default_multimedia: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentInfo {
    pub os_name: String,
    pub os_version: String,
    pub build_number: u32,
    pub ubr: u32,
    pub edition: String,
    pub architecture: String,
    pub is_windows_11: bool,
    pub app_version: String,
    pub tauri_version: String,
    pub webview2_version: String,
    pub gpus: Vec<GpuInfo>,
    pub displays: Vec<MonitorInfo>,
    pub audio_endpoints: Vec<AudioEndpointSummary>,
    pub workerw_topology: String,
    pub wallpaper_host_mode: String,
    pub media_session_count: usize,
    pub media_apps: Vec<String>,
    pub has_playing_session: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeManifest {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub version: String,
    #[serde(default)]
    pub preview_image: Option<String>,
    #[serde(default)]
    pub wallpaper_asset: Option<String>,
    #[serde(default = "default_theme_category")]
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub license: String,
    #[serde(default)]
    pub license_url: Option<String>,
    #[serde(default)]
    pub source_url: Option<String>,
    #[serde(default)]
    pub checksums: std::collections::HashMap<String, String>,
    #[serde(default = "default_min_version")]
    pub min_cadence_version: String,
    #[serde(default)]
    pub compatible_features: Vec<String>,
    #[serde(default)]
    pub recommended_fps: Option<u32>,
    pub config: serde_json::Value,
}

fn default_theme_category() -> String {
    "Community".to_string()
}

fn default_min_version() -> String {
    "1.0.0".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledTheme {
    pub manifest: ThemeManifest,
    pub install_dir: String,
    pub preview_path: Option<String>,
    pub wallpaper_path: Option<String>,
    pub installed_at_ms: i64,
    pub size_bytes: u64,
    pub source: String, // "local" | "remote" | "preset"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeCatalogEntry {
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub version: String,
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub license: String,
    #[serde(default)]
    pub license_url: Option<String>,
    #[serde(default)]
    pub preview_url: Option<String>,
    pub download_url: String,
    #[serde(default)]
    pub size_bytes: u64,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub featured: bool,
    #[serde(default)]
    pub trending: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VisualizerManifest {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub version: String,
    pub base_mode: String, // constellation | flow | kinetic | particle | spiral | ink | horizon | orbit
    #[serde(default)]
    pub preview_image: Option<String>,
    #[serde(default = "default_visualizer_category")]
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub license: String,
    #[serde(default)]
    pub license_url: Option<String>,
    #[serde(default)]
    pub source_url: Option<String>,
    #[serde(default)]
    pub checksums: std::collections::HashMap<String, String>,
    #[serde(default = "default_min_version")]
    pub min_cadence_version: String,
    #[serde(default)]
    pub recommended_fps: Option<u32>,
    pub config: serde_json::Value,
}

fn default_visualizer_category() -> String {
    "Community".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledVisualizer {
    pub manifest: VisualizerManifest,
    pub install_dir: String,
    pub preview_path: Option<String>,
    pub installed_at_ms: i64,
    pub size_bytes: u64,
    pub source: String, // "local" | "remote"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VisualizerCatalogEntry {
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub version: String,
    pub base_mode: String,
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub license: String,
    #[serde(default)]
    pub preview_url: Option<String>,
    pub download_url: String,
    #[serde(default)]
    pub size_bytes: u64,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default = "default_min_version")]
    pub min_cadence_version: String,
    #[serde(default)]
    pub config: serde_json::Value,
    #[serde(default)]
    pub featured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioSessionInfo {
    pub id: String,
    pub pid: u32,
    pub name: String,
    pub exe_name: String,
    pub volume: f32,
    pub muted: bool,
    pub state: String,
    pub icon_data_url: Option<String>,
    pub is_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub id: String,
    pub device_name: String,
    pub friendly_name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub work_x: i32,
    pub work_y: i32,
    pub work_width: i32,
    pub work_height: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
    #[serde(default)]
    pub refresh_rate_hz: u32,
    pub brightness_supported: bool,
    pub brightness_method: String,
    pub brightness: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothDeviceInfo {
    pub id: String,
    pub name: String,
    pub connected: bool,
    pub device_type: String,
    pub battery_percent: Option<u32>,
    pub battery_available: bool,
    pub battery_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherHour {
    pub time_iso: String,
    pub temperature_c: f64,
    pub symbol_code: String,
    pub wind_mps: Option<f64>,
    pub humidity: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherForecast {
    pub location_name: String,
    pub latitude: f64,
    pub longitude: f64,
    pub current_temp_c: f64,
    pub current_symbol: String,
    pub wind_mps: Option<f64>,
    pub humidity: Option<f64>,
    pub hours: Vec<WeatherHour>,
    pub updated_at_ms: i64,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CitySearchResult {
    pub name: String,
    pub country: String,
    pub admin1: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiaryEntry {
    pub id: i64,
    pub track_key: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source_app: String,
    pub started_at_ms: i64,
    pub listened_ms: u64,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiaryTopItem {
    pub label: String,
    pub sublabel: String,
    pub play_count: u64,
    pub total_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiaryDailyPoint {
    pub date: String,
    pub total_ms: u64,
    pub plays: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiaryStats {
    pub total_plays: u64,
    pub total_ms: u64,
    pub unique_tracks: u64,
    pub unique_artists: u64,
    pub top_artists: Vec<DiaryTopItem>,
    pub top_tracks: Vec<DiaryTopItem>,
    pub last_7_days: Vec<DiaryDailyPoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperSceneSettings {
    pub reaction_intensity: f32,
    pub animation_speed: f32,
    pub music_sensitivity: f32,
    pub palette: String,
    pub brightness: f32,
    pub opacity: f32,
}

impl Default for WallpaperSceneSettings {
    fn default() -> Self {
        Self {
            reaction_intensity: 0.75,
            animation_speed: 1.0,
            music_sensitivity: 1.0,
            palette: "auto".to_string(),
            brightness: 0.85,
            opacity: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomWallpaperItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub kind: String, // "image" | "video"
    pub file_path: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyboardTickEvent {
    pub count: u64,
    pub wpm: u32,
    pub timestamp_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppCapabilities {
    pub os_version: String,
    pub build_number: u32,
    pub is_windows_11: bool,
    pub media_sessions_supported: bool,
    pub wasapi_loopback_supported: bool,
    pub workerw_wallpaper_supported: bool,
    pub lock_screen_note: String,
    pub taskbar_note: String,
    pub taskbar_experimental_available: bool,
    pub bluetooth_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskbarAppearanceStatus {
    pub supported: bool,
    pub experimental: bool,
    pub mode: String,
    pub note: String,
}
