use rustfft::{num_complex::Complex, FftPlanner};
use std::f32::consts::PI;

use crate::models::AudioFrame;

pub const FFT_SIZE: usize = 1024;
pub const SPECTRUM_BANDS: usize = 24;

pub struct AudioAnalyzer {
    fft: std::sync::Arc<dyn rustfft::Fft<f32>>,
    window: Vec<f32>,
    fft_buf: Vec<Complex<f32>>,
    bass_history: Vec<f32>,
    history_idx: usize,
    smooth_rms: f32,
    smooth_bass: f32,
    smooth_mid: f32,
    smooth_high: f32,
    smooth_beat: f32,
    smooth_spectrum: Vec<f32>,
    last_beat_age: u32,
    // Adaptive peak normalization
    peak_rms: f32,
    peak_bass: f32,
    peak_mid: f32,
    peak_high: f32,
}

impl AudioAnalyzer {
    pub fn new() -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let window: Vec<f32> = (0..FFT_SIZE)
            .map(|i| 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE as f32 - 1.0)).cos()))
            .collect();
        Self {
            fft,
            window,
            fft_buf: vec![Complex::new(0.0, 0.0); FFT_SIZE],
            bass_history: vec![0.0; 36],
            history_idx: 0,
            smooth_rms: 0.0,
            smooth_bass: 0.0,
            smooth_mid: 0.0,
            smooth_high: 0.0,
            smooth_beat: 0.0,
            smooth_spectrum: vec![0.0; SPECTRUM_BANDS],
            last_beat_age: 100,
            peak_rms: 0.12,
            peak_bass: 0.18,
            peak_mid: 0.10,
            peak_high: 0.06,
        }
    }

    pub fn process_samples(
        &mut self,
        samples: &[f32],
        sample_rate: f32,
        sensitivity: f32,
        attack: f32,
        release: f32,
        is_synthetic: bool,
    ) -> AudioFrame {
        let n = samples.len().min(FFT_SIZE);
        if n == 0 {
            return AudioFrame::default();
        }

        let mut sum_sq = 0.0f32;
        for i in 0..FFT_SIZE {
            let s = if i < n { samples[i] } else { 0.0 };
            sum_sq += s * s;
            self.fft_buf[i] = Complex::new(s * self.window[i], 0.0);
        }
        let rms_raw = (sum_sq / n as f32).sqrt();

        self.fft.process(&mut self.fft_buf);

        let bin_hz = sample_rate / FFT_SIZE as f32;
        let half = FFT_SIZE / 2;

        let mut bass_sum = 0.0f32;
        let mut bass_cnt = 0.0f32;
        let mut mid_sum = 0.0f32;
        let mut mid_cnt = 0.0f32;
        let mut high_sum = 0.0f32;
        let mut high_cnt = 0.0f32;

        let mag_scale = 2.0 / FFT_SIZE as f32;

        for i in 1..half {
            let freq = i as f32 * bin_hz;
            let mag = self.fft_buf[i].norm() * mag_scale;
            if (20.0..250.0).contains(&freq) {
                bass_sum += mag;
                bass_cnt += 1.0;
            } else if (250.0..2500.0).contains(&freq) {
                mid_sum += mag;
                mid_cnt += 1.0;
            } else if (2500.0..16000.0).contains(&freq) {
                high_sum += mag;
                high_cnt += 1.0;
            }
        }

        let bass_raw = if bass_cnt > 0.0 { bass_sum / bass_cnt } else { 0.0 };
        let mid_raw = if mid_cnt > 0.0 { mid_sum / mid_cnt } else { 0.0 };
        let high_raw = if high_cnt > 0.0 { high_sum / high_cnt } else { 0.0 };

        // Adaptive peak tracking with gentle decay
        self.peak_rms = (self.peak_rms * 0.996).max(rms_raw).max(0.05);
        self.peak_bass = (self.peak_bass * 0.996).max(bass_raw).max(0.08);
        self.peak_mid = (self.peak_mid * 0.996).max(mid_raw).max(0.04);
        self.peak_high = (self.peak_high * 0.996).max(high_raw).max(0.025);

        let sens = sensitivity.clamp(0.2, 2.5);
        let norm_rms = ((rms_raw / self.peak_rms) * sens).clamp(0.0, 1.0);
        let norm_bass = ((bass_raw / self.peak_bass) * sens).clamp(0.0, 1.0);
        let norm_mid = ((mid_raw / self.peak_mid) * sens).clamp(0.0, 1.0);
        let norm_high = ((high_raw / self.peak_high) * sens).clamp(0.0, 1.0);

        let att = attack.clamp(0.05, 0.95);
        let rel = release.clamp(0.02, 0.6);

        self.smooth_rms = smooth_ar(self.smooth_rms, norm_rms, att, rel);
        self.smooth_bass = smooth_ar(self.smooth_bass, norm_bass, att, rel);
        self.smooth_mid = smooth_ar(self.smooth_mid, norm_mid, att, rel);
        self.smooth_high = smooth_ar(self.smooth_high, norm_high, att, rel);

        // Adaptive onset / beat detection on bass energy
        let avg_bass: f32 = self.bass_history.iter().sum::<f32>() / self.bass_history.len() as f32;
        self.bass_history[self.history_idx] = norm_bass;
        self.history_idx = (self.history_idx + 1) % self.bass_history.len();

        let threshold = (avg_bass * 1.38 + 0.10).clamp(0.22, 0.92);
        self.last_beat_age = self.last_beat_age.saturating_add(1);
        let beat = norm_bass > threshold && norm_rms > 0.08 && self.last_beat_age > 7;
        if beat {
            self.last_beat_age = 0;
            self.smooth_beat = (norm_bass - avg_bass * 0.65).clamp(0.35, 1.0);
        } else {
            self.smooth_beat *= 0.80;
        }

        // Log-spaced 24-band spectrum
        let min_f = 30.0f32;
        let max_f = 15_000.0f32.min(sample_rate * 0.45);
        for b in 0..SPECTRUM_BANDS {
            let t0 = b as f32 / SPECTRUM_BANDS as f32;
            let t1 = (b + 1) as f32 / SPECTRUM_BANDS as f32;
            let f0 = min_f * (max_f / min_f).powf(t0);
            let f1 = min_f * (max_f / min_f).powf(t1);
            let i0 = ((f0 / bin_hz).floor() as usize).clamp(1, half - 1);
            let i1 = ((f1 / bin_hz).ceil() as usize).clamp(i0 + 1, half);
            let mut sum = 0.0f32;
            for i in i0..i1 {
                sum += self.fft_buf[i].norm() * mag_scale;
            }
            let avg = sum / (i1 - i0) as f32;
            // Weight higher bands slightly for visual balance
            let boost = 1.0 + t0 * 2.8;
            let val = ((avg / self.peak_bass) * boost * sens).clamp(0.0, 1.0);
            self.smooth_spectrum[b] = smooth_ar(self.smooth_spectrum[b], val, 0.55, 0.22);
        }

        AudioFrame {
            rms: self.smooth_rms,
            bass: self.smooth_bass,
            mid: self.smooth_mid,
            high: self.smooth_high,
            beat,
            beat_strength: self.smooth_beat,
            spectrum: self.smooth_spectrum.clone(),
            is_synthetic,
            active: true,
            error: None,
            process_us: 0,
            endpoint_name: None,
            capture_latency_ms: 0.0,
        }
    }
}

fn smooth_ar(prev: f32, target: f32, attack: f32, release: f32) -> f32 {
    if target > prev {
        prev + (target - prev) * attack
    } else {
        prev + (target - prev) * release
    }
}

/// Generates a synthetic musical test waveform (120 BPM kick + harmonic chord + shimmer)
pub fn generate_synthetic_samples(out: &mut [f32], t_secs: f64, sample_rate: f64) {
    let beat_period = 0.5; // 120 BPM
    for (i, slot) in out.iter_mut().enumerate() {
        let t = t_secs + i as f64 / sample_rate;
        let beat_phase = (t % beat_period) / beat_period;
        // Kick drum envelope
        let kick_env = (-beat_phase * 11.0).exp();
        let kick_freq = 52.0 + 75.0 * (-beat_phase * 22.0).exp();
        let kick = (2.0 * std::f64::consts::PI * kick_freq * beat_phase * beat_period).sin() * kick_env * 0.65;
        // Mid synth chord
        let chord_env = 0.22 + 0.14 * (2.0 * std::f64::consts::PI * 0.25 * t).sin();
        let mid = ((2.0 * std::f64::consts::PI * 440.0 * t).sin()
            + (2.0 * std::f64::consts::PI * 554.37 * t).sin() * 0.7)
            * chord_env
            * 0.25;
        // High shimmer
        let hi_env = (-((t + 0.25) % 0.5) * 18.0).exp();
        let high = (2.0 * std::f64::consts::PI * 6200.0 * t).sin() * hi_env * 0.12;
        *slot = (kick + mid + high).clamp(-1.0, 1.0) as f32;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_analyzer_normalizes_and_detects_bass() {
        let mut analyzer = AudioAnalyzer::new();
        let sr = 48_000.0f32;
        let mut samples = vec![0.0f32; FFT_SIZE];
        // Generate pure 80Hz sine wave
        for i in 0..FFT_SIZE {
            samples[i] = (2.0 * PI * 80.0 * i as f32 / sr).sin() * 0.5;
        }
        let frame = analyzer.process_samples(&samples, sr, 1.0, 0.8, 0.2, true);
        assert!(frame.bass > frame.high * 3.0);
        assert!(frame.rms > 0.0 && frame.rms <= 1.0);
        assert_eq!(frame.spectrum.len(), SPECTRUM_BANDS);
    }

    #[test]
    fn test_synthetic_signal_range() {
        let mut buf = vec![0.0f32; 512];
        generate_synthetic_samples(&mut buf, 1.23, 48_000.0);
        assert!(buf.iter().all(|v| (-1.0..=1.0).contains(v)));
        assert!(buf.iter().any(|v| v.abs() > 0.05));
    }
}
