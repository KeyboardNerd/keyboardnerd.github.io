(() => {
  "use strict";

  // =========================================================================
  // State
  // =========================================================================
  let nextLineId = 1;

  const state = {
    title: "",    // Song title (used for video title frame & download filenames)
    filename: "",
    metadata: [], // e.g. ["[ti:Song]", "[ar:Artist]"]
    lines: [],    // Array<{ id: number, time: number, text: string }>
    ytOffset: 0,  // Video time (sec) corresponding to LRC 00:00.00
    activeIdx: -1,
    viewMode: "timeline", // "timeline" | "raw"
    undoStack: [],
    redoStack: [],
    ytVideoId: null,
    videoPlatform: null, // "youtube" | "bilibili" | null
    biliInfo: null,      // { bvid, aid, id, page }
    ytReady: false,
    ytPlaying: false,
    lastYtTime: 0,
    biliBaseTime: 0,
    biliStartWall: null,
    searchVideoTab: "youtube", // "youtube" | "bilibili"
    lastFocusedRowId: null,
    lastCaretPos: null,
    splitModal: null, // { lineId, chars, splitIndex, splitTime }
    prompterDevice: "iphone", // "iphone" | "ipad-portrait" | "ipad-landscape"
    charsPerLine: 6,
    linesCount: 4,
  };

  let ytPlayer = null;
  let ytApiRequested = false;
  let pendingVideoId = null;
  let rafId = null;
  let lastRenderedActiveIdx = -999;
  let lastPreviewClockSec = -1;

  // =========================================================================
  // DOM References
  // =========================================================================
  const el = {
    songTitleInput: document.getElementById("song-title-input"),
    fileInput: document.getElementById("lrc-file-input"),
    btnUndo: document.getElementById("btn-undo"),
    btnRedo: document.getElementById("btn-redo"),
    tabTimeline: document.getElementById("tab-timeline"),
    tabRaw: document.getElementById("tab-raw"),
    btnClearSession: document.getElementById("btn-clear-session"),
    btnCopyLrc: document.getElementById("btn-copy-lrc"),
    btnDownloadLrc: document.getElementById("btn-download-lrc"),
    btnGenerateVideo: document.getElementById("btn-generate-video"),

    ytForm: document.getElementById("yt-form"),
    ytUrlInput: document.getElementById("yt-url-input"),
    videoPlaceholder: document.getElementById("video-placeholder"),
    biliHintBar: document.getElementById("bili-hint-bar"),
    biliSyncForm: document.getElementById("bili-sync-form"),
    biliSyncTimeInput: document.getElementById("bili-sync-time-input"),
    btnBiliJumpNow: document.getElementById("btn-bili-jump-now"),
    hudLrcTime: document.getElementById("hud-lrc-time"),
    hudYtWrap: document.getElementById("hud-yt-wrap"),
    hudYtTime: document.getElementById("hud-yt-time"),

    btnPlayPause: document.getElementById("btn-play-pause"),
    btnSeekBack1: document.getElementById("btn-seek-back-1"),
    btnSeekBack01: document.getElementById("btn-seek-back-01"),
    btnSeekFwd01: document.getElementById("btn-seek-fwd-01"),
    btnSeekFwd1: document.getElementById("btn-seek-fwd-1"),
    playbackRate: document.getElementById("playback-rate"),
    btnCutNow: document.getElementById("btn-cut-now"),

    ytOffsetInput: document.getElementById("yt-offset-input"),
    ytOffsetBadge: document.getElementById("yt-offset-badge"),
    btnSetYtZero: document.getElementById("btn-set-yt-zero"),
    btnResetYtOffset: document.getElementById("btn-reset-yt-offset"),

    prompterSpecPill: document.getElementById("prompter-spec-pill"),
    prompterDeviceBezel: document.getElementById("prompter-device-bezel"),
    prompterPreviewCanvas: document.getElementById("prompter-preview-canvas"),
    deviceToggle: document.getElementById("device-toggle"),
    charsToggle: document.getElementById("chars-toggle"),
    linesToggle: document.getElementById("lines-toggle"),

    lineCountBadge: document.getElementById("line-count-badge"),
    globalShiftForm: document.getElementById("global-shift-form"),
    globalShiftInput: document.getElementById("global-shift-input"),
    replaceMatchBadge: document.getElementById("replace-match-badge"),
    replaceForm: document.getElementById("replace-form"),
    replaceFindInput: document.getElementById("replace-find-input"),
    replaceWithInput: document.getElementById("replace-with-input"),
    chkReplaceRegex: document.getElementById("chk-replace-regex"),
    btnReplaceAll: document.getElementById("btn-replace-all"),
    chkAutoScroll: document.getElementById("chk-auto-scroll"),
    chkPauseOnEdit: document.getElementById("chk-pause-on-edit"),
    btnAddLine: document.getElementById("btn-add-line"),

    timelineView: document.getElementById("timeline-view"),
    rawView: document.getElementById("raw-view"),
    emptyDropzone: document.getElementById("empty-dropzone"),
    btnStartBlank: document.getElementById("btn-start-blank"),
    lyricsList: document.getElementById("lyrics-list"),
    rawTitleInput: document.getElementById("raw-title-input"),
    rawTextarea: document.getElementById("raw-lrc-textarea"),
    btnApplyRaw: document.getElementById("btn-apply-raw"),

    dropOverlay: document.getElementById("drop-overlay"),
    focusHint: document.getElementById("focus-hint"),
    toastContainer: document.getElementById("toast-container"),

    splitModal: document.getElementById("split-modal"),
    btnSplitClose: document.getElementById("btn-split-close"),
    btnSplitTimeM01: document.getElementById("btn-split-time-m01"),
    btnSplitTimeP01: document.getElementById("btn-split-time-p01"),
    splitTimeInput: document.getElementById("split-time-input"),
    splitPicker: document.getElementById("split-picker"),
    splitPrevTs1: document.getElementById("split-prev-ts-1"),
    splitPrevText1: document.getElementById("split-prev-text-1"),
    splitPrevTs2: document.getElementById("split-prev-ts-2"),
    splitPrevText2: document.getElementById("split-prev-text-2"),
    chkSplitTrim: document.getElementById("chk-split-trim"),
    btnSplitInsertEmpty: document.getElementById("btn-split-insert-empty"),
    btnSplitCancel: document.getElementById("btn-split-cancel"),
    btnSplitConfirm: document.getElementById("btn-split-confirm"),

    videoModal: document.getElementById("video-modal"),
    videoModalTitle: document.getElementById("video-modal-title"),
    videoModalSubtitle: document.getElementById("video-modal-subtitle"),
    btnVideoClose: document.getElementById("btn-video-close"),
    videoGenPreview: document.getElementById("video-gen-preview"),
    videoTitleInput: document.getElementById("video-title-input"),
    videoSpeedSelect: document.getElementById("video-speed-select"),
    btnVideoRegen: document.getElementById("btn-video-regen"),
    videoProgressFill: document.getElementById("video-progress-fill"),
    videoStats: document.getElementById("video-stats"),
    videoError: document.getElementById("video-error"),
    videoOutputInfo: document.getElementById("video-output-info"),
    btnVideoCancel: document.getElementById("btn-video-cancel"),
    btnVideoDownloadAgain: document.getElementById("btn-video-download-again"),

    globalSearchForm: document.getElementById("global-search-form"),
    globalSearchInput: document.getElementById("global-search-input"),
    searchModal: document.getElementById("search-modal"),
    modalSearchForm: document.getElementById("modal-search-form"),
    modalSearchInput: document.getElementById("modal-search-input"),
    btnSearchClose: document.getElementById("btn-search-close"),
    btnSearchDone: document.getElementById("btn-search-done"),
    searchYtStatus: document.getElementById("search-yt-status"),
    searchLrcStatus: document.getElementById("search-lrc-status"),
    tabSearchYt: document.getElementById("tab-search-yt"),
    tabSearchBili: document.getElementById("tab-search-bili"),
    searchYtResults: document.getElementById("search-yt-results"),
    searchBiliPanel: document.getElementById("search-bili-panel"),
    searchBiliResults: document.getElementById("search-bili-results"),
    linkBiliSearch: document.getElementById("link-bili-search"),
    biliSearchQueryLabel: document.getElementById("bili-search-query-label"),
    modalBiliLoadForm: document.getElementById("modal-bili-load-form"),
    modalBiliInput: document.getElementById("modal-bili-input"),
    searchLrcResults: document.getElementById("search-lrc-results"),
    linkYtExternal: document.getElementById("link-yt-external"),
    linkLrcExternal: document.getElementById("link-lrc-external"),
    btnYtSettingsToggle: document.getElementById("btn-yt-settings-toggle"),
    ytSettingsDrawer: document.getElementById("yt-settings-drawer"),
    ytApiKeyInput: document.getElementById("yt-api-key-input"),
    ytInstanceInput: document.getElementById("yt-instance-input"),
    biliProxyInput: document.getElementById("bili-proxy-input"),
    btnYtSettingsSave: document.getElementById("btn-yt-settings-save"),
    searchPickedYt: document.getElementById("search-picked-yt"),
    searchPickedLrc: document.getElementById("search-picked-lrc"),
  };

  // =========================================================================
  // Utilities: Time Formatting & Parsing
  // =========================================================================
  function clampTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return 0;
    return Math.round(sec * 100) / 100;
  }

  function formatTimestamp(seconds, allowNegative = false) {
    if (!Number.isFinite(seconds)) return "00:00.00";
    const neg = allowNegative && seconds < 0;
    const abs = Math.max(0, Math.abs(seconds));
    const totalCentis = Math.round(abs * 100);
    const cs = totalCentis % 100;
    const totalSec = Math.floor(totalCentis / 100);
    const s = totalSec % 60;
    const m = Math.floor(totalSec / 60);
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    const cc = String(cs).padStart(2, "0");
    return `${neg ? "-" : ""}${mm}:${ss}.${cc}`;
  }

  function parseTimestampInput(str) {
    const cleaned = String(str || "").trim().replace(/^\[|\]$/g, "");
    if (!cleaned) return null;

    // MM:SS.CC or MM:SS.CCC or MM:SS
    const m = cleaned.match(/^(\d+):(\d{1,2})(?:\.(\d{1,3}))?$/);
    if (m) {
      const minutes = parseInt(m[1], 10);
      const seconds = parseInt(m[2], 10);
      let frac = 0;
      if (m[3] !== undefined) {
        frac = parseInt(m[3], 10) / Math.pow(10, m[3].length);
      }
      return clampTime(minutes * 60 + seconds + frac);
    }

    // Fallback: raw seconds e.g. "83.5"
    const num = Number(cleaned);
    if (Number.isFinite(num) && num >= 0) {
      return clampTime(num);
    }
    return null;
  }

  function parseSignedNumber(str) {
    const cleaned = String(str || "").trim().replace(/s$/i, "");
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }

  // =========================================================================
  // LRC Parsing & Serialization (compatible with lyric_prompter.py)
  // =========================================================================
  function parseLrc(rawText) {
    const metadata = [];
    const lines = [];
    const timeTagRegex = /\[(\d+):(\d{1,2})(?:\.(\d{1,3}))?\]/g;
    const metaTagRegex = /^\[[a-zA-Z]+:.*\]$/;

    const rawLines = rawText.replace(/\r\n?/g, "\n").split("\n");
    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const matches = [...trimmed.matchAll(timeTagRegex)];
      if (matches.length > 0) {
        const text = trimmed.replace(timeTagRegex, "").trim();
        for (const m of matches) {
          const minutes = parseInt(m[1], 10);
          const seconds = parseInt(m[2], 10);
          let frac = 0;
          if (m[3] !== undefined) {
            frac = parseInt(m[3], 10) / Math.pow(10, m[3].length);
          }
          lines.push({
            id: nextLineId++,
            time: clampTime(minutes * 60 + seconds + frac),
            text,
          });
        }
      } else if (metaTagRegex.test(trimmed)) {
        metadata.push(trimmed);
      }
    }

    lines.sort((a, b) => a.time - b.time || a.id - b.id);
    return { metadata, lines };
  }

  function serializeLrc() {
    const out = [];
    if (state.metadata.length > 0) {
      out.push(...state.metadata);
    }
    for (const line of state.lines) {
      out.push(`[${formatTimestamp(line.time)}]${line.text}`);
    }
    return out.join("\n") + (out.length ? "\n" : "");
  }

  // =========================================================================
  // Toast Notifications
  // =========================================================================
  function showToast(message, type = "info") {
    const div = document.createElement("div");
    div.className = `toast ${type}`;
    div.textContent = message;
    el.toastContainer.appendChild(div);
    setTimeout(() => {
      div.style.opacity = "0";
      div.style.transition = "opacity 0.2s";
      setTimeout(() => div.remove(), 220);
    }, 2600);
  }

  // =========================================================================
  // Undo / Redo History
  // =========================================================================
  function cloneSnapshot() {
    return {
      metadata: [...state.metadata],
      lines: state.lines.map((l) => ({ id: l.id, time: l.time, text: l.text })),
    };
  }

  function pushUndoSnapshot(snapshot = null) {
    state.undoStack.push(snapshot || cloneSnapshot());
    if (state.undoStack.length > 100) state.undoStack.shift();
    state.redoStack = [];
    updateHeaderButtons();
  }

  function applySnapshot(snap) {
    state.metadata = [...snap.metadata];
    state.lines = snap.lines.map((l) => ({ id: l.id, time: l.time, text: l.text }));
    renderAll();
  }

  function undo() {
    if (state.undoStack.length === 0) return;
    state.redoStack.push(cloneSnapshot());
    const prev = state.undoStack.pop();
    applySnapshot(prev);
    showToast("Undone");
  }

  function redo() {
    if (state.redoStack.length === 0) return;
    state.undoStack.push(cloneSnapshot());
    const next = state.redoStack.pop();
    applySnapshot(next);
    showToast("Redone");
  }

  function sortLinesStable() {
    const order = new Map(state.lines.map((l, idx) => [l.id, idx]));
    state.lines.sort((a, b) => a.time - b.time || order.get(a.id) - order.get(b.id));
  }

  // =========================================================================
  // Session Persistence (survives page refresh via localStorage)
  // =========================================================================
  const STORAGE_SESSION_KEY = "lrc_studio_session_v1";
  let saveSessionTimer = null;
  let isRestoringSession = false;

  function saveSessionNow() {
    if (isRestoringSession) return;
    if (saveSessionTimer !== null) {
      clearTimeout(saveSessionTimer);
      saveSessionTimer = null;
    }
    try {
      const lrcText = state.viewMode === "raw" ? el.rawTextarea.value : serializeLrc();
      const ytUrl = el.ytUrlInput.value.trim();
      const isEmpty =
        !state.title.trim() &&
        !lrcText.trim() &&
        !state.ytVideoId &&
        !state.biliInfo &&
        !ytUrl &&
        Math.abs(state.ytOffset) < 0.005;
      if (isEmpty) {
        localStorage.removeItem(STORAGE_SESSION_KEY);
        return;
      }
      const payload = {
        title: state.title,
        filename: state.filename,
        lrcText,
        viewMode: state.viewMode,
        ytUrl,
        videoPlatform: state.videoPlatform,
        ytVideoId: state.ytVideoId,
        biliInfo: state.biliInfo,
        ytOffset: state.ytOffset,
        savedAt: Date.now(),
      };
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  function scheduleSaveSession() {
    if (isRestoringSession) return;
    if (saveSessionTimer !== null) clearTimeout(saveSessionTimer);
    saveSessionTimer = setTimeout(saveSessionNow, 250);
  }

  function restoreSession() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_SESSION_KEY);
    } catch {
      return false;
    }
    if (!raw) return false;

    let data = null;
    try {
      data = JSON.parse(raw);
    } catch {
      return false;
    }
    if (!data || typeof data !== "object") return false;

    const hasLyrics = typeof data.lrcText === "string" && data.lrcText.trim().length > 0;
    const hasYtVideo = typeof data.ytVideoId === "string" && data.ytVideoId.length === 11;
    const hasBiliVideo = data.videoPlatform === "bilibili" && data.biliInfo && (data.biliInfo.bvid || data.biliInfo.aid);
    const hasVideo = hasYtVideo || hasBiliVideo;
    const hasTitle = typeof data.title === "string" && data.title.trim().length > 0;
    if (!hasLyrics && !hasVideo && !hasTitle) return false;

    isRestoringSession = true;
    try {
      if (typeof data.filename === "string") state.filename = data.filename;
      if (typeof data.title === "string") setSongTitle(data.title);

      if (hasLyrics) {
        const parsed = parseLrc(data.lrcText);
        state.metadata = parsed.metadata;
        state.lines = parsed.lines;
      }

      if (Number.isFinite(data.ytOffset)) {
        state.ytOffset = data.ytOffset;
      }
      updateYtOffsetUi();

      if (data.viewMode === "raw") {
        setViewMode("raw");
        if (typeof data.lrcText === "string") {
          el.rawTextarea.value = data.lrcText;
        }
      } else {
        setViewMode("timeline");
      }

      renderAll();

      if (hasBiliVideo) {
        el.ytUrlInput.value = data.ytUrl || `https://www.bilibili.com/video/${data.biliInfo.id}`;
        loadBilibiliVideo(data.biliInfo, { autoPlay: false, resetOffset: false });
      } else if (hasYtVideo) {
        el.ytUrlInput.value = data.ytUrl || `https://youtu.be/${data.ytVideoId}`;
        createOrLoadYouTubePlayer(data.ytVideoId, { autoPlay: false, resetOffset: false });
      } else if (typeof data.ytUrl === "string" && data.ytUrl) {
        el.ytUrlInput.value = data.ytUrl;
      }
    } finally {
      isRestoringSession = false;
    }

    const label = state.title.trim() || state.filename || (hasVideo ? "previous video" : "previous session");
    showToast(`Restored "${label}"`, "info");
    return true;
  }

  let biliIframe = null;

  function teardownVideoPlayers() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (ytPlayer) {
      try {
        if (typeof ytPlayer.stopVideo === "function") ytPlayer.stopVideo();
        if (typeof ytPlayer.destroy === "function") ytPlayer.destroy();
      } catch {
        // Ignore teardown errors
      }
      ytPlayer = null;
    }
    if (biliIframe) {
      biliIframe.remove();
      biliIframe = null;
    }
    const wrapper = el.videoPlaceholder.parentElement;
    if (wrapper && !document.getElementById("yt-player")) {
      const mount = document.createElement("div");
      mount.id = "yt-player";
      wrapper.insertBefore(mount, el.videoPlaceholder);
    }
    el.biliHintBar.hidden = true;
    pendingVideoId = null;
    pendingAutoPlay = false;
    state.ytReady = false;
    state.ytPlaying = false;
    state.biliStartWall = null;
  }

  function clearSession() {
    const hasAnything =
      state.lines.length > 0 ||
      Boolean(state.ytVideoId) ||
      Boolean(state.biliInfo) ||
      Boolean(state.title.trim()) ||
      el.rawTextarea.value.trim().length > 0 ||
      el.ytUrlInput.value.trim().length > 0;
    if (!hasAnything) return;

    if (!window.confirm("Clear current lyrics, song title, and video?")) {
      return;
    }

    if (saveSessionTimer !== null) {
      clearTimeout(saveSessionTimer);
      saveSessionTimer = null;
    }

    teardownVideoPlayers();

    state.videoPlatform = null;
    state.ytVideoId = null;
    state.biliInfo = null;
    state.lastYtTime = 0;
    state.biliBaseTime = 0;
    state.ytOffset = 0;

    state.title = "";
    state.filename = "";
    state.metadata = [];
    state.lines = [];
    state.undoStack = [];
    state.redoStack = [];
    state.activeIdx = -1;
    lastRenderedActiveIdx = -999;

    el.songTitleInput.value = "";
    el.rawTitleInput.value = "";
    el.rawTextarea.value = "";
    el.ytUrlInput.value = "";
    el.globalSearchInput.value = "";
    el.replaceFindInput.value = "";
    el.replaceWithInput.value = "";
    el.videoPlaceholder.hidden = false;
    el.btnPlayPause.disabled = true;
    updatePlayButton();

    try {
      localStorage.removeItem(STORAGE_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }

    setViewMode("timeline");
    updateYtOffsetUi();
    renderAll();
    updateLiveHud();
    showToast("Cleared session", "success");
  }

  // =========================================================================
  // YouTube IFrame Player API
  // =========================================================================
  function extractYouTubeId(input) {
    const s = String(input || "").trim();
    if (!s) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;

    try {
      const url = new URL(s.startsWith("http") ? s : `https://${s}`);
      const host = url.hostname.replace(/^www\./, "").toLowerCase();
      if (host === "youtu.be") {
        const id = url.pathname.split("/").filter(Boolean)[0];
        if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
      }
      if (host.endsWith("youtube.com") || host === "youtube-nocookie.com") {
        const v = url.searchParams.get("v");
        if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
        const parts = url.pathname.split("/").filter(Boolean);
        if (parts.length >= 2 && ["embed", "shorts", "live", "v"].includes(parts[0])) {
          if (/^[a-zA-Z0-9_-]{11}$/.test(parts[1])) return parts[1];
        }
      }
    } catch {
      // Fallback regex
    }

    const fallback = s.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return fallback ? fallback[1] : null;
  }

  function ensureYouTubeApi() {
    if (window.YT && window.YT.Player) {
      return true;
    }
    if (!ytApiRequested) {
      ytApiRequested = true;
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      document.head.appendChild(tag);
    }
    return false;
  }

  let pendingAutoPlay = false;

  window.onYouTubeIframeAPIReady = function () {
    if (pendingVideoId) {
      const vid = pendingVideoId;
      const autoPlay = pendingAutoPlay;
      pendingVideoId = null;
      createOrLoadYouTubePlayer(vid, { autoPlay, resetOffset: false });
    }
  };

  function createOrLoadYouTubePlayer(videoId, { autoPlay = true, resetOffset = true } = {}) {
    const switchingFromBili = state.videoPlatform === "bilibili";
    const isDifferentVideo =
      switchingFromBili || Boolean(state.ytVideoId && state.ytVideoId !== videoId);

    if (switchingFromBili) {
      teardownVideoPlayers();
      state.biliInfo = null;
    }

    state.videoPlatform = "youtube";
    state.ytVideoId = videoId;
    el.videoPlaceholder.hidden = true;
    el.biliHintBar.hidden = true;

    if (resetOffset && isDifferentVideo) {
      state.ytOffset = 0;
      state.lastYtTime = 0;
      updateYtOffsetUi();
    }

    updateHeaderButtons();
    saveSessionNow();

    if (window.location.protocol === "file:") {
      showToast("Tip: Serve via http:// (e.g. python3 -m http.server) if YouTube blocks file:// embeds.", "error");
    }

    if (ytPlayer && state.ytReady) {
      if (autoPlay) {
        ytPlayer.loadVideoById(videoId);
      } else if (typeof ytPlayer.cueVideoById === "function") {
        ytPlayer.cueVideoById(videoId);
      } else {
        ytPlayer.loadVideoById(videoId);
      }
      return;
    }

    if (!ensureYouTubeApi()) {
      pendingVideoId = videoId;
      pendingAutoPlay = autoPlay;
      return;
    }

    const playerVars = {
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      enablejsapi: 1,
    };
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      playerVars.origin = window.location.origin;
    }

    ytPlayer = new window.YT.Player("yt-player", {
      videoId,
      width: "100%",
      height: "100%",
      playerVars,
      events: {
        onReady: () => {
          state.ytReady = true;
          el.btnPlayPause.disabled = false;
          const rate = Number(el.playbackRate.value) || 1;
          if (ytPlayer.setPlaybackRate) ytPlayer.setPlaybackRate(rate);
          // If user switched to another video while player was initializing, load the latest one
          if (state.ytVideoId && state.ytVideoId !== videoId) {
            ytPlayer.loadVideoById(state.ytVideoId);
          }
          startTimeLoop();
          if (!isRestoringSession) {
            showToast("YouTube video loaded — press Space to play/pause", "success");
          }
        },
        onStateChange: (event) => {
          const YTState = window.YT.PlayerState;
          state.ytPlaying = event.data === YTState.PLAYING;
          updatePlayButton();
          // Reclaim keyboard focus after user interacts with YouTube iframe
          if (document.activeElement && document.activeElement.tagName === "IFRAME") {
            document.activeElement.blur();
            window.focus();
          }
        },
        onError: (event) => {
          showToast(`YouTube player error (${event.data}). This video may disable embedding.`, "error");
        },
      },
    });
  }

  // =========================================================================
  // Bilibili Embedded Player + Sync Clock
  // =========================================================================
  function sendBiliCommand(payload) {
    if (biliIframe && biliIframe.contentWindow) {
      try {
        biliIframe.contentWindow.postMessage(JSON.stringify(payload), "*");
      } catch {
        // Ignore cross-origin postMessage errors
      }
    }
  }

  function buildBiliEmbedUrl(info, { startTime = 0, autoPlay = false } = {}) {
    const params = new URLSearchParams();
    if (info.bvid) params.set("bvid", info.bvid);
    else if (info.aid) params.set("aid", info.aid);
    params.set("page", String(info.page || 1));
    params.set("danmaku", "0");
    params.set("high_quality", "1");
    params.set("autoplay", autoPlay ? "1" : "0");
    if (startTime >= 1) {
      params.set("t", String(Math.floor(startTime)));
    }
    return `https://player.bilibili.com/player.html?${params.toString()}`;
  }

  function loadBilibiliVideo(info, { startTime = 0, autoPlay = false, resetOffset = true } = {}) {
    if (!info || (!info.bvid && !info.aid)) return;
    const prevId = state.biliInfo?.id;
    const isDifferentVideo = state.videoPlatform !== "bilibili" || (prevId && prevId !== info.id);

    teardownVideoPlayers();

    // Bilibili's ?t= parameter only accepts whole seconds; keep stopwatch aligned to the exact same second
    // and keep stopwatch paused until user presses Space when Bilibili actually starts playing after buffering.
    const quantizedStart = startTime >= 1 ? Math.floor(startTime) : 0;

    state.videoPlatform = "bilibili";
    state.ytVideoId = null;
    state.biliInfo = { ...info };
    state.biliBaseTime = quantizedStart;
    state.lastYtTime = quantizedStart;
    state.biliStartWall = null;
    state.ytPlaying = false;
    state.ytReady = true;

    if (resetOffset && isDifferentVideo) {
      state.ytOffset = 0;
      updateYtOffsetUi();
    }

    const wrapper = el.videoPlaceholder.parentElement;
    biliIframe = document.createElement("iframe");
    biliIframe.src = buildBiliEmbedUrl(info, { startTime: quantizedStart, autoPlay });
    biliIframe.setAttribute("scrolling", "no");
    biliIframe.setAttribute("frameborder", "0");
    biliIframe.setAttribute("allowfullscreen", "true");
    biliIframe.setAttribute("allow", "autoplay; fullscreen");
    wrapper.insertBefore(biliIframe, el.videoPlaceholder);

    el.videoPlaceholder.hidden = true;
    el.biliHintBar.hidden = false;
    el.btnPlayPause.disabled = false;
    updatePlayButton();
    startTimeLoop();
    updateHeaderButtons();
    updateLiveHud();
    saveSessionNow();

    if (!isRestoringSession) {
      if (quantizedStart > 0) {
        showToast(`B站已跳至 ${formatTimestamp(quantizedStart)}，出声时按 Space 启动同步秒表`);
      } else {
        showToast(`已加载 B站 ${info.id} — 点击视频播放后按 Space 启动同步秒表`, "success");
      }
    }
  }

  function loadVideoFromInput(rawInput) {
    const bili = window.LrcStudioSearch?.parseBilibiliInput?.(rawInput);
    if (bili) {
      if (bili.isShortLink) {
        showToast("b23.tv 短链无法在纯静态网页直接解析，请在浏览器打开后复制带 BV 号的链接", "error");
        return false;
      }
      el.ytUrlInput.value = `https://www.bilibili.com/video/${bili.id}${bili.page > 1 ? `?p=${bili.page}` : ""}`;
      loadBilibiliVideo(bili, { startTime: 0, autoPlay: false, resetOffset: true });
      return true;
    }

    const ytId = extractYouTubeId(rawInput);
    if (ytId) {
      createOrLoadYouTubePlayer(ytId, { autoPlay: true, resetOffset: true });
      return true;
    }

    showToast("无法识别链接：请粘贴 YouTube 链接 或 B站链接 / BV号", "error");
    return false;
  }

  function getRawYtTime() {
    if (state.videoPlatform === "bilibili") {
      if (state.ytPlaying && state.biliStartWall !== null) {
        const rate = Number(el.playbackRate.value) || 1;
        const elapsed = ((performance.now() - state.biliStartWall) / 1000) * rate;
        const t = Math.max(0, state.biliBaseTime + elapsed);
        state.lastYtTime = t;
        return t;
      }
      state.lastYtTime = state.biliBaseTime;
      return state.biliBaseTime;
    }

    if (ytPlayer && state.ytReady && typeof ytPlayer.getCurrentTime === "function") {
      const t = ytPlayer.getCurrentTime();
      if (Number.isFinite(t)) {
        state.lastYtTime = t;
        return t;
      }
    }
    return state.lastYtTime;
  }

  function getCurrentLrcTime() {
    return getRawYtTime() - state.ytOffset;
  }

  function playVideo() {
    if (state.videoPlatform === "bilibili") {
      if (!state.ytPlaying) {
        state.biliStartWall = performance.now();
        state.ytPlaying = true;
        updatePlayButton();
        sendBiliCommand({ type: "play" });
      }
      return;
    }
    if (!ytPlayer || !state.ytReady) return;
    ytPlayer.playVideo();
  }

  function pauseVideo() {
    if (state.videoPlatform === "bilibili") {
      if (state.ytPlaying) {
        state.biliBaseTime = getRawYtTime();
        state.biliStartWall = null;
        state.ytPlaying = false;
        updatePlayButton();
        sendBiliCommand({ type: "pause" });
      }
      return;
    }
    if (!ytPlayer || !state.ytReady) return;
    ytPlayer.pauseVideo();
  }

  function togglePlayPause() {
    if (state.videoPlatform === "bilibili") {
      if (state.ytPlaying) pauseVideo();
      else playVideo();
      return;
    }
    if (!ytPlayer || !state.ytReady) {
      showToast("Load a YouTube or Bilibili video first", "error");
      return;
    }
    if (state.ytPlaying) {
      pauseVideo();
    } else {
      playVideo();
    }
  }

  function seekRelative(deltaSec) {
    if (state.videoPlatform === "bilibili") {
      const target = Math.max(0, getRawYtTime() + deltaSec);
      state.biliBaseTime = target;
      if (state.ytPlaying) state.biliStartWall = performance.now();
      state.lastYtTime = target;
      sendBiliCommand({ type: "seek", time: target, play: state.ytPlaying });
      updateLiveHud();
      return;
    }
    if (!ytPlayer || !state.ytReady) return;
    const target = Math.max(0, getRawYtTime() + deltaSec);
    ytPlayer.seekTo(target, true);
    state.lastYtTime = target;
    updateLiveHud();
  }

  function seekToLrcTime(lrcTime, autoPlay = true) {
    if (state.videoPlatform === "bilibili" && state.biliInfo) {
      const targetSec = Math.max(0, lrcTime + state.ytOffset);
      loadBilibiliVideo(state.biliInfo, { startTime: targetSec, autoPlay, resetOffset: false });
      updateLiveHud();
      return;
    }
    if (!ytPlayer || !state.ytReady) {
      showToast("Load a YouTube or Bilibili video first", "error");
      return;
    }
    const targetYt = Math.max(0, lrcTime + state.ytOffset);
    ytPlayer.seekTo(targetYt, true);
    state.lastYtTime = targetYt;
    if (autoPlay) {
      ytPlayer.playVideo();
    }
    updateLiveHud();
  }

  function updatePlayButton() {
    el.btnPlayPause.textContent = state.ytPlaying ? "⏸ Pause" : "▶ Play";
  }

  // =========================================================================
  // Live Time Loop, Active Line Tracking & Prompter Preview
  // =========================================================================
  function findActiveLineIndex(lrcTime) {
    if (state.lines.length === 0) return -1;
    // Match lyric_prompter.py behavior: line i is active once lrcTime >= lines[i].time
    // If before line 0, return -1 during intro (or 0 in prompter preview)
    let active = -1;
    for (let i = 0; i < state.lines.length; i++) {
      if (lrcTime + 0.005 >= state.lines[i].time) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }

  function getFitCharCount(text) {
    if (!text) return 0;
    if (window.PrompterVideoGenerator && typeof window.PrompterVideoGenerator.measureFitCount === "function") {
      return window.PrompterVideoGenerator.measureFitCount(
        text,
        state.prompterDevice,
        state.charsPerLine,
        state.linesCount
      );
    }
    return state.charsPerLine;
  }

  function updatePrompterToggleUi() {
    el.prompterDeviceBezel.setAttribute("data-device", state.prompterDevice);

    el.deviceToggle.querySelectorAll("[data-device]").forEach((btn) => {
      const active = btn.getAttribute("data-device") === state.prompterDevice;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    el.charsToggle.querySelectorAll("[data-chars]").forEach((btn) => {
      const active = Number(btn.getAttribute("data-chars")) === state.charsPerLine;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    el.linesToggle.querySelectorAll("[data-lines]").forEach((btn) => {
      const active = Number(btn.getAttribute("data-lines")) === state.linesCount;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const preset = window.PrompterVideoGenerator?.DEVICE_PRESETS?.[state.prompterDevice];
    const devLabel = preset ? `${preset.label} · ${preset.ratioLabel}` : state.prompterDevice;
    el.prompterSpecPill.textContent = `${devLabel} · ${state.linesCount}L · ~${state.charsPerLine} CJK`;
  }

  function refreshTimelineCharBadges() {
    const rows = el.lyricsList.querySelectorAll(".lyric-row");
    rows.forEach((row, idx) => {
      const line = state.lines[idx];
      const badge = row.querySelector(".char-count");
      if (!line || !badge) return;
      const len = Array.from(line.text).length;
      const fit = getFitCharCount(line.text);
      const overflows = len > fit;
      badge.className = `char-count${overflows ? " over" : ""}`;
      badge.textContent = overflows ? `${fit}/${len}` : String(len);
      badge.title = overflows
        ? `${fit} of ${len} chars fit on screen width`
        : `All ${len} chars fit on screen width`;
    });
  }

  function setPrompterDevice(deviceId) {
    if (!window.PrompterVideoGenerator?.DEVICE_PRESETS?.[deviceId]) return;
    state.prompterDevice = deviceId;
    try {
      localStorage.setItem("lrc_studio_prompter_device", deviceId);
    } catch {
      // Ignore storage errors
    }
    updatePrompterToggleUi();
    updatePrompterPreview(state.activeIdx);
    refreshTimelineCharBadges();
  }

  function setCharsPerLine(chars) {
    const n = Number(chars);
    if (!Number.isFinite(n) || n < 3 || n > 20) return;
    state.charsPerLine = n;
    try {
      localStorage.setItem("lrc_studio_chars_per_line", String(n));
    } catch {
      // Ignore storage errors
    }
    updatePrompterToggleUi();
    updatePrompterPreview(state.activeIdx);
    refreshTimelineCharBadges();
  }

  function setLinesCount(count) {
    const n = Math.round(Number(count));
    if (!Number.isFinite(n) || n < 2 || n > 12) return;
    state.linesCount = n;
    try {
      localStorage.setItem("lrc_studio_lines_count", String(n));
    } catch {
      // Ignore storage errors
    }
    updatePrompterToggleUi();
    updatePrompterPreview(state.activeIdx);
    refreshTimelineCharBadges();
  }

  function updatePrompterPreview(activeIdx) {
    if (!window.PrompterVideoGenerator || typeof window.PrompterVideoGenerator.renderPreview !== "function") {
      return;
    }
    const currentTime = Math.max(0, getCurrentLrcTime());
    lastPreviewClockSec = Math.floor(currentTime);
    window.PrompterVideoGenerator.renderPreview(el.prompterPreviewCanvas, {
      lines: state.lines,
      activeIdx,
      currentTime,
      device: state.prompterDevice,
      charsPerLine: state.charsPerLine,
      linesCount: state.linesCount,
    });
  }

  function updateActiveRowHighlight(activeIdx) {
    if (activeIdx === lastRenderedActiveIdx) return;
    lastRenderedActiveIdx = activeIdx;

    const rows = el.lyricsList.querySelectorAll(".lyric-row");
    rows.forEach((row, i) => {
      row.classList.toggle("active", i === activeIdx);
    });

    updatePrompterPreview(activeIdx);

    if (
      activeIdx >= 0 &&
      el.chkAutoScroll.checked &&
      state.viewMode === "timeline" &&
      !isEditingTimelineInput()
    ) {
      const activeRow = rows[activeIdx];
      if (activeRow) {
        activeRow.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }

  function updateLiveHud() {
    const ytTime = getRawYtTime();
    const lrcTime = ytTime - state.ytOffset;

    el.hudLrcTime.textContent = formatTimestamp(lrcTime, true);
    el.hudLrcTime.style.color = lrcTime < 0 ? "var(--accent)" : "var(--cyan)";

    const hasOffset = Math.abs(state.ytOffset) >= 0.005;
    el.hudYtWrap.hidden = !hasOffset;
    if (hasOffset) {
      el.hudYtTime.textContent = formatTimestamp(ytTime);
    }

    const activeIdx = findActiveLineIndex(lrcTime);
    state.activeIdx = activeIdx;
    updateActiveRowHighlight(activeIdx);

    // Keep the live clock inside the proportional device preview ticking each second
    const secNow = Math.floor(Math.max(0, lrcTime));
    if (secNow !== lastPreviewClockSec && state.lines.length > 0) {
      updatePrompterPreview(activeIdx);
    }
  }

  function startTimeLoop() {
    if (rafId !== null) return;
    const tick = () => {
      updateLiveHud();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  // =========================================================================
  // Rendering: Header, Offsets, Timeline & Raw View
  // =========================================================================
  function setSongTitle(newTitle, sourceInput = null) {
    state.title = String(newTitle || "");
    if (sourceInput !== el.songTitleInput) {
      el.songTitleInput.value = state.title;
    }
    if (sourceInput !== el.rawTitleInput) {
      el.rawTitleInput.value = state.title;
    }
    updateHeaderButtons();
    scheduleSaveSession();
  }

  function extractTitleFromMetadata(metadata) {
    for (const tag of metadata || []) {
      const m = tag.match(/^\[ti:(.+)\]$/i);
      if (m && m[1].trim()) return m[1].trim();
    }
    return "";
  }

  function updateHeaderButtons() {
    const hasRawText = state.viewMode === "raw" && el.rawTextarea.value.trim().length > 0;
    const hasLines = state.lines.length > 0 || state.metadata.length > 0 || hasRawText;
    const hasSession =
      hasLines ||
      Boolean(state.ytVideoId) ||
      Boolean(state.biliInfo) ||
      Boolean(state.title.trim()) ||
      el.ytUrlInput.value.trim().length > 0;
    el.btnUndo.disabled = state.undoStack.length === 0;
    el.btnRedo.disabled = state.redoStack.length === 0;
    el.btnClearSession.disabled = !hasSession;
    el.btnCopyLrc.disabled = !hasLines;
    el.btnDownloadLrc.disabled = !hasLines;
    el.btnGenerateVideo.disabled = state.lines.length === 0 && !hasRawText;
    el.lineCountBadge.textContent = `${state.lines.length} ${state.lines.length === 1 ? "line" : "lines"}`;
  }

  function updateYtOffsetUi() {
    const val = Math.round(state.ytOffset * 100) / 100;
    state.ytOffset = val;
    el.ytOffsetInput.value = val.toFixed(2);
    const sign = val > 0 ? "+" : "";
    el.ytOffsetBadge.textContent = `${sign}${val.toFixed(2)}s`;
    updateLiveHud();
    scheduleSaveSession();
  }

  function renderTimeline() {
    const hasData = state.lines.length > 0 || Boolean(state.filename);
    el.emptyDropzone.hidden = hasData;
    el.lyricsList.hidden = !hasData;

    el.lyricsList.innerHTML = "";
    const frag = document.createDocumentFragment();

    state.lines.forEach((line, idx) => {
      const row = document.createElement("div");
      row.className = "lyric-row";
      row.dataset.id = String(line.id);
      if (idx === state.activeIdx) row.classList.add("active");

      // Index
      const indexSpan = document.createElement("span");
      indexSpan.className = "row-index";
      indexSpan.textContent = String(idx + 1);

      // Play / Seek button
      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "row-btn play-btn";
      playBtn.title = `Jump YouTube to ${formatTimestamp(line.time)}`;
      playBtn.textContent = "▶";
      playBtn.addEventListener("click", () => seekToLrcTime(line.time, true));

      // Timestamp input
      const tsInput = document.createElement("input");
      tsInput.type = "text";
      tsInput.className = "row-ts-input";
      tsInput.value = formatTimestamp(line.time);
      tsInput.setAttribute("aria-label", `Timestamp for line ${idx + 1}`);
      tsInput.spellcheck = false;

      let tsBeforeSnap = null;
      tsInput.addEventListener("focus", () => {
        if (el.chkPauseOnEdit.checked && state.ytPlaying) pauseVideo();
        tsBeforeSnap = cloneSnapshot();
      });
      tsInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          tsInput.blur();
        }
      });
      tsInput.addEventListener("blur", () => {
        const parsed = parseTimestampInput(tsInput.value);
        if (parsed === null) {
          tsInput.value = formatTimestamp(line.time);
          return;
        }
        if (Math.abs(parsed - line.time) >= 0.005) {
          pushUndoSnapshot(tsBeforeSnap);
          line.time = parsed;
          sortLinesStable();
          renderAll();
        } else {
          tsInput.value = formatTimestamp(line.time);
        }
      });

      // Snap to current LRC time button
      const snapBtn = document.createElement("button");
      snapBtn.type = "button";
      snapBtn.className = "row-btn";
      snapBtn.title = "Set this line's timestamp to current LRC time";
      snapBtn.textContent = "⌖";
      snapBtn.addEventListener("click", () => {
        const now = clampTime(getCurrentLrcTime());
        pushUndoSnapshot();
        line.time = now;
        sortLinesStable();
        renderAll();
        showToast(`Line timestamp set to ${formatTimestamp(now)}`);
      });

      // Editable lyric text input + char count badge
      const textWrap = document.createElement("div");
      textWrap.className = "row-text-wrap";

      const textInput = document.createElement("input");
      textInput.type = "text";
      textInput.className = "row-text-input";
      textInput.value = line.text;
      textInput.placeholder = "(empty lyric line)";
      textInput.setAttribute("aria-label", `Lyric text for line ${idx + 1}`);

      const charBadge = document.createElement("span");
      const updateCharBadge = (val) => {
        const len = Array.from(val).length;
        const fit = getFitCharCount(val);
        const overflows = len > fit;
        charBadge.className = `char-count${overflows ? " over" : ""}`;
        charBadge.textContent = overflows ? `${fit}/${len}` : String(len);
        charBadge.title = overflows
          ? `${fit} of ${len} chars fit on screen width`
          : `All ${len} chars fit on screen width`;
      };
      updateCharBadge(line.text);

      let textBeforeSnap = null;
      let originalText = line.text;

      textInput.addEventListener("focus", () => {
        if (el.chkPauseOnEdit.checked && state.ytPlaying) pauseVideo();
        textBeforeSnap = cloneSnapshot();
        originalText = line.text;
        state.lastFocusedRowId = line.id;
      });
      const recordCaret = () => {
        state.lastFocusedRowId = line.id;
        // Convert UTF-16 selectionStart to Unicode code point index
        const rawPos = textInput.selectionStart ?? 0;
        state.lastCaretPos = Array.from(textInput.value.slice(0, rawPos)).length;
      };
      textInput.addEventListener("keyup", recordCaret);
      textInput.addEventListener("click", recordCaret);
      textInput.addEventListener("input", () => {
        line.text = textInput.value;
        updateCharBadge(line.text);
        recordCaret();
        if (idx === state.activeIdx) updatePrompterPreview(state.activeIdx);
        scheduleSaveSession();
      });
      textInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          textInput.blur();
        }
      });
      textInput.addEventListener("blur", () => {
        if (line.text !== originalText && textBeforeSnap) {
          pushUndoSnapshot(textBeforeSnap);
        }
        textBeforeSnap = null;
      });

      textWrap.appendChild(textInput);
      textWrap.appendChild(charBadge);

      // Action buttons: Split, Merge, Delete
      const actions = document.createElement("div");
      actions.className = "row-actions";

      const cutBtn = document.createElement("button");
      cutBtn.type = "button";
      cutBtn.className = "row-btn cut-btn";
      cutBtn.title = "Split / cut this lyric at current timestamp";
      cutBtn.textContent = "✂";
      // Use mousedown to capture caret before blur if user was editing this row
      cutBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        openSplitModalForLine(line.id);
      });

      const mergeBtn = document.createElement("button");
      mergeBtn.type = "button";
      mergeBtn.className = "row-btn";
      mergeBtn.title = "Merge with next line";
      mergeBtn.textContent = "⤵";
      mergeBtn.disabled = idx === state.lines.length - 1;
      mergeBtn.addEventListener("click", () => mergeWithNext(idx));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "row-btn del-btn";
      delBtn.title = "Delete line";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", () => deleteLine(idx));

      actions.appendChild(cutBtn);
      actions.appendChild(mergeBtn);
      actions.appendChild(delBtn);

      row.appendChild(indexSpan);
      row.appendChild(playBtn);
      row.appendChild(tsInput);
      row.appendChild(snapBtn);
      row.appendChild(textWrap);
      row.appendChild(actions);

      frag.appendChild(row);
    });

    el.lyricsList.appendChild(frag);
    lastRenderedActiveIdx = -999;
    updateLiveHud();
  }

  function renderAll() {
    updateHeaderButtons();
    renderTimeline();
    if (state.viewMode === "raw") {
      el.rawTextarea.value = serializeLrc();
    }
    updatePrompterPreview(state.activeIdx);
    updateReplaceMatchCount();
    scheduleSaveSession();
  }

  // =========================================================================
  // Editing Operations
  // =========================================================================
  function deleteLine(idx) {
    if (idx < 0 || idx >= state.lines.length) return;
    pushUndoSnapshot();
    const [removed] = state.lines.splice(idx, 1);
    renderAll();
    showToast(`Removed line [${formatTimestamp(removed.time)}]`);
  }

  function mergeWithNext(idx) {
    if (idx < 0 || idx >= state.lines.length - 1) return;
    pushUndoSnapshot();
    const curr = state.lines[idx];
    const next = state.lines[idx + 1];
    const joiner = curr.text && next.text && /[a-zA-Z0-9]$/.test(curr.text) && /^[a-zA-Z0-9]/.test(next.text) ? " " : "";
    curr.text = `${curr.text}${joiner}${next.text}`.trim();
    state.lines.splice(idx + 1, 1);
    renderAll();
    showToast("Merged with next line");
  }

  function addLineAtCurrentTime(initialText = "") {
    const t = clampTime(getCurrentLrcTime());
    pushUndoSnapshot();
    const newLine = { id: nextLineId++, time: t, text: initialText };
    state.lines.push(newLine);
    sortLinesStable();
    if (!state.filename) state.filename = "edited.lrc";
    renderAll();

    // Focus the newly added line's text input
    const row = el.lyricsList.querySelector(`.lyric-row[data-id="${newLine.id}"]`);
    if (row) {
      row.scrollIntoView({ behavior: "smooth", block: "center" });
      const input = row.querySelector(".row-text-input");
      if (input) input.focus();
    }
    showToast(`Added line at ${formatTimestamp(t)}`);
  }

  function applyGlobalShift(deltaSec) {
    if (!Number.isFinite(deltaSec) || deltaSec === 0) {
      showToast("Enter a non-zero offset (e.g. -0.1 or +0.2)", "error");
      return;
    }
    if (state.lines.length === 0) {
      showToast("Load an LRC file first", "error");
      return;
    }
    pushUndoSnapshot();
    for (const line of state.lines) {
      line.time = clampTime(line.time + deltaSec);
    }
    sortLinesStable();
    renderAll();
    const sign = deltaSec > 0 ? "+" : "";
    showToast(`Shifted all ${state.lines.length} lines by ${sign}${deltaSec.toFixed(2)}s`, "success");
  }

  // =========================================================================
  // Feature 5: Search & Replace / Quick Remove Characters
  // =========================================================================
  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function buildReplaceMatcher() {
    const query = el.replaceFindInput.value;
    if (!query) return { regex: null, error: null };
    try {
      const pattern = el.chkReplaceRegex.checked ? query : escapeRegExp(query);
      return { regex: new RegExp(pattern, "g"), error: null };
    } catch (err) {
      return { regex: null, error: err.message };
    }
  }

  function updateReplaceMatchCount() {
    const { regex, error } = buildReplaceMatcher();
    if (error) {
      el.replaceMatchBadge.textContent = "Invalid regex";
      el.replaceMatchBadge.style.color = "var(--danger)";
      return;
    }
    el.replaceMatchBadge.style.color = "";
    if (!regex || state.lines.length === 0) {
      el.replaceMatchBadge.textContent = "0 matches";
      return;
    }

    let matchCount = 0;
    let lineCount = 0;
    for (const line of state.lines) {
      const matches = line.text.match(regex);
      if (matches && matches.length > 0) {
        matchCount += matches.length;
        lineCount++;
      }
    }
    el.replaceMatchBadge.textContent =
      matchCount === 0
        ? "0 matches"
        : `${matchCount} ${matchCount === 1 ? "match" : "matches"} in ${lineCount} ${lineCount === 1 ? "line" : "lines"}`;
  }

  function applyReplaceAll() {
    if (state.lines.length === 0) {
      showToast("Load an LRC file first", "error");
      return;
    }
    const { regex, error } = buildReplaceMatcher();
    if (error) {
      showToast(`Invalid regex: ${error}`, "error");
      return;
    }
    if (!regex) {
      showToast("Enter characters to find", "error");
      el.replaceFindInput.focus();
      return;
    }

    const replacement = el.replaceWithInput.value;
    let totalMatches = 0;
    let changedLines = 0;
    const snap = cloneSnapshot();

    for (const line of state.lines) {
      const matches = line.text.match(regex);
      if (matches && matches.length > 0) {
        totalMatches += matches.length;
        const nextText = line.text.replace(regex, replacement);
        if (nextText !== line.text) {
          line.text = nextText;
          changedLines++;
        }
      }
    }

    if (changedLines === 0) {
      showToast("No matching characters found");
      return;
    }

    pushUndoSnapshot(snap);
    renderAll();
    const verb = replacement === "" ? "Removed" : "Replaced";
    showToast(
      `${verb} ${totalMatches} ${totalMatches === 1 ? "match" : "matches"} across ${changedLines} ${changedLines === 1 ? "line" : "lines"}`,
      "success"
    );
  }

  const QUICK_CLEAN_PRESETS = {
    parens: { label: "parentheses", regex: /[()（）]/g },
    "paren-blocks": { label: "parenthetical blocks", regex: /\([^)]*\)|（[^）]*）/g },
    dots: { label: "dots / ellipses", regex: /[.…。・]+/g },
    exclaim: { label: "! and ?", regex: /[!?！？]+/g },
    commas: { label: "commas", regex: /[,、，]+/g },
    spaces: { label: "spaces", regex: /[ \t\u3000]+/g },
    "all-punct": { label: "punctuation", regex: /[()（）\[\]【】.,。、…!?！？「」『』~～♪♫・"'`´]+/g },
  };

  function applyQuickClean(presetKey) {
    if (state.lines.length === 0) {
      showToast("Load an LRC file first", "error");
      return;
    }

    if (presetKey === "empty-lines") {
      const before = state.lines.length;
      const kept = state.lines.filter((line) => line.text.trim().length > 0);
      const removed = before - kept.length;
      if (removed === 0) {
        showToast("No empty lyric lines found");
        return;
      }
      pushUndoSnapshot();
      state.lines = kept;
      renderAll();
      showToast(`Removed ${removed} empty ${removed === 1 ? "line" : "lines"}`, "success");
      return;
    }

    const preset = QUICK_CLEAN_PRESETS[presetKey];
    if (!preset) return;

    const snap = cloneSnapshot();
    let changedLines = 0;
    for (const line of state.lines) {
      const nextText = line.text.replace(preset.regex, "").trim();
      if (nextText !== line.text) {
        line.text = nextText;
        changedLines++;
      }
    }

    if (changedLines === 0) {
      showToast(`No ${preset.label} found to remove`);
      return;
    }

    pushUndoSnapshot(snap);
    renderAll();
    showToast(`Cleaned ${preset.label} from ${changedLines} ${changedLines === 1 ? "line" : "lines"}`, "success");
  }

  // =========================================================================
  // Feature 6: One-Click Prompter Video Generation & Download
  // =========================================================================
  let videoAbortController = null;
  let videoGenerating = false;
  let lastVideoBlob = null;
  let lastVideoFilename = "lyric_prompter.mp4";

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function defaultVideoTitle() {
    const explicit = state.title.trim();
    if (explicit) return explicit;
    const fromMeta = extractTitleFromMetadata(state.metadata);
    if (fromMeta) return fromMeta;
    const raw = (state.filename || "lyric_prompter").replace(/\.[^.]+$/, "").trim();
    return raw || "lyric_prompter";
  }

  function openAndGenerateVideo() {
    if (state.viewMode === "raw") {
      applyRawTextarea(true);
    }
    if (state.lines.length === 0) {
      showToast("Upload an LRC file first", "error");
      return;
    }
    if (state.ytPlaying) pauseVideo();

    const title = defaultVideoTitle();
    el.videoTitleInput.value = title;
    el.videoModal.hidden = false;
    startVideoGeneration(title);
  }

  async function startVideoGeneration(customTitle) {
    if (videoGenerating && videoAbortController) {
      videoAbortController.abort();
    }

    const title = (customTitle || defaultVideoTitle()).trim() || "lyric_prompter";
    if (customTitle && customTitle.trim() && customTitle.trim() !== state.title.trim()) {
      setSongTitle(customTitle.trim());
    }
    const mode = el.videoSpeedSelect.value || "vfr-1s";
    try {
      localStorage.setItem("lrc_studio_video_mode", mode);
    } catch {
      // Ignore storage errors
    }

    videoAbortController = new AbortController();
    videoGenerating = true;
    lastVideoBlob = null;
    lastVideoFilename = `${title}.mp4`;

    const layout = window.PrompterVideoGenerator.computeLayout(
      state.prompterDevice,
      state.charsPerLine,
      state.linesCount
    );
    const prevScale = Math.min(160 / layout.width, 242 / layout.height);
    el.videoGenPreview.width = Math.max(60, Math.round(layout.width * prevScale * 2));
    el.videoGenPreview.height = Math.max(60, Math.round(layout.height * prevScale * 2));

    el.videoModalTitle.textContent = "Generating Prompter Video";
    el.videoModalSubtitle.textContent = `Rendering ${layout.preset.label} (${layout.width}×${layout.height}, ${state.linesCount} lines, ~${state.charsPerLine} CJK)...`;
    el.videoProgressFill.style.width = "0%";
    el.videoProgressFill.classList.remove("done");
    el.videoStats.textContent = "Initializing H.264 hardware encoder...";
    el.videoError.hidden = true;
    el.videoOutputInfo.textContent = "";
    el.btnVideoDownloadAgain.hidden = true;
    el.btnVideoRegen.hidden = true;
    el.videoTitleInput.disabled = true;
    el.videoSpeedSelect.disabled = true;
    el.btnVideoCancel.textContent = "Cancel";

    try {
      const result = await window.PrompterVideoGenerator.generatePrompterVideo({
        lines: state.lines,
        title,
        mode,
        device: state.prompterDevice,
        charsPerLine: state.charsPerLine,
        linesCount: state.linesCount,
        previewCanvas: el.videoGenPreview,
        signal: videoAbortController.signal,
        onProgress: ({ frame, totalFrames, percent, fpsRate, etaSec, width, height, modeLabel }) => {
          el.videoProgressFill.style.width = `${percent.toFixed(1)}%`;
          const etaText = etaSec >= 1 ? `~${Math.ceil(etaSec)}s left` : "finishing...";
          el.videoStats.textContent =
            `Frame ${frame.toLocaleString()} / ${totalFrames.toLocaleString()} (${percent.toFixed(0)}%) · ${Math.round(fpsRate)} fps · ${etaText}`;
          el.videoModalSubtitle.textContent = `Rendering ${width}×${height} · ${modeLabel}`;
        },
      });

      videoGenerating = false;
      lastVideoBlob = result.blob;
      el.videoProgressFill.style.width = "100%";
      el.videoProgressFill.classList.add("done");

      const sizeMb = (result.blob.size / (1024 * 1024)).toFixed(2);
      el.videoModalTitle.textContent = "Video Ready!";
      el.videoModalSubtitle.textContent = `Downloaded ${lastVideoFilename} in ${result.elapsedSec.toFixed(1)}s`;
      el.videoStats.textContent =
        `Encoded ${result.totalFrames.toLocaleString()} frames (${formatTimestamp(result.duration)}) · ${result.modeLabel}`;
      el.videoOutputInfo.textContent = `${sizeMb} MB · ${result.width}×${result.height} · H.264 MP4`;
      el.btnVideoDownloadAgain.hidden = false;
      el.btnVideoRegen.hidden = false;
      el.videoTitleInput.disabled = false;
      el.videoSpeedSelect.disabled = false;
      el.btnVideoCancel.textContent = "Close";

      triggerBlobDownload(result.blob, lastVideoFilename);
      showToast(`Downloaded ${lastVideoFilename} (${sizeMb} MB in ${result.elapsedSec.toFixed(1)}s)`, "success");
    } catch (err) {
      videoGenerating = false;
      el.videoTitleInput.disabled = false;
      el.videoSpeedSelect.disabled = false;
      el.btnVideoRegen.hidden = false;
      el.btnVideoCancel.textContent = "Close";

      if (err && err.name === "AbortError") {
        el.videoModalTitle.textContent = "Generation Cancelled";
        el.videoStats.textContent = "Stopped before completion.";
        return;
      }

      el.videoModalTitle.textContent = "Video Generation Failed";
      el.videoError.textContent = err?.message || String(err);
      el.videoError.hidden = false;
      el.videoStats.textContent = "";
    }
  }

  function closeVideoModal() {
    if (videoGenerating && videoAbortController) {
      videoAbortController.abort();
      videoGenerating = false;
    }
    el.videoModal.hidden = true;
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    window.focus();
  }

  // =========================================================================
  // Feature 7: Dual Search (LRCLIB + YouTube)
  // =========================================================================
  let searchAbortController = null;
  let lastSearchQuery = "";

  function formatDurationShort(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return "";
    const s = Math.round(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
    return `${m}:${String(rem).padStart(2, "0")}`;
  }

  function firstLyricSnippet(lrcOrPlain) {
    if (!lrcOrPlain) return "";
    const lines = lrcOrPlain.split(/\r?\n/);
    for (const raw of lines) {
      const cleaned = raw.replace(/\[[^\]]*\]/g, "").trim();
      if (cleaned) return cleaned;
    }
    return "";
  }

  function closeSearchModal() {
    if (searchAbortController) {
      searchAbortController.abort();
      searchAbortController = null;
    }
    el.searchModal.hidden = true;
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    window.focus();
  }

  function setSearchVideoTab(tab) {
    state.searchVideoTab = tab === "bilibili" ? "bilibili" : "youtube";
    const isBili = state.searchVideoTab === "bilibili";
    el.tabSearchYt.classList.toggle("active", !isBili);
    el.tabSearchYt.setAttribute("aria-selected", String(!isBili));
    el.tabSearchBili.classList.toggle("active", isBili);
    el.tabSearchBili.setAttribute("aria-selected", String(isBili));
    el.searchYtResults.hidden = isBili;
    el.searchBiliPanel.hidden = !isBili;

    if (lastSearchQuery) {
      el.linkYtExternal.href = isBili
        ? `https://search.bilibili.com/all?keyword=${encodeURIComponent(lastSearchQuery)}`
        : `https://www.youtube.com/results?search_query=${encodeURIComponent(lastSearchQuery)}`;
      el.linkYtExternal.textContent = isBili ? "打开 B站 ↗" : "Open YT ↗";
    }
  }

  function renderBiliProxyResults(items, query) {
    el.searchBiliResults.innerHTML = "";
    if (!items || items.length === 0) return;

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const card = document.createElement("div");
      card.className = `yt-result-item${state.biliInfo?.bvid === item.bvid ? " selected" : ""}`;

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "yt-thumb-wrap";
      if (item.thumbnail) {
        const img = document.createElement("img");
        img.src = item.thumbnail;
        img.alt = item.title;
        img.referrerPolicy = "no-referrer";
        img.loading = "lazy";
        thumbWrap.appendChild(img);
      }
      const dur = formatDurationShort(item.durationSec);
      if (dur) {
        const durBadge = document.createElement("span");
        durBadge.className = "yt-dur-badge";
        durBadge.textContent = dur;
        thumbWrap.appendChild(durBadge);
      }

      const meta = document.createElement("div");
      meta.className = "yt-result-meta";
      const titleEl = document.createElement("div");
      titleEl.className = "yt-result-title";
      titleEl.textContent = item.title;
      titleEl.title = item.title;
      const chanEl = document.createElement("div");
      chanEl.className = "yt-result-channel";
      chanEl.textContent = `${item.author} · ${item.bvid}`;
      meta.appendChild(titleEl);
      meta.appendChild(chanEl);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm btn-primary";
      btn.textContent = "加载 B站";
      btn.addEventListener("click", () => {
        el.ytUrlInput.value = `https://www.bilibili.com/video/${item.bvid}`;
        loadBilibiliVideo({ bvid: item.bvid, aid: null, id: item.bvid, page: 1 }, { autoPlay: false, resetOffset: true });
        if (!state.title.trim()) setSongTitle(query);
        el.searchPickedYt.textContent = `B站: ✓ ${item.bvid}`;
        el.searchPickedYt.classList.add("ok");
      });

      card.appendChild(thumbWrap);
      card.appendChild(meta);
      card.appendChild(btn);
      frag.appendChild(card);
    }
    el.searchBiliResults.appendChild(frag);
  }

  function runDualSearch(rawQuery) {
    const query = String(rawQuery || "").trim();
    if (!query) {
      showToast("Enter a song title to search", "error");
      return;
    }

    if (searchAbortController) searchAbortController.abort();
    searchAbortController = new AbortController();
    const signal = searchAbortController.signal;
    lastSearchQuery = query;

    el.globalSearchInput.value = query;
    el.modalSearchInput.value = query;
    el.biliSearchQueryLabel.textContent = query;
    el.linkBiliSearch.href = `https://search.bilibili.com/all?keyword=${encodeURIComponent(query)}`;
    el.linkLrcExternal.href = "https://lrclib.net/";
    el.modalBiliInput.value = "";
    el.searchBiliResults.innerHTML = "";
    setSearchVideoTab(state.searchVideoTab);
    el.searchModal.hidden = false;

    // Populate saved settings inputs
    const savedYt = window.LrcStudioSearch.getSavedYouTubeSettings();
    el.ytApiKeyInput.value = savedYt.apiKey;
    el.ytInstanceInput.value = savedYt.customInstance;
    el.biliProxyInput.value = savedYt.biliProxy || "";

    // Reset loading & selection status for the new search
    el.searchPickedYt.textContent = "Video: not selected";
    el.searchPickedYt.classList.remove("ok");
    el.searchPickedLrc.textContent = "LRCLIB: not selected";
    el.searchPickedLrc.classList.remove("ok");
    el.searchYtStatus.textContent = "Searching...";
    el.searchLrcStatus.textContent = "Searching...";
    el.searchYtResults.innerHTML = `<div class="search-state-msg">Searching YouTube for “${escapeHtml(query)}”...</div>`;
    el.searchLrcResults.innerHTML = `<div class="search-state-msg">Searching lrclib.net for “${escapeHtml(query)}”...</div>`;

    // Optional: query custom Bilibili search proxy if configured
    if (savedYt.biliProxy) {
      window.LrcStudioSearch.searchBilibili(query, signal)
        .then(({ items }) => {
          if (signal.aborted) return;
          renderBiliProxyResults(items, query);
        })
        .catch(() => {});
    }

    // 1. Search LRCLIB
    window.LrcStudioSearch.searchLrclib(query, signal)
      .then((items) => {
        if (signal.aborted) return;
        const syncedCount = items.filter((i) => i.syncedLyrics).length;
        el.searchLrcStatus.textContent = `${items.length} (${syncedCount} synced)`;
        renderLrclibResults(items, query);
      })
      .catch((err) => {
        if (signal.aborted || (err && err.name === "AbortError")) return;
        el.searchLrcStatus.textContent = "Error";
        el.searchLrcResults.innerHTML = `
          <div class="search-state-msg error">
            <span>Could not reach lrclib.net: ${escapeHtml(err?.message || String(err))}</span>
            <a class="btn btn-sm btn-secondary" href="https://lrclib.net/" target="_blank" rel="noopener noreferrer">Open lrclib.net ↗</a>
          </div>`;
      });

    // 2. Search YouTube
    window.LrcStudioSearch.searchYouTube(query, signal)
      .then(({ items, source }) => {
        if (signal.aborted) return;
        el.searchYtStatus.textContent = `${items.length} · ${source}`;
        renderYouTubeResults(items, query);
      })
      .catch((err) => {
        if (signal.aborted || (err && err.name === "AbortError")) return;
        el.searchYtStatus.textContent = "Unavailable";
        el.searchYtResults.innerHTML = "";
        const wrap = document.createElement("div");
        wrap.className = "search-state-msg error";
        const msg = document.createElement("span");
        msg.textContent = err?.message || "YouTube search failed.";
        wrap.appendChild(msg);

        const actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.gap = "8px";
        actions.style.flexWrap = "wrap";
        actions.style.justifyContent = "center";

        const ytLink = document.createElement("a");
        ytLink.className = "btn btn-sm btn-secondary";
        ytLink.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
        ytLink.target = "_blank";
        ytLink.rel = "noopener noreferrer";
        ytLink.textContent = "Open YouTube Search ↗";

        const cfgBtn = document.createElement("button");
        cfgBtn.type = "button";
        cfgBtn.className = "btn btn-sm btn-primary";
        cfgBtn.textContent = "⚙️ Set API Key / Instance";
        cfgBtn.addEventListener("click", () => {
          el.ytSettingsDrawer.hidden = false;
          el.ytApiKeyInput.focus();
        });

        actions.appendChild(ytLink);
        actions.appendChild(cfgBtn);
        wrap.appendChild(actions);
        el.searchYtResults.appendChild(wrap);
      });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderYouTubeResults(items, query) {
    el.searchYtResults.innerHTML = "";
    if (!items || items.length === 0) {
      el.searchYtResults.innerHTML = `<div class="search-state-msg">No YouTube videos found for “${escapeHtml(query)}”.</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const card = document.createElement("div");
      card.className = `yt-result-item${state.ytVideoId === item.videoId ? " selected" : ""}`;

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "yt-thumb-wrap";
      const img = document.createElement("img");
      img.src = item.thumbnail;
      img.alt = item.title;
      img.loading = "lazy";
      thumbWrap.appendChild(img);

      const dur = formatDurationShort(item.durationSec);
      if (dur) {
        const durBadge = document.createElement("span");
        durBadge.className = "yt-dur-badge";
        durBadge.textContent = dur;
        thumbWrap.appendChild(durBadge);
      }

      const meta = document.createElement("div");
      meta.className = "yt-result-meta";
      const titleEl = document.createElement("div");
      titleEl.className = "yt-result-title";
      titleEl.textContent = item.title;
      titleEl.title = item.title;

      const chanEl = document.createElement("div");
      chanEl.className = "yt-result-channel";
      chanEl.textContent = item.channel;

      meta.appendChild(titleEl);
      meta.appendChild(chanEl);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = state.ytVideoId === item.videoId ? "btn btn-sm btn-secondary" : "btn btn-sm btn-primary";
      btn.textContent = state.ytVideoId === item.videoId ? "✓ Loaded" : "Load Video";
      btn.addEventListener("click", () => {
        el.ytUrlInput.value = `https://youtu.be/${item.videoId}`;
        createOrLoadYouTubePlayer(item.videoId);
        if (!state.title.trim()) {
          setSongTitle(query);
        }
        el.searchYtResults.querySelectorAll(".yt-result-item").forEach((c) => {
          c.classList.remove("selected");
          const b = c.querySelector("button");
          if (b) {
            b.className = "btn btn-sm btn-primary";
            b.textContent = "Load Video";
          }
        });
        card.classList.add("selected");
        btn.className = "btn btn-sm btn-secondary";
        btn.textContent = "✓ Loaded";

        const shortTitle = item.title.length > 26 ? `${item.title.slice(0, 26)}…` : item.title;
        el.searchPickedYt.textContent = `YouTube: ✓ ${shortTitle}`;
        el.searchPickedYt.classList.add("ok");
      });

      card.appendChild(thumbWrap);
      card.appendChild(meta);
      card.appendChild(btn);
      frag.appendChild(card);
    }
    el.searchYtResults.appendChild(frag);
  }

  function renderLrclibResults(items, query) {
    el.searchLrcResults.innerHTML = "";
    if (!items || items.length === 0) {
      el.searchLrcResults.innerHTML = `<div class="search-state-msg">No lyrics found on lrclib.net for “${escapeHtml(query)}”.</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const hasSynced = Boolean(item.syncedLyrics);
      const hasPlain = Boolean(item.plainLyrics);
      const card = document.createElement("div");
      card.className = "lrc-result-item";

      const meta = document.createElement("div");
      meta.className = "lrc-result-meta";

      const top = document.createElement("div");
      top.className = "lrc-result-top";

      const trackEl = document.createElement("span");
      trackEl.className = "lrc-result-track";
      trackEl.textContent = item.trackName || "(Untitled)";
      top.appendChild(trackEl);

      if (hasSynced) {
        const b = document.createElement("span");
        b.className = "badge-synced";
        b.textContent = "SYNCED";
        top.appendChild(b);
      } else if (hasPlain) {
        const b = document.createElement("span");
        b.className = "badge-plain";
        b.textContent = "PLAIN";
        top.appendChild(b);
      }

      const subParts = [item.artistName, item.albumName, formatDurationShort(item.duration)].filter(Boolean);
      const subEl = document.createElement("div");
      subEl.className = "lrc-result-sub";
      subEl.textContent = subParts.join(" · ");

      const snippetText = firstLyricSnippet(item.syncedLyrics || item.plainLyrics);
      const snippetEl = document.createElement("div");
      snippetEl.className = "lrc-result-snippet";
      snippetEl.textContent = snippetText || (item.instrumental ? "Instrumental" : "");

      meta.appendChild(top);
      meta.appendChild(subEl);
      if (snippetEl.textContent) meta.appendChild(snippetEl);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = hasSynced ? "btn btn-sm btn-primary" : "btn btn-sm btn-secondary";
      btn.disabled = !hasSynced && !hasPlain;
      btn.textContent = hasSynced ? "Load LRC" : hasPlain ? "Load Plain" : "Instrumental";

      btn.addEventListener("click", () => {
        const titleToUse = item.trackName || query;
        if (hasSynced) {
          loadLrcFromText(item.syncedLyrics, `${titleToUse}.lrc`);
          setSongTitle(titleToUse);
          saveSessionNow();
        } else if (hasPlain) {
          state.filename = `${titleToUse}.lrc`;
          setSongTitle(titleToUse);
          state.metadata = [];
          state.lines = [];
          setViewMode("raw");
          el.rawTextarea.value = item.plainLyrics;
          updateHeaderButtons();
          saveSessionNow();
          showToast(`Loaded plain lyrics for "${titleToUse}" into Raw LRC`, "success");
        }

        el.searchLrcResults.querySelectorAll(".lrc-result-item").forEach((c) => {
          c.classList.remove("selected");
          const b = c.querySelector("button");
          if (b && !b.disabled) {
            b.textContent = b.dataset.origLabel || b.textContent;
          }
        });
        btn.dataset.origLabel = hasSynced ? "Load LRC" : "Load Plain";
        card.classList.add("selected");
        btn.textContent = "✓ Loaded";

        const shortName = titleToUse.length > 26 ? `${titleToUse.slice(0, 26)}…` : titleToUse;
        el.searchPickedLrc.textContent = `LRCLIB: ✓ ${shortName}`;
        el.searchPickedLrc.classList.add("ok");
      });

      card.appendChild(meta);
      card.appendChild(btn);
      frag.appendChild(card);
    }

    el.searchLrcResults.appendChild(frag);
  }

  // =========================================================================
  // Feature 3: Split / Cut Lyric Modal
  // =========================================================================
  function openSplitModalForCurrent() {
    if (state.ytPlaying) pauseVideo();

    if (state.lines.length === 0) {
      addLineAtCurrentTime();
      return;
    }

    const lrcTime = clampTime(getCurrentLrcTime());
    const idx = findActiveLineIndex(lrcTime);
    if (idx < 0) {
      // Before first lyric line: offer splitting line 0 or adding blank line
      addLineAtCurrentTime();
      return;
    }
    openSplitModalForLine(state.lines[idx].id, lrcTime);
  }

  function openSplitModalForLine(lineId, explicitTime = null) {
    if (state.ytPlaying) pauseVideo();
    const idx = state.lines.findIndex((l) => l.id === lineId);
    if (idx < 0) return;

    const line = state.lines[idx];
    const chars = Array.from(line.text);
    let currentTime;
    if (explicitTime !== null) {
      currentTime = clampTime(explicitTime);
    } else if (state.ytReady) {
      currentTime = clampTime(getCurrentLrcTime());
    } else {
      const nextLine = state.lines[idx + 1];
      currentTime = nextLine && nextLine.time > line.time
        ? clampTime((line.time + nextLine.time) / 2)
        : clampTime(line.time + 2.0);
    }

    // Choose smart default split position
    let splitIndex = 0;
    if (chars.length <= 1) {
      splitIndex = chars.length;
    } else if (
      state.lastFocusedRowId === line.id &&
      state.lastCaretPos !== null &&
      state.lastCaretPos > 0 &&
      state.lastCaretPos < chars.length
    ) {
      splitIndex = state.lastCaretPos;
    } else {
      // Estimate proportionally based on current time within line duration
      const nextLine = state.lines[idx + 1];
      if (nextLine && nextLine.time > line.time && currentTime > line.time && currentTime < nextLine.time) {
        const ratio = (currentTime - line.time) / (nextLine.time - line.time);
        splitIndex = Math.min(chars.length - 1, Math.max(1, Math.round(chars.length * ratio)));
      } else {
        splitIndex = Math.ceil(chars.length / 2);
      }
    }

    state.splitModal = {
      lineId: line.id,
      originalTime: line.time,
      chars,
      splitIndex,
      splitTime: currentTime,
    };

    el.splitTimeInput.value = formatTimestamp(currentTime);
    renderSplitModal();
    el.splitModal.hidden = false;
    el.splitPicker.focus();
  }

  function closeSplitModal() {
    state.splitModal = null;
    el.splitModal.hidden = true;
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    window.focus();
  }

  function getSplitHalves() {
    const m = state.splitModal;
    if (!m) return { left: "", right: "" };
    let left = m.chars.slice(0, m.splitIndex).join("");
    let right = m.chars.slice(m.splitIndex).join("");
    if (el.chkSplitTrim.checked) {
      left = left.trim();
      right = right.trim();
    }
    return { left, right };
  }

  function renderSplitModal() {
    const m = state.splitModal;
    if (!m) return;

    el.splitPicker.innerHTML = "";
    const frag = document.createDocumentFragment();

    const makeGap = (pos) => {
      const gap = document.createElement("span");
      gap.className = `split-gap${pos === m.splitIndex ? " selected" : ""}`;
      gap.title = `Split here (position ${pos})`;
      gap.addEventListener("click", () => {
        m.splitIndex = pos;
        renderSplitModal();
        el.splitPicker.focus();
      });
      gap.addEventListener("dblclick", () => {
        m.splitIndex = pos;
        confirmSplitModal();
      });
      return gap;
    };

    frag.appendChild(makeGap(0));
    m.chars.forEach((ch, i) => {
      const charEl = document.createElement("span");
      const isSpace = ch === " " || ch === "\u3000";
      charEl.className = `split-char${i >= m.splitIndex ? " after" : ""}${isSpace ? " space-char" : ""}`;
      charEl.textContent = isSpace ? "␣" : ch;
      charEl.addEventListener("click", (e) => {
        const rect = charEl.getBoundingClientRect();
        const clickRightHalf = e.clientX > rect.left + rect.width / 2;
        m.splitIndex = clickRightHalf ? i + 1 : i;
        renderSplitModal();
        el.splitPicker.focus();
      });
      frag.appendChild(charEl);
      frag.appendChild(makeGap(i + 1));
    });

    el.splitPicker.appendChild(frag);
    updateSplitPreview();
  }

  function updateSplitPreview() {
    const m = state.splitModal;
    if (!m) return;
    const { left, right } = getSplitHalves();
    el.splitPrevTs1.textContent = formatTimestamp(m.originalTime);
    el.splitPrevTs2.textContent = formatTimestamp(m.splitTime);

    el.splitPrevText1.textContent = left || "(empty)";
    el.splitPrevText1.classList.toggle("empty", !left);

    el.splitPrevText2.textContent = right || "(empty)";
    el.splitPrevText2.classList.toggle("empty", !right);
  }

  function nudgeSplitTime(delta) {
    if (!state.splitModal) return;
    state.splitModal.splitTime = clampTime(state.splitModal.splitTime + delta);
    el.splitTimeInput.value = formatTimestamp(state.splitModal.splitTime);
    updateSplitPreview();
  }

  function confirmSplitModal() {
    const m = state.splitModal;
    if (!m) return;

    const parsedTime = parseTimestampInput(el.splitTimeInput.value);
    const splitTime = parsedTime !== null ? parsedTime : m.splitTime;
    const idx = state.lines.findIndex((l) => l.id === m.lineId);
    if (idx < 0) {
      closeSplitModal();
      return;
    }

    const { left, right } = getSplitHalves();
    pushUndoSnapshot();

    state.lines[idx].text = left;
    const newLine = { id: nextLineId++, time: splitTime, text: right };
    state.lines.splice(idx + 1, 0, newLine);
    sortLinesStable();

    closeSplitModal();
    renderAll();

    const newRow = el.lyricsList.querySelector(`.lyric-row[data-id="${newLine.id}"]`);
    if (newRow) newRow.scrollIntoView({ behavior: "smooth", block: "center" });
    showToast(`Split lyric at ${formatTimestamp(splitTime)}`, "success");
  }

  function insertBlankFromSplitModal() {
    const m = state.splitModal;
    if (!m) return;
    const parsedTime = parseTimestampInput(el.splitTimeInput.value);
    const splitTime = parsedTime !== null ? parsedTime : m.splitTime;
    closeSplitModal();

    pushUndoSnapshot();
    const newLine = { id: nextLineId++, time: splitTime, text: "" };
    state.lines.push(newLine);
    sortLinesStable();
    renderAll();

    const row = el.lyricsList.querySelector(`.lyric-row[data-id="${newLine.id}"]`);
    if (row) {
      row.scrollIntoView({ behavior: "smooth", block: "center" });
      const input = row.querySelector(".row-text-input");
      if (input) input.focus();
    }
    showToast(`Inserted blank line at ${formatTimestamp(splitTime)}`);
  }

  // =========================================================================
  // File Upload & Download
  // =========================================================================
  function loadLrcFromText(text, filename) {
    const parsed = parseLrc(text);
    state.filename = filename || "";
    const stem = filename ? filename.replace(/\.[^.]+$/, "").trim() : "";
    setSongTitle(stem || extractTitleFromMetadata(parsed.metadata));
    state.metadata = parsed.metadata;
    state.lines = parsed.lines;
    state.undoStack = [];
    state.redoStack = [];
    state.activeIdx = -1;
    setViewMode("timeline");
    renderAll();
    saveSessionNow();
    showToast(`Loaded "${state.title || state.filename || "lyrics"}" (${state.lines.length} lines)`, "success");
  }

  function handleFileObject(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      loadLrcFromText(String(reader.result || ""), file.name);
    };
    reader.onerror = () => {
      showToast("Failed to read file", "error");
    };
    reader.readAsText(file, "UTF-8");
  }

  function downloadLrc() {
    if (state.viewMode === "raw") {
      applyRawTextarea(true);
    }
    const content = serializeLrc();
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const baseName = state.title.trim() || state.filename || "lyrics.lrc";
    a.download = baseName.toLowerCase().endsWith(".lrc") ? baseName : `${baseName}.lrc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${a.download}`, "success");
  }

  async function copyLrcToClipboard() {
    if (state.viewMode === "raw") {
      applyRawTextarea(true);
    }
    try {
      await navigator.clipboard.writeText(serializeLrc());
      showToast("Copied LRC to clipboard", "success");
    } catch {
      showToast("Could not access clipboard", "error");
    }
  }

  // =========================================================================
  // View Switching (Timeline vs Raw LRC)
  // =========================================================================
  function applyRawTextarea(silent = false) {
    const parsed = parseLrc(el.rawTextarea.value);
    pushUndoSnapshot();
    state.metadata = parsed.metadata;
    state.lines = parsed.lines;
    if (!state.title.trim()) {
      const metaTitle = extractTitleFromMetadata(parsed.metadata);
      if (metaTitle) setSongTitle(metaTitle);
    }
    renderAll();
    if (!silent) {
      showToast(`Applied raw LRC (${state.lines.length} lines)`, "success");
    }
  }

  function setViewMode(mode) {
    if (state.viewMode === "raw" && mode === "timeline") {
      // Auto-apply raw edits when returning to Timeline if text changed
      if (el.rawTextarea.value.trim() !== serializeLrc().trim()) {
        applyRawTextarea(true);
      }
    }
    state.viewMode = mode;
    const isRaw = mode === "raw";
    el.tabTimeline.classList.toggle("active", !isRaw);
    el.tabTimeline.setAttribute("aria-selected", String(!isRaw));
    el.tabRaw.classList.toggle("active", isRaw);
    el.tabRaw.setAttribute("aria-selected", String(isRaw));
    el.timelineView.hidden = isRaw;
    el.rawView.hidden = !isRaw;
    if (isRaw) {
      el.rawTextarea.value = serializeLrc();
    }
  }

  // =========================================================================
  // Input Focus Detection & Keyboard Shortcuts
  // =========================================================================
  function isTypingElement(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
  }

  function isEditingTimelineInput() {
    const active = document.activeElement;
    return active && el.lyricsList.contains(active) && isTypingElement(active);
  }

  function handleGlobalKeydown(e) {
    // Search Modal open: Esc closes it
    if (!el.searchModal.hidden) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeSearchModal();
      }
      return;
    }

    // Video Modal open: Esc closes (and cancels if encoding)
    if (!el.videoModal.hidden) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeVideoModal();
      }
      return;
    }

    // Undo / Redo (when not typing in a text input, so native text undo still works while typing)
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !isTypingElement(e.target) && !state.splitModal) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }

    // Split Modal keyboard controls
    if (state.splitModal) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeSplitModal();
        return;
      }
      const inTimeInput = e.target === el.splitTimeInput;
      if (!inTimeInput) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          state.splitModal.splitIndex = Math.max(0, state.splitModal.splitIndex - 1);
          renderSplitModal();
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          state.splitModal.splitIndex = Math.min(state.splitModal.chars.length, state.splitModal.splitIndex + 1);
          renderSplitModal();
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          confirmSplitModal();
          return;
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        confirmSplitModal();
        return;
      }
      return;
    }

    // Escape blurs any active input so Space/C shortcuts immediately resume
    if (e.key === "Escape" && isTypingElement(e.target)) {
      e.target.blur();
      return;
    }

    // Ignore playback shortcuts when user is typing inside an input/textarea
    if (isTypingElement(e.target)) return;

    // "/" -> Focus dual song search bar
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      el.globalSearchInput.focus();
      el.globalSearchInput.select();
      return;
    }

    // Space -> Play / Pause YouTube
    if (e.code === "Space" || e.key === " ") {
      e.preventDefault();
      togglePlayPause();
      return;
    }

    // C -> Cut lyric at current timestamp
    if ((e.key === "c" || e.key === "C") && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      openSplitModalForCurrent();
      return;
    }

    // Arrow Left / Right -> Seek
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      seekRelative(e.shiftKey ? -0.1 : -1.0);
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      seekRelative(e.shiftKey ? 0.1 : 1.0);
      return;
    }
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function bindEvents() {
    // File upload
    el.fileInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) handleFileObject(file);
      el.fileInput.value = "";
    });

    // Global drag & drop for .lrc files
    let dragDepth = 0;
    window.addEventListener("dragenter", (e) => {
      if (e.dataTransfer?.types?.includes("Files")) {
        dragDepth++;
        el.dropOverlay.hidden = false;
      }
    });
    window.addEventListener("dragover", (e) => {
      if (e.dataTransfer?.types?.includes("Files")) {
        e.preventDefault();
      }
    });
    window.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) el.dropOverlay.hidden = true;
    });
    window.addEventListener("drop", (e) => {
      e.preventDefault();
      dragDepth = 0;
      el.dropOverlay.hidden = true;
      const file = e.dataTransfer?.files?.[0];
      if (file) handleFileObject(file);
    });

    el.btnStartBlank.addEventListener("click", () => {
      setViewMode("raw");
      el.rawTitleInput.focus();
      updateHeaderButtons();
    });

    // Synced song title inputs (Top Bar + Raw LRC toolbar)
    const wireTitleInput = (inputEl) => {
      inputEl.addEventListener("input", () => {
        setSongTitle(inputEl.value, inputEl);
      });
      inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          inputEl.blur();
        }
      });
    };
    wireTitleInput(el.songTitleInput);
    wireTitleInput(el.rawTitleInput);

    // Enable download/generate buttons live as user pastes raw LRC
    el.rawTextarea.addEventListener("input", () => {
      updateHeaderButtons();
      scheduleSaveSession();
    });

    // Header actions
    el.btnUndo.addEventListener("click", undo);
    el.btnRedo.addEventListener("click", redo);
    el.tabTimeline.addEventListener("click", () => setViewMode("timeline"));
    el.tabRaw.addEventListener("click", () => setViewMode("raw"));
    el.btnApplyRaw.addEventListener("click", () => {
      applyRawTextarea(false);
      setViewMode("timeline");
    });
    el.btnClearSession.addEventListener("click", clearSession);
    el.btnCopyLrc.addEventListener("click", copyLrcToClipboard);
    el.btnDownloadLrc.addEventListener("click", downloadLrc);
    el.btnGenerateVideo.addEventListener("click", openAndGenerateVideo);

    // Video loader (auto-detects YouTube & Bilibili)
    el.ytForm.addEventListener("submit", (e) => {
      e.preventDefault();
      el.ytUrlInput.blur();
      loadVideoFromInput(el.ytUrlInput.value);
    });
    el.biliSyncForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (state.videoPlatform !== "bilibili") return;
      const parsed = parseTimestampInput(el.biliSyncTimeInput.value);
      if (parsed === null) {
        showToast("请输入有效时间，如 01:23 或 83.5", "error");
        return;
      }
      state.biliBaseTime = parsed;
      state.lastYtTime = parsed;
      if (state.ytPlaying) state.biliStartWall = performance.now();
      el.biliSyncTimeInput.blur();
      updateLiveHud();
      showToast(`同步秒表已校准至 ${formatTimestamp(parsed)}`, "success");
    });
    el.btnBiliJumpNow.addEventListener("click", () => {
      if (state.videoPlatform === "bilibili" && state.biliInfo) {
        const now = getRawYtTime();
        loadBilibiliVideo(state.biliInfo, { startTime: now, autoPlay: true, resetOffset: false });
      }
    });

    // Transport controls
    el.btnPlayPause.addEventListener("click", () => {
      el.btnPlayPause.blur();
      togglePlayPause();
    });
    el.btnSeekBack1.addEventListener("click", () => seekRelative(-1.0));
    el.btnSeekBack01.addEventListener("click", () => seekRelative(-0.1));
    el.btnSeekFwd01.addEventListener("click", () => seekRelative(0.1));
    el.btnSeekFwd1.addEventListener("click", () => seekRelative(1.0));
    el.playbackRate.addEventListener("change", () => {
      const rate = Number(el.playbackRate.value) || 1;
      if (ytPlayer && state.ytReady && ytPlayer.setPlaybackRate) {
        ytPlayer.setPlaybackRate(rate);
      }
      el.playbackRate.blur();
    });
    el.btnCutNow.addEventListener("click", () => {
      el.btnCutNow.blur();
      openSplitModalForCurrent();
    });

    // Feature 1: YouTube Offset
    const commitYtOffsetInput = () => {
      const val = parseSignedNumber(el.ytOffsetInput.value);
      if (val === null) {
        updateYtOffsetUi();
        return;
      }
      state.ytOffset = val;
      updateYtOffsetUi();
    };
    el.ytOffsetInput.addEventListener("change", commitYtOffsetInput);
    el.ytOffsetInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commitYtOffsetInput();
        el.ytOffsetInput.blur();
      }
    });
    document.querySelectorAll("[data-yt-nudge]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = Number(btn.getAttribute("data-yt-nudge"));
        state.ytOffset += delta;
        updateYtOffsetUi();
      });
    });
    el.btnSetYtZero.addEventListener("click", () => {
      state.ytOffset = getRawYtTime();
      updateYtOffsetUi();
      showToast(`Set YouTube audio start to ${formatTimestamp(state.ytOffset)}`, "success");
    });
    el.btnResetYtOffset.addEventListener("click", () => {
      state.ytOffset = 0;
      updateYtOffsetUi();
      showToast("Reset YouTube offset to 0.00s");
    });

    // Feature 2: Global LRC Shift
    el.globalShiftForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const delta = parseSignedNumber(el.globalShiftInput.value);
      if (delta === null) {
        showToast("Enter a valid number like -0.1 or +0.2", "error");
        return;
      }
      applyGlobalShift(delta);
    });
    document.querySelectorAll("[data-global-shift]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const delta = Number(chip.getAttribute("data-global-shift"));
        const sign = delta > 0 ? "+" : "";
        el.globalShiftInput.value = `${sign}${delta}`;
        applyGlobalShift(delta);
      });
    });

    // Feature 5: Replace / Remove Characters
    el.replaceFindInput.addEventListener("input", updateReplaceMatchCount);
    el.chkReplaceRegex.addEventListener("change", updateReplaceMatchCount);
    el.replaceForm.addEventListener("submit", (e) => {
      e.preventDefault();
      applyReplaceAll();
    });
    document.querySelectorAll("[data-quick-clean]").forEach((chip) => {
      chip.addEventListener("click", () => {
        applyQuickClean(chip.getAttribute("data-quick-clean"));
      });
    });

    // Feature 6: Video Generation Modal
    el.btnVideoClose.addEventListener("click", closeVideoModal);
    el.btnVideoCancel.addEventListener("click", closeVideoModal);
    el.btnVideoDownloadAgain.addEventListener("click", () => {
      if (lastVideoBlob) triggerBlobDownload(lastVideoBlob, lastVideoFilename);
    });
    el.btnVideoRegen.addEventListener("click", () => {
      startVideoGeneration(el.videoTitleInput.value);
    });
    el.videoSpeedSelect.addEventListener("change", () => {
      try {
        localStorage.setItem("lrc_studio_video_mode", el.videoSpeedSelect.value);
      } catch {
        // Ignore
      }
      if (!videoGenerating) {
        startVideoGeneration(el.videoTitleInput.value);
      }
    });
    el.videoTitleInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !videoGenerating) {
        e.preventDefault();
        startVideoGeneration(el.videoTitleInput.value);
      }
    });
    el.videoModal.addEventListener("click", (e) => {
      if (e.target === el.videoModal && !videoGenerating) closeVideoModal();
    });

    // Add line
    el.btnAddLine.addEventListener("click", () => addLineAtCurrentTime());

    // Split Modal events
    el.btnSplitClose.addEventListener("click", closeSplitModal);
    el.btnSplitCancel.addEventListener("click", closeSplitModal);
    el.btnSplitConfirm.addEventListener("click", confirmSplitModal);
    el.btnSplitInsertEmpty.addEventListener("click", insertBlankFromSplitModal);
    el.btnSplitTimeM01.addEventListener("click", () => nudgeSplitTime(-0.1));
    el.btnSplitTimeP01.addEventListener("click", () => nudgeSplitTime(0.1));
    el.chkSplitTrim.addEventListener("change", updateSplitPreview);
    el.splitTimeInput.addEventListener("input", () => {
      const parsed = parseTimestampInput(el.splitTimeInput.value);
      if (parsed !== null && state.splitModal) {
        state.splitModal.splitTime = parsed;
        updateSplitPreview();
      }
    });
    el.splitModal.addEventListener("click", (e) => {
      if (e.target === el.splitModal) closeSplitModal();
    });

    // Feature 7: Dual Search (LRCLIB + YouTube)
    el.globalSearchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      el.globalSearchInput.blur();
      runDualSearch(el.globalSearchInput.value);
    });
    el.modalSearchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      el.modalSearchInput.blur();
      runDualSearch(el.modalSearchInput.value);
    });
    el.btnSearchClose.addEventListener("click", closeSearchModal);
    el.btnSearchDone.addEventListener("click", closeSearchModal);
    el.searchModal.addEventListener("click", (e) => {
      if (e.target === el.searchModal) closeSearchModal();
    });
    el.btnYtSettingsToggle.addEventListener("click", () => {
      el.ytSettingsDrawer.hidden = !el.ytSettingsDrawer.hidden;
    });
    el.btnYtSettingsSave.addEventListener("click", () => {
      window.LrcStudioSearch.saveYouTubeSettings({
        apiKey: el.ytApiKeyInput.value,
        customInstance: el.ytInstanceInput.value,
        biliProxy: el.biliProxyInput.value,
      });
      el.ytSettingsDrawer.hidden = true;
      showToast("Saved search settings", "success");
      if (lastSearchQuery) {
        runDualSearch(lastSearchQuery);
      }
    });
    el.tabSearchYt.addEventListener("click", () => setSearchVideoTab("youtube"));
    el.tabSearchBili.addEventListener("click", () => setSearchVideoTab("bilibili"));
    el.modalBiliLoadForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = el.modalBiliInput.value.trim();
      const parsed = window.LrcStudioSearch?.parseBilibiliInput?.(raw);
      if (!parsed) {
        showToast("请粘贴有效的 B站视频链接或 BV号 (如 BV1...)", "error");
        return;
      }
      if (parsed.isShortLink) {
        showToast("b23.tv 短链无法直接解析，请先打开后复制带 BV 号的链接", "error");
        return;
      }
      el.ytUrlInput.value = `https://www.bilibili.com/video/${parsed.id}${parsed.page > 1 ? `?p=${parsed.page}` : ""}`;
      loadBilibiliVideo(parsed, { startTime: 0, autoPlay: false, resetOffset: true });
      if (!state.title.trim() && lastSearchQuery) {
        setSongTitle(lastSearchQuery);
      }
      el.searchPickedYt.textContent = `B站: ✓ ${parsed.id}`;
      el.searchPickedYt.classList.add("ok");
    });

    // Listen for optional Bilibili iframe postMessage time updates
    window.addEventListener("message", (event) => {
      if (state.videoPlatform !== "bilibili") return;
      if (event.origin && !event.origin.includes("bilibili.com")) return;
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data && data.type === "currentTime" && Number.isFinite(data.time)) {
          state.biliBaseTime = data.time;
          if (state.ytPlaying) state.biliStartWall = performance.now();
        }
      } catch {
        // Ignore unrelated postMessages
      }
    });

    // Prompter Preview Device & Chars/Line toggles
    el.deviceToggle.querySelectorAll("[data-device]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setPrompterDevice(btn.getAttribute("data-device"));
      });
    });
    el.charsToggle.querySelectorAll("[data-chars]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setCharsPerLine(Number(btn.getAttribute("data-chars")));
      });
    });
    el.linesToggle.querySelectorAll("[data-lines]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setLinesCount(Number(btn.getAttribute("data-lines")));
      });
    });

    // Global keyboard shortcuts
    window.addEventListener("keydown", handleGlobalKeydown);

    // Subtle hint if user clicks into the YouTube iframe
    window.addEventListener("blur", () => {
      setTimeout(() => {
        if (document.activeElement && document.activeElement.tagName === "IFRAME") {
          el.focusHint.textContent = "Click outside the video player to re-enable Space / C shortcuts";
        }
      }, 0);
    });
    window.addEventListener("focus", () => {
      el.focusHint.textContent = "";
    });
    // Flush any pending session autosave before refresh/close
    window.addEventListener("beforeunload", saveSessionNow);
  }

  // =========================================================================
  // Init
  // =========================================================================
  try {
    const savedMode = localStorage.getItem("lrc_studio_video_mode");
    if (savedMode && el.videoSpeedSelect.querySelector(`option[value="${savedMode}"]`)) {
      el.videoSpeedSelect.value = savedMode;
    }
    const savedDevice = localStorage.getItem("lrc_studio_prompter_device");
    if (savedDevice && window.PrompterVideoGenerator?.DEVICE_PRESETS?.[savedDevice]) {
      state.prompterDevice = savedDevice;
    }
    const savedChars = Number(localStorage.getItem("lrc_studio_chars_per_line"));
    if (Number.isFinite(savedChars) && savedChars >= 3 && savedChars <= 20) {
      state.charsPerLine = savedChars;
    }
    const savedLines = Number(localStorage.getItem("lrc_studio_lines_count"));
    if (Number.isFinite(savedLines) && savedLines >= 2 && savedLines <= 12) {
      state.linesCount = savedLines;
    }
  } catch {
    // Ignore storage errors
  }
  updatePrompterToggleUi();
  bindEvents();
  if (!restoreSession()) {
    updateYtOffsetUi();
    updateHeaderButtons();
    updatePrompterPreview(-1);
  }
  ensureYouTubeApi();
})();
