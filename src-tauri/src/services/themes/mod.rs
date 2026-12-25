use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use flate2::read::DeflateDecoder;
use flate2::write::DeflateEncoder;
use flate2::Compression;
use reqwest::Client;
use sha2::{Digest, Sha256};

use crate::models::{InstalledTheme, ThemeCatalogEntry, ThemeManifest};
use crate::services::storage::StorageService;

const MAX_PACKAGE_BYTES: u64 = 50 * 1024 * 1024; // 50 MiB
const MAX_UNCOMPRESSED_BYTES: u64 = 120 * 1024 * 1024; // 120 MiB
const MAX_ARCHIVE_ENTRIES: usize = 64;
const ALLOWED_EXTS: &[&str] = &["json", "png", "jpg", "jpeg", "webp", "mp4", "webm"];
const CADENCE_VERSION: &str = "1.1.0";

pub struct ThemeService {
    storage: Arc<StorageService>,
    client: Client,
    pub themes_dir: PathBuf,
}

impl ThemeService {
    pub fn new(storage: Arc<StorageService>) -> Self {
        let themes_dir = storage.data_dir.join("themes");
        let _ = std::fs::create_dir_all(&themes_dir);
        let client = Client::builder()
            .timeout(Duration::from_secs(30))
            .user_agent("Cadence/1.1.0 (Theme Package Client)")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            storage,
            client,
            themes_dir,
        }
    }

    #[cfg(test)]
    pub fn new_with_dir(storage: Arc<StorageService>, dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dir);
        Self {
            storage,
            client: Client::new(),
            themes_dir: dir,
        }
    }

    pub fn list_installed(&self) -> Result<Vec<InstalledTheme>> {
        self.storage.list_installed_themes()
    }

    pub fn install_from_file(&self, file_path: &Path, source: &str) -> Result<InstalledTheme> {
        let meta = std::fs::metadata(file_path).context("Theme package file not accessible")?;
        if meta.len() > MAX_PACKAGE_BYTES {
            return Err(anyhow!(
                "Theme package exceeds maximum allowed size ({} MiB)",
                MAX_PACKAGE_BYTES / (1024 * 1024)
            ));
        }
        let bytes = std::fs::read(file_path).context("Failed to read theme package")?;
        self.install_from_bytes(&bytes, source, None)
    }

    pub async fn install_from_url(
        &self,
        url: &str,
        expected_sha256: Option<&str>,
    ) -> Result<InstalledTheme> {
        validate_https_url(url)?;
        let res = self.client.get(url).send().await?;
        if !res.status().is_success() {
            return Err(anyhow!("Theme download failed: HTTP {}", res.status().as_u16()));
        }
        if let Some(len) = res.content_length() {
            if len > MAX_PACKAGE_BYTES {
                return Err(anyhow!("Remote theme package exceeds 50 MiB limit"));
            }
        }
        let bytes = res.bytes().await?;
        if bytes.len() as u64 > MAX_PACKAGE_BYTES {
            return Err(anyhow!("Downloaded theme package exceeds 50 MiB limit"));
        }
        self.install_from_bytes(&bytes, "remote", expected_sha256)
    }

    pub fn install_from_bytes(
        &self,
        zip_bytes: &[u8],
        source: &str,
        expected_pkg_sha256: Option<&str>,
    ) -> Result<InstalledTheme> {
        if let Some(exp) = expected_pkg_sha256.map(str::trim).filter(|s| !s.is_empty()) {
            let actual = sha256_hex(zip_bytes);
            if !actual.eq_ignore_ascii_case(exp) {
                return Err(anyhow!("Package SHA-256 mismatch (expected {exp}, got {actual})"));
            }
        }

        let entries = read_zip_safely(zip_bytes)?;
        let manifest_bytes = entries
            .get("manifest.json")
            .ok_or_else(|| anyhow!("Invalid .cadencetheme: missing manifest.json"))?;

        let manifest: ThemeManifest = serde_json::from_slice(manifest_bytes)
            .context("Invalid manifest.json in theme package")?;
        validate_manifest(&manifest)?;

        // Verify declared asset checksums
        for (asset_name, expected_hash) in &manifest.checksums {
            validate_safe_rel_path(asset_name)?;
            let data = entries
                .get(asset_name)
                .ok_or_else(|| anyhow!("Declared asset missing from package: {asset_name}"))?;
            let actual = sha256_hex(data);
            if !actual.eq_ignore_ascii_case(expected_hash.trim()) {
                return Err(anyhow!(
                    "Checksum mismatch for asset '{asset_name}' (expected {expected_hash}, got {actual})"
                ));
            }
        }

        // Atomic installation: extract to staging dir -> rename into final themes/<id>
        let _ = std::fs::create_dir_all(&self.themes_dir);
        let stage_dir = self
            .themes_dir
            .join(format!(".stage-{}-{}", manifest.id, Utc::now().timestamp_millis()));
        let final_dir = self.themes_dir.join(&manifest.id);

        if stage_dir.exists() {
            let _ = std::fs::remove_dir_all(&stage_dir);
        }
        std::fs::create_dir_all(&stage_dir)?;

        let write_res: Result<u64> = (|| {
            let mut total_written = 0u64;
            for (rel_name, data) in &entries {
                let target = stage_dir.join(rel_name);
                if let Some(parent) = target.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                let mut f = std::fs::File::create(&target)?;
                f.write_all(data)?;
                total_written += data.len() as u64;
            }
            Ok(total_written)
        })();

        let size_bytes = match write_res {
            Ok(sz) => sz,
            Err(e) => {
                let _ = std::fs::remove_dir_all(&stage_dir);
                return Err(e);
            }
        };

        // Swap atomically (backup previous version if upgrading)
        let backup_dir = self
            .themes_dir
            .join(format!(".bak-{}-{}", manifest.id, Utc::now().timestamp_millis()));
        let had_prev = final_dir.exists();
        if had_prev {
            std::fs::rename(&final_dir, &backup_dir)
                .context("Failed to prepare atomic theme upgrade")?;
        }
        if let Err(e) = std::fs::rename(&stage_dir, &final_dir) {
            if had_prev {
                let _ = std::fs::rename(&backup_dir, &final_dir);
            }
            let _ = std::fs::remove_dir_all(&stage_dir);
            return Err(anyhow!("Failed to finalize theme install: {e}"));
        }
        if had_prev {
            let _ = std::fs::remove_dir_all(&backup_dir);
        }

        let preview_path = manifest
            .preview_image
            .as_deref()
            .filter(|p| entries.contains_key(*p))
            .map(|p| final_dir.join(p).to_string_lossy().to_string());
        let wallpaper_path = manifest
            .wallpaper_asset
            .as_deref()
            .filter(|p| entries.contains_key(*p))
            .map(|p| final_dir.join(p).to_string_lossy().to_string());

        let installed = InstalledTheme {
            manifest,
            install_dir: final_dir.to_string_lossy().to_string(),
            preview_path,
            wallpaper_path,
            installed_at_ms: Utc::now().timestamp_millis(),
            size_bytes,
            source: source.to_string(),
        };

        self.storage.save_installed_theme(&installed)?;
        Ok(installed)
    }

    pub fn uninstall(&self, theme_id: &str) -> Result<()> {
        validate_theme_id(theme_id)?;
        let dir = self.themes_dir.join(theme_id);
        if dir.exists() && dir.starts_with(&self.themes_dir) {
            std::fs::remove_dir_all(&dir).context("Failed to remove theme directory")?;
        }
        self.storage.remove_installed_theme(theme_id)?;
        Ok(())
    }

    pub fn export_package(&self, manifest: &ThemeManifest, out_path: &Path) -> Result<u64> {
        validate_manifest(manifest)?;
        let mut files: Vec<(&str, Vec<u8>)> = Vec::new();
        let manifest_json = serde_json::to_vec_pretty(manifest)?;
        files.push(("manifest.json", manifest_json));
        let zip_bytes = write_zip_deflate(&files)?;
        std::fs::write(out_path, &zip_bytes)?;
        Ok(zip_bytes.len() as u64)
    }

    pub async fn fetch_catalog(&self, url: &str) -> Result<Vec<ThemeCatalogEntry>> {
        validate_https_url(url)?;
        let res = self.client.get(url).send().await?;
        if !res.status().is_success() {
            return Err(anyhow!("Catalog fetch failed: HTTP {}", res.status().as_u16()));
        }
        let body = res.text().await?;
        let entries: Vec<ThemeCatalogEntry> = serde_json::from_str(&body)
            .context("Invalid theme catalog JSON (expected array of ThemeCatalogEntry)")?;
        for e in &entries {
            validate_https_url(&e.download_url)?;
            validate_theme_id(&e.id)?;
        }
        let _ = self.storage.set_setting(
            "theme_catalog_cache",
            &serde_json::json!({ "url": url, "entries": entries, "fetchedAtMs": Utc::now().timestamp_millis() }),
        );
        Ok(entries)
    }
}

pub fn validate_https_url(url: &str) -> Result<()> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return Err(anyhow!("Only HTTPS URLs are permitted for remote themes/catalogs"));
    }
    Ok(())
}

pub fn validate_theme_id(id: &str) -> Result<()> {
    if id.is_empty() || id.len() > 64 {
        return Err(anyhow!("Theme ID must be 1..64 characters"));
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
    {
        return Err(anyhow!(
            "Theme ID may only contain lowercase letters, digits, '-' and '_'"
        ));
    }
    Ok(())
}

pub fn validate_safe_rel_path(rel: &str) -> Result<()> {
    if rel.is_empty() || rel.len() > 160 || rel.contains('\\') || rel.starts_with('/') || rel.contains(':') {
        return Err(anyhow!("Unsafe archive path rejected: {rel}"));
    }
    let path = Path::new(rel);
    for comp in path.components() {
        match comp {
            Component::Normal(_) => {}
            _ => return Err(anyhow!("Path traversal rejected: {rel}")),
        }
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !ALLOWED_EXTS.contains(&ext.as_str()) {
        return Err(anyhow!(
            "Disallowed file type '.{ext}' in theme package (scripts/HTML/SVG/executables blocked)"
        ));
    }
    Ok(())
}

pub fn validate_manifest(m: &ThemeManifest) -> Result<()> {
    if m.schema_version != 1 {
        return Err(anyhow!("Unsupported theme schemaVersion {} (expected 1)", m.schema_version));
    }
    validate_theme_id(&m.id)?;
    if m.name.trim().is_empty() || m.author.trim().is_empty() || m.version.trim().is_empty() {
        return Err(anyhow!("Manifest must specify non-empty name, author, and version"));
    }
    if m.license.trim().is_empty() {
        return Err(anyhow!("Manifest must declare a license identifier"));
    }
    if let Some(ref p) = m.preview_image {
        validate_safe_rel_path(p)?;
    }
    if let Some(ref w) = m.wallpaper_asset {
        validate_safe_rel_path(w)?;
    }
    if let Some(ref u) = m.license_url {
        if !u.trim().is_empty() {
            validate_https_url(u)?;
        }
    }
    if let Some(ref u) = m.source_url {
        if !u.trim().is_empty() {
            validate_https_url(u)?;
        }
    }
    if compare_semver(CADENCE_VERSION, &m.min_cadence_version) < 0 {
        return Err(anyhow!(
            "Theme requires Cadence {} or newer (running {})",
            m.min_cadence_version,
            CADENCE_VERSION
        ));
    }
    if !m.config.is_object() {
        return Err(anyhow!("Manifest 'config' must be a JSON object"));
    }
    Ok(())
}

pub(crate) fn compare_semver(a: &str, b: &str) -> i32 {
    let parse = |s: &str| -> (u32, u32, u32) {
        let mut parts = s.split('.').map(|p| p.parse::<u32>().unwrap_or(0));
        (
            parts.next().unwrap_or(0),
            parts.next().unwrap_or(0),
            parts.next().unwrap_or(0),
        )
    };
    let pa = parse(a);
    let pb = parse(b);
    if pa < pb {
        -1
    } else if pa > pb {
        1
    } else {
        0
    }
}

pub fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    let out = hasher.finalize();
    out.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Minimal, strictly validated ZIP reader supporting STORE (0) and DEFLATE (8).
/// Prevents zip bombs, path traversal, symlinks, and disallowed extensions.
pub fn read_zip_safely(bytes: &[u8]) -> Result<HashMap<String, Vec<u8>>> {
    let mut out = HashMap::new();
    let mut pos = 0usize;
    let mut total_uncompressed = 0u64;

    while pos + 4 <= bytes.len() {
        let sig = u32::from_le_bytes([bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]]);
        if sig == 0x0201_4b50 || sig == 0x0605_4b50 {
            // Reached Central Directory / End of Central Directory
            break;
        }
        if sig != 0x0403_4b50 {
            return Err(anyhow!("Corrupted .cadencetheme archive (bad local header signature)"));
        }
        if pos + 30 > bytes.len() {
            return Err(anyhow!("Truncated ZIP header"));
        }
        let entries_so_far = out.len();
        if entries_so_far >= MAX_ARCHIVE_ENTRIES {
            return Err(anyhow!("Theme archive exceeds maximum entry count ({MAX_ARCHIVE_ENTRIES})"));
        }
        let flags = u16::from_le_bytes([bytes[pos + 6], bytes[pos + 7]]);
        let method = u16::from_le_bytes([bytes[pos + 8], bytes[pos + 9]]);
        let expected_crc = u32::from_le_bytes([bytes[pos + 14], bytes[pos + 15], bytes[pos + 16], bytes[pos + 17]]);
        let comp_size = u32::from_le_bytes([bytes[pos + 18], bytes[pos + 19], bytes[pos + 20], bytes[pos + 21]]) as usize;
        let uncomp_size = u32::from_le_bytes([bytes[pos + 22], bytes[pos + 23], bytes[pos + 24], bytes[pos + 25]]) as u64;
        let name_len = u16::from_le_bytes([bytes[pos + 26], bytes[pos + 27]]) as usize;
        let extra_len = u16::from_le_bytes([bytes[pos + 28], bytes[pos + 29]]) as usize;

        if flags & 0x0001 != 0 {
            return Err(anyhow!("Encrypted theme archives are not supported"));
        }
        if flags & 0x0008 != 0 {
            return Err(anyhow!("Data-descriptor ZIP entries are not supported in .cadencetheme"));
        }
        let data_start = pos + 30 + name_len + extra_len;
        let data_end = data_start
            .checked_add(comp_size)
            .ok_or_else(|| anyhow!("Archive entry overflow"))?;
        if data_end > bytes.len() {
            return Err(anyhow!("Truncated ZIP entry payload"));
        }
        let name = std::str::from_utf8(&bytes[pos + 30..pos + 30 + name_len])
            .context("Non-UTF8 entry name in theme archive")?;
        pos = data_end;

        if name.ends_with('/') {
            continue;
        }
        validate_safe_rel_path(name)?;
        if total_uncompressed + uncomp_size > MAX_UNCOMPRESSED_BYTES {
            return Err(anyhow!("Archive exceeds maximum uncompressed size limit"));
        }

        let payload = &bytes[data_start..data_end];
        let decoded = match method {
            0 => payload.to_vec(),
            8 => {
                let mut dec = DeflateDecoder::new(payload);
                let mut buf = Vec::with_capacity((uncomp_size as usize).min(4 * 1024 * 1024));
                let mut limited = (&mut dec).take(MAX_UNCOMPRESSED_BYTES - total_uncompressed + 1);
                limited.read_to_end(&mut buf)?;
                buf
            }
            _ => return Err(anyhow!("Unsupported ZIP compression method {method}")),
        };

        total_uncompressed += decoded.len() as u64;
        if total_uncompressed > MAX_UNCOMPRESSED_BYTES {
            return Err(anyhow!("Decompressed archive exceeds 120 MiB limit"));
        }
        let actual_crc = crc32fast::hash(&decoded);
        if actual_crc != expected_crc {
            return Err(anyhow!("CRC32 mismatch on archive entry '{name}'"));
        }
        out.insert(name.to_string(), decoded);
    }

    if out.is_empty() {
        return Err(anyhow!("Empty or invalid .cadencetheme archive"));
    }
    Ok(out)
}

/// Minimal standard ZIP writer (DEFLATE method 8) for exporting `.cadencetheme` files.
pub fn write_zip_deflate(files: &[(&str, Vec<u8>)]) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    let mut central = Vec::new();

    for (name, data) in files {
        validate_safe_rel_path(name)?;
        let offset = out.len() as u32;
        let crc = crc32fast::hash(data);
        let mut enc = DeflateEncoder::new(Vec::new(), Compression::default());
        enc.write_all(data)?;
        let comp = enc.finish()?;
        let name_b = name.as_bytes();

        // Local file header
        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes()); // version needed
        out.extend_from_slice(&0u16.to_le_bytes()); // flags
        out.extend_from_slice(&8u16.to_le_bytes()); // DEFLATE
        out.extend_from_slice(&0u16.to_le_bytes()); // mod time
        out.extend_from_slice(&0u16.to_le_bytes()); // mod date
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&(comp.len() as u32).to_le_bytes());
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(&(name_b.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // extra len
        out.extend_from_slice(name_b);
        out.extend_from_slice(&comp);

        // Central directory header
        central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&8u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&(comp.len() as u32).to_le_bytes());
        central.extend_from_slice(&(data.len() as u32).to_le_bytes());
        central.extend_from_slice(&(name_b.len() as u16).to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes()); // extra
        central.extend_from_slice(&0u16.to_le_bytes()); // comment
        central.extend_from_slice(&0u16.to_le_bytes()); // disk
        central.extend_from_slice(&0u16.to_le_bytes()); // int attr
        central.extend_from_slice(&0u32.to_le_bytes()); // ext attr
        central.extend_from_slice(&offset.to_le_bytes());
        central.extend_from_slice(name_b);
    }

    let cd_offset = out.len() as u32;
    let cd_size = central.len() as u32;
    out.extend_from_slice(&central);

    // End of central directory
    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&(files.len() as u16).to_le_bytes());
    out.extend_from_slice(&(files.len() as u16).to_le_bytes());
    out.extend_from_slice(&cd_size.to_le_bytes());
    out.extend_from_slice(&cd_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_manifest_validation_and_roundtrip_install() {
        let storage = Arc::new(StorageService::new_in_memory().unwrap());
        let dir = std::env::temp_dir().join(format!("cadence-theme-test-{}", Utc::now().timestamp_millis()));
        let svc = ThemeService::new_with_dir(storage, dir.clone());

        let preview = b"fake-png-bytes".to_vec();
        let manifest = ThemeManifest {
            schema_version: 1,
            id: "test-neon".to_string(),
            name: "Test Neon".to_string(),
            author: "UnitTest".to_string(),
            description: "Valid test theme".to_string(),
            version: "1.0.0".to_string(),
            preview_image: Some("preview.png".to_string()),
            wallpaper_asset: None,
            category: "Abstract".to_string(),
            tags: vec!["neon".to_string()],
            license: "MIT".to_string(),
            license_url: Some("https://opensource.org/licenses/MIT".to_string()),
            source_url: None,
            checksums: HashMap::from([("preview.png".to_string(), sha256_hex(&preview))]),
            min_cadence_version: "1.0.0".to_string(),
            compatible_features: vec!["wallpaper".to_string(), "lyrics".to_string()],
            recommended_fps: Some(30),
            config: json!({ "accent": "#7c9dff" }),
        };

        let m_bytes = serde_json::to_vec(&manifest).unwrap();
        let zip = write_zip_deflate(&[("manifest.json", m_bytes), ("preview.png", preview)]).unwrap();
        let installed = svc.install_from_bytes(&zip, "local", None).unwrap();
        assert_eq!(installed.manifest.id, "test-neon");
        assert!(installed.preview_path.is_some());
        assert_eq!(svc.list_installed().unwrap().len(), 1);

        svc.uninstall("test-neon").unwrap();
        assert_eq!(svc.list_installed().unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_rejects_path_traversal_and_scripts() {
        assert!(validate_safe_rel_path("../evil.json").is_err());
        assert!(validate_safe_rel_path("C:/Windows/win.ini").is_err());
        assert!(validate_safe_rel_path("payload.js").is_err());
        assert!(validate_safe_rel_path("icon.svg").is_err());
        assert!(validate_https_url("http://insecure.example/theme.cadencetheme").is_err());
        assert!(validate_https_url("https://example.com/theme.cadencetheme").is_ok());
    }

    #[test]
    fn test_rejects_bad_checksum() {
        let storage = Arc::new(StorageService::new_in_memory().unwrap());
        let dir = std::env::temp_dir().join(format!("cadence-theme-bad-{}", Utc::now().timestamp_millis()));
        let svc = ThemeService::new_with_dir(storage, dir.clone());
        let manifest = ThemeManifest {
            schema_version: 1,
            id: "bad-hash".to_string(),
            name: "Bad".to_string(),
            author: "UnitTest".to_string(),
            description: "Bad hash".to_string(),
            version: "1.0.0".to_string(),
            preview_image: Some("preview.png".to_string()),
            wallpaper_asset: None,
            category: "Test".to_string(),
            tags: vec![],
            license: "MIT".to_string(),
            license_url: None,
            source_url: None,
            checksums: HashMap::from([("preview.png".to_string(), "deadbeef".to_string())]),
            min_cadence_version: "1.0.0".to_string(),
            compatible_features: vec![],
            recommended_fps: None,
            config: json!({}),
        };
        let zip = write_zip_deflate(&[
            ("manifest.json", serde_json::to_vec(&manifest).unwrap()),
            ("preview.png", b"abc".to_vec()),
        ])
        .unwrap();
        assert!(svc.install_from_bytes(&zip, "local", None).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
