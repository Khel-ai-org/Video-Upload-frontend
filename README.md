# Video Upload System (Electron)

A desktop-based **Video Upload System** built using **Electron**, designed to handle large video uploads efficiently, including folder uploads, validation, pause/resume, and multipart uploads.

---

## 🚀 Features

* 📁 **Folder & File Upload Support** (including nested folders)
* 🎥 **Automatic Video Filtering**

  * Only valid video files are processed
  * Zero-size files are skipped
* ⏸️ ▶️ **Pause & Resume Uploads**
* 🔁 **Multipart / Chunked Upload** for large videos
* 🧵 **Sequential / Controlled Parallel Uploads**
* 🖥️ **Electron-based Desktop App** (Windows / macOS / Linux)

---

## 🧱 Tech Stack

* **Electron** – Desktop application framework
* **HTML / CSS / JavaScript** – UI & logic
* **Fetch API** – Network requests
* **Node.js** – Backend interaction

---



## 🎯 Video Validation Logic

To avoid upload and preview errors, files are filtered using **MIME type + extension fallback**:




---

## 📤 Upload Flow

1. User selects **files or folders**
2. Files are converted from `FileList` → `Array`
3. Non-video & zero-size files are filtered
4. Upload session is created on server
5. Videos are uploaded in **chunks (multipart)**
6. Upload progress is tracked
7. Upload can be **paused / resumed / cancelled**

---

## 🧪 Error Handling

* Skips unsupported files automatically
* Prevents `NotSupportedError` during video preview
* Network retry support for failed chunks

---

## 🖥️ Running the App

### Install dependencies

```bash
npm install
```

### Start Electron app

```bash
npm start
```

### macOS setup (Apple Silicon)

To only use the app, install the `.dmg` from someone who has built it. To run or build it from source:

1. Install Node.js (built with v22) and run `npm install`.
2. Get these folders from a teammate and put them in `resources/`. They are not in git, and the app cannot open its screens without them:
   * `resources/scoring-build` – scoring screens
   * `resources/association-build` – login and home screens
   * `resources/mac` – the macOS watcher, or build it yourself with `sh watcher/build-mac.sh` (needs Python 3)
3. Run `npm start`, or `npm run make` to create a `.dmg` in `out/make`.

The app is not signed. If macOS blocks it, allow it in **System Settings → Privacy & Security → Open Anyway**.

### Uploading ball videos

1. Log in and open the match on the scoring screen (**Go → Use Scoring**).
2. Open **Go → Watcher**, choose the pulls folder and click **Start watching**. Do this before new balls arrive: folders that already exist are ignored.
3. Open **Go → Auto Upload** and keep it open. Nothing uploads while it is closed.
4. For each new ball folder, click its number under **Pulls**, choose the runs and press **Save Changes**. The videos upload once the ball is tagged.

Keep all ball folders in one place, either directly in the pulls folder or inside a match folder, not both. Otherwise the watcher misses some.

Auto Upload uses scoring-backend (`SCORING_API_BASE_URL` in `src/config.js`) and needs its `/video-upload/init` route. Playing a video from **View videos** and the older manual upload pages still use `API_BASE_URL`.

### Tests

```bash
npm test
```

---

## 🔒 Security Notes


* Token-based API authentication

---

## 📌 Known Considerations

* Folder uploads on macOS include `.DS_Store` files (handled automatically)
* MIME type may be empty for some files → extension fallback is required

---






