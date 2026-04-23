const desktop = document.getElementById("desktop");
const iconLayer = document.getElementById("iconLayer");
const icons = [...document.querySelectorAll(".desktop-icon")];
const clock = document.getElementById("clock");
const dockFinder = document.getElementById("dockFinder");
const dockInstagram = document.getElementById("dockInstagram");
const dockNts = document.getElementById("dockNts");
const dockSoundcloud = document.getElementById("dockSoundcloud");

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

let iconDragState = null;
let windowDragState = null;
let clickTimer = null;
let nextWindowZ = 80;
let windowSpawnOffset = 0;
const homeIconLayout = new Map();
const DEFAULT_ICON_LAYOUT = {
  BIOGRAPHY: { x: 16, y: 18 },
  PLAYLIST: { x: 16, y: 98 },
  "b45090df-c2c2-403d-b65a-51c953a71d37_1750118400.jpeg": { x: 16, y: 300 },
  "522864e63bee2b73a5751f074098bfe9.jpg": { x: 16, y: 390 },
  "IMG_9526.jpg": { x: 290, y: 130 },
  "92de0f92b4d7f2ce9b17ec1f07e6b374.jpg": { x: 360, y: 100 },
  "IMG_9525.jpg": { x: 720, y: 34 },
  "7e9248b1d8c989ba82e6535396305028.jpg": { x: 800, y: 34 },
  "cb622bbdf92359a3f06afb1683d1dc15.jpg": { x: 878, y: 34 },
  "images.jpeg": { x: 958, y: 34 },
  "4cd167b9-2ab2-4491-b2be-b57208e3f479_1757203200.jpeg": { x: 720, y: 114 },
  "IMG_9524.jpg": { x: 800, y: 114 },
  "dab8583d-cd6f-4309-84e1-3a8beaf892b7_1741910400.jpeg": { x: 878, y: 114 },
  "fcdb7fbc-b45c-4e08-8ed3-ae7860ca1952_1752451200.jpeg": { x: 958, y: 114 },
  "IMG_4177copy.jpg.webp": { x: 800, y: 186 },
  "c49e5579a91fc32c666c2205f68e279c.jpg": { x: 878, y: 186 },
  "d85d97867a0a610d72019a89eea56831.jpg": { x: 958, y: 186 },
  "604cb377dfafe267c224163da61e08f9.jpg": { x: 878, y: 264 },
  "IMG_9527.jpg": { x: 958, y: 264 },
};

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
  applyLayout(loadLockedLayout());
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

function buildDefaultLayout() {
  const byName = {};
  const byIndex = [];
  icons.forEach((icon, index) => {
    const name = icon.dataset.name || "";
    const pos = DEFAULT_ICON_LAYOUT[name] || { x: EDGE_PADDING, y: EDGE_PADDING };
    byName[name] = pos;
    byIndex[index] = pos;
  });
  return { byName, byIndex };
}

function saveLockedLayout(layout) {
  try {
    window.localStorage.setItem(ICON_LOCKED_LAYOUT_KEY, JSON.stringify(layout));
  } catch (_error) {
    // Ignore.
  }
}

function loadLockedLayout() {
  try {
    const raw = window.localStorage.getItem(ICON_LOCKED_LAYOUT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return normalizeSavedLayout(parsed);
    }
  } catch (_error) {
    // Ignore and fallback.
  }

  const existing = loadSavedLayout();
  const hasExisting =
    (existing.byName && Object.keys(existing.byName).length > 0) ||
    (Array.isArray(existing.byIndex) && existing.byIndex.length > 0);
  if (hasExisting) {
    saveLockedLayout(existing);
    return existing;
  }

  const fallback = buildDefaultLayout();
  saveLockedLayout(fallback);
  return fallback;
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
  const maxX = desktopRect.width - 116 - EDGE_PADDING;
  const maxY = desktopRect.height - DOCK_HEIGHT - 94;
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

function createImageWindow(name, src) {
  if (!isDesktopView()) {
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
      <h2>${name}</h2>
      <button class="preview-btn" type="button">Open with Preview</button>
    </header>
    <div class="preview-content">
      <div class="preview-image-wrap">
        <img class="preview-image" src="${src}" alt="${name}" />
      </div>
    </div>
  `;

  desktop.appendChild(winEl);
  bringWindowToFront(winEl);
  const pos = clampWindowPosition(winEl, startX, startY);
  winEl.style.left = `${Math.round(pos.x)}px`;
  winEl.style.top = `${Math.round(pos.y)}px`;
  window.requestAnimationFrame(() => winEl.classList.add("visible"));

  return winEl;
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
  icon.releasePointerCapture(event.pointerId);
  icon.classList.remove("dragging");
  if (iconDragState.moved) keepIconInBounds(icon);
  iconDragState = null;
}

function onWindowPointerDown(event) {
  const header = event.target.closest(".preview-header");
  if (!header || !isDesktopView()) return;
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
      const image = icon.querySelector(".thumb-img");
      if (image) {
        createImageWindow(icon.dataset.name || "Image", image.getAttribute("src"));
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

desktop.addEventListener("pointerdown", onIconPointerDown);
desktop.addEventListener("pointermove", onIconPointerMove);
desktop.addEventListener("pointerup", onIconPointerUp);

desktop.addEventListener("pointerdown", onWindowPointerDown);
desktop.addEventListener("pointermove", onWindowPointerMove);
desktop.addEventListener("pointerup", onWindowPointerUp);

desktop.addEventListener("click", onDesktopClick);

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
  // Intentionally do nothing: default layout is locked, not auto-updated.
});

document.addEventListener("visibilitychange", () => {
  // Intentionally do nothing: default layout is locked, not auto-updated.
});

if (dockInstagram) {
  dockInstagram.addEventListener("click", () => {
    window.open("https://www.instagram.com/_kingshabazz_/", "_blank", "noopener,noreferrer");
  });
}

if (dockNts) {
  dockNts.addEventListener("click", () => {
    window.open("https://www.nts.live/shows/shabazz", "_blank", "noopener,noreferrer");
  });
}

if (dockSoundcloud) {
  dockSoundcloud.addEventListener("click", () => {
    window.open(
      "https://soundcloud.com/user-643553014/auntie-ism-w-shabazz-031224",
      "_blank",
      "noopener,noreferrer"
    );
  });
}

if (dockFinder) {
  dockFinder.addEventListener("click", () => {
    resetToHomepage();
  });
}

setClock();
if (clock) setInterval(setClock, 1000);
placeDefaultIcons();
captureHomeLayout();
const initialLayout = loadLockedLayout();
const hasInitialLayout =
  (initialLayout.byName && Object.keys(initialLayout.byName).length > 0) ||
  (Array.isArray(initialLayout.byIndex) && initialLayout.byIndex.length > 0);
if (!hasInitialLayout) {
  saveLockedLayout(buildDefaultLayout());
}
window.setTimeout(() => {
  placeDefaultIcons();
  captureHomeLayout();
}, 150);
