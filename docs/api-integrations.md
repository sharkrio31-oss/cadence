# External API Integrations

Cadence communicates only with explicitly documented external services needed for requested features.

## 1. LRCLIB (Lyrics)
- **Endpoints:**
  - `GET https://lrclib.net/api/get?track_name=&artist_name=&album_name=&duration=`
  - `GET https://lrclib.net/api/search?q=`
- **User-Agent:** `Cadence/1.0.0 (Windows Desktop Music Companion; +https://lrclib.net)`
- **Data sent:** Track title, artist, album, and duration (or manual search query).
- **Rate limiting:** Minimum 450ms spacing between requests, `Retry-After` header respected on HTTP `429`, 12-hour negative cache on HTTP `404`.
- **Caching:** Stored locally in SQLite (`lyrics_cache` table).

## 2. MET Norway Locationforecast 2.0 (Weather)
- **Endpoint:** `GET https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=&lon=`
- **User-Agent:** `Cadence/1.0.0 WindowsMusicCompanion (https://github.com/cadence-desktop)`
- **Data sent:** Rounded latitude and longitude (2 decimals) only when weather is enabled.
- **Caching:** 30-minute local SQLite cache (`weather_cache` table) with stale-cache fallback during network errors.

## 3. Open-Meteo Geocoding (City Search)
- **Endpoint:** `GET https://geocoding-api.open-meteo.com/v1/search?name=&count=6`
- **Data sent:** City search text only when the user manually clicks Search.

## 4. Approximate IP Geolocation (Optional)
- **Endpoint:** `GET https://ipwho.is/`
- **Trigger:** Strictly opt-in when the user clicks the location pin button. Never called automatically.
