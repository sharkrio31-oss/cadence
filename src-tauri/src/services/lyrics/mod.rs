pub mod parser;

use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{anyhow, Result};
use chrono::Utc;
use parking_lot::Mutex;
use reqwest::header::{RETRY_AFTER, USER_AGENT};
use reqwest::{Client, StatusCode};
use serde::Deserialize;

use crate::models::{LyricsResult, LyricsSearchCandidate, LyricsSource, LyricsStatus};
use crate::services::storage::StorageService;

pub const CADENCE_USER_AGENT: &str = "Cadence/1.0.0 (Windows Desktop Music Companion; +https://lrclib.net)";
const NEGATIVE_CACHE_TTL_MS: i64 = 1000 * 60 * 60 * 12; // 12h for 404
const MIN_REQUEST_INTERVAL_MS: u64 = 450;

#[derive(Debug, Deserialize)]
struct LrclibResponse {
    id: i64,
    #[serde(rename = "trackName")]
    track_name: Option<String>,
    #[serde(rename = "artistName")]
    artist_name: Option<String>,
    #[serde(rename = "albumName")]
    album_name: Option<String>,
    duration: Option<f64>,
    instrumental: Option<bool>,
    #[serde(rename = "plainLyrics")]
    plain_lyrics: Option<String>,
    #[serde(rename = "syncedLyrics")]
    synced_lyrics: Option<String>,
    #[serde(rename = "hasWordSync")]
    has_word_sync: Option<bool>,
    #[serde(rename = "lyricsfile")]
    lyricsfile: Option<String>,
}

pub struct LyricsService {
    client: Client,
    storage: Arc<StorageService>,
    last_request: Mutex<Option<Instant>>,
    cooldown_until: Mutex<Option<Instant>>,
}

impl LyricsService {
    pub fn new(storage: Arc<StorageService>) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(12))
            .user_agent(CADENCE_USER_AGENT)
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
            storage,
            last_request: Mutex::new(None),
            cooldown_until: Mutex::new(None),
        }
    }

    pub fn make_track_key(title: &str, artist: &str, album: &str, duration_ms: u64) -> String {
        let dur_bucket = (duration_ms / 1000) / 2 * 2;
        format!(
            "{}|{}|{}|{}",
            title.trim().to_lowercase(),
            artist.trim().to_lowercase(),
            album.trim().to_lowercase(),
            dur_bucket
        )
    }

    async fn wait_for_throttle(&self) -> Result<()> {
        let now = Instant::now();
        if let Some(until) = *self.cooldown_until.lock() {
            if now < until {
                let remaining = until - now;
                return Err(anyhow!(
                    "LRCLIB rate limit active; retrying in {}s",
                    remaining.as_secs().max(1)
                ));
            }
        }

        let sleep_dur = {
            let mut last = self.last_request.lock();
            if let Some(prev) = *last {
                let elapsed = prev.elapsed();
                let min_gap = Duration::from_millis(MIN_REQUEST_INTERVAL_MS);
                if elapsed < min_gap {
                    Some(min_gap - elapsed)
                } else {
                    *last = Some(Instant::now());
                    None
                }
            } else {
                *last = Some(Instant::now());
                None
            }
        };
        if let Some(d) = sleep_dur {
            tokio::time::sleep(d).await;
            *self.last_request.lock() = Some(Instant::now());
        }
        Ok(())
    }

    fn record_rate_limit(&self, retry_after_secs: u64) {
        let clamped = retry_after_secs.clamp(5, 300);
        *self.cooldown_until.lock() = Some(Instant::now() + Duration::from_secs(clamped));
    }

    pub async fn get_lyrics(
        &self,
        title: &str,
        artist: &str,
        album: &str,
        duration_ms: u64,
        force_refresh: bool,
    ) -> LyricsResult {
        let track_key = Self::make_track_key(title, artist, album, duration_ms);
        let now_ms = Utc::now().timestamp_millis();

        if !force_refresh {
            if let Ok(Some(mut cached)) = self.storage.get_cached_lyrics(&track_key) {
                let fresh = match cached.status {
                    LyricsStatus::NotFound => now_ms - cached.fetched_at_ms < NEGATIVE_CACHE_TTL_MS,
                    LyricsStatus::Error => false,
                    _ => true,
                };
                if fresh {
                    cached.source = if cached.source == LyricsSource::UserImport {
                        LyricsSource::UserImport
                    } else {
                        LyricsSource::LrclibCache
                    };
                    return cached;
                }
            }
        }

        if let Err(err) = self.wait_for_throttle().await {
            return LyricsResult {
                track_key,
                lrclib_id: None,
                status: LyricsStatus::Error,
                source: LyricsSource::None,
                has_word_sync: false,
                lines: Vec::new(),
                plain_lyrics: None,
                offset_ms: 0,
                raw_lrc: None,
                error_message: Some(err.to_string()),
                fetched_at_ms: now_ms,
            };
        }

        let mut url = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}",
            urlencoding::encode(title.trim()),
            urlencoding::encode(artist.trim()),
        );
        if !album.trim().is_empty() {
            url.push_str(&format!("&album_name={}", urlencoding::encode(album.trim())));
        }
        if duration_ms > 0 {
            url.push_str(&format!("&duration={}", (duration_ms as f64 / 1000.0).round() as u64));
        }

        let res = match self
            .client
            .get(&url)
            .header(USER_AGENT, CADENCE_USER_AGENT)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                return LyricsResult {
                    track_key,
                    lrclib_id: None,
                    status: LyricsStatus::Error,
                    source: LyricsSource::None,
                    has_word_sync: false,
                    lines: Vec::new(),
                    plain_lyrics: None,
                    offset_ms: 0,
                    raw_lrc: None,
                    error_message: Some(format!("Network error contacting LRCLIB: {}", e)),
                    fetched_at_ms: now_ms,
                };
            }
        };

        if res.status() == StatusCode::TOO_MANY_REQUESTS {
            let retry_secs = res
                .headers()
                .get(RETRY_AFTER)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(30);
            self.record_rate_limit(retry_secs);
            return LyricsResult {
                track_key,
                lrclib_id: None,
                status: LyricsStatus::Error,
                source: LyricsSource::None,
                has_word_sync: false,
                lines: Vec::new(),
                plain_lyrics: None,
                offset_ms: 0,
                raw_lrc: None,
                error_message: Some(format!("LRCLIB rate limit reached. Retry after {}s.", retry_secs)),
                fetched_at_ms: now_ms,
            };
        }

        if res.status() == StatusCode::NOT_FOUND {
            let not_found = LyricsResult {
                track_key: track_key.clone(),
                lrclib_id: None,
                status: LyricsStatus::NotFound,
                source: LyricsSource::LrclibApi,
                has_word_sync: false,
                lines: Vec::new(),
                plain_lyrics: None,
                offset_ms: 0,
                raw_lrc: None,
                error_message: None,
                fetched_at_ms: now_ms,
            };
            let _ = self.storage.save_lyrics(&not_found);
            return not_found;
        }

        if !res.status().is_success() {
            return LyricsResult {
                track_key,
                lrclib_id: None,
                status: LyricsStatus::Error,
                source: LyricsSource::None,
                has_word_sync: false,
                lines: Vec::new(),
                plain_lyrics: None,
                offset_ms: 0,
                raw_lrc: None,
                error_message: Some(format!("LRCLIB returned HTTP {}", res.status().as_u16())),
                fetched_at_ms: now_ms,
            };
        }

        let payload: LrclibResponse = match res.json().await {
            Ok(p) => p,
            Err(e) => {
                return LyricsResult {
                    track_key,
                    lrclib_id: None,
                    status: LyricsStatus::Error,
                    source: LyricsSource::None,
                    has_word_sync: false,
                    lines: Vec::new(),
                    plain_lyrics: None,
                    offset_ms: 0,
                    raw_lrc: None,
                    error_message: Some(format!("Invalid LRCLIB response: {}", e)),
                    fetched_at_ms: now_ms,
                };
            }
        };

        let result = Self::build_result_from_payload(track_key, payload, LyricsSource::LrclibApi, now_ms);
        let _ = self.storage.save_lyrics(&result);
        result
    }

    fn build_result_from_payload(
        track_key: String,
        p: LrclibResponse,
        source: LyricsSource,
        now_ms: i64,
    ) -> LyricsResult {
        if p.instrumental.unwrap_or(false) {
            return LyricsResult {
                track_key,
                lrclib_id: Some(p.id),
                status: LyricsStatus::Instrumental,
                source,
                has_word_sync: false,
                lines: Vec::new(),
                plain_lyrics: None,
                offset_ms: 0,
                raw_lrc: None,
                error_message: None,
                fetched_at_ms: now_ms,
            };
        }

        // Prefer genuine word-synced lyricsfile YAML when explicitly indicated
        if p.has_word_sync.unwrap_or(false) {
            if let Some(ref yaml) = p.lyricsfile {
                let (lines, ws) = parser::parse_lyricsfile_yaml(yaml);
                if ws && !lines.is_empty() {
                    return LyricsResult {
                        track_key,
                        lrclib_id: Some(p.id),
                        status: LyricsStatus::SyncedWord,
                        source,
                        has_word_sync: true,
                        lines,
                        plain_lyrics: p.plain_lyrics,
                        offset_ms: 0,
                        raw_lrc: Some(yaml.clone()),
                        error_message: None,
                        fetched_at_ms: now_ms,
                    };
                }
            }
        }

        if let Some(ref synced) = p.synced_lyrics {
            let (lines, parsed_word_sync, embedded_offset) = parser::parse_lrc(synced);
            if !lines.is_empty() {
                // Only advertise has_word_sync if real word timestamps exist
                let has_ws = parsed_word_sync;
                return LyricsResult {
                    track_key,
                    lrclib_id: Some(p.id),
                    status: if has_ws {
                        LyricsStatus::SyncedWord
                    } else {
                        LyricsStatus::SyncedLine
                    },
                    source,
                    has_word_sync: has_ws,
                    lines,
                    plain_lyrics: p.plain_lyrics,
                    offset_ms: embedded_offset,
                    raw_lrc: Some(synced.clone()),
                    error_message: None,
                    fetched_at_ms: now_ms,
                };
            }
        }

        if let Some(ref plain) = p.plain_lyrics {
            if !plain.trim().is_empty() {
                return LyricsResult {
                    track_key,
                    lrclib_id: Some(p.id),
                    status: LyricsStatus::Plain,
                    source,
                    has_word_sync: false,
                    lines: Vec::new(),
                    plain_lyrics: Some(plain.clone()),
                    offset_ms: 0,
                    raw_lrc: None,
                    error_message: None,
                    fetched_at_ms: now_ms,
                };
            }
        }

        LyricsResult {
            track_key,
            lrclib_id: Some(p.id),
            status: LyricsStatus::NotFound,
            source,
            has_word_sync: false,
            lines: Vec::new(),
            plain_lyrics: None,
            offset_ms: 0,
            raw_lrc: None,
            error_message: None,
            fetched_at_ms: now_ms,
        }
    }

    pub async fn search_lyrics(&self, query: &str) -> Result<Vec<LyricsSearchCandidate>> {
        self.wait_for_throttle().await?;
        let url = format!(
            "https://lrclib.net/api/search?q={}",
            urlencoding::encode(query.trim())
        );
        let res = self
            .client
            .get(&url)
            .header(USER_AGENT, CADENCE_USER_AGENT)
            .send()
            .await?;

        if res.status() == StatusCode::TOO_MANY_REQUESTS {
            let retry_secs = res
                .headers()
                .get(RETRY_AFTER)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(30);
            self.record_rate_limit(retry_secs);
            return Err(anyhow!("LRCLIB rate limit active ({}s)", retry_secs));
        }
        if !res.status().is_success() {
            return Err(anyhow!("LRCLIB search failed: HTTP {}", res.status().as_u16()));
        }

        let items: Vec<LrclibResponse> = res.json().await?;
        Ok(items
            .into_iter()
            .map(|p| {
                let has_synced = p
                    .synced_lyrics
                    .as_ref()
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false);
                let has_word_sync = p.has_word_sync.unwrap_or(false)
                    || p.synced_lyrics
                        .as_ref()
                        .map(|s| s.contains('<') && s.contains('>'))
                        .unwrap_or(false);
                LyricsSearchCandidate {
                    id: p.id,
                    track_name: p.track_name.unwrap_or_default(),
                    artist_name: p.artist_name.unwrap_or_default(),
                    album_name: p.album_name,
                    duration: p.duration,
                    instrumental: p.instrumental.unwrap_or(false),
                    has_synced,
                    has_word_sync,
                    synced_lyrics: p.synced_lyrics,
                    plain_lyrics: p.plain_lyrics,
                }
            })
            .collect())
    }

    pub fn apply_candidate(&self, track_key: &str, candidate: &LyricsSearchCandidate) -> Result<LyricsResult> {
        let now_ms = Utc::now().timestamp_millis();
        let res = Self::build_result_from_payload(
            track_key.to_string(),
            LrclibResponse {
                id: candidate.id,
                track_name: Some(candidate.track_name.clone()),
                artist_name: Some(candidate.artist_name.clone()),
                album_name: candidate.album_name.clone(),
                duration: candidate.duration,
                instrumental: Some(candidate.instrumental),
                plain_lyrics: candidate.plain_lyrics.clone(),
                synced_lyrics: candidate.synced_lyrics.clone(),
                has_word_sync: Some(candidate.has_word_sync),
                lyricsfile: None,
            },
            LyricsSource::LrclibApi,
            now_ms,
        );
        self.storage.save_lyrics(&res)?;
        Ok(res)
    }

    pub fn import_lrc(&self, track_key: &str, raw_content: &str) -> Result<LyricsResult> {
        let now_ms = Utc::now().timestamp_millis();
        let (lines, has_ws, offset) = parser::parse_lrc(raw_content);
        let res = if !lines.is_empty() {
            LyricsResult {
                track_key: track_key.to_string(),
                lrclib_id: None,
                status: if has_ws {
                    LyricsStatus::SyncedWord
                } else {
                    LyricsStatus::SyncedLine
                },
                source: LyricsSource::UserImport,
                has_word_sync: has_ws,
                lines,
                plain_lyrics: None,
                offset_ms: offset,
                raw_lrc: Some(raw_content.to_string()),
                error_message: None,
                fetched_at_ms: now_ms,
            }
        } else {
            LyricsResult {
                track_key: track_key.to_string(),
                lrclib_id: None,
                status: LyricsStatus::Plain,
                source: LyricsSource::UserImport,
                has_word_sync: false,
                lines: Vec::new(),
                plain_lyrics: Some(raw_content.to_string()),
                offset_ms: 0,
                raw_lrc: None,
                error_message: None,
                fetched_at_ms: now_ms,
            }
        };
        self.storage.save_lyrics(&res)?;
        Ok(res)
    }

    pub fn set_offset(&self, track_key: &str, offset_ms: i64) -> Result<()> {
        self.storage.update_lyrics_offset(track_key, offset_ms)
    }

    pub fn clear_cache(&self) -> Result<()> {
        self.storage.clear_lyrics_cache()
    }
}
