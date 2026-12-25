pub mod colors;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use chrono::Utc;
use parking_lot::RwLock;
use tauri::{AppHandle, Emitter};

use crate::events::EVT_PLAYBACK_STATE;
use crate::models::{ColorPalette, MediaSessionInfo, PlaybackState, PlaybackStatus, Track};
use crate::services::lyrics::LyricsService;
use crate::services::storage::StorageService;

pub struct MediaService {
    state: Arc<RwLock<PlaybackState>>,
    preferred_session: Arc<RwLock<Option<String>>>,
    command_tx: Arc<RwLock<Option<std::sync::mpsc::Sender<MediaCommand>>>>,
    running: Arc<AtomicBool>,
    storage: Arc<StorageService>,
    lyrics: Arc<LyricsService>,
}

enum MediaCommand {
    Play,
    Pause,
    Toggle,
    Next,
    Previous,
    Seek(u64),
    SelectSession,
    Refresh,
}

impl MediaService {
    pub fn new(storage: Arc<StorageService>, lyrics: Arc<LyricsService>) -> Self {
        Self {
            state: Arc::new(RwLock::new(PlaybackState::default())),
            preferred_session: Arc::new(RwLock::new(None)),
            command_tx: Arc::new(RwLock::new(None)),
            running: Arc::new(AtomicBool::new(false)),
            storage,
            lyrics,
        }
    }

    pub fn get_state(&self) -> PlaybackState {
        self.state.read().clone()
    }

    pub fn start(&self, app: AppHandle) {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }
        let (tx, rx) = std::sync::mpsc::channel::<MediaCommand>();
        *self.command_tx.write() = Some(tx);

        let state = self.state.clone();
        let preferred = self.preferred_session.clone();
        let running = self.running.clone();
        let storage = self.storage.clone();
        let lyrics = self.lyrics.clone();

        thread::Builder::new()
            .name("cadence-gsmtc-media".to_string())
            .spawn(move || {
                #[cfg(windows)]
                win_media::run_loop(app, state, preferred, running, rx, storage, lyrics);

                #[cfg(not(windows))]
                {
                    let _ = (app, state, preferred, running, rx, storage, lyrics);
                }
            })
            .ok();
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::SeqCst);
    }

    pub fn play(&self) {
        self.send(MediaCommand::Play);
    }
    pub fn pause(&self) {
        self.send(MediaCommand::Pause);
    }
    pub fn toggle(&self) {
        self.send(MediaCommand::Toggle);
    }
    pub fn next(&self) {
        self.send(MediaCommand::Next);
    }
    pub fn previous(&self) {
        self.send(MediaCommand::Previous);
    }
    pub fn seek(&self, position_ms: u64) {
        self.send(MediaCommand::Seek(position_ms));
    }
    pub fn select_session(&self, session_id: Option<String>) {
        *self.preferred_session.write() = session_id;
        self.send(MediaCommand::SelectSession);
    }
    pub fn refresh(&self) {
        self.send(MediaCommand::Refresh);
    }

    fn send(&self, cmd: MediaCommand) {
        if let Some(ref tx) = *self.command_tx.read() {
            let _ = tx.send(cmd);
        }
    }
}

pub fn friendly_app_name(app_id: &str) -> String {
    let lower = app_id.to_lowercase();
    if lower.contains("spotify") {
        "Spotify".to_string()
    } else if lower.contains("applemusic") || lower.contains("apple inc") || lower.contains("apple.music") {
        "Apple Music".to_string()
    } else if lower.contains("itunes") {
        "iTunes".to_string()
    } else if lower.contains("chrome") {
        "Chrome".to_string()
    } else if lower.contains("msedge") || lower.contains("edge") {
        "Microsoft Edge".to_string()
    } else if lower.contains("firefox") {
        "Firefox".to_string()
    } else if lower.contains("brave") {
        "Brave".to_string()
    } else if lower.contains("vlc") {
        "VLC".to_string()
    } else if lower.contains("zunemusic") || lower.contains("mediaplayer") {
        "Media Player".to_string()
    } else if lower.contains("tidal") {
        "TIDAL".to_string()
    } else if lower.contains("deezer") {
        "Deezer".to_string()
    } else if lower.contains("amazon") {
        "Amazon Music".to_string()
    } else if lower.contains("foobar") {
        "foobar2000".to_string()
    } else if lower.contains("musicbee") {
        "MusicBee".to_string()
    } else {
        app_id
            .split(['\\', '!', '.'])
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("exe") && !s.eq_ignore_ascii_case("app"))
            .last()
            .unwrap_or("Media App")
            .to_string()
    }
}

struct DiaryTracker {
    active_key: Option<String>,
    active_entry_id: Option<i64>,
    accumulated_ms: u64,
    last_tick: Instant,
    was_playing: bool,
}

impl DiaryTracker {
    fn new() -> Self {
        Self {
            active_key: None,
            active_entry_id: None,
            accumulated_ms: 0,
            last_tick: Instant::now(),
            was_playing: false,
        }
    }

    fn update(&mut self, track: Option<&Track>, storage: &StorageService, app: &AppHandle) {
        let now = Instant::now();
        let dt_ms = now.duration_since(self.last_tick).as_millis() as u64;
        self.last_tick = now;

        match track {
            Some(t) if !t.title.trim().is_empty() => {
                let key = LyricsService::make_track_key(&t.title, &t.artist, &t.album, t.duration_ms);
                let is_playing = t.status == PlaybackStatus::Playing;

                if self.active_key.as_deref() != Some(key.as_str()) {
                    // Flush previous entry if played for at least 5 seconds
                    self.flush(storage, app);
                    self.active_key = Some(key.clone());
                    self.accumulated_ms = 0;
                    self.was_playing = is_playing;
                    if is_playing {
                        if let Ok(id) = storage.add_diary_entry(
                            &key,
                            &t.title,
                            &t.artist,
                            &t.album,
                            &t.source_app_name,
                            Utc::now().timestamp_millis(),
                            0,
                            t.duration_ms,
                        ) {
                            self.active_entry_id = Some(id);
                            let _ = app.emit(crate::events::EVT_DIARY_UPDATED, ());
                        }
                    }
                } else if is_playing {
                    if self.active_entry_id.is_none() {
                        if let Ok(id) = storage.add_diary_entry(
                            &key,
                            &t.title,
                            &t.artist,
                            &t.album,
                            &t.source_app_name,
                            Utc::now().timestamp_millis(),
                            0,
                            t.duration_ms,
                        ) {
                            self.active_entry_id = Some(id);
                        }
                    }
                    if self.was_playing && dt_ms < 10_000 {
                        self.accumulated_ms += dt_ms;
                        if let Some(id) = self.active_entry_id {
                            let _ = storage.update_diary_listened_ms(id, self.accumulated_ms);
                        }
                    }
                    self.was_playing = true;
                } else {
                    self.was_playing = false;
                }
            }
            _ => {
                self.flush(storage, app);
                self.active_key = None;
                self.was_playing = false;
            }
        }
    }

    fn flush(&mut self, storage: &StorageService, app: &AppHandle) {
        if let Some(id) = self.active_entry_id.take() {
            if self.accumulated_ms < 5_000 {
                let _ = storage.delete_diary_entry(id);
            } else {
                let _ = storage.update_diary_listened_ms(id, self.accumulated_ms);
                let _ = app.emit(crate::events::EVT_DIARY_UPDATED, ());
            }
        }
        self.accumulated_ms = 0;
    }
}

#[cfg(windows)]
mod win_media {
    use super::*;
    use base64::engine::general_purpose::STANDARD as B64;
    use base64::Engine;
    use std::sync::mpsc::Receiver;
    use windows::Foundation::TypedEventHandler;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    struct ArtCacheEntry {
        data_url: String,
        palette: ColorPalette,
    }

    pub fn run_loop(
        app: AppHandle,
        state: Arc<RwLock<PlaybackState>>,
        preferred: Arc<RwLock<Option<String>>>,
        running: Arc<AtomicBool>,
        rx: Receiver<MediaCommand>,
        storage: Arc<StorageService>,
        lyrics: Arc<LyricsService>,
    ) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }

        let manager = match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .and_then(|op| op.get())
        {
            Ok(m) => m,
            Err(e) => {
                let err_state = PlaybackState {
                    available: false,
                    error: Some(format!("Windows Media Transport Controls unavailable: {e}")),
                    ..PlaybackState::default()
                };
                *state.write() = err_state.clone();
                let _ = app.emit(EVT_PLAYBACK_STATE, &err_state);
                return;
            }
        };

        // Wake flag triggered by native GSMTC events (low-overhead, event-driven!)
        let dirty = Arc::new(AtomicBool::new(true));
        {
            let d = dirty.clone();
            let _ = manager.CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
                d.store(true, Ordering::Release);
                Ok(())
            }));
        }
        {
            let d = dirty.clone();
            let _ = manager.SessionsChanged(&TypedEventHandler::new(move |_, _| {
                d.store(true, Ordering::Release);
                Ok(())
            }));
        }

        let mut subscribed_id: Option<String> = None;
        let mut current_session_obj: Option<GlobalSystemMediaTransportControlsSession> = None;
        let mut art_cache: HashMap<String, ArtCacheEntry> = HashMap::new();
        let mut last_sync = Instant::now();
        let mut last_track_key: Option<String> = None;
        let mut diary = DiaryTracker::new();

        while running.load(Ordering::Relaxed) {
            // Drain pending control commands
            while let Ok(cmd) = rx.try_recv() {
                if let Some(ref s) = current_session_obj {
                    match cmd {
                        MediaCommand::Play => {
                            let _ = s.TryPlayAsync().and_then(|o| o.get());
                        }
                        MediaCommand::Pause => {
                            let _ = s.TryPauseAsync().and_then(|o| o.get());
                        }
                        MediaCommand::Toggle => {
                            let _ = s.TryTogglePlayPauseAsync().and_then(|o| o.get());
                        }
                        MediaCommand::Next => {
                            let _ = s.TrySkipNextAsync().and_then(|o| o.get());
                        }
                        MediaCommand::Previous => {
                            let _ = s.TrySkipPreviousAsync().and_then(|o| o.get());
                        }
                        MediaCommand::Seek(pos_ms) => {
                            // GSMTC takes 100-nanosecond ticks
                            let ticks = (pos_ms as i64).saturating_mul(10_000);
                            let _ = s.TryChangePlaybackPositionAsync(ticks).and_then(|o| o.get());
                        }
                        MediaCommand::SelectSession | MediaCommand::Refresh => {}
                    }
                }
                dirty.store(true, Ordering::Release);
            }

            // Event-driven wake OR gentle 1.5s fallback sync
            let need_sync = dirty.swap(false, Ordering::AcqRel)
                || last_sync.elapsed() >= Duration::from_millis(1500);

            if need_sync {
                last_sync = Instant::now();
                let pref = preferred.read().clone();
                let (new_state, chosen_session) =
                    read_all_sessions(&manager, pref.as_deref(), &mut art_cache);

                // Subscribe to per-session events whenever chosen session changes
                let new_id = chosen_session
                    .as_ref()
                    .and_then(|s| s.SourceAppUserModelId().ok())
                    .map(|h| h.to_string());

                if new_id != subscribed_id {
                    subscribed_id = new_id;
                    if let Some(ref s) = chosen_session {
                        let d1 = dirty.clone();
                        let _ = s.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                            d1.store(true, Ordering::Release);
                            Ok(())
                        }));
                        let d2 = dirty.clone();
                        let _ = s.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                            d2.store(true, Ordering::Release);
                            Ok(())
                        }));
                        let d3 = dirty.clone();
                        let _ = s.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                            d3.store(true, Ordering::Release);
                            Ok(())
                        }));
                    }
                }
                current_session_obj = chosen_session;

                // Update diary tracker
                diary.update(new_state.track.as_ref(), &storage, &app);

                // Auto-trigger lyrics lookup on genuine track change
                let current_track_key = new_state.track.as_ref().and_then(|t| {
                    if t.title.trim().is_empty() {
                        None
                    } else {
                        Some((
                            LyricsService::make_track_key(&t.title, &t.artist, &t.album, t.duration_ms),
                            t.title.clone(),
                            t.artist.clone(),
                            t.album.clone(),
                            t.duration_ms,
                        ))
                    }
                });

                if let Some((tk, title, artist, album, dur)) = current_track_key {
                    if last_track_key.as_deref() != Some(tk.as_str()) {
                        last_track_key = Some(tk);
                        let lyrics_svc = lyrics.clone();
                        let app_handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let res = lyrics_svc.get_lyrics(&title, &artist, &album, dur, false).await;
                            let _ = app_handle.emit(crate::events::EVT_LYRICS_UPDATED, &res);
                        });
                    }
                } else if last_track_key.is_some() {
                    last_track_key = None;
                }

                // Cap artwork cache to 20 tracks to keep memory bounded
                if art_cache.len() > 20 {
                    if let Some(first_key) = art_cache.keys().next().cloned() {
                        art_cache.remove(&first_key);
                    }
                }

                *state.write() = new_state.clone();
                let _ = app.emit(EVT_PLAYBACK_STATE, &new_state);
            }

            thread::sleep(Duration::from_millis(120));
        }

        diary.flush(&storage, &app);
    }

    fn read_all_sessions(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
        preferred_id: Option<&str>,
        art_cache: &mut HashMap<String, ArtCacheEntry>,
    ) -> (PlaybackState, Option<GlobalSystemMediaTransportControlsSession>) {
        let mut sessions_info = Vec::new();
        let mut all_sessions = Vec::new();

        if let Ok(list) = manager.GetSessions() {
            let count = list.Size().unwrap_or(0);
            for i in 0..count {
                if let Ok(s) = list.GetAt(i) {
                    let id = s
                        .SourceAppUserModelId()
                        .map(|h| h.to_string())
                        .unwrap_or_default();
                    let status = read_status(&s);
                    let (title, artist, _) = read_basic_props(&s);
                    sessions_info.push(MediaSessionInfo {
                        id: id.clone(),
                        app_name: friendly_app_name(&id),
                        title,
                        artist,
                        status,
                        is_current: false,
                    });
                    all_sessions.push((id, s));
                }
            }
        }

        // Choose session: preferred > currently playing > GSMTC current session > first
        let mut chosen_idx: Option<usize> = None;
        if let Some(pref) = preferred_id {
            chosen_idx = all_sessions.iter().position(|(id, _)| id == pref);
        }
        if chosen_idx.is_none() {
            if let Ok(cur) = manager.GetCurrentSession() {
                if let Ok(cur_id) = cur.SourceAppUserModelId() {
                    let cid = cur_id.to_string();
                    chosen_idx = all_sessions.iter().position(|(id, _)| id == &cid);
                }
            }
        }
        if chosen_idx.is_none() {
            chosen_idx = sessions_info
                .iter()
                .position(|s| s.status == PlaybackStatus::Playing)
                .or(if all_sessions.is_empty() { None } else { Some(0) });
        }

        let chosen_session = chosen_idx.map(|idx| {
            sessions_info[idx].is_current = true;
            all_sessions[idx].1.clone()
        });

        let track = chosen_session.as_ref().and_then(|s| read_full_track(s, art_cache));

        (
            PlaybackState {
                track,
                sessions: sessions_info,
                preferred_session_id: preferred_id.map(|s| s.to_string()),
                available: true,
                error: None,
            },
            chosen_session,
        )
    }

    fn read_status(s: &GlobalSystemMediaTransportControlsSession) -> PlaybackStatus {
        let Ok(info) = s.GetPlaybackInfo() else {
            return PlaybackStatus::Unknown;
        };
        match info.PlaybackStatus() {
            Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing) => {
                PlaybackStatus::Playing
            }
            Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused) => {
                PlaybackStatus::Paused
            }
            Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped)
            | Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed) => {
                PlaybackStatus::Stopped
            }
            _ => PlaybackStatus::Unknown,
        }
    }

    fn read_basic_props(s: &GlobalSystemMediaTransportControlsSession) -> (String, String, String) {
        let Ok(op) = s.TryGetMediaPropertiesAsync() else {
            return (String::new(), String::new(), String::new());
        };
        let Ok(props) = op.get() else {
            return (String::new(), String::new(), String::new());
        };
        let title = props.Title().map(|h| h.to_string()).unwrap_or_default();
        let artist = props.Artist().map(|h| h.to_string()).unwrap_or_default();
        let album = props.AlbumTitle().map(|h| h.to_string()).unwrap_or_default();
        (title, artist, album)
    }

    fn read_full_track(
        s: &GlobalSystemMediaTransportControlsSession,
        art_cache: &mut HashMap<String, ArtCacheEntry>,
    ) -> Option<Track> {
        let app_id = s.SourceAppUserModelId().ok()?.to_string();
        let props = s.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        let title = props.Title().map(|h| h.to_string()).unwrap_or_default();
        let artist = props.Artist().map(|h| h.to_string()).unwrap_or_default();
        let album = props.AlbumTitle().map(|h| h.to_string()).unwrap_or_default();

        if title.trim().is_empty() && artist.trim().is_empty() {
            return None;
        }

        let pb_info = s.GetPlaybackInfo().ok();
        let status = read_status(s);
        let playback_rate = pb_info
            .as_ref()
            .and_then(|i| i.PlaybackRate().ok())
            .and_then(|r| r.Value().ok())
            .filter(|&r| r > 0.0 && r < 4.0)
            .unwrap_or(1.0);

        let controls = pb_info.as_ref().and_then(|i| i.Controls().ok());
        let can_play_pause = controls
            .as_ref()
            .and_then(|c| c.IsPlayPauseToggleEnabled().ok())
            .unwrap_or(true);
        let can_next = controls
            .as_ref()
            .and_then(|c| c.IsNextEnabled().ok())
            .unwrap_or(true);
        let can_previous = controls
            .as_ref()
            .and_then(|c| c.IsPreviousEnabled().ok())
            .unwrap_or(true);
        let can_seek = controls
            .as_ref()
            .and_then(|c| c.IsPlaybackPositionEnabled().ok())
            .unwrap_or(false);

        let (duration_ms, position_ms, updated_at_ms) = match s.GetTimelineProperties() {
            Ok(tl) => {
                let start = tl.StartTime().map(|d| d.Duration).unwrap_or(0);
                let end = tl.EndTime().map(|d| d.Duration).unwrap_or(0);
                let pos = tl.Position().map(|d| d.Duration).unwrap_or(0);
                let dur_ms = ((end - start).max(0) / 10_000) as u64;
                let pos_ms = ((pos - start).max(0) / 10_000) as u64;

                // Convert WinRT DateTime (100ns since 1601-01-01) to unix ms for accurate interpolation
                let now_ms = Utc::now().timestamp_millis();
                let lu_ms = tl
                    .LastUpdatedTime()
                    .ok()
                    .map(|dt| (dt.UniversalTime / 10_000) - 11_644_473_600_000)
                    .filter(|&ts| ts > 1_500_000_000_000 && (now_ms - ts).abs() < 60_000 * 60 * 24)
                    .unwrap_or(now_ms);
                (dur_ms, pos_ms, lu_ms)
            }
            Err(_) => (0, 0, Utc::now().timestamp_millis()),
        };

        let track_id = format!("{}::{}::{}::{}", app_id, title, artist, album);

        let (artwork_data_url, palette) = if let Some(cached) = art_cache.get(&track_id) {
            (Some(cached.data_url.clone()), cached.palette.clone())
        } else if let Ok(thumb_ref) = props.Thumbnail() {
            if let Some((data_url, palette)) = read_thumbnail(thumb_ref) {
                art_cache.insert(
                    track_id.clone(),
                    ArtCacheEntry {
                        data_url: data_url.clone(),
                        palette: palette.clone(),
                    },
                );
                (Some(data_url), palette)
            } else {
                (None, ColorPalette::default())
            }
        } else {
            (None, ColorPalette::default())
        };

        Some(Track {
            id: track_id,
            title,
            artist,
            album,
            duration_ms,
            position_ms,
            position_updated_at_ms: updated_at_ms,
            playback_rate,
            status,
            source_app_id: app_id.clone(),
            source_app_name: friendly_app_name(&app_id),
            artwork_data_url,
            palette,
            can_seek,
            can_next,
            can_previous,
            can_play_pause,
        })
    }

    fn read_thumbnail(
        thumb_ref: windows::Storage::Streams::IRandomAccessStreamReference,
    ) -> Option<(String, ColorPalette)> {
        let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()?;
        if size == 0 || size > 8 * 1024 * 1024 {
            return None;
        }
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        reader.LoadAsync(size as u32).ok()?.get().ok()?;
        let mut buf = vec![0u8; size as usize];
        reader.ReadBytes(&mut buf).ok()?;

        // Detect image mime quickly
        let mime = if buf.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
            "image/png"
        } else if buf.starts_with(&[0xFF, 0xD8, 0xFF]) {
            "image/jpeg"
        } else if buf.starts_with(b"RIFF") {
            "image/webp"
        } else {
            "image/jpeg"
        };

        let palette = colors::extract_palette_from_bytes(&buf);
        let data_url = format!("data:{};base64,{}", mime, B64.encode(&buf));
        Some((data_url, palette))
    }
}
