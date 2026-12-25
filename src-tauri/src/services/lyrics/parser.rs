use once_cell::sync::Lazy;
use regex::Regex;

use crate::models::{LyricLine, LyricWord};

static LINE_TS_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]").unwrap());
static OFFSET_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\[offset:\s*([+-]?\d+)\s*\]").unwrap());
static WORD_TS_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>([^<\[]*)").unwrap());

/// Parses standard LRC, enhanced word-synced LRC (`<mm:ss.xx>word`), and
/// returns `(lines, has_word_sync, embedded_offset_ms)`.
/// Never fabricates word timestamps when none exist.
pub fn parse_lrc(raw: &str) -> (Vec<LyricLine>, bool, i64) {
    // Check if input looks like Lyricsfile YAML format
    let trimmed = raw.trim_start();
    if trimmed.starts_with("lines:") || trimmed.starts_with("---\nlines:") || trimmed.contains("\n  words:") {
        let (yaml_lines, yaml_word_sync) = parse_lyricsfile_yaml(raw);
        if !yaml_lines.is_empty() {
            return (yaml_lines, yaml_word_sync, 0);
        }
    }

    let mut embedded_offset: i64 = 0;
    let mut parsed: Vec<(u64, String, Vec<LyricWord>, bool)> = Vec::new();
    let mut any_word_sync = false;

    for raw_line in raw.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(caps) = OFFSET_RE.captures(line) {
            if let Ok(val) = caps[1].parse::<i64>() {
                embedded_offset = val;
            }
            continue;
        }

        let timestamps: Vec<u64> = LINE_TS_RE
            .captures_iter(line)
            .filter_map(|c| {
                let min = c.get(1)?.as_str().parse::<u64>().ok()?;
                let sec = c.get(2)?.as_str().parse::<u64>().ok()?;
                let frac = c.get(3).map(|m| parse_frac_ms(m.as_str())).unwrap_or(0);
                Some(min * 60_000 + sec * 1_000 + frac)
            })
            .collect();

        if timestamps.is_empty() {
            continue;
        }

        // Strip leading/all [mm:ss.xx] tags
        let content = LINE_TS_RE.replace_all(line, "").trim().to_string();

        // Detect genuine enhanced LRC inline word timestamps: <mm:ss.xx>word
        let mut words = Vec::new();
        let mut line_has_word_timing = false;
        let word_matches: Vec<(u64, String)> = WORD_TS_RE
            .captures_iter(&content)
            .filter_map(|c| {
                let min = c.get(1)?.as_str().parse::<u64>().ok()?;
                let sec = c.get(2)?.as_str().parse::<u64>().ok()?;
                let frac = c.get(3).map(|m| parse_frac_ms(m.as_str())).unwrap_or(0);
                let txt = c.get(4)?.as_str().to_string();
                Some((min * 60_000 + sec * 1_000 + frac, txt))
            })
            .collect();

        let plain_text = if !word_matches.is_empty() {
            line_has_word_timing = true;
            any_word_sync = true;
            let mut assembled = String::new();
            for (i, (w_ms, txt)) in word_matches.iter().enumerate() {
                let end_ms = word_matches
                    .get(i + 1)
                    .map(|(next_ms, _)| (*next_ms).max(*w_ms + 80))
                    .unwrap_or(*w_ms + 450);
                let cleaned = txt.trim();
                if !cleaned.is_empty() {
                    if !assembled.is_empty() && !txt.starts_with(' ') && !assembled.ends_with(' ') {
                        assembled.push(' ');
                    }
                    assembled.push_str(cleaned);
                    words.push(LyricWord {
                        text: cleaned.to_string(),
                        start_ms: *w_ms,
                        end_ms,
                    });
                }
            }
            assembled
        } else {
            content
        };

        for ts in timestamps {
            parsed.push((ts, plain_text.clone(), words.clone(), line_has_word_timing));
        }
    }

    parsed.sort_by_key(|(ts, _, _, _)| *ts);

    let mut lines = Vec::with_capacity(parsed.len());
    for (idx, (ts, text, mut words, has_word_timing)) in parsed.iter().cloned().enumerate() {
        let end_time_ms = parsed.get(idx + 1).map(|(next_ts, _, _, _)| *next_ts);
        if let (Some(last_word), Some(line_end)) = (words.last_mut(), end_time_ms) {
            if line_end > last_word.start_ms {
                last_word.end_ms = line_end;
            }
        }
        lines.push(LyricLine {
            index: idx,
            time_ms: ts,
            end_time_ms,
            text,
            words,
            has_word_timing,
        });
    }

    (lines, any_word_sync, embedded_offset)
}

/// Minimal strict parser for Lyricsfile YAML word-level timing documents:
/// ```yaml
/// lines:
///   - time: 12.34
///     text: Hello world
///     words:
///       - text: Hello
///         start: 12.34
///         end: 12.78
/// ```
/// Supports both `start`/`end` in seconds (float) or `start_ms`/`end_ms` (integer ms).
pub fn parse_lyricsfile_yaml(yaml: &str) -> (Vec<LyricLine>, bool) {
    let mut lines: Vec<LyricLine> = Vec::new();
    let mut cur_time: Option<u64> = None;
    let mut cur_text = String::new();
    let mut cur_words: Vec<LyricWord> = Vec::new();
    let mut in_words = false;
    let mut pending_word: Option<(String, Option<u64>, Option<u64>)> = None;
    let mut any_word_sync = false;

    let flush_word = |pw: &mut Option<(String, Option<u64>, Option<u64>)>, ws: &mut Vec<LyricWord>| {
        if let Some((txt, s_opt, e_opt)) = pw.take() {
            if let Some(s) = s_opt {
                let e = e_opt.unwrap_or(s + 350).max(s + 40);
                ws.push(LyricWord {
                    text: txt,
                    start_ms: s,
                    end_ms: e,
                });
            }
        }
    };

    let flush_line = |ct: &mut Option<u64>,
                      ctx: &mut String,
                      cw: &mut Vec<LyricWord>,
                      pw: &mut Option<(String, Option<u64>, Option<u64>)>,
                      out: &mut Vec<LyricLine>,
                      any_ws: &mut bool| {
        flush_word(pw, cw);
        if let Some(t) = ct.take() {
            let has_wt = !cw.is_empty();
            if has_wt {
                *any_ws = true;
            }
            let text = if !ctx.is_empty() {
                ctx.clone()
            } else {
                cw.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ")
            };
            out.push(LyricLine {
                index: out.len(),
                time_ms: t,
                end_time_ms: None,
                text,
                words: std::mem::take(cw),
                has_word_timing: has_wt,
            });
            ctx.clear();
        }
    };

    for raw_line in yaml.lines() {
        let indent = raw_line.chars().take_while(|c| *c == ' ').count();
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') || line == "---" || line == "lines:" {
            continue;
        }
        if indent <= 2 && line.starts_with("- ") {
            in_words = false;
            flush_line(
                &mut cur_time,
                &mut cur_text,
                &mut cur_words,
                &mut pending_word,
                &mut lines,
                &mut any_word_sync,
            );
            let rest = line.trim_start_matches("- ").trim();
            if let Some((k, v)) = rest.split_once(':') {
                apply_line_kv(k.trim(), unquote(v.trim()), &mut cur_time, &mut cur_text);
            }
            continue;
        }
        if line == "words:" {
            in_words = true;
            continue;
        }
        if in_words && line.starts_with("- ") {
            flush_word(&mut pending_word, &mut cur_words);
            pending_word = Some((String::new(), None, None));
            let rest = line.trim_start_matches("- ").trim();
            if let Some((k, v)) = rest.split_once(':') {
                if let Some(ref mut pw) = pending_word {
                    apply_word_kv(k.trim(), unquote(v.trim()), pw);
                }
            }
            continue;
        }
        if in_words {
            if let Some((k, v)) = line.split_once(':') {
                if let Some(ref mut pw) = pending_word {
                    apply_word_kv(k.trim(), unquote(v.trim()), pw);
                }
            }
        } else if let Some((k, v)) = line.split_once(':') {
            apply_line_kv(k.trim(), unquote(v.trim()), &mut cur_time, &mut cur_text);
        }
    }

    flush_line(
        &mut cur_time,
        &mut cur_text,
        &mut cur_words,
        &mut pending_word,
        &mut lines,
        &mut any_word_sync,
    );

    lines.sort_by_key(|l| l.time_ms);
    for i in 0..lines.len() {
        lines[i].index = i;
        if i + 1 < lines.len() {
            lines[i].end_time_ms = Some(lines[i + 1].time_ms);
        }
    }

    (lines, any_word_sync)
}

fn apply_line_kv(k: &str, v: &str, cur_time: &mut Option<u64>, cur_text: &mut String) {
    match k {
        "time" | "start" => {
            if let Ok(sec) = v.parse::<f64>() {
                *cur_time = Some((sec * 1000.0).round().max(0.0) as u64);
            }
        }
        "time_ms" | "timeMs" | "start_ms" | "startMs" => {
            if let Ok(ms) = v.parse::<u64>() {
                *cur_time = Some(ms);
            }
        }
        "text" | "line" => {
            *cur_text = v.to_string();
        }
        _ => {}
    }
}

fn apply_word_kv(k: &str, v: &str, pw: &mut (String, Option<u64>, Option<u64>)) {
    match k {
        "text" | "word" => pw.0 = v.to_string(),
        "start" | "time" => {
            if let Ok(sec) = v.parse::<f64>() {
                pw.1 = Some((sec * 1000.0).round().max(0.0) as u64);
            }
        }
        "end" => {
            if let Ok(sec) = v.parse::<f64>() {
                pw.2 = Some((sec * 1000.0).round().max(0.0) as u64);
            }
        }
        "start_ms" | "startMs" | "time_ms" => {
            if let Ok(ms) = v.parse::<u64>() {
                pw.1 = Some(ms);
            }
        }
        "end_ms" | "endMs" => {
            if let Ok(ms) = v.parse::<u64>() {
                pw.2 = Some(ms);
            }
        }
        _ => {}
    }
}

fn unquote(s: &str) -> &str {
    s.trim_matches('"').trim_matches('\'')
}

fn parse_frac_ms(frac: &str) -> u64 {
    match frac.len() {
        1 => frac.parse::<u64>().unwrap_or(0) * 100,
        2 => frac.parse::<u64>().unwrap_or(0) * 10,
        3 => frac.parse::<u64>().unwrap_or(0),
        _ => frac[..3].parse::<u64>().unwrap_or(0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_standard_lrc_no_fake_word_sync() {
        let raw = "[offset:200]\n[00:12.50]First line\n[00:16.25]Second line\n[00:20.000]Third line";
        let (lines, has_ws, offset) = parse_lrc(raw);
        assert_eq!(offset, 200);
        assert!(!has_ws);
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0].time_ms, 12_500);
        assert_eq!(lines[0].end_time_ms, Some(16_250));
        assert!(!lines[0].has_word_timing);
        assert!(lines[0].words.is_empty());
        assert_eq!(lines[2].time_ms, 20_000);
    }

    #[test]
    fn test_enhanced_lrc_word_sync() {
        let raw = "[00:05.00]<00:05.00>Hello <00:05.50>world <00:06.10>today";
        let (lines, has_ws, _) = parse_lrc(raw);
        assert!(has_ws);
        assert_eq!(lines.len(), 1);
        assert!(lines[0].has_word_timing);
        assert_eq!(lines[0].words.len(), 3);
        assert_eq!(lines[0].words[0].text, "Hello");
        assert_eq!(lines[0].words[0].start_ms, 5000);
        assert_eq!(lines[0].words[0].end_ms, 5500);
        assert_eq!(lines[0].text, "Hello world today");
    }

    #[test]
    fn test_multi_timestamp_line() {
        let raw = "[00:10.00][00:40.00]Chorus line";
        let (lines, _, _) = parse_lrc(raw);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].time_ms, 10_000);
        assert_eq!(lines[1].time_ms, 40_000);
    }

    #[test]
    fn test_lyricsfile_yaml_word_sync() {
        let yaml = r#"
lines:
  - time: 1.5
    text: Night lights
    words:
      - text: Night
        start: 1.5
        end: 1.9
      - text: lights
        start: 1.95
        end: 2.5
"#;
        let (lines, has_ws, _) = parse_lrc(yaml);
        assert!(has_ws);
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].words.len(), 2);
        assert_eq!(lines[0].words[1].text, "lights");
        assert_eq!(lines[0].words[1].start_ms, 1950);
    }
}
