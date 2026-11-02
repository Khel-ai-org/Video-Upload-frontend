// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
const { contextBridge, ipcRenderer } = require("electron");

// --- Login token -----------------------------------------------------------------------
// Before any page script runs, put the app's current login token into this page's
// localStorage (where the older pages read it). Whichever of the two tokens expires later
// wins, so a fresh login through a page's own login form is never overwritten by an older one.
function tokenExpiry(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(part));
    return typeof payload.exp === "number" ? payload.exp : 0;
  } catch (_) {
    return 0;
  }
}

try {
  const appToken = ipcRenderer.sendSync("auth-token-get");
  if (appToken) {
    const pageToken = localStorage.getItem("token") || "";
    if (!pageToken || tokenExpiry(appToken) >= tokenExpiry(pageToken)) {
      localStorage.setItem("token", appToken);
    }
  }
} catch (_) {
  // no localStorage for this page (e.g. a data: URL) — nothing to sync
}

contextBridge.exposeInMainWorld("electron", {
  // The Association site calls this after login / on logout; "" clears it.
  setAuthToken: (token) => ipcRenderer.invoke("auth-token-set", token || ""),
  notifyQuit: (file, session_Id, token, matchId) => ipcRenderer.send("renderer-exit", file, session_Id, token, matchId),
  selectVideos: (type) => ipcRenderer.invoke('select-videos', type),
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  resolveDrop: (paths) => ipcRenderer.invoke('resolve-drop', paths),
  uploadChunk: (payload) =>
   ipcRenderer.invoke("upload-chunk", payload),

  // Auto-upload: the pulls root the watcher writes into, and disk probing for
  // the relative paths scoring hands back in video_id.
  getSettings: () => ipcRenderer.invoke("get-settings"),
  setSettings: (patch) => ipcRenderer.invoke("set-settings", patch),
  pickPullsFolder: () => ipcRenderer.invoke("pick-pulls-folder"),
  probeVideos: (root, relativePaths) =>
    ipcRenderer.invoke("probe-videos", { root, relativePaths }),

  // Playback: probe a video and, only if it is HEVC, transcode a cached H.264
  // preview Chromium can actually decode.
  previewVideo: (url, cacheKey) =>
    ipcRenderer.invoke("preview-video", { url, cacheKey }),

  // The cricket watcher, spawned by the main process so its log can live in
  // this window and it dies with it.
  startWatcher: (options) => ipcRenderer.invoke("watcher-start", options || {}),
  stopWatcher: () => ipcRenderer.invoke("watcher-stop"),
  watcherStatus: () => ipcRenderer.invoke("watcher-status"),
  pickWatcherBinary: () => ipcRenderer.invoke("pick-watcher-binary"),
  onWatcherLog: (handler) =>
    ipcRenderer.on("watcher-log", (_event, payload) => handler(payload)),
  // Scoring integration
  openScoring: () => ipcRenderer.invoke("open-scoring"),

  onWatcherExit: (handler) =>
    ipcRenderer.on("watcher-exit", (_event, payload) => handler(payload))
});

