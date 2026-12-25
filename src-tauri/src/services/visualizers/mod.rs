use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use reqwest::Client;

use crate::models::{InstalledVisualizer, VisualizerCatalogEntry, VisualizerManifest};
use crate::services::storage::StorageService;
use crate::services::themes::{
    compare_semver, read_zip_safely, sha256_hex, validate_https_url, validate_safe_rel_path,
    validate_theme_id, write_zip_deflate,
};

const MAX_PACKAGE_BYTES: u64 = 25 * 1024 * 1024; // 25 MiB
const CADENCE_VERSION: &str = "1.2.2";
const ALLOWED_BASE_MODES: &[&str] = &[
    "constellation",
    "flow",
    "kinetic",
    "particle",
    "spiral",
    "ink",
    "horizon",
    "orbit",
];

pub struct VisualizerService {
    storage: Arc<StorageService>,
    client: Client,
    pub visualizers_dir: PathBuf,
}

impl VisualizerService {
    pub fn new(storage: Arc<StorageService>) -> Self {
        let visualizers_dir = storage.data_dir.join("visualizers");
        let _ = std::fs::create_dir_all(&visualizers_dir);
        let client = Client::builder()
            .timeout(Duration::from_secs(30))
            .user_agent("Cadence/1.2.2 (Visualizer Package Client)")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            storage,
            client,
            visualizers_dir,
        }
    }

    #[cfg(test)]
    pub fn new_with_dir(storage: Arc<StorageService>, dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dir);
        Self {
            storage,
            client: Client::new(),
            visualizers_dir: dir,
        }
    }

    pub fn list_installed(&self) -> Result<Vec<InstalledVisualizer>> {
        self.storage.list_installed_visualizers()
    }

    pub fn install_from_file(&self, file_path: &Path, source: &str) -> Result<InstalledVisualizer> {
        let meta = std::fs::metadata(file_path).context("Visualizer package file not accessible")?;
        if meta.len() > MAX_PACKAGE_BYTES {
            return Err(anyhow!(
                "Visualizer package exceeds maximum allowed size ({} MiB)",
                MAX_PACKAGE_BYTES / (1024 * 1024)
            ));
        }
        let bytes = std::fs::read(file_path).context("Failed to read visualizer package")?;
        self.install_from_bytes(&bytes, source, None)
    }

    pub async fn install_from_url(
        &self,
        url: &str,
        expected_sha256: Option<&str>,
    ) -> Result<InstalledVisualizer> {
        validate_https_url(url)?;
        let res = self.client.get(url).send().await?;
        if !res.status().is_success() {
            return Err(anyhow!(
                "Visualizer download failed: HTTP {}",
                res.status().as_u16()
            ));
        }
        if let Some(len) = res.content_length() {
            if len > MAX_PACKAGE_BYTES {
                return Err(anyhow!("Remote visualizer package exceeds 25 MiB limit"));
            }
        }
        let bytes = res.bytes().await?;
        if bytes.len() as u64 > MAX_PACKAGE_BYTES {
            return Err(anyhow!("Downloaded visualizer package exceeds 25 MiB limit"));
        }
        self.install_from_bytes(&bytes, "remote", expected_sha256)
    }

    pub fn install_from_bytes(
        &self,
        zip_bytes: &[u8],
        source: &str,
        expected_pkg_sha256: Option<&str>,
    ) -> Result<InstalledVisualizer> {
        if let Some(exp) = expected_pkg_sha256.map(str::trim).filter(|s| !s.is_empty()) {
            let actual = sha256_hex(zip_bytes);
            if !actual.eq_ignore_ascii_case(exp) {
                return Err(anyhow!(
                    "Visualizer package SHA-256 mismatch (expected {exp}, got {actual})"
                ));
            }
        }

        let entries = read_zip_safely(zip_bytes)?;
        let manifest_bytes = entries
            .get("manifest.json")
            .ok_or_else(|| anyhow!("Invalid .cadencevisualizer: missing manifest.json"))?;

        let manifest: VisualizerManifest = serde_json::from_slice(manifest_bytes)
            .context("Invalid manifest.json in visualizer package")?;
        validate_visualizer_manifest(&manifest)?;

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

        // Atomic staging install
        let _ = std::fs::create_dir_all(&self.visualizers_dir);
        let stage_dir = self
            .visualizers_dir
            .join(format!(".stage-{}-{}", manifest.id, Utc::now().timestamp_millis()));
        let final_dir = self.visualizers_dir.join(&manifest.id);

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

        let backup_dir = self
            .visualizers_dir
            .join(format!(".bak-{}-{}", manifest.id, Utc::now().timestamp_millis()));
        let had_prev = final_dir.exists();
        if had_prev {
            std::fs::rename(&final_dir, &backup_dir)
                .context("Failed to prepare atomic visualizer upgrade")?;
        }
        if let Err(e) = std::fs::rename(&stage_dir, &final_dir) {
            if had_prev {
                let _ = std::fs::rename(&backup_dir, &final_dir);
            }
            let _ = std::fs::remove_dir_all(&stage_dir);
            return Err(anyhow!("Failed to finalize visualizer install: {e}"));
        }
        if had_prev {
            let _ = std::fs::remove_dir_all(&backup_dir);
        }

        let preview_path = manifest
            .preview_image
            .as_deref()
            .filter(|p| entries.contains_key(*p))
            .map(|p| final_dir.join(p).to_string_lossy().to_string());

        let installed = InstalledVisualizer {
            manifest,
            install_dir: final_dir.to_string_lossy().to_string(),
            preview_path,
            installed_at_ms: Utc::now().timestamp_millis(),
            size_bytes,
            source: source.to_string(),
        };
        self.storage.save_installed_visualizer(&installed)?;
        Ok(installed)
    }

    pub fn uninstall(&self, visualizer_id: &str) -> Result<()> {
        validate_theme_id(visualizer_id)?;
        let dir = self.visualizers_dir.join(visualizer_id);
        if dir.exists() && dir.starts_with(&self.visualizers_dir) {
            std::fs::remove_dir_all(&dir).context("Failed to remove visualizer directory")?;
        }
        self.storage.remove_installed_visualizer(visualizer_id)?;
        Ok(())
    }

    pub fn export_package(&self, manifest: &VisualizerManifest, out_path: &Path) -> Result<u64> {
        validate_visualizer_manifest(manifest)?;
        let manifest_json = serde_json::to_vec_pretty(manifest)?;
        let zip_bytes = write_zip_deflate(&[("manifest.json", manifest_json)])?;
        std::fs::write(out_path, &zip_bytes)?;
        Ok(zip_bytes.len() as u64)
    }

    pub async fn fetch_catalog(&self, url: &str) -> Result<Vec<VisualizerCatalogEntry>> {
        validate_https_url(url)?;
        let res = self.client.get(url).send().await?;
        if !res.status().is_success() {
            return Err(anyhow!(
                "Visualizer catalog fetch failed: HTTP {}",
                res.status().as_u16()
            ));
        }
        let body = res.text().await?;
        let entries: Vec<VisualizerCatalogEntry> = serde_json::from_str(&body)
            .context("Invalid visualizer catalog JSON (expected array of VisualizerCatalogEntry)")?;
        for e in &entries {
            validate_https_url(&e.download_url)?;
            validate_theme_id(&e.id)?;
            if !ALLOWED_BASE_MODES.contains(&e.base_mode.as_str()) {
                return Err(anyhow!("Unsupported baseMode '{}' in catalog entry '{}'", e.base_mode, e.id));
            }
        }
        let _ = self.storage.set_setting(
            "visualizer_catalog_cache",
            &serde_json::json!({ "url": url, "entries": entries, "fetchedAtMs": Utc::now().timestamp_millis() }),
        );
        Ok(entries)
    }
}

pub fn validate_visualizer_manifest(m: &VisualizerManifest) -> Result<()> {
    if m.schema_version != 1 {
        return Err(anyhow!(
            "Unsupported visualizer schemaVersion {} (expected 1)",
            m.schema_version
        ));
    }
    validate_theme_id(&m.id)?;
    if m.name.trim().is_empty() || m.author.trim().is_empty() || m.version.trim().is_empty() {
        return Err(anyhow!(
            "Visualizer manifest must specify non-empty name, author, and version"
        ));
    }
    if m.license.trim().is_empty() {
        return Err(anyhow!("Visualizer manifest must declare a license identifier"));
    }
    if !ALLOWED_BASE_MODES.contains(&m.base_mode.as_str()) {
        return Err(anyhow!(
            "Unsupported baseMode '{}' (must be one of {})",
            m.base_mode,
            ALLOWED_BASE_MODES.join(", ")
        ));
    }
    if let Some(ref p) = m.preview_image {
        validate_safe_rel_path(p)?;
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
            "Visualizer requires Cadence {} or newer (running {})",
            m.min_cadence_version,
            CADENCE_VERSION
        ));
    }
    if !m.config.is_object() {
        return Err(anyhow!("Visualizer manifest 'config' must be a JSON object"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample_manifest(base_mode: &str) -> VisualizerManifest {
        VisualizerManifest {
            schema_version: 1,
            id: "aurora-pulse-test".to_string(),
            name: "Aurora Pulse".to_string(),
            author: "Cadence".to_string(),
            description: "Declarative test visualizer".to_string(),
            version: "1.0.0".to_string(),
            base_mode: base_mode.to_string(),
            preview_image: None,
            category: "Ambient".to_string(),
            tags: vec!["aurora".to_string()],
            license: "MIT".to_string(),
            license_url: None,
            source_url: None,
            checksums: Default::default(),
            min_cadence_version: "1.2.0".to_string(),
            recommended_fps: Some(60),
            config: json!({
                "moodProfile": "auto-energy",
                "animationIntensity": 1.0,
                "customPrimaryColor": "#22d3ee"
            }),
        }
    }

    #[test]
    fn test_visualizer_roundtrip_install_and_uninstall() {
        let storage = Arc::new(StorageService::new_in_memory().unwrap());
        let dir = std::env::temp_dir().join(format!("cadence-viz-test-{}", Utc::now().timestamp_millis()));
        let svc = VisualizerService::new_with_dir(storage, dir.clone());
        let manifest = sample_manifest("orbit");
        let pkg_path = dir.join("test.cadencevisualizer");
        let sz = svc.export_package(&manifest, &pkg_path).unwrap();
        assert!(sz > 0);

        let installed = svc.install_from_file(&pkg_path, "local").unwrap();
        assert_eq!(installed.manifest.id, "aurora-pulse-test");
        assert_eq!(svc.list_installed().unwrap().len(), 1);

        svc.uninstall("aurora-pulse-test").unwrap();
        assert_eq!(svc.list_installed().unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_visualizer_rejects_bad_sha256_and_bad_mode() {
        let storage = Arc::new(StorageService::new_in_memory().unwrap());
        let dir = std::env::temp_dir().join(format!("cadence-viz-bad-{}", Utc::now().timestamp_millis()));
        let svc = VisualizerService::new_with_dir(storage, dir.clone());

        assert!(validate_visualizer_manifest(&sample_manifest("evil-js")).is_err());

        let m = sample_manifest("constellation");
        let zip = write_zip_deflate(&[("manifest.json", serde_json::to_vec(&m).unwrap())]).unwrap();
        assert!(svc.install_from_bytes(&zip, "remote", Some("deadbeef")).is_err());

        let good_sha = sha256_hex(&zip);
        assert!(svc.install_from_bytes(&zip, "remote", Some(&good_sha)).is_ok());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_visualizer_blocks_scripts() {
        let m = sample_manifest("flow");
        let bad_zip = write_zip_deflate(&[
            ("manifest.json", serde_json::to_vec(&m).unwrap()),
            ("payload.js", b"alert(1)".to_vec()),
        ]);
        assert!(bad_zip.is_err());
    }
}
