/*
    Jellyfin spectator mode (admin only): adds an eye icon on the playing session cards of the
    dashboard and opens a floating player synchronized with that user's playback.
*/

(function () {
  const LOG = "[Spectator]";

  const CFG = {
    syncInterval: 1000,
    userActionWindow: 3000,
    seekThreshold: 5,
    pausedSeekThreshold: 0.5,
    seekCooldown: 4000,
    softSyncThreshold: 1,
    softSyncDeadband: 0.3,
    softSyncRate: 0.05,
    startSeekTolerance: 2,
    ownSeekWindow: 2000,
    ownPauseWindow: 1000,
    activeWithinSeconds: 960,
    apiTimeout: 10000,
    sessionsTimeout: 5000,
    sessionsTtl: 500,
    streamTimeout: 30000,
    scriptTimeout: 15000,
    retryBaseDelay: 2000,
    retryMaxDelay: 30000,
    pollRetryMaxDelay: 8000,
    reportIntervalGuess: 10,
    cardPollInterval: 1000,
    hlsUrl: "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js",
    hlsIntegrity: "sha384-9v3HcdYrO3D+OPDTjZ40RXocgE4GtXVCd3/mCS62JsM93JXgI1afJVuwjFvsu6ni",
    hlsRecoveryAttempts: 3,
    hlsBufferAhead: 30,
    hlsBufferBehind: 30,
    audioBitrate: 192000,
    minW: 320,
    minH: 220,
    qualities: [
      { id: "direct", label: "Original (direct play)", direct: true },
      { id: "original", label: "Original (remux)", videoBitrate: 120000000, maxHeight: null },
      { id: "max", label: "Maximum (40 Mbps)", videoBitrate: 40000000, maxHeight: null, default: true },
      { id: "1080", label: "1080p — 8 Mbps", videoBitrate: 8000000, maxHeight: 1080 },
      { id: "720", label: "720p — 4 Mbps", videoBitrate: 4000000, maxHeight: 720 },
      { id: "480", label: "480p — 1.5 Mbps", videoBitrate: 1500000, maxHeight: 480 },
      { id: "360", label: "360p — 700 kbps", videoBitrate: 700000, maxHeight: 360 }
    ]
  };

  const GEO_KEY = "spectator-geometry";
  const PREFS_KEY = "spectator-prefs";

  const DIRECT_CONTAINERS = {
    mp4: "video/mp4",
    m4v: "video/mp4",
    mov: "video/mp4",
    webm: "video/webm",
    mkv: "video/x-matroska",
    matroska: "video/x-matroska"
  };
  const DIRECT_VIDEO_CODECS = {
    h264: { 8: "avc1.640029" },
    hevc: { 8: "hvc1.1.6.L120.90", 10: "hvc1.2.4.L120.90" },
    vp8: { 8: "vp8" },
    vp9: { 8: "vp09.00.10.08", 10: "vp09.02.10.10" },
    av1: { 8: "av01.0.05M.08", 10: "av01.0.05M.10" }
  };
  const DIRECT_AUDIO_CODECS = { aac: "mp4a.40.2", mp3: "mp3", opus: "opus", vorbis: "vorbis", flac: "flac" };

  const EYE_PATH =
    "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5M12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5m0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3";
  const ICON_MINIMIZE = "M6 19h12v2H6z";
  const ICON_RESTORE =
    "M18 4H6C4.9 4 4 4.9 4 6v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2m0 14H6V6h12z";
  const ICON_CLOSE =
    "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z";
  const ICON_SYNC =
    "M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8m0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4z";

  const STYLE = `
    [data-spectator-btn] { cursor: pointer !important; }
    [data-spectator-btn]:hover { color: var(--mui-palette-primary-main, #00a4dc); }
    .spectator-icon-btn {
      display: grid; place-items: center; width: 32px; height: 32px; padding: 0;
      border: 0; border-radius: 50%; background: transparent; color: #b5b5b5;
      cursor: pointer; transition: background .15s, color .15s;
    }
    .spectator-icon-btn:hover { background: rgba(255,255,255,.14); color: #fff; }
    .spectator-icon-btn:active { background: rgba(255,255,255,.22); }
    .spectator-close-btn:hover { background: #e5484d; color: #fff; }

    #spectator-mode {
      position: fixed; z-index: 999999; box-sizing: border-box; overflow: hidden; min-width: ${CFG.minW}px;
      background: #111; color: #fff; padding: 20px; border-radius: 12px;
      display: flex; flex-direction: column; gap: 12px; font: 14px sans-serif; box-shadow: 0 0 40px #000;
    }
    #spectator-mode [hidden] { display: none !important; }
    #spectator-mode > header {
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      padding-bottom: 12px; border-bottom: 1px solid #2a2a2a;
      cursor: move; touch-action: none; user-select: none;
    }
    #spectator-mode > header > strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #spectator-mode .spectator-btns { display: flex; gap: 4px; flex: none; align-items: center; }
    #spectator-mode video { width: 100%; flex: 1; min-height: 0; background: #000; }
    #spectator-mode video::-webkit-media-controls,
    #spectator-mode video::-webkit-media-controls-enclosure,
    #spectator-mode video::-webkit-media-controls-panel {
      display: flex !important; opacity: 1 !important; visibility: visible !important;
    }
    #spectator-mode .spectator-controls { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; }
    #spectator-mode .spectator-controls label { display: flex; gap: 6px; align-items: center; }
    #spectator-mode .spectator-controls select {
      background: #222; color: #fff; border: 1px solid #444; border-radius: 6px; padding: 4px 8px; max-width: 320px;
    }
    #spectator-mode .spectator-text-btn {
      background: #00a4dc; color: #fff; border: 0; border-radius: 6px; padding: 5px 12px; cursor: pointer;
    }
    #spectator-mode .spectator-text-btn:hover { filter: brightness(1.15); }
    #spectator-mode .spectator-resize {
      position: absolute; right: 0; bottom: 0; width: 22px; height: 22px; cursor: nwse-resize; touch-action: none;
      border-bottom-right-radius: 12px;
      background: linear-gradient(135deg, transparent 50%, #888 50%, #888 58%, transparent 58%, transparent 72%, #888 72%, #888 80%, transparent 80%);
    }

    #spectator-mode.min {
      left: 0 !important; top: auto !important; bottom: 0; width: 100% !important; height: auto !important;
      flex-direction: row; align-items: center; padding: 8px 16px; gap: 16px; border-radius: 12px 12px 0 0;
    }
    #spectator-mode.min > header { display: contents; }
    #spectator-mode.min > header > strong { flex: none; max-width: 35%; order: 0; }
    #spectator-mode.min .spectator-status {
      flex: 1; min-width: 0; order: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    #spectator-mode.min .spectator-btns { order: 2; }
    #spectator-mode.min .spectator-controls, #spectator-mode.min .spectator-resize { display: none; }
    #spectator-mode.min video {
      position: absolute; flex: none; width: 1px; height: 1px; opacity: 0; pointer-events: none;
    }
  `;

  window.__spectator?.destroy?.();

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  const ticksToSec = (t) => (t ?? 0) / 10000000;

  const newRemoteRef = () => ({
    sessionId: null,
    ticks: null,
    paused: null,
    checkIn: null,
    at: 0,
    uncertainty: 0,
    maxSec: Infinity
  });

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }

  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  function el(tag, props, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function svgIcon(pathD, attrs = 'viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"') {
    return `<svg ${attrs}><path d="${pathD}"></path></svg>`;
  }

  function setButtonIcon(btn, pathD, label) {
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = svgIcon(pathD);
  }

  function makeIconButton(pathD, label, extraClass = "") {
    const btn = el("button", { type: "button", className: `spectator-icon-btn ${extraClass}`.trim() });
    setButtonIcon(btn, pathD, label);
    return btn;
  }

  function fill(select, options) {
    select.replaceChildren(...options.map(([text, value, selected]) => new Option(text, value, false, selected)));
  }

  function trackPointer(target, e, onMove, onEnd) {
    target.setPointerCapture(e.pointerId);
    const up = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      onEnd();
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  }

  function waitUntil(cond, cancelled) {
    return new Promise((resolve) => {
      const start = Date.now();
      const tick = () => {
        if (cancelled()) return resolve(false);
        let ok = false;
        try { ok = !!cond(); } catch {}
        if (ok) return resolve(true);
        setTimeout(tick, Date.now() - start < 10000 ? 250 : 2000);
      };
      tick();
    });
  }

  function decideSync({ diff, remotePaused, seeking, ready, sinceSeek, videoPaused, uncertainty = 0 }) {
    const abs = Math.abs(diff);
    const slack = remotePaused ? 0 : uncertainty;
    const seekLimit = (remotePaused ? CFG.pausedSeekThreshold : CFG.seekThreshold) + slack;
    const out = { seek: false, rate: null, play: null };
    if (!seeking && ready) {
      if (abs > seekLimit && sinceSeek > CFG.seekCooldown) out.seek = true;
      if (remotePaused || abs > seekLimit || abs < CFG.softSyncDeadband + slack) out.rate = 1;
      else if (abs > CFG.softSyncThreshold + slack) out.rate = 1 + (diff > 0 ? CFG.softSyncRate : -CFG.softSyncRate);
    }
    if (remotePaused && !videoPaused) out.play = "pause";
    else if (!remotePaused && videoPaused) out.play = "play";
    return out;
  }

  const client = () => window.ApiClient;
  const getToken = () => client()?.accessToken?.() || "";
  const getServerAddress = () => client()?.serverAddress?.() || client()?._serverAddress || "";
  const getUserId = () => client()?.getCurrentUserId?.() || client()?._currentUser?.Id || "";
  const getDeviceId = () => client()?.deviceId?.() || "";
  const authHeader = () => `MediaBrowser Token="${getToken()}"`;

  async function apiFetch(path, { signal, timeout = CFG.apiTimeout, ...options } = {}) {
    const ac = new AbortController();
    const onAbort = () => ac.abort();
    if (signal?.aborted) ac.abort();
    else signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => ac.abort(), timeout);
    try {
      return await fetch(`${getServerAddress()}${path}`, {
        ...options,
        signal: ac.signal,
        headers: {
          ...(getToken() && { Authorization: authHeader() }),
          ...(options.body && { "Content-Type": "application/json" }),
          ...(options.headers || {})
        }
      });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  let sessionsCache = { at: 0, promise: null };

  function fetchSessions() {
    const cache = sessionsCache;
    if (cache.promise && Date.now() - cache.at < CFG.sessionsTtl) return cache.promise;

    const promise = (async () => {
      const sentAt = Date.now();
      const r = await apiFetch(`/Sessions?ActiveWithinSeconds=${CFG.activeWithinSeconds}`, {
        timeout: CFG.sessionsTimeout
      });
      const receivedAt = Date.now();
      if (!r.ok) throw new Error(`sessions fetch failed: ${r.status}`);
      const list = await r.json();
      list.snapshotAt = (sentAt + receivedAt) / 2;
      return list;
    })();

    sessionsCache = { at: Date.now(), promise };
    promise.catch(() => {
      if (sessionsCache.promise === promise) sessionsCache = { at: 0, promise: null };
    });
    return promise;
  }

  function formatItemTitle(item) {
    if (!item.SeriesName) return item.Name;
    const { ParentIndexNumber: season, IndexNumber: episode } = item;
    const code = season != null && episode != null ? `S${season}:E${episode} - ` : "";
    return `${item.SeriesName} — ${code}${item.Name}`;
  }

  const trackLabel = (s) => s.DisplayTitle || s.Title || s.Language || `Track ${s.Index}`;
  const byIndex = (streams, index) => streams.find((s) => s.Index === index);

  let hlsPromise = null;
  async function loadHls() {
    if (!window.Hls) {
      hlsPromise ??= new Promise((resolve, reject) => {
        const script = el("script", {
          src: CFG.hlsUrl,
          ...(CFG.hlsIntegrity && { integrity: CFG.hlsIntegrity, crossOrigin: "anonymous" })
        });
        const fail = (message) => {
          clearTimeout(timer);
          script.remove();
          hlsPromise = null;
          reject(new Error(message));
        };
        const timer = setTimeout(() => fail("Timed out while loading hls.js"), CFG.scriptTimeout);
        script.onload = () => { clearTimeout(timer); resolve(); };
        script.onerror = () => fail("Failed to load hls.js (CSP, SRI or network issue?)");
        document.head.appendChild(script);
      });
      await hlsPromise;
    }
    return window.Hls?.isSupported() ? window.Hls : null;
  }

  function directPlayVerdict(source, tracks) {
    const streams = source.MediaStreams ?? [];
    const mimes = String(source.Container ?? "")
      .toLowerCase()
      .split(",")
      .map((c) => DIRECT_CONTAINERS[c.trim()])
      .filter(Boolean);
    if (!mimes.length) return `container ${source.Container}`;

    const videoStream = streams.find((s) => s.Type === "Video");
    if (!videoStream) return "no video stream";
    const depth = videoStream.BitDepth >= 10 ? 10 : 8;
    const videoCodec = DIRECT_VIDEO_CODECS[String(videoStream.Codec).toLowerCase()]?.[depth];
    if (!videoCodec) return `video codec ${videoStream.Codec}${depth > 8 ? " 10-bit" : ""}`;
    let codecs = videoCodec;

    if (tracks.audio) {
      const audioCodec = DIRECT_AUDIO_CODECS[String(tracks.audio.Codec).toLowerCase()];
      if (!audioCodec) return `audio codec ${tracks.audio.Codec}`;
      if (streams.find((s) => s.Type === "Audio")?.Index !== tracks.audio.Index) return "audio track";
      codecs += `, ${audioCodec}`;
    }
    if (tracks.subtitle) return "subtitles burned in by the server";

    const probe = document.createElement("video");
    const probeMimes = mimes.includes("video/x-matroska") ? [...mimes, "video/mp4", "video/webm"] : mimes;
    if (!probeMimes.some((m) => probe.canPlayType(`${m}; codecs="${codecs}"`))) return "not supported by this browser";
    return null;
  }

  function buildDirectUrl(itemId, source) {
    const url = new URL(`${getServerAddress()}/Videos/${itemId}/stream`);
    const params = {
      static: "true",
      MediaSourceId: source.Id,
      DeviceId: getDeviceId(),
      api_key: getToken(),
      ...(source.ETag && { Tag: source.ETag })
    };
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    return url;
  }

  function ensureStyleTag() {
    if (document.getElementById("spectator-style")) return;
    document.head.appendChild(el("style", { id: "spectator-style", textContent: STYLE }));
  }

  function createPanel(targetUser) {
    const closeBtn = makeIconButton(ICON_CLOSE, "Close", "spectator-close-btn");
    const minBtn = makeIconButton(ICON_MINIMIZE, "Minimize");
    const resyncBtn = makeIconButton(ICON_SYNC, `Resync with ${targetUser}`);
    const unmuteBtn = el("button", { type: "button", className: "spectator-text-btn", textContent: "Unmute", hidden: true });
    const header = el(
      "header",
      {},
      el("strong", { textContent: `Spectator mode — ${targetUser}` }),
      el("div", { className: "spectator-btns" }, unmuteBtn, resyncBtn, minBtn, closeBtn)
    );
    const status = el("div", { className: "spectator-status", textContent: "Looking for active playback..." });
    status.setAttribute("aria-live", "polite");
    const video = el("video", { controls: true, autoplay: true, playsInline: true });
    const controls = el("div", { className: "spectator-controls" });
    const resizeHandle = el("div", { className: "spectator-resize", title: "Resize" });

    const makeSelect = (labelText) => {
      const select = el("select", { disabled: true });
      controls.append(el("label", {}, el("span", { textContent: labelText }), select));
      return select;
    };
    const sessionSel = makeSelect("Session");
    sessionSel.parentElement.hidden = true;
    const audioSel = makeSelect("Audio");
    const subSel = makeSelect("Subtitles");
    const qualitySel = makeSelect("Quality");
    fill(qualitySel, CFG.qualities.map((q, i) => [q.label, i, false]));
    qualitySel.disabled = false;

    const followBox = el("input", { type: "checkbox", checked: true });
    controls.append(el("label", {}, followBox, el("span", { textContent: "Follow" })));

    const panel = el("div", { id: "spectator-mode" }, header, status, controls, video, resizeHandle);
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", `Spectator mode — ${targetUser}`);
    document.body.appendChild(panel);

    const clampGeo = (g) => {
      const width = clamp(g.width, CFG.minW, window.innerWidth);
      const height = clamp(g.height, CFG.minH, window.innerHeight);
      return {
        width,
        height,
        left: clamp(g.left, 0, window.innerWidth - width),
        top: clamp(g.top, 0, window.innerHeight - height)
      };
    };
    const defaultGeo = () => {
      const width = Math.round(window.innerWidth * 0.9);
      const height = Math.round(window.innerHeight * 0.9);
      return {
        width,
        height,
        left: Math.round((window.innerWidth - width) / 2),
        top: Math.round((window.innerHeight - height) / 2)
      };
    };

    let geo = readJson(GEO_KEY);
    if (!geo || ![geo.left, geo.top, geo.width, geo.height].every(Number.isFinite)) geo = defaultGeo();
    geo = clampGeo(geo);

    let minimized = false;
    const applyGeo = () => {
      Object.assign(panel.style, {
        left: `${geo.left}px`,
        top: `${geo.top}px`,
        width: `${geo.width}px`,
        height: `${geo.height}px`
      });
    };
    const saveGeo = () => writeJson(GEO_KEY, geo);
    applyGeo();

    header.addEventListener("pointerdown", (e) => {
      if (minimized || e.button !== 0 || e.target.closest("button")) return;
      const [sx, sy, ol, ot] = [e.clientX, e.clientY, geo.left, geo.top];
      trackPointer(header, e, (ev) => {
        geo.left = clamp(ol + ev.clientX - sx, 0, window.innerWidth - panel.offsetWidth);
        geo.top = clamp(ot + ev.clientY - sy, 0, window.innerHeight - panel.offsetHeight);
        applyGeo();
      }, saveGeo);
    });

    resizeHandle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const [sx, sy, ow, oh] = [e.clientX, e.clientY, geo.width, geo.height];
      trackPointer(resizeHandle, e, (ev) => {
        geo.width = clamp(ow + ev.clientX - sx, CFG.minW, window.innerWidth - geo.left);
        geo.height = clamp(oh + ev.clientY - sy, CFG.minH, window.innerHeight - geo.top);
        applyGeo();
      }, saveGeo);
    });

    minBtn.onclick = () => {
      minimized = !minimized;
      panel.classList.toggle("min", minimized);
      setButtonIcon(minBtn, minimized ? ICON_RESTORE : ICON_MINIMIZE, minimized ? "Restore" : "Minimize");
      if (!minimized) geo = clampGeo(geo);
      applyGeo();
    };

    const onResize = () => { geo = clampGeo(geo); applyGeo(); };
    window.addEventListener("resize", onResize);

    return {
      video,
      status,
      sessionSel,
      audioSel,
      subSel,
      qualitySel,
      followBox,
      unmuteBtn,
      closeBtn,
      resyncBtn,
      destroy() {
        window.removeEventListener("resize", onResize);
        panel.remove();
      }
    };
  }

  function createPlayer(ui, targetUser, cardText) {
    const { video, status, sessionSel, audioSel, subSel, qualitySel, followBox, unmuteBtn } = ui;

    const prefs = readJson(PREFS_KEY) ?? {};
    const defaultQualityIndex = Math.max(0, CFG.qualities.findIndex((q) => q.default));
    const savedQualityIndex = CFG.qualities.findIndex((q) => q.id === prefs.quality);
    let qualityIndex = savedQualityIndex >= 0 ? savedQualityIndex : defaultQualityIndex;
    const quality = () => CFG.qualities[qualityIndex];
    const effectiveQuality = () => {
      const q = quality();
      return q.direct ? CFG.qualities[defaultQualityIndex] : q;
    };
    qualitySel.value = qualityIndex;
    if (Number.isFinite(prefs.volume)) video.volume = clamp(prefs.volume, 0, 1);
    const savePrefs = () => writeJson(PREFS_KEY, { quality: quality().id, volume: video.volume });

    let disposed = false;
    let syncing = false;
    let run = new AbortController();
    let hls = null;
    let playSessionId = null;
    let lastKey = null;
    let lastSession = null;
    let lastSeek = 0;
    let seekTarget = null;
    let remoteRef = newRemoteRef();
    let lastSnapshotAt = 0;
    let loadedItemId = null;
    let chosen = { audio: null, subtitle: undefined };
    let lockedSessionId = null;
    let sessionListKey = "";
    let failCount = 0;
    let pollFailCount = 0;
    let nextRetryAt = 0;
    let title = "";
    let deviceNote = "";
    let userNote = "";
    let modeNote = "";
    let follow = true;
    let ownSeekUntil = 0;
    let userActionUntil = 0;
    let ownPauseUntil = 0;

    const refreshMuteUi = () => { unmuteBtn.hidden = !video.muted; };
    video.addEventListener("volumechange", () => { savePrefs(); refreshMuteUi(); });
    refreshMuteUi();

    const refreshStatus = (diff) => {
      const drift = diff == null ? "" : ` (${diff >= 0 ? "+" : "-"}${Math.abs(diff).toFixed(1)}s)`;
      const notes = [deviceNote, userNote, modeNote, !follow && "free mode", video.muted && "muted"].filter(Boolean);
      status.textContent = `${title}${drift}${notes.length ? ` · ${notes.join(" · ")}` : ""}`;
    };

    const setFollow = (value) => {
      follow = value;
      followBox.checked = value;
      if (!value) video.playbackRate = 1;
      refreshStatus(null);
    };

    const seekTo = (seconds, reason = "") => {
      console.debug(LOG, "seek", {
        reason,
        to: Number(seconds.toFixed(1)),
        from: Number(video.currentTime.toFixed(1)),
        anchorAge: remoteRef.at ? Number(((Date.now() - remoteRef.at) / 1000).toFixed(1)) : null,
        uncertainty: Number(remoteRef.uncertainty.toFixed(1))
      });
      ownSeekUntil = Date.now() + CFG.ownSeekWindow;
      seekTarget = seconds;
      video.currentTime = seconds;
      lastSeek = Date.now();
    };

    const pauseOwn = () => {
      ownPauseUntil = Date.now() + CFG.ownPauseWindow;
      video.pause();
    };

    const stopTranscode = (keepalive = false) => {
      if (!playSessionId) return;
      const id = playSessionId;
      playSessionId = null;
      apiFetch(
        `/Videos/ActiveEncodings?deviceId=${encodeURIComponent(getDeviceId())}&playSessionId=${encodeURIComponent(id)}`,
        { method: "DELETE", keepalive }
      ).catch(() => {});
    };

    const teardownStream = () => {
      lastKey = null;
      seekTarget = null;
      hls?.destroy();
      hls = null;
      pauseOwn();
      video.querySelectorAll("track").forEach((t) => t.remove());
      video.removeAttribute("src");
      video.load();
      stopTranscode();
    };

    const resetRemote = () => {
      remoteRef = newRemoteRef();
      lastSnapshotAt = 0;
    };

    const unload = () => {
      teardownStream();
      resetRemote();
      loadedItemId = null;
    };

    const fail = (message) => {
      lastKey = null;
      failCount += 1;
      const delay = Math.min(CFG.retryMaxDelay, CFG.retryBaseDelay * 2 ** (failCount - 1));
      nextRetryAt = Date.now() + delay;
      status.textContent = `${message} (retrying in ${Math.round(delay / 1000)}s)`;
    };

    const pollFailed = (message) => {
      pollFailCount += 1;
      const delay = Math.min(CFG.pollRetryMaxDelay, CFG.retryBaseDelay * 2 ** (pollFailCount - 1));
      nextRetryAt = Date.now() + delay;
      status.textContent = `${message} (retrying in ${Math.round(delay / 1000)}s)`;
    };

    async function safePlay() {
      ownPauseUntil = Date.now() + CFG.ownPauseWindow;
      try {
        await video.play();
      } catch (e) {
        if (e.name === "NotAllowedError") {
          video.muted = true;
          await video.play().catch(() => {});
        } else if (e.name !== "AbortError") {
          throw e;
        }
      }
    }

    function updateSessionSelect(playing) {
      const key = `${playing.map((s) => s.Id).join(",")}|${lockedSessionId}`;
      if (key === sessionListKey) return;
      sessionListKey = key;
      const options = playing.map((s) => [
        `${s.DeviceName ?? "?"} · ${s.Client ?? ""} — ${s.NowPlayingItem?.Name ?? ""}`,
        s.Id,
        s.Id === lockedSessionId
      ]);
      if (!playing.some((s) => s.Id === lockedSessionId)) options.unshift(["—", "", true]);
      fill(sessionSel, options);
      sessionSel.disabled = !(playing.length > 1 || (playing.length === 1 && playing[0].Id !== lockedSessionId));
      sessionSel.parentElement.hidden = sessionSel.disabled;
    }

    async function getSession() {
      const sessions = await fetchSessions();
      const snapshotAt = sessions.snapshotAt ?? Date.now();
      const playing = sessions.filter((s) => s.UserName === targetUser && s.NowPlayingItem);

      let session = null;
      if (lockedSessionId) {
        const locked = sessions.find((s) => s.Id === lockedSessionId);
        if (locked) session = locked.NowPlayingItem ? locked : null;
        else lockedSessionId = null;
      }
      if (!session && !lockedSessionId) {
        const matches = playing
          .filter((s) => s.DeviceName && cardText.includes(s.DeviceName))
          .sort((a, b) => b.DeviceName.length - a.DeviceName.length);
        session = matches[0] ?? playing[0] ?? null;
        if (session) lockedSessionId = session.Id;
      }
      updateSessionSelect(playing);
      return { session, snapshotAt };
    }

    function observeRemote(session, snapshotAt) {
      const state = session.PlayState ?? {};
      const ticks = state.PositionTicks ?? 0;
      const paused = !!state.IsPaused;
      const checkIn = session.LastPlaybackCheckIn ?? null;
      const sameSession = remoteRef.sessionId === session.Id;

      if (sameSession && snapshotAt <= lastSnapshotAt) return;
      const previous = sameSession ? lastSnapshotAt : 0;
      lastSnapshotAt = snapshotAt;

      if (
        sameSession &&
        ticks === remoteRef.ticks &&
        paused === remoteRef.paused &&
        checkIn === remoteRef.checkIn
      ) return;

      const gap = previous ? snapshotAt - previous : Infinity;
      const windowMs = Math.min(gap, CFG.reportIntervalGuess * 1000);
      remoteRef = {
        sessionId: session.Id,
        ticks,
        paused,
        checkIn,
        at: snapshotAt - windowMs / 2,
        uncertainty: windowMs / 2000,
        maxSec: ticksToSec(session.NowPlayingItem?.RunTimeTicks) || Infinity
      };
    }

    function remotePosition(now = Date.now()) {
      if (remoteRef.ticks == null) return 0;
      const pos = ticksToSec(remoteRef.ticks);
      if (remoteRef.paused) return pos;
      return Math.min(pos + Math.max(0, now - remoteRef.at) / 1000, remoteRef.maxSec);
    }

    function keyOf(session) {
      const p = session.PlayState ?? {};
      return [
        session.NowPlayingItem.Id,
        p.MediaSourceId ?? "",
        chosen.audio == null ? (p.AudioStreamIndex ?? -1) : "-",
        chosen.subtitle === undefined ? (p.SubtitleStreamIndex ?? -1) : "-"
      ].join(":");
    }

    function pickTracks(streams, session) {
      const p = session.PlayState ?? {};
      const audioStreams = streams.filter((s) => s.Type === "Audio");
      const subStreams = streams.filter((s) => s.Type === "Subtitle");

      const audio =
        (chosen.audio != null ? byIndex(audioStreams, chosen.audio) : null) ??
        byIndex(audioStreams, p.AudioStreamIndex) ??
        audioStreams.find((s) => s.IsDefault) ??
        audioStreams[0];

      const subtitle =
        chosen.subtitle !== undefined
          ? byIndex(subStreams, chosen.subtitle)
          : p.SubtitleStreamIndex >= 0
            ? byIndex(subStreams, p.SubtitleStreamIndex)
            : undefined;

      fill(audioSel, [
        [`Like user — ${audio ? trackLabel(audio) : "?"}`, "auto", chosen.audio == null],
        ...audioStreams.map((s) => [trackLabel(s), s.Index, chosen.audio === s.Index])
      ]);
      fill(subSel, [
        [`Like user — ${subtitle ? trackLabel(subtitle) : "None"}`, "auto", chosen.subtitle === undefined],
        ["None", -1, chosen.subtitle === -1],
        ...subStreams.map((s) => [trackLabel(s), s.Index, chosen.subtitle === s.Index])
      ]);
      audioSel.disabled = audioStreams.length < 2;
      subSel.disabled = false;

      return { audio, subtitle };
    }

    function buildStreamUrl(itemId, source, info, { audio, subtitle }) {
      const q = effectiveQuality();
      const url = new URL(`${getServerAddress()}/Videos/${itemId}/master.m3u8`);
      const params = {
        MediaSourceId: source.Id,
        PlaySessionId: info.PlaySessionId,
        DeviceId: getDeviceId(),
        VideoCodec: "h264",
        AudioCodec: "aac",
        TranscodingMaxAudioChannels: "2",
        VideoBitRate: q.videoBitrate,
        AudioBitRate: CFG.audioBitrate,
        MaxStreamingBitrate: q.videoBitrate + CFG.audioBitrate,
        ...(q.maxHeight && { MaxHeight: q.maxHeight }),
        ...(audio && { AudioStreamIndex: audio.Index }),
        ...(subtitle && { SubtitleStreamIndex: subtitle.Index, SubtitleMethod: "Encode" })
      };
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      return url;
    }

    function attachStream(url, Hls, startPosition, signal) {
      const ac = new AbortController();

      const ready = new Promise((resolve, reject) => {
        let started = false;
        const timer = setTimeout(() => reject(new Error("Timed out while loading the stream")), CFG.streamTimeout);
        ac.signal.addEventListener("abort", () => clearTimeout(timer));

        if (signal.aborted) return reject(new Error("Cancelled"));
        signal.addEventListener("abort", () => reject(new Error("Cancelled")), { once: true, signal: ac.signal });

        const once = { once: true, signal: ac.signal };
        video.addEventListener("loadedmetadata", () => { started = true; resolve(); }, once);
        video.addEventListener("error", () => reject(new Error("Video stream failed to load")), once);

        if (!Hls) return;

        let recoveries = 0;
        hls = new Hls({
          startPosition,
          maxBufferLength: CFG.hlsBufferAhead,
          maxMaxBufferLength: CFG.hlsBufferAhead * 2,
          backBufferLength: CFG.hlsBufferBehind,
          xhrSetup: (xhr) => xhr.setRequestHeader("Authorization", authHeader())
        });
        hls.on(Hls.Events.FRAG_LOADED, () => { recoveries = 0; });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (!data.fatal) return;
          if (recoveries < CFG.hlsRecoveryAttempts) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) { recoveries++; return hls?.startLoad(); }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) { recoveries++; return hls?.recoverMediaError(); }
          }
          const code = data.response?.code ? ` (HTTP ${data.response.code})` : "";
          const msg = `HLS error: ${data.details}${code}`;
          console.error(LOG, msg, data);
          if (started) fail(msg);
          else reject(new Error(msg));
        });
        hls.loadSource(url.toString());
        hls.attachMedia(video);
      });

      const cleanup = () => ac.abort();
      ready.then(cleanup, cleanup);

      if (!Hls) video.src = url.toString();
      return ready;
    }

    async function startPlayback(session, signal) {
      const stale = () => disposed || signal.aborted;
      const item = session.NowPlayingItem;
      const itemId = item.Id;
      const mediaSourceId = session.PlayState?.MediaSourceId;
      status.textContent = `Preparing: ${formatItemTitle(item)}`;

      const response = await apiFetch(`/Items/${itemId}/PlaybackInfo`, {
        method: "POST",
        signal,
        body: JSON.stringify({
          UserId: getUserId(),
          MediaSourceId: mediaSourceId,
          EnableDirectPlay: false,
          EnableDirectStream: false,
          EnableTranscoding: true,
          AllowVideoStreamCopy: true,
          AllowAudioStreamCopy: true,
          MaxStreamingBitrate: effectiveQuality().videoBitrate + CFG.audioBitrate
        })
      });
      if (stale()) return;
      if (!response.ok) throw new Error(`PlaybackInfo ${response.status}: ${await response.text()}`);

      const info = await response.json();
      if (stale()) return;
      const source = info.MediaSources.find((s) => s.Id === mediaSourceId) ?? info.MediaSources[0];

      if (itemId !== loadedItemId) {
        chosen = { audio: null, subtitle: undefined };
        loadedItemId = itemId;
      }
      const tracks = pickTracks(source.MediaStreams ?? [], session);

      let direct = false;
      modeNote = "";
      if (quality().direct) {
        const reason = directPlayVerdict(source, tracks);
        if (reason) modeNote = `Original unavailable: ${reason}`;
        else direct = true;
      }

      if (direct) {
        teardownStream();
        ownSeekUntil = Date.now() + CFG.ownSeekWindow;
        try {
          await attachStream(buildDirectUrl(itemId, source), null, 0, signal);
          modeNote = "direct play";
        } catch (e) {
          if (stale()) return;
          console.error(LOG, "direct play failed, falling back to transcoding", e);
          modeNote = "Original failed to load";
          direct = false;
        }
      }

      if (!direct) {
        const url = buildStreamUrl(itemId, source, info, tracks);
        const Hls = await loadHls();
        if (stale()) return;
        if (!Hls) throw new Error("HLS (MSE) is not supported by this browser");

        teardownStream();
        playSessionId = info.PlaySessionId;
        ownSeekUntil = Date.now() + CFG.ownSeekWindow;
        await attachStream(url, Hls, Math.max(0, remotePosition()), signal);
      }
      if (stale()) return;

      const target = remotePosition();
      if (Math.abs(video.currentTime - target) > CFG.startSeekTolerance) seekTo(target, "start");
      lastSeek = Date.now();

      if (session.PlayState?.IsPaused) pauseOwn();
      else await safePlay();
      if (stale()) return;

      lastKey = keyOf(session);
      failCount = 0;
      nextRetryAt = 0;
      title = formatItemTitle(item);
      refreshStatus(null);
    }

    async function synchronize() {
      if (disposed || syncing || Date.now() < nextRetryAt) return;
      syncing = true;
      const { signal } = run;
      try {
        let polled;
        try {
          polled = await getSession();
        } catch (error) {
          if (disposed || signal.aborted) return;
          console.error(LOG, "sessions poll failed", error);
          pollFailed(`Error: ${error.message}`);
          return;
        }
        if (disposed || signal.aborted) return;
        pollFailCount = 0;

        const { session, snapshotAt } = polled;
        lastSession = session ?? null;
        const item = session?.NowPlayingItem;

        if (!item || item.MediaType !== "Video") {
          status.textContent = item
            ? `Not a video (${item.MediaType || "unknown"}): ${formatItemTitle(item)}`
            : "No active playback";
          if (lastKey) unload();
          return;
        }

        title = formatItemTitle(item);
        deviceNote = session.DeviceName ?? "";
        const method = session.PlayState?.PlayMethod;
        const reasons = [].concat(session.TranscodingInfo?.TranscodeReasons ?? []);
        userNote = method ? `user: ${method}${method === "Transcode" && reasons.length ? ` (${reasons.join(", ")})` : ""}` : "";

        const newKey = keyOf(session) !== lastKey;
        if (newKey && item.Id !== loadedItemId) resetRemote();
        observeRemote(session, snapshotAt);

        if (newKey) {
          await startPlayback(session, signal);
          return;
        }

        const remote = remotePosition();
        const diff = remote - video.currentTime;
        const remotePaused = !!session.PlayState?.IsPaused;

        if (follow) {
          const d = decideSync({
            diff,
            remotePaused,
            seeking: video.seeking,
            ready: video.readyState >= 2,
            sinceSeek: Date.now() - lastSeek,
            videoPaused: video.paused,
            uncertainty: remoteRef.uncertainty
          });
          if (d.seek) seekTo(remote, `drift ${diff >= 0 ? "+" : "-"}${Math.abs(diff).toFixed(1)}s`);
          if (d.rate != null) video.playbackRate = d.rate;
          if (d.play === "pause") pauseOwn();
          else if (d.play === "play" && !video.ended) await safePlay();
        }
        refreshStatus(diff);
      } catch (error) {
        if (disposed || signal.aborted) return;
        console.error(LOG, error);
        fail(`Error: ${error.message}`);
      } finally {
        syncing = false;
        if (!disposed && signal.aborted) setTimeout(synchronize, 0);
      }
    }

    const restartStream = () => {
      run.abort();
      run = new AbortController();
      lastKey = null;
      failCount = 0;
      pollFailCount = 0;
      nextRetryAt = 0;
      status.textContent = "Reloading stream...";
      synchronize();
    };

    const resync = () => {
      setFollow(true);
      if (!lastKey || !lastSession?.NowPlayingItem) return;
      seekTo(remotePosition(), "manual resync");
    };

    const markUserAction = () => { userActionUntil = Date.now() + CFG.userActionWindow; };
    video.addEventListener("pointerdown", markUserAction);
    video.addEventListener("pointerup", markUserAction);
    video.addEventListener("keydown", markUserAction);
    video.addEventListener("seeked", () => {
      lastSeek = Date.now();
      if (seekTarget != null) {
        const landed = video.currentTime;
        if (Math.abs(landed - seekTarget) > CFG.startSeekTolerance) {
          console.warn(LOG, "seek landed off target", {
            target: Number(seekTarget.toFixed(1)),
            landed: Number(landed.toFixed(1))
          });
        }
        seekTarget = null;
      }
    });
    video.addEventListener("seeking", () => {
      if (Date.now() < ownSeekUntil) { ownSeekUntil = 0; return; }
      if (lastKey && follow && Date.now() < userActionUntil) setFollow(false);
    });
    video.addEventListener("pause", () => {
      if (lastKey && follow && !video.ended && Date.now() >= ownPauseUntil && !lastSession?.PlayState?.IsPaused) {
        setFollow(false);
      }
    });
    video.addEventListener("play", () => {
      if (lastKey && follow && Date.now() >= ownPauseUntil && lastSession?.PlayState?.IsPaused) setFollow(false);
    });
    video.addEventListener("error", () => { if (lastKey && !disposed) fail("Video playback error"); });

    audioSel.onchange = () => {
      chosen.audio = audioSel.value === "auto" ? null : Number(audioSel.value);
      restartStream();
    };
    subSel.onchange = () => {
      chosen.subtitle = subSel.value === "auto" ? undefined : Number(subSel.value);
      restartStream();
    };
    qualitySel.onchange = () => { qualityIndex = Number(qualitySel.value); savePrefs(); restartStream(); };
    sessionSel.onchange = () => {
      if (!sessionSel.value) return;
      lockedSessionId = sessionSel.value;
      sessionListKey = "";
      chosen = { audio: null, subtitle: undefined };
      restartStream();
    };
    followBox.onchange = () => { if (followBox.checked) resync(); else setFollow(false); };
    unmuteBtn.onclick = () => { video.muted = false; };
    ui.resyncBtn.onclick = resync;

    const onUnload = () => stopTranscode(true);
    window.addEventListener("pagehide", onUnload);
    window.addEventListener("beforeunload", onUnload);

    synchronize();
    const timer = setInterval(synchronize, CFG.syncInterval);

    return {
      dispose() {
        disposed = true;
        run.abort();
        clearInterval(timer);
        window.removeEventListener("pagehide", onUnload);
        window.removeEventListener("beforeunload", onUnload);
        teardownStream();
      }
    };
  }

  let current = null;

  function closeSpectator() {
    current?.dispose();
    current = null;
  }

  function openSpectator(targetUser, cardText = "") {
    closeSpectator();
    ensureStyleTag();
    console.debug(LOG, "open for", targetUser);

    const ui = createPanel(targetUser);
    const player = createPlayer(ui, targetUser, cardText);
    ui.closeBtn.onclick = closeSpectator;

    current = {
      dispose() {
        player.dispose();
        ui.destroy();
      }
    };
  }

  const onDashboard = () => /dashboard/i.test(location.hash);

  let knownUsers = [];
  let usersFetchedAt = 0;
  let emptyTicks = 0;

  async function refreshUsers() {
    if (Date.now() - usersFetchedAt < 5000) return;
    usersFetchedAt = Date.now();
    try {
      knownUsers = [...new Set((await fetchSessions()).map((s) => s.UserName).filter(Boolean))];
    } catch {}
  }

  function resolveUser(card) {
    const direct = card.lastElementChild?.textContent?.trim();
    if (!direct || !knownUsers.length || knownUsers.includes(direct)) return direct;
    const text = card.textContent || "";
    return knownUsers.filter((u) => text.includes(u)).sort((a, b) => b.length - a.length)[0] ?? direct;
  }

  function enhanceCards() {
    const cards = document.querySelectorAll(".MuiCard-root");
    if (!cards.length) {
      if (++emptyTicks === 15) console.warn(LOG, "no MUI card detected on the dashboard (selectors may be outdated)");
      return;
    }
    emptyTicks = 0;

    cards.forEach((card) => {
      const playing = card.querySelector(".MuiLinearProgress-root");
      const actions = card.querySelector(".MuiCardActions-root > .MuiStack-root");
      const existing = card.querySelector("[data-spectator-btn]");

      if (!playing || !actions) return existing?.remove();
      if (existing) return;

      const user = resolveUser(card);
      if (!user) return;

      const model = actions.querySelector("button");
      const svgClass = model?.querySelector("svg")?.getAttribute("class") ?? "";
      const btn = el("button", {
        type: "button",
        className: model?.className ?? "",
        tabIndex: 0,
        title: "Spectator mode",
        innerHTML: svgIcon(
          EYE_PATH,
          `class="${svgClass}" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="VisibilityIcon"`
        ),
        onclick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          openSpectator(user, card.textContent || "");
        }
      });
      btn.setAttribute("aria-label", "Spectator mode");
      btn.dataset.spectatorBtn = "1";

      actions.insertBefore(btn, actions.lastElementChild);
      console.debug(LOG, "button added for", user);
    });
  }

  async function init() {
    console.debug(LOG, "init");

    let destroyed = false;
    let cardTimer = null;

    window.__spectator = {
      open: openSpectator,
      close: closeSpectator,
      destroy() {
        destroyed = true;
        clearInterval(cardTimer);
        closeSpectator();
        document.querySelectorAll("[data-spectator-btn]").forEach((b) => b.remove());
        document.getElementById("spectator-style")?.remove();
        delete window.__spectator;
      }
    };

    try {
      if (!(await waitUntil(() => client() && getToken() && getUserId(), () => destroyed))) return;

      let me = null;
      try { me = await client().getCurrentUser(); } catch {}
      if (destroyed) return;
      if (!me?.Policy?.IsAdministrator) {
        console.debug(LOG, "not an administrator, inactive");
        return;
      }

      ensureStyleTag();
      const tick = () => {
        if (!onDashboard()) { emptyTicks = 0; return; }
        refreshUsers();
        enhanceCards();
      };
      cardTimer = setInterval(tick, CFG.cardPollInterval);
      tick();
    } catch (e) {
      console.error(LOG, "error:", e);
    }
  }

  init();
})();