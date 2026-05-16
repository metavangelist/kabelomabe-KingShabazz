const desktop = document.getElementById("desktop");
const iconLayer = document.getElementById("iconLayer");
const icons = [...document.querySelectorAll(".desktop-icon")];
const clock = document.getElementById("clock");
const dockFinder = document.getElementById("dockFinder");
const dockInstagram = document.getElementById("dockInstagram");
const dockGmail = document.getElementById("dockGmail");
const dockNotes = document.getElementById("dockNotes");
const dockSpotify = document.getElementById("dockSpotify");

const GRID_X = 124;
const GRID_Y = 122;
const EDGE_PADDING = 16;
const MENU_HEIGHT = 0;
const DOCK_HEIGHT = 118;
const OPEN_DELAY_MS = 220;
const ICON_LAYOUT_STORAGE_KEY = "king-shabazz-icon-layout-v1";
const ICON_LOCKED_LAYOUT_KEY = "king-shabazz-locked-layout-v1";
const ICON_LAYOUT_COOKIE_KEY = "king_shabazz_icon_layout_v1";
const ICON_LAYOUT_WINDOW_NAME_PREFIX = "KING_SHABAZZ_LAYOUT::";
const ICON_LAYOUT_HASH_PREFIX = "layout=";
const ICON_LAYOUT_AUTHOR_DRAFT_KEY = "king-shabazz-layout-author-draft-v1";

let iconDragState = null;
let windowDragState = null;
let clickTimer = null;
let nextWindowZ = 80;
let windowSpawnOffset = 0;
const homeIconLayout = new Map();
// Authoritative home layout from user-arranged export.
// Folder positions only; image/video icons use an auto grid in buildDefaultLayout().
const DEFAULT_ICON_LAYOUT = {
  IMAGES: { x: 42, y: 58 },
  PIOUSRADIO: { x: 42, y: 178 },
  "PitchDeck For Shelflife": { x: 42, y: 298 },
  "IMG_9913.jpg": { x: 375, y: 168 },
  "IMG_9914.jpg": { x: 658, y: 248 },
  "IMG_9931.JPG": { x: 782, y: 258 },
  "a025323857f57aa0890c736661a01135.jpg": { x: 485, y: 86 },
  "c0bc78e087487f9860dd84bd90865692.webp": { x: 890, y: 168 },
};
const DEFAULT_ICON_MIN_GAP_X = 96;
const DEFAULT_ICON_MIN_GAP_Y = 88;

function isLayoutAuthoringMode() {
  try {
    return new URLSearchParams(window.location.search).get("layout") === "author";
  } catch (_e) {
    return false;
  }
}

function loadAuthorLayoutDraft() {
  if (!isLayoutAuthoringMode()) return null;
  try {
    const raw = window.localStorage.getItem(ICON_LAYOUT_AUTHOR_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const normalized = normalizeSavedLayout(parsed);
    if (normalized?.byName && Object.keys(normalized.byName).length > 0) return normalized;
  } catch (_e) {
    // ignore
  }
  return null;
}

function formatDefaultLayoutCode() {
  const { byName } = exportCurrentLayout();
  const keyToJs = (k) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k));
  const body = icons
    .map((icon) => {
      const name = icon.dataset.name || "";
      const pos = byName[name];
      if (!pos) return null;
      return `  ${keyToJs(name)}: { x: ${pos.x}, y: ${pos.y} }`;
    })
    .filter(Boolean);
  return `// paste over DEFAULT_ICON_LAYOUT in script.js
const DEFAULT_ICON_LAYOUT = {
${body.join(",\n")},
};`;
}

async function copyDefaultLayoutToClipboard() {
  const text = formatDefaultLayoutCode();
  try {
    await navigator.clipboard.writeText(text);
    window.alert("Copied. Replace the DEFAULT_ICON_LAYOUT block in script.js with the clipboard text.");
  } catch (_e) {
    window.prompt("Copy this text (Ctrl/Cmd+C):", text);
  }
}

function initLayoutAuthoringUI() {
  const bar = document.createElement("div");
  bar.setAttribute("role", "status");
  bar.setAttribute("aria-label", "Layout authoring");
  bar.style.cssText =
    "position:fixed;z-index:9999;left:12px;bottom:128px;max-width:min(92vw,360px);padding:10px 12px;font:12px/1.4 system-ui,-apple-system,sans-serif;cursor:default;border-radius:10px;border:1px solid #ccc;background:rgba(255,255,255,.95);box-shadow:0 6px 20px rgba(0,0,0,.12);";
  bar.innerHTML = `<strong>Layout author mode</strong> — drag icons into place, then <strong>Shift+L</strong> or the button below to copy a ready-to-paste <code>DEFAULT_ICON_LAYOUT</code> block.`;
  const row = document.createElement("div");
  row.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center;";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "Copy layout for script.js";
  btn.style.cssText =
    "padding:6px 10px;font:13px system-ui;cursor:pointer;border-radius:8px;border:1px solid #999;background:#f6f6f6;color:#000;";
  btn.addEventListener("click", () => {
    void copyDefaultLayoutToClipboard();
  });
  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Load code default (clear draft)";
  reset.title = "Removes the saved drag positions and re-applies DEFAULT_ICON_LAYOUT from the script file";
  reset.style.cssText = btn.style.cssText;
  reset.addEventListener("click", () => {
    try {
      window.localStorage.removeItem(ICON_LAYOUT_AUTHOR_DRAFT_KEY);
    } catch (_e) {}
    placeDefaultIcons();
    captureHomeLayout();
  });
  row.appendChild(btn);
  row.appendChild(reset);
  bar.appendChild(row);
  document.body.appendChild(bar);

  window.addEventListener("keydown", (e) => {
    if (e.shiftKey && (e.key === "l" || e.key === "L") && e.target && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) {
      e.preventDefault();
      void copyDefaultLayoutToClipboard();
    }
  });
}

if (typeof window !== "undefined") {
  window.__copyDefaultIconLayout = copyDefaultLayoutToClipboard;
  window.__formatDefaultLayoutCode = formatDefaultLayoutCode;
}

const BOOT_MIN_MS = 2800;
const BOOT_MAX_MS = 9000;

function prefersReducedBootMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (_e) {
    return false;
  }
}

function initVideoThumbSpinners() {
  const layer = document.getElementById("iconLayer");
  if (!layer) return;
  layer.querySelectorAll(".thumb").forEach((thumb) => {
    const v = thumb.querySelector("video.thumb-img");
    if (!v) return;
    if (thumb.querySelector(".thumb-spinner")) return;
    const spin = document.createElement("span");
    spin.className = "thumb-spinner";
    spin.setAttribute("aria-hidden", "true");
    thumb.insertBefore(spin, v);
    const mark = () => {
      thumb.classList.add("thumb-ready");
    };
    if (v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      mark();
    } else {
      v.addEventListener("loadeddata", mark, { once: true });
      v.addEventListener("canplay", mark, { once: true });
      v.addEventListener("error", mark, { once: true });
      window.setTimeout(mark, 16000);
    }
  });
}

function primeVideoPreloadsForBoot() {
  const videos = [...document.querySelectorAll("#iconLayer video.thumb-img")];
  const head = document.head;
  videos.forEach((v, i) => {
    try {
      v.setAttribute("preload", "auto");
      if (i < 6) v.setAttribute("fetchpriority", "high");
    } catch (_e) {
      // ignore
    }
    const href = v.getAttribute("src");
    if (!href || i >= 4) return;
    let sel;
    try {
      sel = `link[data-boot-preload="${CSS.escape(href)}"]`;
    } catch (_e) {
      sel = null;
    }
    if (sel && head.querySelector(sel)) return;
    if (sel) {
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "video";
      link.href = href;
      link.setAttribute("data-boot-preload", href);
      head.appendChild(link);
    }
  });
}

function runBootSequence() {
  const overlay = document.getElementById("bootOverlay");
  const barFill = document.getElementById("bootProgressFill");
  if (!overlay) return;

  if (isLayoutAuthoringMode()) {
    overlay.classList.add("boot-overlay--dismissed");
    overlay.setAttribute("aria-hidden", "true");
    overlay.setAttribute("aria-busy", "false");
    document.body.classList.remove("is-booting");
    return;
  }

  const videos = [...document.querySelectorAll("#iconLayer video.thumb-img")];
  const reduced = prefersReducedBootMotion();
  const minMs = reduced ? 650 : BOOT_MIN_MS;
  const maxMs = reduced ? 1600 : BOOT_MAX_MS;
  const started = performance.now();
  const metaDone = new Set();

  document.body.classList.add("is-booting");

  const markMeta = (v) => {
    metaDone.add(v);
  };
  videos.forEach((v) => {
    if (v.readyState >= HTMLMediaElement.HAVE_METADATA) {
      markMeta(v);
    } else {
      v.addEventListener("loadedmetadata", () => markMeta(v), { once: true });
      v.addEventListener("loadeddata", () => markMeta(v), { once: true });
      v.addEventListener("error", () => markMeta(v), { once: true });
    }
    try {
      v.load();
    } catch (_e) {
      markMeta(v);
    }
  });

  const finishDismiss = () => {
    if (overlay.dataset.bootDone === "1") return;
    overlay.dataset.bootDone = "1";
    overlay.classList.add("boot-overlay--finishing");
    if (barFill) barFill.style.width = "100%";
    window.setTimeout(() => {
      overlay.classList.add("boot-overlay--dismissed");
      overlay.setAttribute("aria-hidden", "true");
      overlay.setAttribute("aria-busy", "false");
      document.body.classList.remove("is-booting");
      videos.forEach((v, i) => {
        try {
          if (i > 5) v.setAttribute("preload", "metadata");
          if (i >= 6) v.removeAttribute("fetchpriority");
        } catch (_e) {
          // ignore
        }
      });
    }, reduced ? 180 : 480);
  };

  const tick = () => {
    const elapsed = performance.now() - started;
    const n = videos.length;
    const allMeta = n === 0 || videos.every((x) => metaDone.has(x));
    const pastMin = elapsed >= minMs;
    const pastMax = elapsed >= maxMs;
    const fracTime = Math.min(1, elapsed / maxMs);
    const fracMeta = n ? metaDone.size / n : 1;
    const blended = Math.min(0.96, 0.12 + fracMeta * 0.72 + fracTime * 0.14);
    if (barFill) barFill.style.width = `${Math.round(blended * 100)}%`;

    if (pastMax || (pastMin && allMeta)) {
      finishDismiss();
      return;
    }
    window.requestAnimationFrame(tick);
  };

  window.requestAnimationFrame(tick);
}

function isDesktopView() {
  return window.matchMedia("(min-width: 1101px)").matches;
}

function setClock() {
  if (!clock) return;
  const now = new Date();
  clock.textContent = now.toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function placeDefaultIcons() {
  applyLayout(buildDefaultLayout());
}

function captureHomeLayout() {
  homeIconLayout.clear();
  icons.forEach((icon) => {
    homeIconLayout.set(icon, {
      left: icon.style.left,
      top: icon.style.top,
    });
  });
}

function exportCurrentLayout() {
  const layout = { byName: {}, byIndex: [] };
  icons.forEach((icon, index) => {
    const name = icon.dataset.name || "";
    const pos = {
      x: Math.round(parseFloat(icon.style.left) || EDGE_PADDING),
      y: Math.round(parseFloat(icon.style.top) || EDGE_PADDING),
    };
    layout.byName[name] = pos;
    layout.byIndex[index] = pos;
  });
  return layout;
}

function saveCurrentLayout() {
  const payload = JSON.stringify(exportCurrentLayout());
  try {
    window.localStorage.setItem(ICON_LAYOUT_STORAGE_KEY, payload);
  } catch (_error) {
    // Ignore and fall back below.
  }

  try {
    window.sessionStorage.setItem(ICON_LAYOUT_STORAGE_KEY, payload);
  } catch (_error) {
    // Ignore and fall back below.
  }

  try {
    const maxAge = 60 * 60 * 24 * 365;
    document.cookie = `${ICON_LAYOUT_COOKIE_KEY}=${encodeURIComponent(payload)}; max-age=${maxAge}; path=/; SameSite=Lax`;
  } catch (_error) {
    // Ignore cookie failures.
  }

  try {
    window.name = `${ICON_LAYOUT_WINDOW_NAME_PREFIX}${payload}`;
  } catch (_error) {
    // Ignore window.name failures.
  }

  try {
    const encoded = encodeURIComponent(payload);
    const base = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, "", `${base}#${ICON_LAYOUT_HASH_PREFIX}${encoded}`);
  } catch (_error) {
    // Ignore URL hash failures.
  }
}

function loadSavedLayout() {
  try {
    const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
    if (hash.startsWith(ICON_LAYOUT_HASH_PREFIX)) {
      const raw = decodeURIComponent(hash.slice(ICON_LAYOUT_HASH_PREFIX.length));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed === "object" && parsed) return normalizeSavedLayout(parsed);
      }
    }
  } catch (_error) {
    // Try next source.
  }

  try {
    const raw = window.localStorage.getItem(ICON_LAYOUT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed === "object" && parsed) return normalizeSavedLayout(parsed);
    }
  } catch (_error) {
    // Try next source.
  }

  try {
    const raw = window.sessionStorage.getItem(ICON_LAYOUT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed === "object" && parsed) return normalizeSavedLayout(parsed);
    }
  } catch (_error) {
    // Try next source.
  }

  try {
    if (typeof window.name === "string" && window.name.startsWith(ICON_LAYOUT_WINDOW_NAME_PREFIX)) {
      const raw = window.name.slice(ICON_LAYOUT_WINDOW_NAME_PREFIX.length);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed === "object" && parsed) return normalizeSavedLayout(parsed);
      }
    }
  } catch (_error) {
    // Try next source.
  }

  try {
    const cookieRaw = document.cookie
      .split("; ")
      .find((row) => row.startsWith(`${ICON_LAYOUT_COOKIE_KEY}=`))
      ?.split("=")[1];
    if (cookieRaw) {
      const parsed = JSON.parse(decodeURIComponent(cookieRaw));
      if (typeof parsed === "object" && parsed) return normalizeSavedLayout(parsed);
    }
  } catch (_error) {
    // Fall through.
  }

  return {};
}

function normalizeSavedLayout(raw) {
  if (!raw || typeof raw !== "object") return {};
  if (raw.byName || raw.byIndex) {
    return {
      byName: raw.byName && typeof raw.byName === "object" ? raw.byName : {},
      byIndex: Array.isArray(raw.byIndex) ? raw.byIndex : [],
    };
  }
  return { byName: raw, byIndex: [] };
}

function resolveDefaultIconOverlap(pos, placed) {
  let next = { x: pos.x, y: pos.y };
  for (let attempts = 0; attempts < 18; attempts += 1) {
    const tooClose = placed.some(
      (other) => Math.abs(next.x - other.x) < DEFAULT_ICON_MIN_GAP_X && Math.abs(next.y - other.y) < DEFAULT_ICON_MIN_GAP_Y
    );
    if (!tooClose) return next;
    next = {
      x: next.x + (attempts % 2 === 0 ? DEFAULT_ICON_MIN_GAP_X : -DEFAULT_ICON_MIN_GAP_X / 2),
      y: next.y + DEFAULT_ICON_MIN_GAP_Y,
    };
    next = clampIconPosition(next.x, next.y);
  }
  return next;
}

function buildDefaultLayout() {
  const byName = {};
  const byIndex = [];
  let mediaIdx = 0;
  const placed = [];
  icons.forEach((icon, index) => {
    const name = icon.dataset.name || "";
    let pos = DEFAULT_ICON_LAYOUT[name];
    if (!pos) {
      const col = mediaIdx % 8;
      const row = Math.floor(mediaIdx / 8);
      pos = {
        x: EDGE_PADDING + col * GRID_X,
        y: MENU_HEIGHT + EDGE_PADDING + row * GRID_Y,
      };
      mediaIdx += 1;
    }
    byName[name] = pos;
    byIndex[index] = pos;
  });
  return { byName, byIndex };
}

function clearLegacyLayoutSources() {
  try {
    window.localStorage.removeItem(ICON_LAYOUT_STORAGE_KEY);
  } catch (_error) {
    // Ignore.
  }
  try {
    window.sessionStorage.removeItem(ICON_LAYOUT_STORAGE_KEY);
  } catch (_error) {
    // Ignore.
  }
  try {
    document.cookie = `${ICON_LAYOUT_COOKIE_KEY}=; max-age=0; path=/; SameSite=Lax`;
  } catch (_error) {
    // Ignore.
  }
  try {
    window.localStorage.removeItem(ICON_LOCKED_LAYOUT_KEY);
  } catch (_error) {
    // Ignore.
  }
  try {
    if (typeof window.name === "string" && window.name.startsWith(ICON_LAYOUT_WINDOW_NAME_PREFIX)) {
      window.name = "";
    }
  } catch (_error) {
    // Ignore.
  }
  try {
    const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
    if (hash.startsWith(ICON_LAYOUT_HASH_PREFIX)) {
      const base = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState(null, "", base);
    }
  } catch (_error) {
    // Ignore.
  }
}

function applyLayout(layout) {
  const hasNamed = layout?.byName && Object.keys(layout.byName).length > 0;
  const hasIndexed = Array.isArray(layout?.byIndex) && layout.byIndex.length > 0;
  const hasSaved = hasNamed || hasIndexed;

  icons.forEach((icon, index) => {
    const name = icon.dataset.name || "";
    const savedPos = layout?.byName?.[name] || layout?.byIndex?.[index];
    const fallbackPos = DEFAULT_ICON_LAYOUT[name] || { x: EDGE_PADDING, y: EDGE_PADDING };
    const pos = hasSaved ? savedPos || fallbackPos : fallbackPos;
    const clamped = clampIconPosition(pos.x, pos.y);
    icon.style.left = `${Math.round(clamped.x)}px`;
    icon.style.top = `${Math.round(clamped.y)}px`;
  });
}

function clearSelection() {
  icons.forEach((icon) => icon.classList.remove("selected"));
}

function selectIcon(icon, additive = false) {
  if (!additive) clearSelection();
  icon.classList.add("selected");
}

function clampIconPosition(x, y) {
  const desktopRect = desktop.getBoundingClientRect();
  const iconWidth = 116;
  const iconHeight = 94;
  const maxX = desktopRect.width - iconWidth - EDGE_PADDING;
  let maxY = desktopRect.height - iconHeight - EDGE_PADDING;
  const dock = document.querySelector(".dock-wrapper");
  if (dock) {
    const dockRect = dock.getBoundingClientRect();
    const clampedX = Math.min(Math.max(EDGE_PADDING, x), maxX);
    const iconLeft = desktopRect.left + clampedX;
    const iconRight = iconLeft + iconWidth;
    if (iconRight > dockRect.left && iconLeft < dockRect.right) {
      maxY = Math.min(maxY, dockRect.top - desktopRect.top - iconHeight - EDGE_PADDING);
    }
  }
  return {
    x: Math.min(Math.max(EDGE_PADDING, x), maxX),
    y: Math.min(Math.max(MENU_HEIGHT + EDGE_PADDING, y), maxY),
  };
}

function keepIconInBounds(icon) {
  const x = parseFloat(icon.style.left) || EDGE_PADDING;
  const y = parseFloat(icon.style.top) || MENU_HEIGHT + EDGE_PADDING;
  const pos = clampIconPosition(x, y);
  icon.style.left = `${Math.round(pos.x)}px`;
  icon.style.top = `${Math.round(pos.y)}px`;
}

function resetToHomepage() {
  clearSelection();
  document.querySelectorAll(".preview-window").forEach((winEl) => winEl.remove());
  if (isLayoutAuthoringMode()) {
    try {
      window.localStorage.removeItem(ICON_LAYOUT_AUTHOR_DRAFT_KEY);
    } catch (_e) {
      // ignore
    }
  }
  placeDefaultIcons();
  captureHomeLayout();
  windowSpawnOffset = 0;
}

function clampWindowPosition(winEl, x, y) {
  const width = winEl.offsetWidth;
  const height = winEl.offsetHeight;
  const maxX = window.innerWidth - width - 12;
  const maxY = window.innerHeight - height - 14;
  return {
    x: Math.min(Math.max(12, x), maxX),
    y: Math.min(Math.max(MENU_HEIGHT + 8, y), maxY),
  };
}

function bringWindowToFront(winEl) {
  nextWindowZ += 1;
  winEl.style.zIndex = `${nextWindowZ}`;
}

function closeWindow(winEl) {
  winEl.classList.remove("visible");
  window.setTimeout(() => {
    if (winEl.isConnected) winEl.remove();
  }, 180);
}

function toggleFullscreen(winEl) {
  if (!winEl.classList.contains("window-fullscreen")) {
    winEl.dataset.prevLeft = winEl.style.left;
    winEl.dataset.prevTop = winEl.style.top;
    winEl.dataset.prevWidth = winEl.style.width;
    winEl.dataset.prevHeight = winEl.style.height;

    winEl.classList.add("window-fullscreen");
    winEl.style.left = "10px";
    winEl.style.top = `${MENU_HEIGHT + 8}px`;
    winEl.style.width = "calc(100vw - 20px)";
    winEl.style.height = `calc(100vh - ${MENU_HEIGHT + 18}px)`;
    bringWindowToFront(winEl);
    return;
  }

  winEl.classList.remove("window-fullscreen");
  winEl.style.left = winEl.dataset.prevLeft || "120px";
  winEl.style.top = winEl.dataset.prevTop || "120px";
  winEl.style.width = winEl.dataset.prevWidth || "";
  winEl.style.height = winEl.dataset.prevHeight || "";
  bringWindowToFront(winEl);
}

function isVideoSrc(src) {
  if (!src) return false;
  return /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(src);
}

function attachWindowControls(winEl) {
  winEl.querySelector(".dot-close")?.addEventListener("click", () => closeWindow(winEl));
  winEl.querySelector(".dot-fullscreen")?.addEventListener("click", () => toggleFullscreen(winEl));
  winEl.querySelector(".preview-header")?.addEventListener("pointerdown", onWindowPointerDown);
  winEl.addEventListener("pointerdown", () => bringWindowToFront(winEl));
}

function isVideoSrc(src) {
  if (!src) return false;
  return /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(src);
}

function getVideoPosterSrc(src, name) {
  if (name === "Frank Ocean - Nikes (Music Video).mp4" || src.includes("Frank%20Ocean%20-%20Nikes")) {
    return "./PPPMEDIA/frank-ocean-nikes-poster.jpg";
  }
  if (name === "IMG_9393.web.mp4" || src.includes("IMG_9393.web.mp4")) {
    return "./PPPMEDIA/img-9393-poster.jpg";
  }
  if (name === "ScreenRecording_05-12-2026 9-38-49 AM_1.mov" || src.includes("ScreenRecording_05-12-2026")) {
    return "./PPPMEDIA/screenrecording-poster.jpg";
  }
  return "";
}

function createMediaThumb(src, name) {
  const thumb = document.createElement("span");
  thumb.className = "thumb";
  if (isVideoSrc(src)) {
    thumb.classList.add("video-thumb");
    const img = document.createElement("img");
    img.className = "thumb-img";
    img.src = getVideoPosterSrc(src, name);
    img.alt = "";
    thumb.appendChild(img);
    return thumb;
  }
  const img = document.createElement("img");
  img.className = "thumb-img";
  img.src = src;
  img.alt = "";
  thumb.appendChild(img);
  return thumb;
}

function createAudioIcon() {
  const icon = document.createElement("span");
  icon.className = "audio-file-icon audio-cover-icon";
  const img = document.createElement("img");
  img.src = "./PPPMEDIA/LADYPIOUS.png";
  img.alt = "";
  icon.appendChild(img);
  return icon;
}

function createImageWindow(name, src, keepExistingWindows = false) {
  if (!keepExistingWindows && !isDesktopView()) {
    document.querySelectorAll(".preview-window").forEach((win) => win.remove());
  }

  windowSpawnOffset = (windowSpawnOffset + 34) % 200;
  const startX = 220 + windowSpawnOffset;
  const startY = MENU_HEIGHT + 60 + (windowSpawnOffset % 120);

  const winEl = document.createElement("aside");
  winEl.className = "preview-window";
  winEl.style.left = `${startX}px`;
  winEl.style.top = `${startY}px`;

  winEl.innerHTML = `
    <header class="preview-header">
      <div class="window-dots">
        <button class="dot-btn dot-close" type="button" aria-label="Close preview"></button>
        <button class="dot-btn dot-fullscreen" type="button" aria-label="Toggle fullscreen"></button>
      </div>
      <h2></h2>
      <button class="preview-btn" type="button">Open with Preview</button>
    </header>
    <div class="preview-content">
      <div class="preview-image-wrap"></div>
    </div>
  `;

  const titleEl = winEl.querySelector("h2");
  if (titleEl) titleEl.textContent = name;

  const wrap = winEl.querySelector(".preview-image-wrap");
  if (wrap && src) {
    if (isVideoSrc(src)) {
      const loader = document.createElement("div");
      loader.className = "preview-video-loader";
      loader.setAttribute("aria-hidden", "true");
      wrap.appendChild(loader);

      const video = document.createElement("video");
      video.className = "preview-image preview-video";
      video.src = src;
      video.setAttribute("controls", "");
      video.setAttribute("playsinline", "");
      video.setAttribute("preload", "auto");
      video.setAttribute("aria-label", name);
      wrap.appendChild(video);

      const hideLoader = () => {
        loader.classList.add("preview-video-loader--done");
      };
      video.addEventListener("loadeddata", hideLoader, { once: true });
      video.addEventListener("canplay", hideLoader, { once: true });
      video.addEventListener("error", hideLoader, { once: true });
      window.setTimeout(hideLoader, 14000);
    } else {
      const img = document.createElement("img");
      img.className = "preview-image";
      img.src = src;
      img.alt = name;
      wrap.appendChild(img);
    }
  }

  desktop.appendChild(winEl);
  attachWindowControls(winEl);
  bringWindowToFront(winEl);
  const pos = clampWindowPosition(winEl, startX, startY);
  winEl.style.left = `${Math.round(pos.x)}px`;
  winEl.style.top = `${Math.round(pos.y)}px`;
  window.requestAnimationFrame(() => winEl.classList.add("visible"));
  bringWindowToFront(winEl);
}

function createAudioWindow(name, src) {
  const existing = document.querySelector(`.preview-window[data-audio-src="${CSS.escape(src)}"]`);
  if (existing) {
    bringWindowToFront(existing);
    return;
  }

  windowSpawnOffset = (windowSpawnOffset + 34) % 200;
  const winEl = document.createElement("aside");
  winEl.className = "preview-window audio-window";
  winEl.dataset.audioSrc = src;
  winEl.style.width = "460px";
  winEl.style.height = "260px";
  winEl.style.left = "calc(50vw - 230px)";
  winEl.style.top = "calc(50vh - 130px)";
  winEl.innerHTML = `
    <header class="preview-header">
      <div class="window-dots">
        <button class="dot-btn dot-close" type="button" aria-label="Close ${name}"></button>
        <button class="dot-btn dot-fullscreen" type="button" aria-label="Toggle fullscreen"></button>
      </div>
      <h2>${name}</h2>
    </header>
    <div class="preview-content audio-content">
      <div class="audio-player-card">
        <span class="audio-player-icon" aria-hidden="true"><img src="./PPPMEDIA/LADYPIOUS.png" alt="" /></span>
        <div class="audio-player-title">${name}</div>
        <audio class="macos-audio-player" controls src="${src}"></audio>
      </div>
    </div>
  `;
  desktop.appendChild(winEl);
  attachWindowControls(winEl);
  window.setTimeout(() => winEl.classList.add("visible"), 20);
  bringWindowToFront(winEl);
}

function createDocumentWindow(name) {
  const existing = document.querySelector(`.preview-window[data-document-window="${CSS.escape(name)}"]`);
  if (existing) {
    bringWindowToFront(existing);
    return;
  }

  const winEl = document.createElement("aside");
  winEl.className = "preview-window document-window";
  winEl.dataset.documentWindow = name;
  winEl.style.width = "560px";
  winEl.style.height = "640px";
  winEl.style.left = "calc(50vw - 280px)";
  winEl.style.top = "calc(50vh - 320px)";
  winEl.innerHTML = `
    <header class="preview-header">
      <div class="window-dots">
        <button class="dot-btn dot-close" type="button" aria-label="Close ${name}"></button>
        <button class="dot-btn dot-fullscreen" type="button" aria-label="Toggle fullscreen"></button>
      </div>
      <h2>${name}</h2>
    </header>
    <div class="preview-content document-content">
      <div class="document-page" contenteditable="true" aria-label="${name} document text">
        <img class="document-logo" src="./PPPMEDIA/LADYPIOUS.png" alt="" />
        <h1>WELCOME</h1>
        <p>THE IMPERSONAL COMPUTER<br>A digital zine by HOUSE OF PIOUS in partnership with PLEASURES and Shelflife.</p>
        <p>This demo is a limited prototype built to demonstrate the concept through a functional macOS inspired environment rather than a traditional pitch deck.</p>
        <p>The final project would exist as an interactive digital zine disguised as a Mac desktop operating system.</p>
        <h1>WHAT IS THIS?</h1>
        <p>The Impersonal Computer is an interactive zine disguised as macOS.</p>
        <p>A curated digital space containing video, mixes, photography, texts, archives and conversations from people we admire. Rather than scrolling through a feed, users explore the project through folders, windows, media players and hidden digital spaces.</p>
        <p>Not infinite. Intentional.</p>
        <p>This prototype exists to demonstrate how the project could function as a real navigable experience rather than a static website or physical zines.</p>
        <h1>THE IDEA</h1>
        <p>Before personalised feeds, computers were often shared cultural spaces. Family desktops. Internet cafés. School computer labs. Friends showing each other music, images, videos and strange corners of the internet.</p>
        <p>Discovery happened through curation, recommendation and exploration rather than algorithms. The Impersonal Computer is an attempt to recreate that feeling in person and online through the familiar language of a Mac desktop environment.</p>
        <p>HOUSE OF PIOUS has previously explored similar ideas through digital zines and online cultural projects, including Second Life on houseofpious.org (click Wikipedia icon on dock-bar to explore).</p>
        <h1>PHYSICAL ACTIVATION</h1>
        <p>The Impersonal Computer is envisioned not only as a digital zine, but as a temporary physical cultural space.</p>
        <p>The launch installation would place one or more computers within the Shelflife environment connected to live projectors displaying the desktop experience across the surrounding walls in real time. Visitors would be able to navigate the zine directly while the wider room collectively experiences the digital space simultaneously.</p>
        <p>The project would initially launch with a curated archive assembled by HOUSE OF PIOUS including:</p>
        <ul>
          <li>mixes</li>
          <li>photography</li>
          <li>video</li>
          <li>written pieces</li>
          <li>interviews and conversations</li>
          <li>internet culture archives</li>
          <li>found digital material</li>
          <li>experimental interactive media</li>
        </ul>
        <p>Alongside the curated material, visitors attending the launch would also be able to upload original content directly into the shared desktop environment during the event itself, allowing the zine to evolve collaboratively in real time.</p>
        <p>The installation is imagined somewhere between:</p>
        <ul>
          <li>a shared family computer</li>
          <li>an internet café</li>
          <li>a digital archive</li>
          <li>a listening session</li>
          <li>a gallery installation</li>
          <li>and an online publication</li>
        </ul>
        <p>Potential programming could include:</p>
        <ul>
          <li>launch event at Shelflife</li>
          <li>live interactive zine demonstrations</li>
          <li>projection based installation design</li>
          <li>collaborative uploads and audience participation</li>
          <li>music programming</li>
          <li>contributor uploaded content and digital submissions</li>
          <li>post event online archival rollout</li>
          <li>a club and DJ focused follow up event at a second venue such as One Park, translating the project into a more nightlife oriented setting</li>
        </ul>
        <p>Ideally the Shelflife launch would take place on a First Thursday, followed by the club focused event on the Friday or Saturday afterwards.</p>
        <p>The intention is to create something that exists beyond a traditional retail activation or marketing campaign:<br>part installation, part publication, part archive and part social experience.</p>
        <p>THE IMPERSONAL COMPUTER<br>by PLEASURES x HOUSE OF PIOUS</p>
        <p>A finite internet object.</p>
      </div>
    </div>
  `;
  desktop.appendChild(winEl);
  attachWindowControls(winEl);
  window.setTimeout(() => winEl.classList.add("visible"), 20);
  bringWindowToFront(winEl);
  winEl.querySelector(".document-page")?.focus();
}

function createFolderWindow(name) {
  const existing = document.querySelector(`.preview-window[data-folder-window="${CSS.escape(name)}"]`);
  if (existing) {
    bringWindowToFront(existing);
    return;
  }

  const folderItems = [...document.querySelectorAll(`.desktop-icon.in-folder[data-folder="${CSS.escape(name)}"]`)];
  windowSpawnOffset = (windowSpawnOffset + 34) % 200;
  const winEl = document.createElement("aside");
  winEl.className = "preview-window finder-window";
  winEl.dataset.folderWindow = name;
  winEl.style.width = "546px";
  winEl.style.height = "392px";
  winEl.style.left = "calc(50vw - 273px)";
  winEl.style.top = "calc(50vh - 196px)";
  winEl.innerHTML = `
    <header class="preview-header">
      <div class="window-dots">
        <button class="dot-btn dot-close" type="button" aria-label="Close ${name}"></button>
        <button class="dot-btn dot-fullscreen" type="button" aria-label="Toggle fullscreen"></button>
      </div>
      <h2>${name}</h2>
    </header>
    <div class="preview-content finder-content">
      <aside class="finder-sidebar">
        <div class="finder-sidebar-title">Favorites</div>
        <div class="finder-sidebar-item">${name}</div>
      </aside>
      <div class="finder-grid" aria-label="${name} folder contents"></div>
    </div>
  `;
  const grid = winEl.querySelector(".finder-grid");
  folderItems.forEach((icon) => {
    const item = document.createElement("button");
    const thumb = icon.querySelector(".thumb");
    const label = icon.querySelector(".icon-label");
    item.className = "finder-item";
    item.type = "button";
    item.dataset.name = icon.dataset.name || "";
    item.dataset.src = icon.dataset.src || icon.querySelector(".thumb-img")?.getAttribute("src") || "";
    if (icon.classList.contains("audio")) {
      item.dataset.kind = "audio";
      item.appendChild(createAudioIcon());
    } else if (thumb) {
      item.appendChild(createMediaThumb(item.dataset.src || "", item.dataset.name || ""));
    }
    const itemLabel = document.createElement("span");
    itemLabel.className = "finder-item-label";
    itemLabel.textContent = label?.textContent || icon.dataset.name || "";
    item.appendChild(itemLabel);
    item.addEventListener("dblclick", () => {
      if (item.dataset.kind === "audio") {
        createAudioWindow(item.dataset.name || "Audio", item.dataset.src || "");
        return;
      }
      createImageWindow(item.dataset.name || "Media", item.dataset.src || "", true);
    });
    grid.appendChild(item);
  });
  desktop.appendChild(winEl);
  attachWindowControls(winEl);
  window.setTimeout(() => winEl.classList.add("visible"), 20);
  bringWindowToFront(winEl);
}

function createSpotifyWindow() {
  const existing = document.querySelector('.preview-window[data-app="spotify"]');
  if (existing) {
    bringWindowToFront(existing);
    return;
  }

  const winEl = document.createElement("aside");
  winEl.className = "preview-window spotify-window";
  winEl.dataset.app = "spotify";
  winEl.style.width = "520px";
  winEl.style.height = "438px";
  winEl.style.left = "calc(50vw - 260px)";
  winEl.style.top = "calc(50vh - 219px)";
  winEl.innerHTML = `
    <header class="preview-header">
      <div class="window-dots">
        <button class="dot-btn dot-close" type="button" aria-label="Close Spotify"></button>
        <button class="dot-btn dot-fullscreen" type="button" aria-label="Toggle fullscreen"></button>
      </div>
      <h2>Spotify</h2>
    </header>
    <div class="preview-content spotify-content">
      <iframe data-testid="embed-iframe" style="border-radius:12px" src="https://open.spotify.com/embed/playlist/25m4xaFF65cLivYG12Bclz?utm_source=generator&theme=0" width="100%" height="352" frameBorder="0" allowfullscreen="" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>
    </div>
  `;
  desktop.appendChild(winEl);
  winEl.querySelector(".dot-close").addEventListener("click", () => closeWindow(winEl));
  winEl.querySelector(".dot-fullscreen").addEventListener("click", () => toggleFullscreen(winEl));
  winEl.addEventListener("pointerdown", () => bringWindowToFront(winEl));
  window.setTimeout(() => winEl.classList.add("visible"), 20);
  bringWindowToFront(winEl);
}

function createNotesWindow() {
  const existing = document.querySelector('.preview-window[data-app="notes"]');
  if (existing) {
    bringWindowToFront(existing);
    return;
  }

  const winEl = document.createElement("aside");
  winEl.className = "preview-window notes-window";
  winEl.dataset.app = "notes";
  winEl.style.width = "531px";
  winEl.style.height = "432px";
  winEl.style.left = "calc(50vw - 265.5px)";
  winEl.style.top = "calc(50vh - 216px)";
  winEl.innerHTML = `
    <header class="preview-header">
      <div class="window-dots">
        <button class="dot-btn dot-close" type="button" aria-label="Close Notes"></button>
        <button class="dot-btn dot-fullscreen" type="button" aria-label="Toggle fullscreen"></button>
      </div>
      <h2>Notes</h2>
    </header>
    <div class="preview-content notes-content">
      <aside class="notes-sidebar">
        <div class="notes-folder-title">iCloud</div>
        <button class="notes-list-item" type="button">
          <strong>New Note</strong>
          <span>Add your text later</span>
        </button>
      </aside>
      <section class="notes-editor" contenteditable="true" aria-label="Notes editor">
        <h3>New Note</h3>
        <p>Add your text here later.</p>
      </section>
    </div>
  `;
  desktop.appendChild(winEl);
  winEl.querySelector(".dot-close").addEventListener("click", () => closeWindow(winEl));
  winEl.querySelector(".dot-fullscreen").addEventListener("click", () => toggleFullscreen(winEl));
  winEl.addEventListener("pointerdown", () => bringWindowToFront(winEl));
  window.setTimeout(() => winEl.classList.add("visible"), 20);
  bringWindowToFront(winEl);
}

function onIconPointerDown(event) {
  const icon = event.target.closest(".desktop-icon");
  if (!icon) return;

  event.preventDefault();
  selectIcon(icon, event.metaKey || event.ctrlKey);

  const iconRect = icon.getBoundingClientRect();
  iconDragState = {
    icon,
    pointerId: event.pointerId,
    offsetX: event.clientX - iconRect.left,
    offsetY: event.clientY - iconRect.top,
    moved: false,
  };

  icon.setPointerCapture(event.pointerId);
  icon.classList.add("dragging");
}

function onIconPointerMove(event) {
  if (!iconDragState || event.pointerId !== iconDragState.pointerId) return;
  const desktopRect = desktop.getBoundingClientRect();
  const rawX = event.clientX - desktopRect.left - iconDragState.offsetX;
  const rawY = event.clientY - desktopRect.top - iconDragState.offsetY;
  const pos = clampIconPosition(rawX, rawY);
  iconDragState.icon.style.left = `${pos.x}px`;
  iconDragState.icon.style.top = `${pos.y}px`;
  iconDragState.moved = true;
}

function onIconPointerUp(event) {
  if (!iconDragState || event.pointerId !== iconDragState.pointerId) return;
  const icon = iconDragState.icon;
  const moved = iconDragState.moved;
  icon.releasePointerCapture(event.pointerId);
  icon.classList.remove("dragging");
  if (moved) keepIconInBounds(icon);
  if (moved && isLayoutAuthoringMode()) {
    try {
      window.localStorage.setItem(ICON_LAYOUT_AUTHOR_DRAFT_KEY, JSON.stringify(exportCurrentLayout()));
    } catch (_e) {
      // ignore
    }
  }
  iconDragState = null;
}

function onWindowPointerDown(event) {
  const header = event.target.closest(".preview-header");
  if (!header) return;
  if (event.target.closest(".dot-btn") || event.target.closest(".preview-btn")) return;

  const winEl = header.closest(".preview-window");
  if (!winEl || winEl.classList.contains("window-fullscreen")) return;

  const rect = winEl.getBoundingClientRect();
  windowDragState = {
    winEl,
    pointerId: event.pointerId,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
  };

  header.setPointerCapture(event.pointerId);
  winEl.classList.add("dragging-window");
  bringWindowToFront(winEl);
}

function onWindowPointerMove(event) {
  if (!windowDragState || event.pointerId !== windowDragState.pointerId) return;
  const rawX = event.clientX - windowDragState.offsetX;
  const rawY = event.clientY - windowDragState.offsetY;
  const pos = clampWindowPosition(windowDragState.winEl, rawX, rawY);
  windowDragState.winEl.style.left = `${Math.round(pos.x)}px`;
  windowDragState.winEl.style.top = `${Math.round(pos.y)}px`;
}

function onWindowPointerUp(event) {
  if (!windowDragState || event.pointerId !== windowDragState.pointerId) return;
  const header = windowDragState.winEl.querySelector(".preview-header");
  if (header?.hasPointerCapture(event.pointerId)) {
    header.releasePointerCapture(event.pointerId);
  }
  windowDragState.winEl.classList.remove("dragging-window");
  windowDragState = null;
}

function onDesktopClick(event) {
  const icon = event.target.closest(".desktop-icon");
  if (icon) {
    if (clickTimer) {
      window.clearTimeout(clickTimer);
      clickTimer = null;
      const thumb = icon.querySelector(".thumb-img");
      if (thumb) {
        const src = thumb.getAttribute("src") || thumb.currentSrc || "";
        createImageWindow(icon.dataset.name || "Media", src);
      }
      return;
    }

    clickTimer = window.setTimeout(() => {
      clickTimer = null;
    }, OPEN_DELAY_MS);
    return;
  }

  const winEl = event.target.closest(".preview-window");
  if (winEl) {
    bringWindowToFront(winEl);
    return;
  }

  clearSelection();
}

function onDesktopDoubleClick(event) {
  const icon = event.target.closest(".desktop-icon");
  if (!icon) return;
  window.clearTimeout(clickTimer);
  clickTimer = null;
  if (icon.classList.contains("folder")) {
    createFolderWindow(icon.dataset.name || "Folder");
    return;
  }
  if (icon.classList.contains("document")) {
    createDocumentWindow(icon.dataset.name || "Document");
    return;
  }
  const thumb = icon.querySelector(".thumb-img");
  if (!thumb) return;
  const src = thumb.getAttribute("src") || thumb.currentSrc || "";
  createImageWindow(icon.dataset.name || "Media", src);
}

desktop.addEventListener("pointerdown", onIconPointerDown);
window.addEventListener("pointermove", onIconPointerMove);
window.addEventListener("pointerup", onIconPointerUp);

desktop.addEventListener("pointerdown", onWindowPointerDown);
window.addEventListener("pointermove", onWindowPointerMove);
window.addEventListener("pointerup", onWindowPointerUp);

desktop.addEventListener("click", onDesktopClick);
desktop.addEventListener("dblclick", onDesktopDoubleClick);

desktop.addEventListener("click", (event) => {
  const closeBtn = event.target.closest(".dot-close");
  if (closeBtn) {
    closeWindow(closeBtn.closest(".preview-window"));
    return;
  }

  const fullBtn = event.target.closest(".dot-fullscreen");
  if (fullBtn) {
    toggleFullscreen(fullBtn.closest(".preview-window"));
  }
});

window.addEventListener("resize", () => {
  icons.forEach(keepIconInBounds);
  document.querySelectorAll(".preview-window").forEach((winEl) => {
    if (winEl.classList.contains("window-fullscreen")) return;
    const pos = clampWindowPosition(winEl, parseFloat(winEl.style.left), parseFloat(winEl.style.top));
    winEl.style.left = `${Math.round(pos.x)}px`;
    winEl.style.top = `${Math.round(pos.y)}px`;
  });
});

window.addEventListener("beforeunload", () => {
  // Intentionally do nothing: layout is always reset from DEFAULT_ICON_LAYOUT in script.
});

document.addEventListener("visibilitychange", () => {
  // Intentionally do nothing.
});

if (dockInstagram) {
  dockInstagram.addEventListener("click", () => {
    window.open("https://www.instagram.com/pleasures/", "_blank", "noopener,noreferrer");
  });
}

if (dockGmail) {
  dockGmail.addEventListener("click", () => {
    window.open("https://mail.google.com/mail/?view=cm&to=thehouseofpious@gmail.com", "_blank", "noopener,noreferrer");
  });
}

if (dockSpotify) {
  dockSpotify.addEventListener("click", () => {
    createSpotifyWindow();
  });
}

if (dockNotes) {
  dockNotes.addEventListener("click", () => {
    createNotesWindow();
  });
}

if (dockFinder) {
  dockFinder.addEventListener("click", () => {
    resetToHomepage();
  });
}

initVideoThumbSpinners();
primeVideoPreloadsForBoot();

setClock();
if (clock) setInterval(setClock, 1000);
clearLegacyLayoutSources();
const authorDraft = loadAuthorLayoutDraft();
if (authorDraft) {
  applyLayout(authorDraft);
} else {
  placeDefaultIcons();
}
captureHomeLayout();
window.setTimeout(() => {
  const d = loadAuthorLayoutDraft();
  if (d) {
    applyLayout(d);
  } else {
    placeDefaultIcons();
  }
  captureHomeLayout();
}, 150);
if (isLayoutAuthoringMode()) {
  initLayoutAuthoringUI();
}

runBootSequence();
