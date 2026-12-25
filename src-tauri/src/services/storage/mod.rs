use anyhow::{Context, Result};
use chrono::{Duration, Local, TimeZone, Utc};
use directories::ProjectDirs;
use parking_lot::Mutex;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;

use crate::models::{
    CustomWallpaperItem, DiaryDailyPoint, DiaryEntry, DiaryStats, DiaryTopItem, InstalledTheme,
    InstalledVisualizer, LyricsResult, LyricsSource, LyricsStatus,
};

pub struct StorageService {
    conn: Mutex<Connection>,
    pub db_path: PathBuf,
    pub data_dir: PathBuf,
}

impl StorageService {
    pub fn new() -> Result<Self> {
        let proj = ProjectDirs::from("com", "cadence", "Cadence")
            .context("Could not determine user application data directory")?;
        let data_dir = proj.data_local_dir().to_path_buf();
        std::fs::create_dir_all(&data_dir)?;
        let db_path = data_dir.join("cadence.sqlite3");
        let conn = Connection::open(&db_path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        let svc = Self {
            conn: Mutex::new(conn),
            db_path,
            data_dir,
        };
        svc.init_schema()?;
        Ok(svc)
    }

    #[cfg(test)]
    pub fn new_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        let svc = Self {
            conn: Mutex::new(conn),
            db_path: PathBuf::from(":memory:"),
            data_dir: std::env::temp_dir().join("cadence-test"),
        };
        svc.init_schema()?;
        Ok(svc)
    }

    fn init_schema(&self) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS lyrics_cache (
                track_key TEXT PRIMARY KEY,
                lrclib_id INTEGER,
                status TEXT NOT NULL,
                source TEXT NOT NULL,
                has_word_sync INTEGER NOT NULL DEFAULT 0,
                lines_json TEXT NOT NULL,
                plain_lyrics TEXT,
                offset_ms INTEGER NOT NULL DEFAULT 0,
                raw_lrc TEXT,
                error_message TEXT,
                fetched_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS diary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                track_key TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT NOT NULL,
                source_app TEXT NOT NULL,
                started_at_ms INTEGER NOT NULL,
                listened_ms INTEGER NOT NULL,
                duration_ms INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_diary_started ON diary(started_at_ms DESC);
            CREATE INDEX IF NOT EXISTS idx_diary_artist ON diary(artist);

            CREATE TABLE IF NOT EXISTS weather_cache (
                cache_key TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS wallpaper_favorites (
                wallpaper_id TEXT PRIMARY KEY,
                added_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS custom_wallpapers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                kind TEXT NOT NULL,
                file_path TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS installed_themes (
                id TEXT PRIMARY KEY,
                manifest_json TEXT NOT NULL,
                install_dir TEXT NOT NULL,
                preview_path TEXT,
                wallpaper_path TEXT,
                installed_at_ms INTEGER NOT NULL,
                size_bytes INTEGER NOT NULL,
                source TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS installed_visualizers (
                id TEXT PRIMARY KEY,
                manifest_json TEXT NOT NULL,
                install_dir TEXT NOT NULL,
                preview_path TEXT,
                installed_at_ms INTEGER NOT NULL,
                size_bytes INTEGER NOT NULL,
                source TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings_backups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reason TEXT NOT NULL,
                value_json TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL
            );
            "#,
        )?;
        Ok(())
    }

    // ---- Settings ----

    pub fn get_setting(&self, key: &str) -> Result<Option<Value>> {
        let conn = self.conn.lock();
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()?;
        match raw {
            Some(s) => Ok(Some(serde_json::from_str(&s)?)),
            None => Ok(None),
        }
    }

    pub fn set_setting(&self, key: &str, value: &Value) -> Result<()> {
        let conn = self.conn.lock();
        let now = Utc::now().timestamp_millis();
        let serialized = serde_json::to_string(value)?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at_ms) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at_ms = excluded.updated_at_ms",
            params![key, serialized, now],
        )?;
        Ok(())
    }

    // ---- Lyrics cache ----

    pub fn get_cached_lyrics(&self, track_key: &str) -> Result<Option<LyricsResult>> {
        let conn = self.conn.lock();
        let row = conn
            .query_row(
                "SELECT track_key, lrclib_id, status, source, has_word_sync, lines_json,
                        plain_lyrics, offset_ms, raw_lrc, error_message, fetched_at_ms
                 FROM lyrics_cache WHERE track_key = ?1",
                params![track_key],
                |r| {
                    let status_s: String = r.get(2)?;
                    let source_s: String = r.get(3)?;
                    let lines_s: String = r.get(5)?;
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, Option<i64>>(1)?,
                        status_s,
                        source_s,
                        r.get::<_, i64>(4)? != 0,
                        lines_s,
                        r.get::<_, Option<String>>(6)?,
                        r.get::<_, i64>(7)?,
                        r.get::<_, Option<String>>(8)?,
                        r.get::<_, Option<String>>(9)?,
                        r.get::<_, i64>(10)?,
                    ))
                },
            )
            .optional()?;

        if let Some((
            tk,
            lrclib_id,
            status_s,
            source_s,
            has_word_sync,
            lines_s,
            plain_lyrics,
            offset_ms,
            raw_lrc,
            error_message,
            fetched_at_ms,
        )) = row
        {
            let status: LyricsStatus =
                serde_json::from_str(&format!("\"{}\"", status_s)).unwrap_or(LyricsStatus::Idle);
            let source: LyricsSource =
                serde_json::from_str(&format!("\"{}\"", source_s)).unwrap_or(LyricsSource::LrclibCache);
            let lines = serde_json::from_str(&lines_s).unwrap_or_default();
            Ok(Some(LyricsResult {
                track_key: tk,
                lrclib_id,
                status,
                source,
                has_word_sync,
                lines,
                plain_lyrics,
                offset_ms,
                raw_lrc,
                error_message,
                fetched_at_ms,
            }))
        } else {
            Ok(None)
        }
    }

    pub fn save_lyrics(&self, res: &LyricsResult) -> Result<()> {
        let conn = self.conn.lock();
        let status_s = serde_json::to_string(&res.status)?
            .trim_matches('"')
            .to_string();
        let source_s = serde_json::to_string(&res.source)?
            .trim_matches('"')
            .to_string();
        let lines_s = serde_json::to_string(&res.lines)?;
        conn.execute(
            "INSERT INTO lyrics_cache (
                track_key, lrclib_id, status, source, has_word_sync, lines_json,
                plain_lyrics, offset_ms, raw_lrc, error_message, fetched_at_ms
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(track_key) DO UPDATE SET
                lrclib_id = excluded.lrclib_id,
                status = excluded.status,
                source = excluded.source,
                has_word_sync = excluded.has_word_sync,
                lines_json = excluded.lines_json,
                plain_lyrics = excluded.plain_lyrics,
                offset_ms = excluded.offset_ms,
                raw_lrc = excluded.raw_lrc,
                error_message = excluded.error_message,
                fetched_at_ms = excluded.fetched_at_ms",
            params![
                res.track_key,
                res.lrclib_id,
                status_s,
                source_s,
                if res.has_word_sync { 1 } else { 0 },
                lines_s,
                res.plain_lyrics,
                res.offset_ms,
                res.raw_lrc,
                res.error_message,
                res.fetched_at_ms,
            ],
        )?;
        Ok(())
    }

    pub fn update_lyrics_offset(&self, track_key: &str, offset_ms: i64) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "UPDATE lyrics_cache SET offset_ms = ?1 WHERE track_key = ?2",
            params![offset_ms, track_key],
        )?;
        Ok(())
    }

    pub fn clear_lyrics_cache(&self) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM lyrics_cache", [])?;
        Ok(())
    }

    // ---- Weather cache ----

    pub fn get_weather_cache(&self, key: &str) -> Result<Option<(String, i64)>> {
        let conn = self.conn.lock();
        let row = conn
            .query_row(
                "SELECT payload_json, updated_at_ms FROM weather_cache WHERE cache_key = ?1",
                params![key],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)),
            )
            .optional()?;
        Ok(row)
    }

    pub fn set_weather_cache(&self, key: &str, payload_json: &str, updated_at_ms: i64) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO weather_cache (cache_key, payload_json, updated_at_ms) VALUES (?1, ?2, ?3)
             ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at_ms = excluded.updated_at_ms",
            params![key, payload_json, updated_at_ms],
        )?;
        Ok(())
    }

    // ---- Listening Diary ----

    pub fn add_diary_entry(
        &self,
        track_key: &str,
        title: &str,
        artist: &str,
        album: &str,
        source_app: &str,
        started_at_ms: i64,
        listened_ms: u64,
        duration_ms: u64,
    ) -> Result<i64> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO diary (track_key, title, artist, album, source_app, started_at_ms, listened_ms, duration_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                track_key,
                title,
                artist,
                album,
                source_app,
                started_at_ms,
                listened_ms as i64,
                duration_ms as i64
            ],
        )?;
        Ok(conn.last_insert_rowid())
    }

    pub fn update_diary_listened_ms(&self, id: i64, listened_ms: u64) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "UPDATE diary SET listened_ms = ?1 WHERE id = ?2",
            params![listened_ms as i64, id],
        )?;
        Ok(())
    }

    pub fn list_diary(&self, query: Option<&str>, limit: usize) -> Result<Vec<DiaryEntry>> {
        let conn = self.conn.lock();
        let mut results = Vec::new();
        let lim = limit.clamp(1, 1000) as i64;
        if let Some(q) = query.map(str::trim).filter(|s| !s.is_empty()) {
            let pattern = format!("%{}%", q.to_lowercase());
            let mut stmt = conn.prepare(
                "SELECT id, track_key, title, artist, album, source_app, started_at_ms, listened_ms, duration_ms
                 FROM diary
                 WHERE lower(title) LIKE ?1 OR lower(artist) LIKE ?1 OR lower(album) LIKE ?1
                 ORDER BY started_at_ms DESC LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![pattern, lim], |r| {
                Ok(DiaryEntry {
                    id: r.get(0)?,
                    track_key: r.get(1)?,
                    title: r.get(2)?,
                    artist: r.get(3)?,
                    album: r.get(4)?,
                    source_app: r.get(5)?,
                    started_at_ms: r.get(6)?,
                    listened_ms: r.get::<_, i64>(7)?.max(0) as u64,
                    duration_ms: r.get::<_, i64>(8)?.max(0) as u64,
                })
            })?;
            for row in rows {
                results.push(row?);
            }
        } else {
            let mut stmt = conn.prepare(
                "SELECT id, track_key, title, artist, album, source_app, started_at_ms, listened_ms, duration_ms
                 FROM diary
                 ORDER BY started_at_ms DESC LIMIT ?1",
            )?;
            let rows = stmt.query_map(params![lim], |r| {
                Ok(DiaryEntry {
                    id: r.get(0)?,
                    track_key: r.get(1)?,
                    title: r.get(2)?,
                    artist: r.get(3)?,
                    album: r.get(4)?,
                    source_app: r.get(5)?,
                    started_at_ms: r.get(6)?,
                    listened_ms: r.get::<_, i64>(7)?.max(0) as u64,
                    duration_ms: r.get::<_, i64>(8)?.max(0) as u64,
                })
            })?;
            for row in rows {
                results.push(row?);
            }
        }
        Ok(results)
    }

    pub fn delete_diary_entry(&self, id: i64) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM diary WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn clear_diary(&self) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM diary", [])?;
        Ok(())
    }

    pub fn diary_stats(&self) -> Result<DiaryStats> {
        let conn = self.conn.lock();
        let (total_plays, total_ms, unique_tracks, unique_artists): (i64, i64, i64, i64) = conn
            .query_row(
                "SELECT COUNT(*), COALESCE(SUM(listened_ms), 0), COUNT(DISTINCT track_key), COUNT(DISTINCT artist) FROM diary",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )?;

        let mut top_artists = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT artist, COUNT(*) as c, COALESCE(SUM(listened_ms), 0) as ms
                 FROM diary WHERE artist != ''
                 GROUP BY artist ORDER BY ms DESC, c DESC LIMIT 8",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(DiaryTopItem {
                    label: r.get(0)?,
                    sublabel: String::new(),
                    play_count: r.get::<_, i64>(1)?.max(0) as u64,
                    total_ms: r.get::<_, i64>(2)?.max(0) as u64,
                })
            })?;
            for row in rows {
                top_artists.push(row?);
            }
        }

        let mut top_tracks = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT title, artist, COUNT(*) as c, COALESCE(SUM(listened_ms), 0) as ms
                 FROM diary WHERE title != ''
                 GROUP BY track_key ORDER BY c DESC, ms DESC LIMIT 8",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(DiaryTopItem {
                    label: r.get(0)?,
                    sublabel: r.get(1)?,
                    play_count: r.get::<_, i64>(2)?.max(0) as u64,
                    total_ms: r.get::<_, i64>(3)?.max(0) as u64,
                })
            })?;
            for row in rows {
                top_tracks.push(row?);
            }
        }

        // Last 7 local days aggregation
        let today = Local::now().date_naive();
        let mut day_map: HashMap<String, (u64, u64)> = HashMap::new();
        for i in 0..7 {
            let d = today - Duration::days(6 - i);
            day_map.insert(d.format("%Y-%m-%d").to_string(), (0, 0));
        }

        let cutoff = (today - Duration::days(7))
            .and_hms_opt(0, 0, 0)
            .and_then(|dt| Local.from_local_datetime(&dt).single())
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(0);

        {
            let mut stmt = conn.prepare(
                "SELECT started_at_ms, listened_ms FROM diary WHERE started_at_ms >= ?1",
            )?;
            let rows = stmt.query_map(params![cutoff], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?.max(0) as u64))
            })?;
            for row in rows {
                let (ts, ms) = row?;
                if let Some(dt) = Local.timestamp_millis_opt(ts).single() {
                    let key = dt.format("%Y-%m-%d").to_string();
                    if let Some(entry) = day_map.get_mut(&key) {
                        entry.0 += ms;
                        entry.1 += 1;
                    }
                }
            }
        }

        let mut last_7_days = Vec::new();
        for i in 0..7 {
            let d = today - Duration::days(6 - i);
            let key = d.format("%Y-%m-%d").to_string();
            let (ms, plays) = day_map.get(&key).copied().unwrap_or((0, 0));
            last_7_days.push(DiaryDailyPoint {
                date: key,
                total_ms: ms,
                plays,
            });
        }

        Ok(DiaryStats {
            total_plays: total_plays.max(0) as u64,
            total_ms: total_ms.max(0) as u64,
            unique_tracks: unique_tracks.max(0) as u64,
            unique_artists: unique_artists.max(0) as u64,
            top_artists,
            top_tracks,
            last_7_days,
        })
    }

    pub fn export_diary_csv(&self) -> Result<String> {
        let entries = self.list_diary(None, 1000)?;
        let mut out = String::from("id,started_at,title,artist,album,source_app,listened_seconds,duration_seconds\n");
        for e in entries {
            let dt = Local
                .timestamp_millis_opt(e.started_at_ms)
                .single()
                .map(|d| d.to_rfc3339())
                .unwrap_or_else(|| e.started_at_ms.to_string());
            out.push_str(&format!(
                "{},{},{},{},{},{},{:.1},{:.1}\n",
                e.id,
                csv_escape(&dt),
                csv_escape(&e.title),
                csv_escape(&e.artist),
                csv_escape(&e.album),
                csv_escape(&e.source_app),
                e.listened_ms as f64 / 1000.0,
                e.duration_ms as f64 / 1000.0
            ));
        }
        Ok(out)
    }

    // ---- Wallpaper favorites & custom wallpapers ----

    pub fn get_favorites(&self) -> Result<Vec<String>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare("SELECT wallpaper_id FROM wallpaper_favorites ORDER BY added_at_ms DESC")?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn toggle_favorite(&self, wallpaper_id: &str) -> Result<bool> {
        let conn = self.conn.lock();
        let exists: Option<i64> = conn
            .query_row(
                "SELECT 1 FROM wallpaper_favorites WHERE wallpaper_id = ?1",
                params![wallpaper_id],
                |r| r.get(0),
            )
            .optional()?;
        if exists.is_some() {
            conn.execute(
                "DELETE FROM wallpaper_favorites WHERE wallpaper_id = ?1",
                params![wallpaper_id],
            )?;
            Ok(false)
        } else {
            conn.execute(
                "INSERT INTO wallpaper_favorites (wallpaper_id, added_at_ms) VALUES (?1, ?2)",
                params![wallpaper_id, Utc::now().timestamp_millis()],
            )?;
            Ok(true)
        }
    }

    pub fn list_custom_wallpapers(&self) -> Result<Vec<CustomWallpaperItem>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT id, name, category, kind, file_path, created_at_ms FROM custom_wallpapers ORDER BY created_at_ms DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(CustomWallpaperItem {
                id: r.get(0)?,
                name: r.get(1)?,
                category: r.get(2)?,
                kind: r.get(3)?,
                file_path: r.get(4)?,
                created_at_ms: r.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn add_custom_wallpaper(&self, item: &CustomWallpaperItem) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT OR REPLACE INTO custom_wallpapers (id, name, category, kind, file_path, created_at_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                item.id,
                item.name,
                item.category,
                item.kind,
                item.file_path,
                item.created_at_ms
            ],
        )?;
        Ok(())
    }

    pub fn remove_custom_wallpaper(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM custom_wallpapers WHERE id = ?1", params![id])?;
        Ok(())
    }

    // ---- Settings Backup ----

    pub fn backup_settings(&self, reason: &str) -> Result<()> {
        let conn = self.conn.lock();
        let existing: Option<String> = conn
            .query_row("SELECT value_json FROM settings WHERE key = 'app'", [], |r| r.get(0))
            .optional()?;
        if let Some(val) = existing {
            let now = Utc::now().timestamp_millis();
            conn.execute(
                "INSERT INTO settings_backups (reason, value_json, created_at_ms) VALUES (?1, ?2, ?3)",
                params![reason, val, now],
            )?;
            // Retain last 10 backups
            conn.execute(
                "DELETE FROM settings_backups WHERE id NOT IN (SELECT id FROM settings_backups ORDER BY id DESC LIMIT 10)",
                [],
            )?;
        }
        Ok(())
    }

    // ---- Installed Themes ----

    pub fn list_installed_themes(&self) -> Result<Vec<InstalledTheme>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT manifest_json, install_dir, preview_path, wallpaper_path, installed_at_ms, size_bytes, source
             FROM installed_themes ORDER BY installed_at_ms DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?.max(0) as u64,
                r.get::<_, String>(6)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (mj, dir, prev, wp, ts, sz, src) = row?;
            if let Ok(manifest) = serde_json::from_str(&mj) {
                out.push(InstalledTheme {
                    manifest,
                    install_dir: dir,
                    preview_path: prev,
                    wallpaper_path: wp,
                    installed_at_ms: ts,
                    size_bytes: sz,
                    source: src,
                });
            }
        }
        Ok(out)
    }

    pub fn save_installed_theme(&self, t: &InstalledTheme) -> Result<()> {
        let conn = self.conn.lock();
        let mj = serde_json::to_string(&t.manifest)?;
        conn.execute(
            "INSERT OR REPLACE INTO installed_themes
             (id, manifest_json, install_dir, preview_path, wallpaper_path, installed_at_ms, size_bytes, source)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                t.manifest.id,
                mj,
                t.install_dir,
                t.preview_path,
                t.wallpaper_path,
                t.installed_at_ms,
                t.size_bytes as i64,
                t.source
            ],
        )?;
        Ok(())
    }

    pub fn remove_installed_theme(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM installed_themes WHERE id = ?1", params![id])?;
        Ok(())
    }

    // ---- Installed Visualizers (.cadencevisualizer) ----

    pub fn list_installed_visualizers(&self) -> Result<Vec<InstalledVisualizer>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT manifest_json, install_dir, preview_path, installed_at_ms, size_bytes, source
             FROM installed_visualizers ORDER BY installed_at_ms DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, i64>(4)?.max(0) as u64,
                r.get::<_, String>(5)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (mj, dir, prev, ts, sz, src) = row?;
            if let Ok(manifest) = serde_json::from_str(&mj) {
                out.push(InstalledVisualizer {
                    manifest,
                    install_dir: dir,
                    preview_path: prev,
                    installed_at_ms: ts,
                    size_bytes: sz,
                    source: src,
                });
            }
        }
        Ok(out)
    }

    pub fn save_installed_visualizer(&self, v: &InstalledVisualizer) -> Result<()> {
        let conn = self.conn.lock();
        let mj = serde_json::to_string(&v.manifest)?;
        conn.execute(
            "INSERT OR REPLACE INTO installed_visualizers
             (id, manifest_json, install_dir, preview_path, installed_at_ms, size_bytes, source)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                v.manifest.id,
                mj,
                v.install_dir,
                v.preview_path,
                v.installed_at_ms,
                v.size_bytes as i64,
                v.source
            ],
        )?;
        Ok(())
    }

    pub fn remove_installed_visualizer(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM installed_visualizers WHERE id = ?1", params![id])?;
        Ok(())
    }
}

fn csv_escape(s: &str) -> String {
    if s.contains(',') || s.contains('"') || s.contains('\n') {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_settings_persistence() {
        let storage = StorageService::new_in_memory().unwrap();
        assert!(storage.get_setting("app").unwrap().is_none());
        let payload = json!({ "theme": "dark", "fps": 30 });
        storage.set_setting("app", &payload).unwrap();
        let loaded = storage.get_setting("app").unwrap().unwrap();
        assert_eq!(loaded["fps"], 30);
    }

    #[test]
    fn test_diary_crud_and_stats() {
        let storage = StorageService::new_in_memory().unwrap();
        let now = Utc::now().timestamp_millis();
        let id = storage
            .add_diary_entry("k1", "Song A", "Artist 1", "Album X", "Spotify", now, 95_000, 180_000)
            .unwrap();
        storage.update_diary_listened_ms(id, 120_000).unwrap();
        let entries = storage.list_diary(Some("song"), 50).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].listened_ms, 120_000);
        let stats = storage.diary_stats().unwrap();
        assert_eq!(stats.total_plays, 1);
        assert_eq!(stats.total_ms, 120_000);
        let csv = storage.export_diary_csv().unwrap();
        assert!(csv.contains("Song A"));
        storage.delete_diary_entry(id).unwrap();
        assert_eq!(storage.list_diary(None, 50).unwrap().len(), 0);
    }
}
