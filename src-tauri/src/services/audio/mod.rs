pub mod analyzer;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use parking_lot::RwLock;
use tauri::{AppHandle, Emitter};

use crate::events::EVT_AUDIO_FRAME;
use crate::models::AudioFrame;
use analyzer::{generate_synthetic_samples, AudioAnalyzer, FFT_SIZE};

#[derive(Debug, Clone)]
pub struct AudioConfig {
    pub enabled: bool,
    pub synthetic_mode: bool,
    pub sensitivity: f32,
    pub attack: f32,
    pub release: f32,
    pub target_fps: u32,
}

impl Default for AudioConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            synthetic_mode: false,
            sensitivity: 1.0,
            attack: 0.65,
            release: 0.18,
            target_fps: 30,
        }
    }
}

pub struct AudioService {
    config: Arc<RwLock<AudioConfig>>,
    latest_frame: Arc<RwLock<AudioFrame>>,
    running: Arc<AtomicBool>,
}

impl AudioService {
    pub fn new() -> Self {
        Self {
            config: Arc::new(RwLock::new(AudioConfig::default())),
            latest_frame: Arc::new(RwLock::new(AudioFrame::default())),
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn update_config(&self, cfg: AudioConfig) {
        *self.config.write() = cfg;
    }

    pub fn get_latest_frame(&self) -> AudioFrame {
        self.latest_frame.read().clone()
    }

    pub fn start(&self, app: AppHandle) {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }
        let config = self.config.clone();
        let latest = self.latest_frame.clone();
        let running = self.running.clone();

        thread::Builder::new()
            .name("cadence-wasapi-loopback".to_string())
            .spawn(move || {
                audio_worker(app, config, latest, running);
            })
            .ok();
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::SeqCst);
    }
}

fn audio_worker(
    app: AppHandle,
    config: Arc<RwLock<AudioConfig>>,
    latest: Arc<RwLock<AudioFrame>>,
    running: Arc<AtomicBool>,
) {
    let mut analyzer = AudioAnalyzer::new();
    let mut synth_buf = vec![0.0f32; FFT_SIZE];
    let synth_start = Instant::now();
    let mut last_emit = Instant::now();

    #[cfg(windows)]
    let mut loopback = wasapi::LoopbackCapture::try_open().ok();
    let mut empty_polls: u32 = 0;

    let mut ring = vec![0.0f32; FFT_SIZE];
    let mut ring_len = 0usize;
    let mut last_was_silent = false;
    let mut diag_last = Instant::now();
    let mut dev_check_last = Instant::now();
    let mut diag_emits: u32 = 0;
    let mut diag_skipped: u32 = 0;
    let mut diag_packets: u32 = 0;
    let mut diag_silent_packets: u32 = 0;
    let mut diag_peak_rms: f32 = 0.0;
    let mut diag_peak_bass: f32 = 0.0;
    let mut diag_beats: u32 = 0;

    while running.load(Ordering::Relaxed) {
        let cfg = config.read().clone();
        if !cfg.enabled {
            if !last_was_silent {
                let idle = AudioFrame::default();
                *latest.write() = idle.clone();
                let _ = app.emit(EVT_AUDIO_FRAME, &idle);
                last_was_silent = true;
            }
            thread::sleep(Duration::from_millis(300));
            continue;
        }

        let fps = cfg.target_fps.clamp(10, 60);
        let emit_interval = Duration::from_millis((1000 / fps) as u64);

        if cfg.synthetic_mode {
            last_was_silent = false;
            let t0 = Instant::now();
            let t = synth_start.elapsed().as_secs_f64();
            generate_synthetic_samples(&mut synth_buf, t, 48_000.0);
            let mut frame = analyzer.process_samples(
                &synth_buf,
                48_000.0,
                cfg.sensitivity,
                cfg.attack,
                cfg.release,
                true,
            );
            frame.process_us = t0.elapsed().as_micros() as u64;
            *latest.write() = frame.clone();
            let _ = app.emit(EVT_AUDIO_FRAME, &frame);
            thread::sleep(emit_interval);
            continue;
        }

        #[cfg(windows)]
        {
            if loopback.is_none() {
                match wasapi::LoopbackCapture::try_open() {
                    Ok(cap) => {
                        loopback = Some(cap);
                    }
                    Err(e) => {
                        let err_frame = AudioFrame {
                            error: Some(e),
                            ..AudioFrame::default()
                        };
                        *latest.write() = err_frame.clone();
                        let _ = app.emit(EVT_AUDIO_FRAME, &err_frame);
                        thread::sleep(Duration::from_millis(1200));
                        continue;
                    }
                }
            }

            if let Some(ref mut cap) = loopback {
                // Re-check default output endpoint every 2s when idle so switching
                // headphones/speakers (e.g. HDMI monitor -> KZ dx) picks up audio automatically.
                if last_was_silent && dev_check_last.elapsed() >= Duration::from_secs(2) {
                    dev_check_last = Instant::now();
                    if let Ok(cur_id) = wasapi::default_output_device_id() {
                        if cur_id != cap.device_name {
                            crate::services::diagnostics::diag_append(
                                "WASAPI_SWITCH",
                                &format!("old='{}' new='{}'", cap.device_name, cur_id),
                            );
                            loopback = wasapi::LoopbackCapture::try_open().ok();
                            last_was_silent = false;
                            continue;
                        }
                    }
                }
                match cap.read_mono_into(&mut ring, &mut ring_len, &mut empty_polls) {
                    Ok((sr, pkts, silent_pkts)) => {
                        diag_packets += pkts;
                        diag_silent_packets += silent_pkts;
                        if last_emit.elapsed() >= emit_interval {
                            last_emit = Instant::now();
                            let t0 = Instant::now();
                            let mut frame = analyzer.process_samples(
                                &ring[..ring_len],
                                sr as f32,
                                cfg.sensitivity,
                                cfg.attack,
                                cfg.release,
                                false,
                            );
                            frame.process_us = t0.elapsed().as_micros() as u64;
                            frame.endpoint_name = Some(cap.friendly_name.clone());
                            // Capture latency estimate: WASAPI poll interval + FFT window half-duration (~10.7ms @ 48kHz)
                            let fft_half_ms = (FFT_SIZE as f32 / (2.0 * sr.max(1) as f32)) * 1000.0;
                            frame.capture_latency_ms = fft_half_ms + 14.0;
                            diag_peak_rms = diag_peak_rms.max(frame.rms);
                            diag_peak_bass = diag_peak_bass.max(frame.bass);
                            if frame.beat { diag_beats += 1; }
                            let is_silent = frame.rms < 0.004 && frame.bass < 0.004 && !frame.beat;
                            if is_silent && last_was_silent {
                                diag_skipped += 1;
                            } else {
                                last_was_silent = is_silent;
                                *latest.write() = frame.clone();
                                let _ = app.emit(EVT_AUDIO_FRAME, &frame);
                                diag_emits += 1;
                            }
                            if diag_last.elapsed() >= Duration::from_secs(1) {
                                crate::services::diagnostics::diag_append(
                                    "WASAPI",
                                    &format!(
                                        "dev='{}' sr={} ch={} bits={} float={} pkts={} silent_pkts={} emits={} skipped={} peak_rms={:.3} peak_bass={:.3} last=({:.3},{:.3},{:.3},{:.3}) beats={}",
                                        cap.device_name, sr, cap.channels, cap.bits_per_sample, cap.is_float,
                                        diag_packets, diag_silent_packets, diag_emits, diag_skipped,
                                        diag_peak_rms, diag_peak_bass, frame.rms, frame.bass, frame.mid, frame.high, diag_beats
                                    ),
                                );
                                diag_last = Instant::now();
                                diag_packets = 0; diag_silent_packets = 0;
                                diag_emits = 0; diag_skipped = 0;
                                diag_peak_rms = 0.0; diag_peak_bass = 0.0; diag_beats = 0;
                            }
                            if is_silent && last_was_silent {
                                thread::sleep(Duration::from_millis(60));
                                continue;
                            }
                        }
                        thread::sleep(Duration::from_millis(if last_was_silent { 45 } else { 14 }));
                    }
                    Err(e) => {
                        crate::services::diagnostics::diag_append("WASAPI_ERR", &e);
                        // Device changed or disconnected — reopen cleanly
                        loopback = None;
                        last_was_silent = false;
                        thread::sleep(Duration::from_millis(300));
                    }
                }
            }
        }

        #[cfg(not(windows))]
        {
            thread::sleep(Duration::from_millis(250));
        }
    }
}

#[cfg(windows)]
mod wasapi {
    use std::ptr;
    use windows::Win32::Media::Audio::{
        eRender, eConsole, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    const WAVE_FORMAT_IEEE_FLOAT: u16 = 0x0003;
    const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
    const KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_DATA1: u32 = 0x0000_0003;

    pub fn default_output_device_id() -> Result<String, String> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|e| format!("IMMDeviceEnumerator failed: {e}"))?;
            let device = enumerator
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .map_err(|e| format!("GetDefaultAudioEndpoint failed: {e}"))?;
            let id = device
                .GetId()
                .map_err(|e| format!("GetId failed: {e}"))?;
            let s = id.to_string().unwrap_or_default();
            CoTaskMemFree(Some(id.0 as *const _));
            Ok(s)
        }
    }

    pub struct LoopbackCapture {
        audio_client: IAudioClient,
        capture_client: IAudioCaptureClient,
        sample_rate: u32,
        pub channels: usize,
        pub is_float: bool,
        pub bits_per_sample: u16,
        pub device_name: String,
        pub friendly_name: String,
    }

    impl LoopbackCapture {
        pub fn try_open() -> Result<Self, String> {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                        .map_err(|e| format!("IMMDeviceEnumerator failed: {e}"))?;

                let device = enumerator
                    .GetDefaultAudioEndpoint(eRender, eConsole)
                    .map_err(|e| format!("No default output audio device: {e}"))?;
                let device_name = device
                    .GetId()
                    .ok()
                    .map(|p| {
                        let s = p.to_string().unwrap_or_default();
                        CoTaskMemFree(Some(p.0 as *const _));
                        s
                    })
                    .unwrap_or_else(|| "unknown".to_string());
                let friendly_name = query_friendly_name(&device).unwrap_or_else(|| device_name.clone());

                let audio_client: IAudioClient = device
                    .Activate(CLSCTX_ALL, None)
                    .map_err(|e| format!("IAudioClient activation failed: {e}"))?;

                let mix_format_ptr: *mut WAVEFORMATEX = audio_client
                    .GetMixFormat()
                    .map_err(|e| format!("GetMixFormat failed: {e}"))?;

                if mix_format_ptr.is_null() {
                    return Err("Null audio mix format".to_string());
                }

                let wf = *mix_format_ptr;
                let sample_rate = wf.nSamplesPerSec;
                let channels = (wf.nChannels as usize).max(1);
                let bits_per_sample = wf.wBitsPerSample;

                let is_float = if wf.wFormatTag == WAVE_FORMAT_IEEE_FLOAT as u16 {
                    true
                } else if wf.wFormatTag == WAVE_FORMAT_EXTENSIBLE as u16 {
                    let ext = &*(mix_format_ptr as *const WAVEFORMATEXTENSIBLE);
                    ext.SubFormat.data1 == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_DATA1
                } else {
                    false
                };

                // 100ms buffer in 100-nanosecond units
                let buffer_duration = 1_000_000i64;
                let init_res = audio_client.Initialize(
                    AUDCLNT_SHAREMODE_SHARED,
                    AUDCLNT_STREAMFLAGS_LOOPBACK,
                    buffer_duration,
                    0,
                    mix_format_ptr,
                    None,
                );
                CoTaskMemFree(Some(mix_format_ptr as *const _));
                init_res.map_err(|e| format!("WASAPI loopback Initialize failed: {e}"))?;

                let capture_client: IAudioCaptureClient = audio_client
                    .GetService()
                    .map_err(|e| format!("IAudioCaptureClient failed: {e}"))?;

                audio_client
                    .Start()
                    .map_err(|e| format!("AudioClient Start failed: {e}"))?;

                crate::services::diagnostics::diag_append(
                    "WASAPI_OPEN",
                    &format!("dev='{}' sr={} ch={} bits={} float={}", device_name, sample_rate, channels, bits_per_sample, is_float),
                );
                Ok(Self {
                    audio_client,
                    capture_client,
                    sample_rate,
                    channels,
                    is_float,
                    bits_per_sample,
                    device_name,
                    friendly_name,
                })
            }
        }

        /// Reads available loopback audio packets into a rolling mono ring buffer.
        /// Audio is discarded immediately after analysis — never saved or transmitted.
        pub fn read_mono_into(
            &mut self,
            ring: &mut [f32],
            ring_len: &mut usize,
            empty_polls: &mut u32,
        ) -> Result<(u32, u32, u32), String> {
            let cap = ring.len();
            let mut got_audio_packet = false;
            let mut pkts = 0u32;
            let mut silent_pkts = 0u32;
            unsafe {
                let mut packet_len = self
                    .capture_client
                    .GetNextPacketSize()
                    .map_err(|e| format!("GetNextPacketSize: {e}"))?;

                while packet_len > 0 {
                    pkts += 1;
                    let mut data_ptr: *mut u8 = ptr::null_mut();
                    let mut num_frames = 0u32;
                    let mut flags = 0u32;

                    self.capture_client
                        .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                        .map_err(|e| format!("GetBuffer: {e}"))?;

                    let is_silent = (flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32)) != 0;
                    if is_silent { silent_pkts += 1; }

                    if num_frames > 0 {
                        if !is_silent && !data_ptr.is_null() {
                            got_audio_packet = true;
                        }
                        let frames = num_frames as usize;
                        // Slide ring left if incoming frames fit within capacity
                        if frames >= cap {
                            let start_frame = frames - cap;
                            for i in 0..cap {
                                ring[i] = if is_silent || data_ptr.is_null() {
                                    0.0
                                } else {
                                    self.decode_frame(data_ptr, start_frame + i)
                                };
                            }
                            *ring_len = cap;
                        } else {
                            let keep = (*ring_len).min(cap - frames);
                            let src_start = (*ring_len).saturating_sub(keep);
                            ring.copy_within(src_start..*ring_len, 0);
                            for i in 0..frames {
                                ring[keep + i] = if is_silent || data_ptr.is_null() {
                                    0.0
                                } else {
                                    self.decode_frame(data_ptr, i)
                                };
                            }
                            *ring_len = keep + frames;
                        }
                    }

                    let _ = self.capture_client.ReleaseBuffer(num_frames);
                    packet_len = self
                        .capture_client
                        .GetNextPacketSize()
                        .map_err(|e| format!("GetNextPacketSize: {e}"))?;
                }
            }
            if got_audio_packet {
                *empty_polls = 0;
            } else {
                *empty_polls = empty_polls.saturating_add(1);
                // Only decay toward zero after sustained absence of audio packets (~45ms+)
                if *empty_polls >= 3 && *ring_len > 0 {
                    for s in &mut ring[..*ring_len] {
                        *s *= 0.92;
                    }
                }
            }
            Ok((self.sample_rate, pkts, silent_pkts))
        }

        #[inline]
        unsafe fn decode_frame(&self, base: *mut u8, frame_idx: usize) -> f32 {
            let mut sum = 0.0f32;
            if self.is_float && self.bits_per_sample == 32 {
                let samples = base as *const f32;
                let off = frame_idx * self.channels;
                for c in 0..self.channels {
                    sum += *samples.add(off + c);
                }
            } else if !self.is_float && self.bits_per_sample == 16 {
                let samples = base as *const i16;
                let off = frame_idx * self.channels;
                for c in 0..self.channels {
                    sum += *samples.add(off + c) as f32 / 32768.0;
                }
            } else if !self.is_float && self.bits_per_sample == 24 {
                let off = frame_idx * self.channels * 3;
                for c in 0..self.channels {
                    let b = base.add(off + c * 3);
                    let raw = ((*b as i32) | ((*b.add(1) as i32) << 8) | ((*b.add(2) as i32) << 16)) << 8 >> 8;
                    sum += raw as f32 / 8_388_608.0;
                }
            } else if !self.is_float && self.bits_per_sample == 32 {
                let samples = base as *const i32;
                let off = frame_idx * self.channels;
                for c in 0..self.channels {
                    sum += *samples.add(off + c) as f32 / 2_147_483_648.0;
                }
            }
            (sum / self.channels as f32).clamp(-1.0, 1.0)
        }
    }

    fn query_friendly_name(device: &windows::Win32::Media::Audio::IMMDevice) -> Option<String> {
        use windows::Win32::System::Com::STGM_READ;
        use windows::Win32::UI::Shell::PropertiesSystem::PROPERTYKEY;
        const PKEY_DEVICE_FRIENDLY_NAME: PROPERTYKEY = PROPERTYKEY {
            fmtid: windows::core::GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),
            pid: 14,
        };
        unsafe {
            let store = device.OpenPropertyStore(STGM_READ).ok()?;
            let mut pv = store.GetValue(&PKEY_DEVICE_FRIENDLY_NAME).ok()?;
            let s = pv.to_string();
            let _ = windows::Win32::System::Com::StructuredStorage::PropVariantClear(&mut pv);
            if s.trim().is_empty() { None } else { Some(s) }
        }
    }

    impl Drop for LoopbackCapture {
        fn drop(&mut self) {
            unsafe {
                let _ = self.audio_client.Stop();
            }
        }
    }
}
