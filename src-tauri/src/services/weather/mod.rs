use std::sync::Arc;
use std::time::Duration;

use anyhow::{anyhow, Result};
use chrono::Utc;
use reqwest::header::USER_AGENT;
use reqwest::Client;
use serde::Deserialize;

use crate::models::{CitySearchResult, WeatherForecast, WeatherHour};
use crate::services::storage::StorageService;

const WEATHER_UA: &str = "Cadence/1.0.0 WindowsMusicCompanion (https://github.com/cadence-desktop)";
const CACHE_TTL_MS: i64 = 1000 * 60 * 30; // 30 minutes

pub struct WeatherService {
    client: Client,
    storage: Arc<StorageService>,
}

impl WeatherService {
    pub fn new(storage: Arc<StorageService>) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(12))
            .user_agent(WEATHER_UA)
            .build()
            .unwrap_or_else(|_| Client::new());
        Self { client, storage }
    }

    pub async fn get_forecast(
        &self,
        lat: f64,
        lon: f64,
        location_name: &str,
        force_refresh: bool,
    ) -> Result<WeatherForecast> {
        // Round to 2 decimals per MET Norway caching guidelines
        let rlat = (lat * 100.0).round() / 100.0;
        let rlon = (lon * 100.0).round() / 100.0;
        let cache_key = format!("{:.2},{:.2}", rlat, rlon);
        let now_ms = Utc::now().timestamp_millis();

        if !force_refresh {
            if let Ok(Some((payload, updated_at))) = self.storage.get_weather_cache(&cache_key) {
                if now_ms - updated_at < CACHE_TTL_MS {
                    if let Ok(mut f) = serde_json::from_str::<WeatherForecast>(&payload) {
                        f.location_name = location_name.to_string();
                        f.from_cache = true;
                        return Ok(f);
                    }
                }
            }
        }

        let url = format!(
            "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={:.2}&lon={:.2}",
            rlat, rlon
        );

        let res = self
            .client
            .get(&url)
            .header(USER_AGENT, WEATHER_UA)
            .send()
            .await;

        let res = match res {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => {
                // Fall back to stale cache if available
                if let Ok(Some((payload, _))) = self.storage.get_weather_cache(&cache_key) {
                    if let Ok(mut f) = serde_json::from_str::<WeatherForecast>(&payload) {
                        f.from_cache = true;
                        return Ok(f);
                    }
                }
                return Err(anyhow!("MET Norway returned HTTP {}", r.status().as_u16()));
            }
            Err(e) => {
                if let Ok(Some((payload, _))) = self.storage.get_weather_cache(&cache_key) {
                    if let Ok(mut f) = serde_json::from_str::<WeatherForecast>(&payload) {
                        f.from_cache = true;
                        return Ok(f);
                    }
                }
                return Err(anyhow!("Weather network error: {}", e));
            }
        };

        let body: MetResponse = res.json().await?;
        let ts = body.properties.timeseries;
        let first = ts.first().ok_or_else(|| anyhow!("Empty weather forecast"))?;

        let current_temp_c = first.data.instant.details.air_temperature.unwrap_or(0.0);
        let wind_mps = first.data.instant.details.wind_speed;
        let humidity = first.data.instant.details.relative_humidity;
        let current_symbol = first
            .data
            .next_1_hours
            .as_ref()
            .or(first.data.next_6_hours.as_ref())
            .map(|n| n.summary.symbol_code.clone())
            .unwrap_or_else(|| "cloudy".to_string());

        let hours: Vec<WeatherHour> = ts
            .iter()
            .take(6)
            .map(|item| {
                let sym = item
                    .data
                    .next_1_hours
                    .as_ref()
                    .or(item.data.next_6_hours.as_ref())
                    .map(|n| n.summary.symbol_code.clone())
                    .unwrap_or_else(|| "cloudy".to_string());
                WeatherHour {
                    time_iso: item.time.clone(),
                    temperature_c: item.data.instant.details.air_temperature.unwrap_or(0.0),
                    symbol_code: sym,
                    wind_mps: item.data.instant.details.wind_speed,
                    humidity: item.data.instant.details.relative_humidity,
                }
            })
            .collect();

        let forecast = WeatherForecast {
            location_name: location_name.to_string(),
            latitude: rlat,
            longitude: rlon,
            current_temp_c,
            current_symbol,
            wind_mps,
            humidity,
            hours,
            updated_at_ms: now_ms,
            from_cache: false,
        };

        if let Ok(json) = serde_json::to_string(&forecast) {
            let _ = self.storage.set_weather_cache(&cache_key, &json, now_ms);
        }

        Ok(forecast)
    }

    pub async fn search_city(&self, query: &str) -> Result<Vec<CitySearchResult>> {
        let q = query.trim();
        if q.len() < 2 {
            return Ok(Vec::new());
        }
        let url = format!(
            "https://geocoding-api.open-meteo.com/v1/search?name={}&count=6&language=en&format=json",
            urlencoding::encode(q)
        );
        let res = self
            .client
            .get(&url)
            .header(USER_AGENT, WEATHER_UA)
            .send()
            .await?;
        if !res.status().is_success() {
            return Err(anyhow!("Geocoding HTTP {}", res.status().as_u16()));
        }
        let payload: GeocodingResponse = res.json().await?;
        Ok(payload
            .results
            .unwrap_or_default()
            .into_iter()
            .map(|r| CitySearchResult {
                name: r.name,
                country: r.country.unwrap_or_default(),
                admin1: r.admin1,
                latitude: r.latitude,
                longitude: r.longitude,
            })
            .collect())
    }

    pub async fn approximate_location(&self) -> Result<CitySearchResult> {
        // Explicit opt-in only — never called unless user toggles approximate geolocation
        let res = self
            .client
            .get("https://ipwho.is/")
            .header(USER_AGENT, WEATHER_UA)
            .send()
            .await?;
        if !res.status().is_success() {
            return Err(anyhow!("Geolocation service returned HTTP {}", res.status().as_u16()));
        }
        let p: IpGeoResponse = res.json().await?;
        if !p.success.unwrap_or(false) {
            return Err(anyhow!("Approximate location lookup unavailable"));
        }
        Ok(CitySearchResult {
            name: p.city.unwrap_or_else(|| "Current Area".to_string()),
            country: p.country.unwrap_or_default(),
            admin1: p.region,
            latitude: p.latitude.unwrap_or(0.0),
            longitude: p.longitude.unwrap_or(0.0),
        })
    }
}

#[derive(Deserialize)]
struct MetResponse {
    properties: MetProperties,
}

#[derive(Deserialize)]
struct MetProperties {
    timeseries: Vec<MetTimeseries>,
}

#[derive(Deserialize)]
struct MetTimeseries {
    time: String,
    data: MetData,
}

#[derive(Deserialize)]
struct MetData {
    instant: MetInstant,
    next_1_hours: Option<MetPeriod>,
    next_6_hours: Option<MetPeriod>,
}

#[derive(Deserialize)]
struct MetInstant {
    details: MetDetails,
}

#[derive(Deserialize)]
struct MetDetails {
    air_temperature: Option<f64>,
    wind_speed: Option<f64>,
    relative_humidity: Option<f64>,
}

#[derive(Deserialize)]
struct MetPeriod {
    summary: MetSummary,
}

#[derive(Deserialize)]
struct MetSummary {
    symbol_code: String,
}

#[derive(Deserialize)]
struct GeocodingResponse {
    results: Option<Vec<GeocodingItem>>,
}

#[derive(Deserialize)]
struct GeocodingItem {
    name: String,
    country: Option<String>,
    admin1: Option<String>,
    latitude: f64,
    longitude: f64,
}

#[derive(Deserialize)]
struct IpGeoResponse {
    success: Option<bool>,
    city: Option<String>,
    region: Option<String>,
    country: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
}
