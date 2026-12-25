use std::sync::Arc;

use chrono::Utc;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::events::{EVT_DIARY_UPDATED, EVT_LYRICS_UPDATED, EVT_SETTINGS_CHANGED};
use crate::models::{
    AppCapabilities, AudioFrame, AudioSessionInfo, BluetoothDeviceInfo, CitySearchResult,
    CustomWallpaperItem, DiaryEntry, DiaryStats, EnvironmentInfo, InstalledTheme,
    InstalledVisualizer, KeyboardTickEvent, LyricsResult, LyricsSearchCandidate, MonitorInfo,
    PlaybackState, ProcessDiagnostics, TaskbarAppearanceStatus, ThemeCatalogEntry, ThemeManifest,
    VisualizerCatalogEntry, VisualizerManifest, WeatherForecast,
};
use crate::services::audio::{AudioConfig, AudioService};
use crate::services::audio_sessions;
use crate::services::bluetooth;
use crate::services::diagnostics;
use crate::services::display;
use crate::services::keyboard::KeyboardService;
use crate::services::lyrics::LyricsService;
use crate::services::media::MediaService;
use crate::services::storage::StorageService;
use crate::services::themes::ThemeService;
use crate::services::visualizers::VisualizerService;
use crate::services::wallpaper::{detect_capabilities, WallpaperHostService};
use crate::services::weather::WeatherService;
use crate::windows as win_mgr;

pub struct AppState {
    pub storage: Arc<StorageService>,
    pub media: Arc<MediaService>,
    pub lyrics: Arc<LyricsService>,
    pub audio: Arc<AudioService>,
    pub weather: Arc<WeatherService>,
    pub wallpaper_host: Arc<WallpaperHostService>,
    pub keyboard: Arc<KeyboardService>,
    pub themes: Arc<ThemeService>,
    pub visualizers: Arc<VisualizerService>,
}

// ---- Playback / Media ----

#[tauri::command]
pub fn get_playback_state(state: State<'_, AppState>) -> PlaybackState {
    state.media.get_state()
}

#[tauri::command]
pub fn media_play(state: State<'_, AppState>) {
    state.media.play();
}

#[tauri::command]
pub fn media_pause(state: State<'_, AppState>) {
    state.media.pause();
}

#[tauri::command]
pub fn media_toggle(state: State<'_, AppState>) {
    state.media.toggle();
}

#[tauri::command]
pub fn media_next(state: State<'_, AppState>) {
    state.media.next();
}

#[tauri::command]
pub fn media_previous(state: State<'_, AppState>) {
    state.media.previous();
}

#[tauri::command]
pub fn media_seek(state: State<'_, AppState>, position_ms: u64) {
    state.media.seek(position_ms);
}

#[tauri::command]
pub fn media_select_session(state: State<'_, AppState>, session_id: Option<String>) {
    state.media.select_session(session_id);
}

#[tauri::command]
pub fn media_refresh(state: State<'_, AppState>) {
    state.media.refresh();
}

// ---- Lyrics ----

#[tauri::command]
pub async fn get_lyrics(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    artist: String,
    album: String,
    duration_ms: u64,
    force_refresh: bool,
) -> Result<LyricsResult, String> {
    let res = state
        .lyrics
        .get_lyrics(&title, &artist, &album, duration_ms, force_refresh)
        .await;
    crate::services::diagnostics::diag_append(
        "CMD_GET_LYRICS",
        &format!(
            "title='{}' artist='{}' dur={}ms force={} -> key='{}' status={:?} lines={} word_sync={}",
            title,
            artist,
            duration_ms,
            force_refresh,
            res.track_key,
            res.status,
            res.lines.len(),
            res.has_word_sync
        ),
    );
    let _ = app.emit(EVT_LYRICS_UPDATED, &res);
    Ok(res)
}

#[tauri::command]
pub fn get_environment_info(state: State<'_, AppState>) -> EnvironmentInfo {
    let pb = state.media.get_state();
    let mode = state.wallpaper_host.get_host_mode();
    crate::services::env_info::collect_environment_info(&pb, &mode)
}

#[tauri::command]
pub fn diag_log(tag: String, msg: String) {
    crate::services::diagnostics::diag_append(&tag, &msg);
}

#[tauri::command]
pub async fn search_lyrics(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<LyricsSearchCandidate>, String> {
    state.lyrics.search_lyrics(&query).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn apply_lyrics_candidate(
    app: AppHandle,
    state: State<'_, AppState>,
    track_key: String,
    candidate: LyricsSearchCandidate,
) -> Result<LyricsResult, String> {
    let res = state
        .lyrics
        .apply_candidate(&track_key, &candidate)
        .map_err(|e| e.to_string())?;
    let _ = app.emit(EVT_LYRICS_UPDATED, &res);
    Ok(res)
}

#[tauri::command]
pub fn import_lyrics_lrc(
    app: AppHandle,
    state: State<'_, AppState>,
    track_key: String,
    content: String,
) -> Result<LyricsResult, String> {
    let res = state
        .lyrics
        .import_lrc(&track_key, &content)
        .map_err(|e| e.to_string())?;
    let _ = app.emit(EVT_LYRICS_UPDATED, &res);
    Ok(res)
}

#[tauri::command]
pub fn set_lyrics_offset(
    state: State<'_, AppState>,
    track_key: String,
    offset_ms: i64,
) -> Result<(), String> {
    state
        .lyrics
        .set_offset(&track_key, offset_ms)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clear_lyrics_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.lyrics.clear_cache().map_err(|e| e.to_string())
}

// ---- Audio Analysis ----

#[tauri::command]
pub fn get_audio_frame(state: State<'_, AppState>) -> AudioFrame {
    state.audio.get_latest_frame()
}

#[tauri::command]
pub fn configure_audio(
    state: State<'_, AppState>,
    enabled: bool,
    synthetic_mode: bool,
    sensitivity: f32,
    attack: f32,
    release: f32,
    target_fps: u32,
) {
    state.audio.update_config(AudioConfig {
        enabled,
        synthetic_mode,
        sensitivity,
        attack,
        release,
        target_fps,
    });
}

// ---- Per-app Audio Sessions ----

#[tauri::command]
pub fn list_audio_sessions() -> Result<Vec<AudioSessionInfo>, String> {
    audio_sessions::list_audio_sessions()
}

#[tauri::command]
pub fn set_audio_session_volume(session_id: String, volume: f32) -> Result<(), String> {
    audio_sessions::set_session_volume(&session_id, volume)
}

#[tauri::command]
pub fn set_audio_session_mute(session_id: String, muted: bool) -> Result<(), String> {
    audio_sessions::set_session_mute(&session_id, muted)
}

// ---- Monitors & Brightness ----

#[tauri::command]
pub fn list_monitors() -> Vec<MonitorInfo> {
    display::enumerate_monitors()
}

#[tauri::command]
pub fn set_monitor_brightness(monitor_id: String, level: u32) -> Result<u32, String> {
    display::set_monitor_brightness(&monitor_id, level)
}

// ---- Bluetooth ----

#[tauri::command]
pub async fn list_bluetooth_devices() -> Vec<BluetoothDeviceInfo> {
    tokio::task::spawn_blocking(bluetooth::list_bluetooth_audio_devices)
        .await
        .unwrap_or_default()
}

// ---- Weather ----

#[tauri::command]
pub async fn get_weather_forecast(
    state: State<'_, AppState>,
    latitude: f64,
    longitude: f64,
    location_name: String,
    force_refresh: bool,
) -> Result<WeatherForecast, String> {
    state
        .weather
        .get_forecast(latitude, longitude, &location_name, force_refresh)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn search_weather_city(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<CitySearchResult>, String> {
    state
        .weather
        .search_city(&query)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn detect_approximate_location(
    state: State<'_, AppState>,
) -> Result<CitySearchResult, String> {
    state
        .weather
        .approximate_location()
        .await
        .map_err(|e| e.to_string())
}

// ---- Settings ----

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Option<Value>, String> {
    state.storage.get_setting("app").map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_settings(app: AppHandle, state: State<'_, AppState>, settings: Value) -> Result<(), String> {
    state
        .storage
        .set_setting("app", &settings)
        .map_err(|e| e.to_string())?;
    let _ = app.emit(EVT_SETTINGS_CHANGED, &settings);
    Ok(())
}

#[tauri::command]
pub fn get_autostart_status() -> bool {
    win_mgr::is_autostart_enabled()
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> Result<(), String> {
    win_mgr::set_autostart_enabled(enabled)
}

// ---- Windows & Overlays ----
// Note: On Windows, Tauri 2 requires WebviewWindowBuilder::build() to be called
// from async commands (off the main event-loop thread) to prevent WebView2
// initialization deadlocks/stalls.

#[tauri::command]
pub async fn set_island_window(
    app: AppHandle,
    visible: bool,
    width: f64,
    height: f64,
    top_offset: f64,
    position_align: String,
    always_on_top: bool,
    monitor_id: Option<String>,
) -> Result<(), String> {
    win_mgr::ensure_island_window(
        &app,
        visible,
        width,
        height,
        top_offset,
        &position_align,
        always_on_top,
        monitor_id.as_deref(),
    )
}

#[tauri::command]
pub fn resize_island(
    app: AppHandle,
    width: f64,
    height: f64,
    top_offset: f64,
    position_align: String,
    monitor_id: Option<String>,
) -> Result<(), String> {
    win_mgr::resize_island_window(
        &app,
        width,
        height,
        top_offset,
        &position_align,
        monitor_id.as_deref(),
    )
}

#[tauri::command]
pub async fn set_desktop_overlay(
    app: AppHandle,
    visible: bool,
    click_through: bool,
    always_on_top: bool,
    monitor_id: Option<String>,
) -> Result<(), String> {
    win_mgr::ensure_desktop_overlay(&app, visible, click_through, always_on_top, monitor_id.as_deref())
}

#[tauri::command]
pub async fn set_beat_glow_windows(
    app: AppHandle,
    enabled: bool,
    monitor_ids: Vec<String>,
) -> Result<(), String> {
    win_mgr::ensure_beat_glow_window(&app, enabled, &monitor_ids)
}

#[tauri::command]
pub async fn set_live_wallpaper(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
    monitor_id: Option<String>,
) -> Result<String, String> {
    let host = state.wallpaper_host.clone();
    win_mgr::ensure_wallpaper_window(&app, &host, enabled, monitor_id.as_deref())
}

#[tauri::command]
pub fn is_fullscreen_active(state: State<'_, AppState>) -> bool {
    state.wallpaper_host.is_fullscreen_app_active()
}

#[tauri::command]
pub async fn set_ambient_mode(
    app: AppHandle,
    show: bool,
    monitor_id: Option<String>,
) -> Result<(), String> {
    win_mgr::ensure_ambient_window(&app, show, monitor_id.as_deref())
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

#[tauri::command]
pub fn hide_main_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

#[tauri::command]
pub fn quit_app(app: AppHandle, state: State<'_, AppState>) {
    state.wallpaper_host.detach_all();
    state.wallpaper_host.restore_taskbar();
    state.keyboard.set_enabled(false, app.clone());
    state.audio.stop();
    state.media.stop();
    app.exit(0);
}

#[tauri::command]
pub fn get_capabilities() -> AppCapabilities {
    detect_capabilities()
}

#[tauri::command]
pub fn set_taskbar_appearance(
    state: State<'_, AppState>,
    mode: String,
) -> TaskbarAppearanceStatus {
    state.wallpaper_host.set_taskbar_appearance(&mode)
}

// ---- Keyboard Companion (Privacy-first key-press counter) ----

#[tauri::command]
pub fn set_keyboard_observer(app: AppHandle, state: State<'_, AppState>, enabled: bool) {
    state.keyboard.set_enabled(enabled, app);
}

#[tauri::command]
pub fn get_keyboard_stats(state: State<'_, AppState>) -> KeyboardTickEvent {
    state.keyboard.get_stats()
}

#[tauri::command]
pub fn reset_keyboard_count(state: State<'_, AppState>) {
    state.keyboard.reset_count();
}

// ---- Wallpaper Gallery ----

#[tauri::command]
pub fn get_wallpaper_favorites(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    state.storage.get_favorites().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_wallpaper_favorite(
    state: State<'_, AppState>,
    wallpaper_id: String,
) -> Result<bool, String> {
    state
        .storage
        .toggle_favorite(&wallpaper_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_custom_wallpapers(state: State<'_, AppState>) -> Result<Vec<CustomWallpaperItem>, String> {
    state.storage.list_custom_wallpapers().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_custom_wallpaper(
    state: State<'_, AppState>,
    name: String,
    category: String,
    kind: String,
    file_path: String,
) -> Result<CustomWallpaperItem, String> {
    let item = CustomWallpaperItem {
        id: format!("custom-{}", Utc::now().timestamp_millis()),
        name,
        category,
        kind,
        file_path,
        created_at_ms: Utc::now().timestamp_millis(),
    };
    state
        .storage
        .add_custom_wallpaper(&item)
        .map_err(|e| e.to_string())?;
    Ok(item)
}

#[tauri::command]
pub fn remove_custom_wallpaper(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state
        .storage
        .remove_custom_wallpaper(&id)
        .map_err(|e| e.to_string())
}

// ---- Listening Diary ----

#[tauri::command]
pub fn list_diary(
    state: State<'_, AppState>,
    query: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<DiaryEntry>, String> {
    state
        .storage
        .list_diary(query.as_deref(), limit.unwrap_or(200))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_diary_stats(state: State<'_, AppState>) -> Result<DiaryStats, String> {
    state.storage.diary_stats().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_diary_entry(app: AppHandle, state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state
        .storage
        .delete_diary_entry(id)
        .map_err(|e| e.to_string())?;
    let _ = app.emit(EVT_DIARY_UPDATED, ());
    Ok(())
}

#[tauri::command]
pub fn clear_diary(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.storage.clear_diary().map_err(|e| e.to_string())?;
    let _ = app.emit(EVT_DIARY_UPDATED, ());
    Ok(())
}

#[tauri::command]
pub fn export_diary_csv(state: State<'_, AppState>) -> Result<String, String> {
    state.storage.export_diary_csv().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_diary_json(state: State<'_, AppState>) -> Result<String, String> {
    let entries = state.storage.list_diary(None, 1000).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&entries).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_data_dir(state: State<'_, AppState>) -> String {
    state.storage.data_dir.to_string_lossy().to_string()
}

// ---- Performance Diagnostics ----

#[tauri::command]
pub fn get_process_diagnostics(app: AppHandle, state: State<'_, AppState>) -> ProcessDiagnostics {
    let labels: Vec<String> = app.webview_windows().keys().cloned().collect();
    let frame = state.audio.get_latest_frame();
    diagnostics::collect_diagnostics(labels, &frame)
}

#[tauri::command]
pub fn backup_settings(state: State<'_, AppState>, reason: String) -> Result<(), String> {
    state.storage.backup_settings(&reason).map_err(|e| e.to_string())
}

// ---- Theme Ecosystem (.cadencetheme) ----

#[tauri::command]
pub fn list_installed_themes(state: State<'_, AppState>) -> Result<Vec<InstalledTheme>, String> {
    state.themes.list_installed().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn install_theme_file(
    state: State<'_, AppState>,
    file_path: String,
) -> Result<InstalledTheme, String> {
    state
        .themes
        .install_from_file(std::path::Path::new(&file_path), "local")
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn install_theme_url(
    state: State<'_, AppState>,
    url: String,
    expected_sha256: Option<String>,
) -> Result<InstalledTheme, String> {
    state
        .themes
        .install_from_url(&url, expected_sha256.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn uninstall_theme(state: State<'_, AppState>, theme_id: String) -> Result<(), String> {
    state.themes.uninstall(&theme_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_theme_package(
    state: State<'_, AppState>,
    manifest: ThemeManifest,
    out_path: String,
) -> Result<u64, String> {
    state
        .themes
        .export_package(&manifest, std::path::Path::new(&out_path))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn fetch_theme_catalog(
    state: State<'_, AppState>,
    url: String,
) -> Result<Vec<ThemeCatalogEntry>, String> {
    state.themes.fetch_catalog(&url).await.map_err(|e| e.to_string())
}

// ---- Visualizer Ecosystem (.cadencevisualizer) ----

#[tauri::command]
pub fn list_installed_visualizers(
    state: State<'_, AppState>,
) -> Result<Vec<InstalledVisualizer>, String> {
    state.visualizers.list_installed().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn install_visualizer_file(
    state: State<'_, AppState>,
    file_path: String,
) -> Result<InstalledVisualizer, String> {
    state
        .visualizers
        .install_from_file(std::path::Path::new(&file_path), "local")
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn install_visualizer_url(
    state: State<'_, AppState>,
    url: String,
    expected_sha256: Option<String>,
) -> Result<InstalledVisualizer, String> {
    state
        .visualizers
        .install_from_url(&url, expected_sha256.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn uninstall_visualizer(
    state: State<'_, AppState>,
    visualizer_id: String,
) -> Result<(), String> {
    state
        .visualizers
        .uninstall(&visualizer_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_visualizer_package(
    state: State<'_, AppState>,
    manifest: VisualizerManifest,
    out_path: String,
) -> Result<u64, String> {
    state
        .visualizers
        .export_package(&manifest, std::path::Path::new(&out_path))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn fetch_visualizer_catalog(
    state: State<'_, AppState>,
    url: String,
) -> Result<Vec<VisualizerCatalogEntry>, String> {
    state
        .visualizers
        .fetch_catalog(&url)
        .await
        .map_err(|e| e.to_string())
}
