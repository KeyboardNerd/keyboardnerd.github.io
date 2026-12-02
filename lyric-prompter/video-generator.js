/**
 * Client-side Lyric Prompter Video Generator & Proportional Preview Renderer.
 * Supports iPhone (9:19.5), iPad Portrait (3:4), and iPad Landscape (4:3)
 * plus configurable characters-per-line (width-based fitting for CJK & English).
 */
(function (global) {
  "use strict";

  const DEVICE_PRESETS = {
    iphone: {
      id: "iphone",
      label: "iPhone",
      ratioLabel: "9:19.5",
      width: 1290,
      height: 2796,
    },
    "ipad-portrait": {
      id: "ipad-portrait",
      label: "iPad Portrait",
      ratioLabel: "3:4",
      width: 1536,
      height: 2048,
    },
    "ipad-landscape": {
      id: "ipad-landscape",
      label: "iPad Landscape",
      ratioLabel: "4:3",
      width: 2048,
      height: 1536,
    },
  };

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

  function getDevicePreset(deviceId) {
    return DEVICE_PRESETS[deviceId] || DEVICE_PRESETS.iphone;
  }

  function computeLayout(deviceId = "iphone", charsPerLine = 6, linesCount = 4) {
    const preset = getDevicePreset(deviceId);
    const width = preset.width;
    const height = preset.height;
    const chars = Math.max(3, Math.min(20, Number(charsPerLine) || 6));
    const lines = Math.max(2, Math.min(12, Math.round(Number(linesCount) || 4)));

    // Exact pixel-identical match to lyric_prompter.py for iPhone + 6 chars + 4 lines
    if (preset.id === "iphone" && chars === 6 && lines === 4) {
      return {
        preset,
        width,
        height,
        chars,
        linesCount: 4,
        fontSize: 215,
        topSafeMargin: 415,
        tsFontSize: 60,
        lineGap: 80,
        currentTsFontSize: 80,
        dividerWidth: 3,
      };
    }

    let fontSize = Math.floor(width / chars);
    let tsFontSize = Math.max(24, Math.min(64, Math.round(fontSize * 0.28)));
    let lineGap = Math.max(22, Math.min(80, Math.round(fontSize * 0.37)));
    let currentTsFontSize = Math.max(30, Math.min(82, Math.round(fontSize * 0.38)));
    let topSafeMargin =
      preset.id === "iphone"
        ? Math.round(height * 0.072) + Math.min(fontSize, Math.round(height * 0.07))
        : Math.round(height * 0.055);

    const bottomMargin = Math.round(height * 0.045);
    const needed =
      topSafeMargin +
      lines * (fontSize + tsFontSize + lineGap) +
      lineGap +
      currentTsFontSize +
      bottomMargin;

    if (needed > height) {
      const avail = height - bottomMargin;
      const ratio = avail / (needed - bottomMargin);
      fontSize = Math.max(22, Math.floor(fontSize * ratio));
      tsFontSize = Math.max(16, Math.floor(tsFontSize * ratio));
      lineGap = Math.max(14, Math.floor(lineGap * ratio));
      currentTsFontSize = Math.max(22, Math.floor(currentTsFontSize * ratio));
      topSafeMargin = Math.max(Math.round(height * 0.04), Math.floor(topSafeMargin * ratio));
    }

    return {
      preset,
      width,
      height,
      chars,
      linesCount: lines,
      fontSize,
      topSafeMargin,
      tsFontSize,
      lineGap,
      currentTsFontSize,
      dividerWidth: 3,
    };
  }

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

  function splitVisibleAndOverflow(ctx, text, maxWidth) {
    if (!text) return { visible: "", overflow: "" };
    const chars = Array.from(text);
    let fitLen = 0;
    for (let i = 1; i <= chars.length; i++) {
      const candidate = chars.slice(0, i).join("");
      if (ctx.measureText(candidate).width > maxWidth) break;
      fitLen = i;
    }
    if (fitLen === 0) fitLen = 1;
    const rawVisible = chars.slice(0, fitLen).join("");
    const visible = rawVisible.trimEnd();
    const overflow = chars.slice(fitLen).join("");
    return { visible, overflow };
  }

  function truncateToWidth(ctx, text, maxWidth) {
    return splitVisibleAndOverflow(ctx, text, maxWidth).visible;
  }

  /**
   * Returns how many leading Unicode characters fit within the active layout width
   * at the prompter's bold lyric font size.
   */
  function measureFitCount(text, deviceId = "iphone", charsPerLine = 6, linesCount = 4) {
    if (!text) return 0;
    const layout = computeLayout(deviceId, charsPerLine, linesCount);
    const ctx = getMeasureCtx();
    ctx.font = `700 ${layout.fontSize}px ${FONT_STACK}`;
    const fitted = truncateToWidth(ctx, text, layout.width);
    return Array.from(fitted).length;
  }

  function evenDim(n) {
    return Math.max(2, Math.round(n / 2) * 2);
  }

  async function selectEncoderConfig(nominalFps, targetWidth, targetHeight) {
    if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
      throw new Error("WebCodecs VideoEncoder is not supported in this browser. Please use Chrome, Edge, or Safari 16.4+.");
    }

    const resolutions = [
      { width: evenDim(targetWidth), height: evenDim(targetHeight) },
      { width: evenDim(targetWidth * 0.75), height: evenDim(targetHeight * 0.75) },
      { width: evenDim(targetWidth * 0.55), height: evenDim(targetHeight * 0.55) },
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

    const basePixels = 1290 * 2796;
    for (const res of resolutions) {
      const bitrate = Math.round(1_200_000 * ((res.width * res.height) / basePixels));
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
    if (modeConfig.clockFormat === "centis") {
      const fps = 30;
      const totalFrames = Math.max(2, Math.ceil(totalDuration * fps));
      const times = new Array(totalFrames);
      for (let i = 0; i < totalFrames; i++) {
        times[i] = i / fps;
      }
      return times;
    }

    const events = [0.0, TITLE_DURATION];

    for (const seg of segments) {
      if (seg.start > TITLE_DURATION + 0.005 && seg.start < totalDuration - 0.005) {
        events.push(seg.start);
      }
    }

    const step = modeConfig.clockStep || 1.0;
    const totalSteps = Math.floor(totalDuration / step);
    for (let k = 1; k <= totalSteps; k++) {
      const t = Math.round(k * step * 1000) / 1000;
      if (t > TITLE_DURATION + 0.002 && t < totalDuration - 0.002) {
        events.push(t);
      }
    }

    events.sort((a, b) => a - b);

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

  function drawTitleFrame(ctx, title, layout) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, layout.width, layout.height);

    let size = Math.min(layout.fontSize, Math.floor(layout.width / 6));
    const maxW = layout.width - Math.round(layout.width * 0.1);
    while (size > 14) {
      ctx.font = `700 ${size}px ${FONT_STACK}`;
      if (ctx.measureText(title).width <= maxW) break;
      size -= 2;
    }

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, layout.width / 2, layout.height / 2);
  }

  function drawLyricsBase(ctx, lines, lineIdx, layout) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, layout.width, layout.height);

    const getLine = (idx) => (idx >= 0 && idx < lines.length ? lines[idx] : null);
    const count = layout.linesCount || 4;
    // Slot 0 = previous line (grey), Slot 1 = current line (bold white), remaining = upcoming lines
    const slots = [];
    for (let s = 0; s < count; s++) {
      const offset = s - 1;
      if (s === 0) {
        slots.push({ entry: getLine(lineIdx + offset), weight: 300, color: GREY_COLOR });
      } else if (s === 1) {
        slots.push({ entry: getLine(lineIdx + offset), weight: 700, color: "#ffffff" });
      } else {
        slots.push({ entry: getLine(lineIdx + offset), weight: 300, color: "#ffffff" });
      }
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    let y = layout.topSafeMargin;
    const dividers = [];

    for (let i = 0; i < slots.length; i++) {
      const { entry, weight, color } = slots[i];
      if (entry) {
        if (entry.text) {
          ctx.font = `${weight} ${layout.fontSize}px ${FONT_STACK}`;
          const truncated = truncateToWidth(ctx, entry.text, layout.width);
          ctx.fillStyle = color;
          ctx.fillText(truncated, layout.width / 2, y);
        }

        const tsStr = formatTs(entry.time);
        ctx.font = `300 ${layout.tsFontSize}px ${FONT_STACK}`;
        ctx.fillStyle = TS_GRAY;
        ctx.fillText(tsStr, layout.width / 2, y + layout.fontSize + 10);
      }

      y += layout.fontSize + layout.tsFontSize + layout.lineGap;
      if (i < slots.length - 1) {
        dividers.push(y - layout.lineGap / 2);
      }
    }

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = layout.dividerWidth;
    for (const dy of dividers) {
      ctx.beginPath();
      ctx.moveTo(0, dy);
      ctx.lineTo(layout.width, dy);
      ctx.stroke();
    }

    return y + layout.lineGap; // currentTsY
  }

  function drawLiveTimestamp(ctx, currentTsY, seconds, clockFormat, layout) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, currentTsY - 16, layout.width, layout.currentTsFontSize + 44);

    ctx.font = `300 ${layout.currentTsFontSize}px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(formatLiveClock(seconds, clockFormat), layout.width / 2, currentTsY);
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  /**
   * Render a scaled proportional live preview directly onto a UI <canvas>,
   * showing the device screen on the left and any cut-off characters in grey
   * extending outside the right edge of the screen.
   */
  function renderPreview(canvas, { lines, activeIdx, currentTime = 0, device = "iphone", charsPerLine = 6, linesCount = 4 }) {
    if (!canvas) return null;
    const layout = computeLayout(device, charsPerLine, linesCount);

    // Extra logical width to the right of the device screen to show cut-off characters
    const gutterRatio =
      layout.preset.id === "iphone"
        ? 1.45
        : layout.preset.id === "ipad-portrait"
          ? 0.8
          : 0.55;
    const screenPad = Math.round(layout.width * 0.04);
    const gutterWidth = Math.round(layout.width * gutterRatio);
    const totalLogicalW = screenPad + layout.width + gutterWidth;
    const totalLogicalH = screenPad * 2 + layout.height;

    // Fit cleanly inside the preview stage with retina (2x) crispness
    const targetCssH =
      layout.preset.id === "iphone"
        ? 290
        : layout.preset.id === "ipad-portrait"
          ? 280
          : 226;
    const maxCssW = 460;
    const cssScale = Math.min(maxCssW / totalLogicalW, targetCssH / totalLogicalH);
    const cssW = Math.round(totalLogicalW * cssScale);
    const cssH = Math.round(totalLogicalH * cssScale);
    const dpr = Math.min(2, window.devicePixelRatio || 2);
    const backingW = Math.round(cssW * dpr);
    const backingH = Math.round(cssH * dpr);

    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }
    canvas.style.width = `${cssW}px`;
    canvas.style.height = "auto";

    const scale = backingW / totalLogicalW;
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    // Stage background
    ctx.fillStyle = "#0b0e16";
    ctx.fillRect(0, 0, totalLogicalW, totalLogicalH);

    const screenX = screenPad;
    const screenY = screenPad;
    const cornerRadius = layout.preset.id === "iphone" ? 130 : 84;

    // Draw clipped device screen contents (100% identical to exported MP4)
    ctx.save();
    drawRoundedRectPath(ctx, screenX, screenY, layout.width, layout.height, cornerRadius);
    ctx.clip();
    ctx.translate(screenX, screenY);

    let hasAnyCutoff = false;
    const cutoffs = []; // Array<{ y, text, weight, isPrev }>

    if (!lines || lines.length === 0) {
      drawTitleFrame(ctx, "Upload .lrc or Search", layout);
    } else {
      const idx = Math.max(0, Math.min(lines.length - 1, activeIdx));
      const currentTsY = drawLyricsBase(ctx, lines, idx, layout);
      drawLiveTimestamp(ctx, currentTsY, Math.max(0, currentTime), "sec", layout);

      // Compute exact overflow tails for each visible slot
      const count = layout.linesCount || 4;
      let y = layout.topSafeMargin;
      for (let s = 0; s < count; s++) {
        const lineIdx = idx + (s - 1);
        const entry = lineIdx >= 0 && lineIdx < lines.length ? lines[lineIdx] : null;
        if (entry && entry.text) {
          const weight = s === 1 ? 700 : 300;
          ctx.font = `${weight} ${layout.fontSize}px ${FONT_STACK}`;
          const { overflow } = splitVisibleAndOverflow(ctx, entry.text, layout.width);
          if (overflow) {
            hasAnyCutoff = true;
            cutoffs.push({ y, text: overflow, weight, isPrev: s === 0 });
          }
        }
        y += layout.fontSize + layout.tsFontSize + layout.lineGap;
      }
    }
    ctx.restore();

    // Draw device bezel outline
    drawRoundedRectPath(ctx, screenX, screenY, layout.width, layout.height, cornerRadius);
    ctx.strokeStyle = "#465578";
    ctx.lineWidth = Math.max(12, Math.round(layout.width * 0.012));
    ctx.stroke();

    // Draw cut-off characters in grey outside the right edge of the device screen
    if (hasAnyCutoff) {
      const cutX = screenX + layout.width;
      const textStartX = cutX + Math.round(layout.width * 0.045);

      // Subtle dashed cut-off indicator along the right screen edge
      ctx.save();
      ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
      ctx.lineWidth = Math.max(8, Math.round(layout.width * 0.008));
      ctx.setLineDash([28, 22]);
      ctx.beginPath();
      ctx.moveTo(cutX, screenY + cornerRadius * 0.7);
      ctx.lineTo(cutX, screenY + layout.height - cornerRadius * 0.7);
      ctx.stroke();
      ctx.restore();

      // Tiny "CUT OFF" label at the top of the overflow area
      const labelSize = Math.max(48, Math.round(layout.tsFontSize * 0.95));
      ctx.font = `700 ${labelSize}px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(245, 158, 11, 0.75)";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("✂ CUT OFF", textStartX, screenY + Math.round(layout.topSafeMargin * 0.35));

      // Draw each line's cut-off characters aligned with its row inside the screen
      ctx.save();
      ctx.beginPath();
      ctx.rect(cutX, screenY, gutterWidth, layout.height);
      ctx.clip();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      for (const item of cutoffs) {
        ctx.font = `${item.weight} ${layout.fontSize}px ${FONT_STACK}`;
        ctx.fillStyle = item.isPrev ? "rgba(120, 130, 150, 0.28)" : "rgba(165, 178, 202, 0.45)";
        ctx.fillText(item.text, textStartX, screenY + item.y);
      }

      // Soft right-edge fade in case the cut-off text is very long
      const fadeW = Math.round(gutterWidth * 0.18);
      const grad = ctx.createLinearGradient(totalLogicalW - fadeW, 0, totalLogicalW, 0);
      grad.addColorStop(0, "rgba(11, 14, 22, 0)");
      grad.addColorStop(1, "rgba(11, 14, 22, 1)");
      ctx.fillStyle = grad;
      ctx.fillRect(totalLogicalW - fadeW, screenY, fadeW, layout.height);
      ctx.restore();
    }

    ctx.restore();
    return layout;
  }

  /**
   * Generate a Lyric Prompter .mp4 Blob directly in the browser.
   */
  async function generatePrompterVideo({
    lines,
    title,
    mode = "vfr-1s",
    device = "iphone",
    charsPerLine = 6,
    linesCount = 4,
    trailingDuration = DEFAULT_TRAILING_DURATION,
    previewCanvas = null,
    signal = null,
    onProgress = null,
  }) {
    if (!lines || lines.length === 0) {
      throw new Error("No lyric lines to render.");
    }

    const modeConfig = SPEED_MODES[mode] || SPEED_MODES["vfr-1s"];
    const layout = computeLayout(device, charsPerLine, linesCount);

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

    const { config, width, height } = await selectEncoderConfig(
      modeConfig.nominalFps,
      layout.width,
      layout.height
    );
    const scaleX = width / layout.width;
    const scaleY = height / layout.height;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
    ctx.scale(scaleX, scaleY);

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
    let currentTsY =
      layout.topSafeMargin +
      layout.linesCount * (layout.fontSize + layout.tsFontSize + layout.lineGap) +
      layout.lineGap;

    try {
      for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
        if (signal && signal.aborted) {
          throw new DOMException("Video generation cancelled.", "AbortError");
        }
        if (encoderError) throw encoderError;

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
          drawTitleFrame(ctx, title || "Lyric Prompter", layout);
          drawnLineIdx = -2;
          lastClockText = "";
        } else {
          while (segCursor + 1 < segments.length && t + 1e-4 >= segments[segCursor].end) {
            segCursor++;
          }
          const lineIdx = segments[segCursor].idx;
          if (lineIdx !== drawnLineIdx) {
            currentTsY = drawLyricsBase(ctx, sorted, lineIdx, layout);
            drawnLineIdx = lineIdx;
            lastClockText = "";
          }
          if (modeConfig.showLiveClock) {
            const clockText = formatLiveClock(t, modeConfig.clockFormat);
            if (clockText !== lastClockText) {
              drawLiveTimestamp(ctx, currentTsY, t, modeConfig.clockFormat, layout);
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
              modeLabel: `${layout.preset.label} · ${modeConfig.label}`,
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
        modeLabel: `${layout.preset.label} · ${modeConfig.label}`,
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
    renderPreview,
    measureFitCount,
    computeLayout,
    DEVICE_PRESETS,
    SPEED_MODES,
  };
})(window);
