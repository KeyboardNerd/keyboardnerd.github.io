/**
 * Client-side Lyric Prompter Video Generator (WebCodecs + Mp4VideoMuxer).
 * Faithfully mirrors lyric_prompter.py (1290x2796, 1-frame title screen,
 * 4 stacked lines truncated to 6 chars, white dividers, per-line & live timestamps),
 * using Variable Frame Rate (VFR) so only real visual changes are encoded.
 */
(function (global) {
  "use strict";

  const BASE_WIDTH = 1290;
  const BASE_HEIGHT = 2796;
  const MAX_CHARS = 6;
  const FONT_SIZE = Math.floor(BASE_WIDTH / MAX_CHARS); // 215
  const TOP_SAFE_MARGIN = 200 + FONT_SIZE;             // 415
  const LINE_GAP = 80;
  const TIMESTAMP_FONT_SIZE = 60;
  const CURRENT_TS_FONT_SIZE = 80;
  const DEFAULT_TRAILING_DURATION = 4.0;
  const TITLE_DURATION = 1 / 30;
  const GREY_COLOR = "rgb(50, 50, 50)";
  const TS_GRAY = "rgb(128, 128, 128)";
  const FONT_STACK = '"STHeiti", "Heiti SC", "PingFang SC", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';

  const SPEED_MODES = {
    "vfr-1s": {
      label: "Fast (1s clock · VFR)",
      clockStep: 1.0,
      showLiveClock: true,
      clockFormat: "sec",
      nominalFps: 2,
    },
    "vfr-10fps": {
      label: "Smooth (0.1s clock · 10 FPS)",
      clockStep: 0.1,
      showLiveClock: true,
      clockFormat: "tenths",
      nominalFps: 10,
    },
    "cfr-30fps": {
      label: "Classic (30 FPS centiseconds)",
      clockStep: 1 / 30,
      showLiveClock: true,
      clockFormat: "centis",
      nominalFps: 30,
    },
  };

  function formatTs(seconds) {
    const abs = Math.max(0, seconds);
    const totalSec = Math.floor(abs);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    const cs = Math.floor((abs - totalSec) * 100);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
  }

  function formatLiveClock(seconds, clockFormat) {
    const abs = Math.max(0, seconds + 0.002);
    const totalSec = Math.floor(abs);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");

    if (clockFormat === "sec") {
      return `${mm}:${ss}`;
    }
    if (clockFormat === "tenths") {
      const d = Math.floor((abs - totalSec) * 10);
      return `${mm}:${ss}.${d}`;
    }
    const cs = Math.floor((abs - totalSec) * 100);
    return `${mm}:${ss}.${String(cs).padStart(2, "0")}`;
  }

  let _measureCtx = null;

  function getMeasureCtx() {
    if (!_measureCtx) {
      const c = document.createElement("canvas");
      _measureCtx = c.getContext("2d");
    }
    return _measureCtx;
  }

  function truncateToWidth(ctx, text, maxWidth) {
    if (!text) return "";
    const chars = Array.from(text);
    let best = "";
    for (let i = 1; i <= chars.length; i++) {
      const candidate = chars.slice(0, i).join("");
      if (ctx.measureText(candidate).width > maxWidth) break;
      best = candidate;
    }
    return (best || chars[0]).trimEnd();
  }

  /**
   * Returns how many leading Unicode characters fit within BASE_WIDTH (1290px)
   * at the prompter's bold lyric font size (215px). Fits ~6 CJK or ~12+ English chars.
   */
  function measureFitCount(text) {
    if (!text) return 0;
    const ctx = getMeasureCtx();
    ctx.font = `700 ${FONT_SIZE}px ${FONT_STACK}`;
    const fitted = truncateToWidth(ctx, text, BASE_WIDTH);
    return Array.from(fitted).length;
  }

  async function selectEncoderConfig(nominalFps) {
    if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
      throw new Error("WebCodecs VideoEncoder is not supported in this browser. Please use Chrome, Edge, or Safari 16.4+.");
    }

    const resolutions = [
      { width: BASE_WIDTH, height: BASE_HEIGHT },
      { width: 968, height: 2096 },
      { width: 720, height: 1560 },
    ];
    // Prefer Baseline profile + latencyMode:"quality" so the encoder NEVER drops
    // VFR clock-tick frames and NEVER introduces B-frame reordering.
    const codecCandidates = [
      { codec: "avc1.420033", latencyMode: "quality" },
      { codec: "avc1.420032", latencyMode: "quality" },
      { codec: "avc1.42002a", latencyMode: "quality" },
      { codec: "avc1.4d0033", latencyMode: "realtime" },
      { codec: "avc1.640033", latencyMode: "realtime" },
      { codec: "avc1.4d0032", latencyMode: "realtime" },
      { codec: "avc1.640032", latencyMode: "realtime" },
    ];
    const accels = ["prefer-hardware", "no-preference"];

    for (const res of resolutions) {
      // Crisp B&W text compresses extremely well; 1.2 Mbps VBR keeps quality sharp & files tiny
      const bitrate = Math.round(1_200_000 * ((res.width * res.height) / (BASE_WIDTH * BASE_HEIGHT)));
      for (const hardwareAcceleration of accels) {
        for (const { codec, latencyMode } of codecCandidates) {
          const config = {
            codec,
            width: res.width,
            height: res.height,
            framerate: nominalFps,
            bitrate: Math.max(600_000, bitrate),
            bitrateMode: "variable",
            latencyMode,
            hardwareAcceleration,
            avc: { format: "avc" },
          };
          try {
            const support = await VideoEncoder.isConfigSupported(config);
            if (support && support.supported) {
              return { config: support.config || config, width: res.width, height: res.height };
            }
          } catch {
            // Try next candidate
          }
        }
      }
    }

    throw new Error("No supported H.264 VideoEncoder configuration was found in this browser.");
  }

  function buildFramePlan(segments, totalDuration, modeConfig) {
    // Classic 30 FPS constant frame rate
    if (modeConfig.clockFormat === "centis") {
      const fps = 30;
      const totalFrames = Math.max(2, Math.ceil(totalDuration * fps));
      const times = new Array(totalFrames);
      for (let i = 0; i < totalFrames; i++) {
        times[i] = i / fps;
      }
      return times;
    }

    // Event-driven VFR: emit frames only when the title, lyric line, or live clock changes
    const events = [0.0, TITLE_DURATION];

    // Exact lyric transition timestamps (0.01s accuracy)
    for (const seg of segments) {
      if (seg.start > TITLE_DURATION + 0.005 && seg.start < totalDuration - 0.005) {
        events.push(seg.start);
      }
    }

    // Live clock ticks every `step` seconds (guaranteed on every whole second in 1s mode)
    const step = modeConfig.clockStep || 1.0;
    const totalSteps = Math.floor(totalDuration / step);
    for (let k = 1; k <= totalSteps; k++) {
      const t = Math.round(k * step * 1000) / 1000;
      if (t > TITLE_DURATION + 0.002 && t < totalDuration - 0.002) {
        events.push(t);
      }
    }

    events.sort((a, b) => a - b);

    // Deduplicate events closer than 2ms so 0.01s lyric switches never swallow a 1s clock tick
    const times = [0.0];
    for (let i = 1; i < events.length; i++) {
      const t = events[i];
      const prev = times[times.length - 1];
      if (t - prev >= 0.002) {
        times.push(t);
      }
    }
    return times;
  }

  function drawTitleFrame(ctx, title) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

    let size = FONT_SIZE;
    while (size > 12) {
      ctx.font = `700 ${size}px ${FONT_STACK}`;
      if (ctx.measureText(title).width <= BASE_WIDTH - 120) break;
      size -= 2;
    }

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, BASE_WIDTH / 2, BASE_HEIGHT / 2);
  }

  function drawLyricsBase(ctx, lines, lineIdx) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

    const getLine = (idx) => (idx >= 0 && idx < lines.length ? lines[idx] : null);
    const slots = [
      { entry: getLine(lineIdx - 1), weight: 300, color: GREY_COLOR },
      { entry: getLine(lineIdx), weight: 700, color: "#ffffff" },
      { entry: getLine(lineIdx + 1), weight: 300, color: "#ffffff" },
      { entry: getLine(lineIdx + 2), weight: 300, color: "#ffffff" },
    ];

    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    let y = TOP_SAFE_MARGIN;
    const dividers = [];

    for (let i = 0; i < slots.length; i++) {
      const { entry, weight, color } = slots[i];
      if (entry) {
        if (entry.text) {
          ctx.font = `${weight} ${FONT_SIZE}px ${FONT_STACK}`;
          const truncated = truncateToWidth(ctx, entry.text, BASE_WIDTH);
          ctx.fillStyle = color;
          ctx.fillText(truncated, BASE_WIDTH / 2, y);
        }

        const tsStr = formatTs(entry.time);
        ctx.font = `300 ${TIMESTAMP_FONT_SIZE}px ${FONT_STACK}`;
        ctx.fillStyle = TS_GRAY;
        ctx.fillText(tsStr, BASE_WIDTH / 2, y + FONT_SIZE + 10);
      }

      y += FONT_SIZE + TIMESTAMP_FONT_SIZE + LINE_GAP;
      if (i < 3) {
        dividers.push(y - LINE_GAP / 2);
      }
    }

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    for (const dy of dividers) {
      ctx.beginPath();
      ctx.moveTo(0, dy);
      ctx.lineTo(BASE_WIDTH, dy);
      ctx.stroke();
    }

    return y + LINE_GAP; // currentTsY
  }

  function drawLiveTimestamp(ctx, currentTsY, seconds, clockFormat) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, currentTsY - 16, BASE_WIDTH, CURRENT_TS_FONT_SIZE + 44);

    ctx.font = `300 ${CURRENT_TS_FONT_SIZE}px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(formatLiveClock(seconds, clockFormat), BASE_WIDTH / 2, currentTsY);
  }

  /**
   * Generate a Lyric Prompter .mp4 Blob directly in the browser.
   */
  async function generatePrompterVideo({
    lines,
    title,
    mode = "vfr-1s",
    trailingDuration = DEFAULT_TRAILING_DURATION,
    previewCanvas = null,
    signal = null,
    onProgress = null,
  }) {
    if (!lines || lines.length === 0) {
      throw new Error("No lyric lines to render.");
    }

    const modeConfig = SPEED_MODES[mode] || SPEED_MODES["vfr-1s"];

    // Build segments identically to lyric_prompter.py
    const sorted = [...lines].sort((a, b) => a.time - b.time);
    const segments = [];
    for (let i = 0; i < sorted.length; i++) {
      const start = i === 0 ? 0.0 : sorted[i].time;
      const end =
        i + 1 < sorted.length
          ? sorted[i + 1].time
          : sorted[i].time + trailingDuration;
      segments.push({ start, end: Math.max(end, start), idx: i });
    }
    const totalDuration = Math.max(TITLE_DURATION * 2, segments[segments.length - 1].end);
    const frameTimes = buildFramePlan(segments, totalDuration, modeConfig);
    const totalFrames = frameTimes.length;

    const { config, width, height } = await selectEncoderConfig(modeConfig.nominalFps);
    const scale = width / BASE_WIDTH;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
    ctx.scale(scale, scale);

    const previewCtx = previewCanvas ? previewCanvas.getContext("2d") : null;
    const muxer = new global.Mp4VideoMuxer({
      width,
      height,
      fps: modeConfig.nominalFps,
      totalDurationSec: totalDuration,
    });

    let encoderError = null;
    let dequeueResolver = null;

    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err;
        if (dequeueResolver) {
          const r = dequeueResolver;
          dequeueResolver = null;
          r();
        }
      },
    });

    encoder.ondequeue = () => {
      if (dequeueResolver && encoder.encodeQueueSize <= 8) {
        const r = dequeueResolver;
        dequeueResolver = null;
        r();
      }
    };

    encoder.configure(config);

    const startWall = performance.now();
    let lastUiWall = 0;
    let segCursor = 0;
    let drawnLineIdx = -2;
    let lastClockText = "";
    let lastKeyTime = -999;
    let currentTsY = TOP_SAFE_MARGIN + 4 * (FONT_SIZE + TIMESTAMP_FONT_SIZE + LINE_GAP) + LINE_GAP;

    try {
      for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
        if (signal && signal.aborted) {
          throw new DOMException("Video generation cancelled.", "AbortError");
        }
        if (encoderError) throw encoderError;

        // Backpressure to keep GPU pipeline saturated without exhausting memory
        while (encoder.encodeQueueSize > 16 && !encoderError) {
          await new Promise((resolve) => {
            dequeueResolver = resolve;
            setTimeout(resolve, 10);
          });
        }
        if (encoderError) throw encoderError;

        const t = frameTimes[frameIdx];
        const nextT = frameIdx + 1 < totalFrames ? frameTimes[frameIdx + 1] : totalDuration;
        const durationSec = Math.max(0.001, nextT - t);

        if (frameIdx === 0) {
          drawTitleFrame(ctx, title || "Lyric Prompter");
          drawnLineIdx = -2;
          lastClockText = "";
        } else {
          while (segCursor + 1 < segments.length && t + 1e-4 >= segments[segCursor].end) {
            segCursor++;
          }
          const lineIdx = segments[segCursor].idx;
          if (lineIdx !== drawnLineIdx) {
            currentTsY = drawLyricsBase(ctx, sorted, lineIdx);
            drawnLineIdx = lineIdx;
            lastClockText = "";
          }
          if (modeConfig.showLiveClock) {
            const clockText = formatLiveClock(t, modeConfig.clockFormat);
            if (clockText !== lastClockText) {
              drawLiveTimestamp(ctx, currentTsY, t, modeConfig.clockFormat);
              lastClockText = clockText;
            }
          }
        }

        const videoFrame = new VideoFrame(canvas, {
          timestamp: Math.round(t * 1_000_000),
          duration: Math.round(durationSec * 1_000_000),
        });

        const keyFrame = frameIdx === 0 || frameIdx === 1 || (t - lastKeyTime >= 2.5);
        if (keyFrame) lastKeyTime = t;
        encoder.encode(videoFrame, { keyFrame });
        videoFrame.close();

        // Throttle UI updates & yields to ~10Hz wall-clock instead of sleeping every few frames
        const nowWall = performance.now();
        if (frameIdx === 0 || frameIdx === totalFrames - 1 || nowWall - lastUiWall >= 100) {
          lastUiWall = nowWall;
          if (previewCtx && previewCanvas) {
            previewCtx.drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height);
          }
          if (onProgress) {
            const elapsedSec = Math.max(0.05, (nowWall - startWall) / 1000);
            const fpsRate = (frameIdx + 1) / elapsedSec;
            const remaining = Math.max(0, (totalFrames - frameIdx - 1) / Math.max(1, fpsRate));
            onProgress({
              frame: frameIdx + 1,
              totalFrames,
              percent: Math.min(100, ((frameIdx + 1) / totalFrames) * 100),
              fpsRate,
              etaSec: remaining,
              width,
              height,
              modeLabel: modeConfig.label,
            });
          }
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (encoderError) throw encoderError;
      await encoder.flush();
      if (encoderError) throw encoderError;
      encoder.close();

      const blob = muxer.finalize();
      const elapsedSec = (performance.now() - startWall) / 1000;
      return {
        blob,
        width,
        height,
        totalFrames,
        duration: totalDuration,
        elapsedSec,
        modeLabel: modeConfig.label,
      };
    } catch (err) {
      try {
        if (encoder.state !== "closed") encoder.close();
      } catch {
        // Ignore close errors on abort
      }
      throw err;
    }
  }

  global.PrompterVideoGenerator = {
    generatePrompterVideo,
    measureFitCount,
    SPEED_MODES,
    BASE_WIDTH,
    BASE_HEIGHT,
  };
})(window);
