/**
 * Client-side Dual Search for LRCLIB (https://lrclib.net) and YouTube.
 * 100% static browser-compatible (simple CORS requests, zero backend required).
 */
(function (global) {
  "use strict";

  const STORAGE_YT_API_KEY = "lrc_studio_yt_api_key";
  const STORAGE_YT_INSTANCE = "lrc_studio_yt_instance";
  const STORAGE_BILI_PROXY = "lrc_studio_bili_proxy";

  // Curated public CORS-friendly Invidious & Piped API endpoints (rotated with live discovery)
  const SEED_INSTANCES = [
    { type: "invidious", url: "https://inv.nadeko.net" },
    { type: "invidious", url: "https://invidious.nerdvpn.de" },
    { type: "invidious", url: "https://yewtu.be" },
    { type: "invidious", url: "https://invidious.f5.si" },
    { type: "invidious", url: "https://inv.perditum.com" },
    { type: "piped", url: "https://pipedapi.kavin.rocks" },
    { type: "piped", url: "https://pipedapi.adminforge.de" },
    { type: "piped", url: "https://api.piped.yt" },
    { type: "piped", url: "https://pipedapi.r4fo.com" },
    { type: "piped", url: "https://pipedapi.leptons.xyz" },
  ];

  let cachedWinner = null;
  let discoveredInstances = null;

  function fetchWithTimeout(url, timeoutMs, outerSignal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onOuterAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) {
        clearTimeout(timer);
        return Promise.reject(new DOMException("Aborted", "AbortError"));
      }
      outerSignal.addEventListener("abort", onOuterAbort, { once: true });
    }

    return fetch(url, { signal: controller.signal })
      .finally(() => {
        clearTimeout(timer);
        if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
      });
  }

  function decodeHtmlEntities(str) {
    if (!str) return "";
    try {
      const doc = new DOMParser().parseFromString(str, "text/html");
      return doc.documentElement.textContent || "";
    } catch {
      return String(str);
    }
  }

  function isValidVideoId(id) {
    return typeof id === "string" && /^[a-zA-Z0-9_-]{11}$/.test(id);
  }

  function getSavedYouTubeSettings() {
    try {
      return {
        apiKey: (localStorage.getItem(STORAGE_YT_API_KEY) || "").trim(),
        customInstance: (localStorage.getItem(STORAGE_YT_INSTANCE) || "").trim().replace(/\/+$/, ""),
        biliProxy: (localStorage.getItem(STORAGE_BILI_PROXY) || "").trim(),
      };
    } catch {
      return { apiKey: "", customInstance: "", biliProxy: "" };
    }
  }

  function saveYouTubeSettings({ apiKey = "", customInstance = "", biliProxy = "" }) {
    try {
      const k = apiKey.trim();
      const inst = customInstance.trim().replace(/\/+$/, "");
      const bp = biliProxy.trim();
      if (k) localStorage.setItem(STORAGE_YT_API_KEY, k);
      else localStorage.removeItem(STORAGE_YT_API_KEY);
      if (inst) localStorage.setItem(STORAGE_YT_INSTANCE, inst);
      else localStorage.removeItem(STORAGE_YT_INSTANCE);
      if (bp) localStorage.setItem(STORAGE_BILI_PROXY, bp);
      else localStorage.removeItem(STORAGE_BILI_PROXY);
      cachedWinner = null;
    } catch {
      // Ignore storage errors
    }
  }

  // =========================================================================
  // 1. LRCLIB Search (https://lrclib.net/api/search)
  // =========================================================================
  async function searchLrclib(query, signal) {
    const q = String(query || "").trim();
    if (!q) return [];

    // Use a CORS simple GET request (no custom headers -> avoids preflight failure)
    const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
    const res = await fetchWithTimeout(url, 10000, signal);
    if (!res.ok) {
      throw new Error(`LRCLIB returned HTTP ${res.status}`);
    }
    const raw = await res.json();
    if (!Array.isArray(raw)) return [];

    const items = raw.map((item) => ({
      id: item.id,
      trackName: item.trackName || item.name || "",
      artistName: item.artistName || "",
      albumName: item.albumName || "",
      duration: Number(item.duration) || 0,
      instrumental: Boolean(item.instrumental),
      syncedLyrics: typeof item.syncedLyrics === "string" ? item.syncedLyrics.trim() : "",
      plainLyrics: typeof item.plainLyrics === "string" ? item.plainLyrics.trim() : "",
    }));

    // Prioritize entries with syncedLyrics first, then plainLyrics, then instrumental
    items.sort((a, b) => {
      const score = (x) => (x.syncedLyrics ? 2 : x.plainLyrics ? 1 : 0);
      return score(b) - score(a);
    });

    return items;
  }

  // =========================================================================
  // 2. YouTube Search (Official API Key -> Custom Instance -> Public Mirrors)
  // =========================================================================
  async function searchViaYouTubeApi(query, apiKey, signal) {
    const url =
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=12` +
      `&q=${encodeURIComponent(query)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url, 8000, signal);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const msg = errData?.error?.message || `HTTP ${res.status}`;
      throw new Error(`YouTube Data API error: ${msg}`);
    }
    const data = await res.json();
    const items = (data.items || [])
      .filter((it) => it?.id?.videoId)
      .map((it) => ({
        videoId: it.id.videoId,
        title: decodeHtmlEntities(it.snippet?.title || ""),
        channel: decodeHtmlEntities(it.snippet?.channelTitle || ""),
        durationSec: null,
        thumbnail: `https://i.ytimg.com/vi/${it.id.videoId}/mqdefault.jpg`,
      }));
    return { items, source: "YouTube Data API" };
  }

  async function searchInvidiousInstance(baseUrl, query, signal) {
    const url = `${baseUrl}/api/v1/search?q=${encodeURIComponent(query)}&type=video`;
    const res = await fetchWithTimeout(url, 4500, signal);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("Invalid Invidious response");

    const items = data
      .filter((it) => it && it.type === "video" && isValidVideoId(it.videoId))
      .slice(0, 12)
      .map((it) => ({
        videoId: it.videoId,
        title: it.title || "",
        channel: it.author || "",
        durationSec: Number.isFinite(it.lengthSeconds) ? it.lengthSeconds : null,
        thumbnail: `https://i.ytimg.com/vi/${it.videoId}/mqdefault.jpg`,
      }));
    if (items.length === 0) throw new Error("Empty result");
    return { items, source: new URL(baseUrl).hostname };
  }

  async function searchPipedInstance(baseUrl, query, signal) {
    const url = `${baseUrl}/search?q=${encodeURIComponent(query)}&filter=videos`;
    const res = await fetchWithTimeout(url, 4500, signal);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawItems = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : null;
    if (!rawItems) throw new Error("Invalid Piped response");

    const items = [];
    for (const it of rawItems) {
      const m = String(it?.url || "").match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      const videoId = m ? m[1] : null;
      if (!videoId) continue;
      items.push({
        videoId,
        title: it.title || "",
        channel: it.uploaderName || "",
        durationSec: Number.isFinite(it.duration) && it.duration > 0 ? it.duration : null,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      });
      if (items.length >= 12) break;
    }
    if (items.length === 0) throw new Error("Empty result");
    return { items, source: new URL(baseUrl).hostname };
  }

  async function queryInstance(inst, query, signal) {
    if (inst.type === "piped") {
      return searchPipedInstance(inst.url, query, signal);
    }
    return searchInvidiousInstance(inst.url, query, signal);
  }

  async function discoverPublicInstances(signal) {
    if (discoveredInstances) return discoveredInstances;
    const found = [];

    const tasks = [
      fetchWithTimeout("https://api.invidious.io/instances.json?sort_by=api,health", 2500, signal)
        .then((r) => (r.ok ? r.json() : []))
        .then((arr) => {
          if (!Array.isArray(arr)) return;
          for (const entry of arr) {
            const info = entry?.[1];
            if (info && info.type === "https" && info.api === true && info.uri) {
              found.push({ type: "invidious", url: String(info.uri).replace(/\/+$/, "") });
            }
          }
        })
        .catch(() => {}),
      fetchWithTimeout("https://piped-instances.kavin.rocks/", 2500, signal)
        .then((r) => (r.ok ? r.json() : []))
        .then((arr) => {
          if (!Array.isArray(arr)) return;
          for (const entry of arr) {
            if (entry && entry.api_url && String(entry.api_url).startsWith("https://")) {
              found.push({ type: "piped", url: String(entry.api_url).replace(/\/+$/, "") });
            }
          }
        })
        .catch(() => {}),
    ];

    await Promise.all(tasks);
    discoveredInstances = found;
    return found;
  }

  async function searchYouTube(query, signal) {
    const q = String(query || "").trim();
    if (!q) return { items: [], source: "" };

    const { apiKey, customInstance } = getSavedYouTubeSettings();

    // Tier 1: Official YouTube Data API v3 (if user configured a key)
    if (apiKey) {
      return searchViaYouTubeApi(q, apiKey, signal);
    }

    // Tier 2: Custom user-specified Invidious/Piped instance
    if (customInstance) {
      const normalized = customInstance.startsWith("http") ? customInstance : `https://${customInstance}`;
      try {
        return await Promise.any([
          searchInvidiousInstance(normalized, q, signal),
          searchPipedInstance(normalized, q, signal),
        ]);
      } catch {
        throw new Error(`Custom instance "${normalized}" did not respond with YouTube results.`);
      }
    }

    // Tier 3: Try previously working instance first, then race seed + discovered public instances
    if (cachedWinner) {
      try {
        return await queryInstance(cachedWinner, q, signal);
      } catch (err) {
        if (err && err.name === "AbortError") throw err;
        cachedWinner = null;
      }
    }

    const seen = new Set();
    const candidates = [];
    const addCandidate = (inst) => {
      const key = `${inst.type}:${inst.url}`;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(inst);
      }
    };

    for (const s of SEED_INSTANCES) addCandidate(s);

    // Race first batch of seed instances immediately while also discovering fresh ones
    const raceBatch = async (batch) => {
      const result = await Promise.any(
        batch.map(async (inst) => {
          const r = await queryInstance(inst, q, signal);
          cachedWinner = inst;
          return r;
        })
      );
      return result;
    };

    try {
      return await raceBatch(candidates.slice(0, 5));
    } catch (err) {
      if (signal && signal.aborted) throw err;
    }

    // Try remaining seeds + dynamically discovered instances
    const dynamic = await discoverPublicInstances(signal);
    for (const d of dynamic) addCandidate(d);

    const remaining = candidates.slice(5, 17);
    for (let i = 0; i < remaining.length; i += 4) {
      if (signal && signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      try {
        return await raceBatch(remaining.slice(i, i + 4));
      } catch {
        // Continue to next batch
      }
    }

    throw new Error(
      "Public YouTube search mirrors are currently busy or rate-limited. You can open YouTube directly below or add a free YouTube Data API key in settings."
    );
  }

  // =========================================================================
  // 3. Bilibili Helpers & Optional Proxy Search
  // =========================================================================
  function parseBilibiliInput(input) {
    const s = String(input || "").trim();
    if (!s) return null;

    if (/b23\.tv\//i.test(s)) {
      return { isShortLink: true };
    }

    let bvid = null;
    let aid = null;
    let page = 1;

    const bvMatch = s.match(/\b(BV[0-9A-Za-z]{10})\b/);
    if (bvMatch) bvid = bvMatch[1];

    if (!bvid) {
      const avMatch = s.match(/(?:\/video\/|\b)av(\d+)\b/i);
      if (avMatch) aid = avMatch[1];
    }

    if (!bvid && !aid) return null;

    try {
      const url = new URL(s.startsWith("http") ? s : `https://${s}`);
      const pParam = Number(url.searchParams.get("p") || url.searchParams.get("page"));
      if (Number.isFinite(pParam) && pParam >= 1) page = Math.floor(pParam);
    } catch {
      const pMatch = s.match(/[?&](?:p|page)=(\d+)/i);
      if (pMatch) page = Math.max(1, parseInt(pMatch[1], 10));
    }

    return {
      bvid,
      aid,
      id: bvid || `av${aid}`,
      page,
    };
  }

  function stripHtmlTags(str) {
    return decodeHtmlEntities(String(str || "").replace(/<[^>]+>/g, ""));
  }

  function parseBiliDuration(dur) {
    if (Number.isFinite(dur)) return dur;
    const parts = String(dur || "").split(":").map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }

  async function searchBilibili(query, signal) {
    const q = String(query || "").trim();
    if (!q) return { items: [], needsProxy: false };

    const { biliProxy } = getSavedYouTubeSettings();
    if (!biliProxy) {
      return { items: [], needsProxy: true };
    }

    const endpoint = biliProxy.includes("{q}")
      ? biliProxy.replace(/\{q\}/g, encodeURIComponent(q))
      : `${biliProxy}${biliProxy.includes("?") ? "&" : "?"}keyword=${encodeURIComponent(q)}`;

    const res = await fetchWithTimeout(endpoint, 8000, signal);
    if (!res.ok) throw new Error(`Bilibili proxy returned HTTP ${res.status}`);
    const data = await res.json();
    const rawList = data?.data?.result || data?.result || data?.items || (Array.isArray(data) ? data : []);

    const items = [];
    for (const it of rawList) {
      const bvid = it?.bvid && /^BV[0-9A-Za-z]{10}$/.test(it.bvid) ? it.bvid : null;
      if (!bvid) continue;
      let pic = it.pic || it.thumbnail || "";
      if (pic.startsWith("//")) pic = `https:${pic}`;
      items.push({
        bvid,
        title: stripHtmlTags(it.title || ""),
        author: it.author || it.channel || "",
        durationSec: parseBiliDuration(it.duration),
        thumbnail: pic,
      });
      if (items.length >= 12) break;
    }

    return { items, needsProxy: false };
  }

  global.LrcStudioSearch = {
    searchLrclib,
    searchYouTube,
    searchBilibili,
    parseBilibiliInput,
    getSavedYouTubeSettings,
    saveYouTubeSettings,
  };
})(window);
