use crate::models::ColorPalette;

/// Extracts a balanced dominant/accent/secondary palette from encoded image bytes.
/// Downsamples to 32x32 and uses weighted hue bucketing so grays don't wash out accents.
pub fn extract_palette_from_bytes(bytes: &[u8]) -> ColorPalette {
    let Ok(img) = image::load_from_memory(bytes) else {
        return ColorPalette::default();
    };
    let thumb = img.thumbnail_exact(32, 32).to_rgba8();
    extract_palette_from_rgba(thumb.as_raw(), thumb.width(), thumb.height())
}

pub fn extract_palette_from_rgba(rgba: &[u8], _width: u32, _height: u32) -> ColorPalette {
    // 12 hue buckets + fallback average
    let mut bucket_r = [0.0f64; 12];
    let mut bucket_g = [0.0f64; 12];
    let mut bucket_b = [0.0f64; 12];
    let mut bucket_w = [0.0f64; 12];

    let mut avg_r = 0.0f64;
    let mut avg_g = 0.0f64;
    let mut avg_b = 0.0f64;
    let mut count = 0.0f64;

    for px in rgba.chunks_exact(4) {
        let a = px[3] as f64 / 255.0;
        if a < 0.5 {
            continue;
        }
        let r = px[0] as f64;
        let g = px[1] as f64;
        let b = px[2] as f64;
        avg_r += r;
        avg_g += g;
        avg_b += b;
        count += 1.0;

        let (h, s, l) = rgb_to_hsl(r / 255.0, g / 255.0, b / 255.0);
        // Weight vibrant mid-luminance pixels strongly
        let lum_score = 1.0 - (l - 0.5).abs() * 1.6;
        let weight = (s * 2.2 + 0.12) * lum_score.max(0.08);
        let idx = ((h * 12.0).floor() as usize) % 12;
        bucket_r[idx] += r * weight;
        bucket_g[idx] += g * weight;
        bucket_b[idx] += b * weight;
        bucket_w[idx] += weight;
    }

    if count < 1.0 {
        return ColorPalette::default();
    }

    avg_r /= count;
    avg_g /= count;
    avg_b /= count;

    let mut order: Vec<usize> = (0..12).collect();
    order.sort_by(|&a, &b| {
        bucket_w[b]
            .partial_cmp(&bucket_w[a])
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let pick = |idx: usize| -> (u8, u8, u8) {
        if bucket_w[idx] > 0.01 {
            (
                (bucket_r[idx] / bucket_w[idx]).clamp(0.0, 255.0) as u8,
                (bucket_g[idx] / bucket_w[idx]).clamp(0.0, 255.0) as u8,
                (bucket_b[idx] / bucket_w[idx]).clamp(0.0, 255.0) as u8,
            )
        } else {
            (avg_r as u8, avg_g as u8, avg_b as u8)
        }
    };

    let dominant_rgb = pick(order[0]);
    // Choose an accent from a distinct hue bucket if possible
    let mut accent_idx = order[1];
    for &idx in &order[1..] {
        let dist = ((idx as i32 - order[0] as i32).abs()).min(12 - (idx as i32 - order[0] as i32).abs());
        if dist >= 2 && bucket_w[idx] > bucket_w[order[0]] * 0.15 {
            accent_idx = idx;
            break;
        }
    }
    let accent_rgb = boost_vibrancy(pick(accent_idx));
    let secondary_rgb = boost_vibrancy(pick(order[2]));

    let dark_rgb = (
        (dominant_rgb.0 as f32 * 0.16 + 8.0) as u8,
        (dominant_rgb.1 as f32 * 0.16 + 9.0) as u8,
        (dominant_rgb.2 as f32 * 0.18 + 14.0) as u8,
    );
    let light_rgb = (
        (dominant_rgb.0 as f32 * 0.25 + 190.0).min(255.0) as u8,
        (dominant_rgb.1 as f32 * 0.25 + 192.0).min(255.0) as u8,
        (dominant_rgb.2 as f32 * 0.25 + 198.0).min(255.0) as u8,
    );

    let luma = 0.2126 * avg_r + 0.7152 * avg_g + 0.0722 * avg_b;

    ColorPalette {
        dominant: hex(dominant_rgb),
        accent: hex(accent_rgb),
        secondary: hex(secondary_rgb),
        dark: hex(dark_rgb),
        light: hex(light_rgb),
        is_dark: luma < 140.0,
    }
}

fn hex(rgb: (u8, u8, u8)) -> String {
    format!("#{:02x}{:02x}{:02x}", rgb.0, rgb.1, rgb.2)
}

fn boost_vibrancy(rgb: (u8, u8, u8)) -> (u8, u8, u8) {
    let (h, s, l) = rgb_to_hsl(rgb.0 as f64 / 255.0, rgb.1 as f64 / 255.0, rgb.2 as f64 / 255.0);
    let ns = (s * 1.15).clamp(0.45, 0.92);
    let nl = l.clamp(0.48, 0.68);
    hsl_to_rgb(h, ns, nl)
}

fn rgb_to_hsl(r: f64, g: f64, b: f64) -> (f64, f64, f64) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if (max - min).abs() < 1e-6 {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };
    let h = if (max - r).abs() < 1e-6 {
        ((g - b) / d + if g < b { 6.0 } else { 0.0 }) / 6.0
    } else if (max - g).abs() < 1e-6 {
        ((b - r) / d + 2.0) / 6.0
    } else {
        ((r - g) / d + 4.0) / 6.0
    };
    (h, s, l)
}

fn hsl_to_rgb(h: f64, s: f64, l: f64) -> (u8, u8, u8) {
    let q = if l < 0.5 {
        l * (1.0 + s)
    } else {
        l + s - l * s
    };
    let p = 2.0 * l - q;
    let hue = |t: f64| {
        let mut t = t;
        if t < 0.0 {
            t += 1.0;
        }
        if t > 1.0 {
            t -= 1.0;
        }
        if t < 1.0 / 6.0 {
            p + (q - p) * 6.0 * t
        } else if t < 1.0 / 2.0 {
            q
        } else if t < 2.0 / 3.0 {
            p + (q - p) * (2.0 / 3.0 - t) * 6.0
        } else {
            p
        }
    };
    (
        (hue(h + 1.0 / 3.0) * 255.0).clamp(0.0, 255.0) as u8,
        (hue(h) * 255.0).clamp(0.0, 255.0) as u8,
        (hue(h - 1.0 / 3.0) * 255.0).clamp(0.0, 255.0) as u8,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_palette_prefers_vibrant() {
        let mut rgba = Vec::new();
        for _ in 0..50 {
            rgba.extend_from_slice(&[20, 20, 25, 255]);
        }
        for _ in 0..50 {
            rgba.extend_from_slice(&[255, 60, 120, 255]);
        }
        let p = extract_palette_from_rgba(&rgba, 10, 10);
        assert!(p.dominant.starts_with('#'));
        assert!(p.accent.starts_with('#'));
        assert!(p.is_dark);
    }
}
