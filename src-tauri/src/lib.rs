pub mod commands;
pub mod events;
pub mod models;
pub mod services;
pub mod windows;

use std::sync::Arc;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

use commands::AppState;
use services::audio::AudioService;
use services::keyboard::KeyboardService;
use services::lyrics::LyricsService;
use services::media::MediaService;
use services::storage::StorageService;
use services::themes::ThemeService;
use services::visualizers::VisualizerService;
use services::wallpaper::WallpaperHostService;
use services::weather::WeatherService;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let storage = Arc::new(
        StorageService::new().expect("Failed to initialize SQLite storage for Cadence"),
    );
    let lyrics = Arc::new(LyricsService::new(storage.clone()));
    let media = Arc::new(MediaService::new(storage.clone(), lyrics.clone()));
    let audio = Arc::new(AudioService::new());
    let weather = Arc::new(WeatherService::new(storage.clone()));
    let wallpaper_host = Arc::new(WallpaperHostService::new());
    let keyboard = Arc::new(KeyboardService::new());
    let themes = Arc::new(ThemeService::new(storage.clone()));
    let visualizers = Arc::new(VisualizerService::new(storage.clone()));

    let app_state = AppState {
        storage: storage.clone(),
        media: media.clone(),
        lyrics: lyrics.clone(),
        audio: audio.clone(),
        weather: weather.clone(),
        wallpaper_host: wallpaper_host.clone(),
        keyboard: keyboard.clone(),
        themes: themes.clone(),
        visualizers: visualizers.clone(),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            commands::get_playback_state,
            commands::media_play,
            commands::media_pause,
            commands::media_toggle,
            commands::media_next,
            commands::media_previous,
            commands::media_seek,
            commands::media_select_session,
            commands::media_refresh,
            commands::get_lyrics,
            commands::search_lyrics,
            commands::apply_lyrics_candidate,
            commands::import_lyrics_lrc,
            commands::set_lyrics_offset,
            commands::clear_lyrics_cache,
            commands::get_audio_frame,
            commands::configure_audio,
            commands::list_audio_sessions,
            commands::set_audio_session_volume,
            commands::set_audio_session_mute,
            commands::list_monitors,
            commands::set_monitor_brightness,
            commands::list_bluetooth_devices,
            commands::get_weather_forecast,
            commands::search_weather_city,
            commands::detect_approximate_location,
            commands::get_settings,
            commands::save_settings,
            commands::get_autostart_status,
            commands::set_autostart,
            commands::set_island_window,
            commands::resize_island,
            commands::set_desktop_overlay,
            commands::set_beat_glow_windows,
            commands::set_live_wallpaper,
            commands::is_fullscreen_active,
            commands::set_ambient_mode,
            commands::show_main_window,
            commands::hide_main_window,
            commands::quit_app,
            commands::get_capabilities,
            commands::set_taskbar_appearance,
            commands::set_keyboard_observer,
            commands::get_keyboard_stats,
            commands::reset_keyboard_count,
            commands::get_wallpaper_favorites,
            commands::toggle_wallpaper_favorite,
            commands::list_custom_wallpapers,
            commands::add_custom_wallpaper,
            commands::remove_custom_wallpaper,
            commands::list_diary,
            commands::get_diary_stats,
            commands::delete_diary_entry,
            commands::clear_diary,
            commands::export_diary_csv,
            commands::export_diary_json,
            commands::get_data_dir,
            commands::get_process_diagnostics,
            commands::get_environment_info,
            commands::diag_log,
            commands::backup_settings,
            commands::list_installed_themes,
            commands::install_theme_file,
            commands::install_theme_url,
            commands::uninstall_theme,
            commands::export_theme_package,
            commands::fetch_theme_catalog,
            commands::list_installed_visualizers,
            commands::install_visualizer_file,
            commands::install_visualizer_url,
            commands::uninstall_visualizer,
            commands::export_visualizer_package,
            commands::fetch_visualizer_catalog,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    // Hide main control center to tray so companion stays active smoothly
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();

            // Build system tray menu
            let show_i = MenuItem::with_id(app, "show", "Open Cadence", true, None::<&str>)?;
            let toggle_i = MenuItem::with_id(app, "play_pause", "Play / Pause", true, None::<&str>)?;
            let next_i = MenuItem::with_id(app, "next", "Next Track", true, None::<&str>)?;
            let prev_i = MenuItem::with_id(app, "prev", "Previous Track", true, None::<&str>)?;
            let ambient_i = MenuItem::with_id(app, "ambient", "Ambient Screen", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit Cadence", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[&show_i, &sep, &toggle_i, &prev_i, &next_i, &sep, &ambient_i, &sep, &quit_i],
            )?;

            let icon = app
                .default_window_icon()
                .cloned()
                .expect("Missing default window icon");

            let _tray = TrayIconBuilder::new()
                .icon(icon)
                .menu(&menu)
                .tooltip("Cadence — Music Desktop Companion")
                .on_menu_event(|app, event| {
                    let st = app.state::<AppState>();
                    match event.id.as_ref() {
                        "show" => {
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.show();
                                let _ = w.unminimize();
                                let _ = w.set_focus();
                            }
                        }
                        "play_pause" => st.media.toggle(),
                        "next" => st.media.next(),
                        "prev" => st.media.previous(),
                        "ambient" => {
                            let app_clone = app.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Err(e) = windows::ensure_ambient_window(&app_clone, true, None) {
                                    log::warn!("Failed to open ambient window from tray: {e}");
                                }
                            });
                        }
                        "quit" => {
                            st.wallpaper_host.detach_all();
                            st.wallpaper_host.restore_taskbar();
                            st.keyboard.set_enabled(false, app.clone());
                            st.audio.stop();
                            st.media.stop();
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                })
                .build(app)?;

            // Start native event-driven media detection & WASAPI loopback analysis
            services::diagnostics::diag_append("APP", "Cadence v1.2.2 starting services");
            media.start(handle.clone());
            audio.start(handle.clone());

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Cadence application");
}
