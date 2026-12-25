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

    let mut ring = vec![0.0f32; FFT_SIZE];
    let mut ring_len = 0usize;
    let mut last_was_silent = false;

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
                match cap.read_mono_into(&mut ring, &mut ring_len) {
                    Ok(sr) => {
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
                            let is_silent = frame.rms < 0.004 && frame.bass < 0.004 && !frame.beat;
                            if is_silent && last_was_silent {
                                // Skip redundant silent IPC traffic while desktop is quiet
                                thread::sleep(Duration::from_millis(60));
                                continue;
                            }
                            last_was_silent = is_silent;
                            *latest.write() = frame.clone();
                            let _ = app.emit(EVT_AUDIO_FRAME, &frame);
                        }
                        thread::sleep(Duration::from_millis(if last_was_silent { 45 } else { 14 }));
                    }
                    Err(_) => {
                        // Device changed or disconnected — reopen cleanly
                        loopback = None;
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

    pub struct LoopbackCapture {
        audio_client: IAudioClient,
        capture_client: IAudioCaptureClient,
        sample_rate: u32,
        channels: usize,
        is_float: bool,
        bits_per_sample: u16,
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

                Ok(Self {
                    audio_client,
                    capture_client,
                    sample_rate,
                    channels,
                    is_float,
                    bits_per_sample,
                })
            }
        }

        /// Reads available loopback audio packets into a rolling mono ring buffer.
        /// Audio is discarded immediately after analysis — never saved or transmitted.
        pub fn read_mono_into(&mut self, ring: &mut [f32], ring_len: &mut usize) -> Result<u32, String> {
            let cap = ring.len();
            unsafe {
                let mut packet_len = self
                    .capture_client
                    .GetNextPacketSize()
                    .map_err(|e| format!("GetNextPacketSize: {e}"))?;

                while packet_len > 0 {
                    let mut data_ptr: *mut u8 = ptr::null_mut();
                    let mut num_frames = 0u32;
                    let mut flags = 0u32;

                    self.capture_client
                        .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                        .map_err(|e| format!("GetBuffer: {e}"))?;

                    let is_silent = (flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32)) != 0;

                    if num_frames > 0 {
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
            // If no packets arrived, gradually decay the tail toward zero so UI rests smoothly
            if *ring_len > 0 {
                for s in &mut ring[..*ring_len] {
                    *s *= 0.96;
                }
            }
            Ok(self.sample_rate)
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
            }
            (sum / self.channels as f32).clamp(-1.0, 1.0)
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
