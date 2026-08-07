# Reddit Save & View - Chrome Extension

This Chrome extension saves Reddit posts and comments for offline reading. It automatically detects Reddit posts and provides a streamlined way to save and view content later.

> This is a fork of [rohityadav-sas/reddit-post-saver](https://github.com/rohityadav-sas/reddit-post-saver). This fork adds a Reddit-styled UI, full media capture (galleries/gifs/video), multi-format export (JSON, Markdown, PDF, TOON — bundled as a ZIP with media when applicable), search/sort, and backup/restore.

## Table of Contents

- [Installation](#installation)
- [Usage](#usage)
  - [Saving Reddit Posts](#saving-reddit-posts)
  - [Viewing Saved Posts](#viewing-saved-posts)
  - [Exporting Posts](#exporting-posts)
  - [Backup & Restore](#backup--restore)
- [Features](#features)
- [Technical Details](#technical-details)
- [License](#license)
- [Contributing](#contributing)

## Installation

1. Download the extension files.
2. Open Chrome and go to `chrome://extensions/`.
3. Enable "Developer mode" in the top right corner.
4. Click "Load unpacked" and select the folder containing the extension files.

## Usage

1. Click on the extension icon in the Chrome toolbar.
2. Navigate to any Reddit post page.
3. The extension will automatically detect the post.
4. Click "Save This Post" to save it for offline reading.

### Saving Reddit Posts

1. Visit any Reddit post (e.g., `reddit.com/r/programming/comments/...`)
2. Click the extension icon in the Chrome toolbar
3. Click "Save This Post"
4. Wait for the "Post saved successfully!" confirmation

You can also right-click anywhere on a Reddit post page and choose "Save Reddit Post" from the context menu.

### Viewing Saved Posts

1. Click the extension icon
2. Switch to the "Saved" tab
3. Use the search box to filter by title, subreddit or author, and the sort dropdown to order by newest, oldest, top score, or most comments
4. Click on any saved post to view it offline — images, galleries, gifs and video are shown inline
5. Use the trash icon to remove posts when no longer needed

### Exporting Posts

Every saved post can be exported in four formats:

- **JSON** — full structured data, useful for scripting or re-importing
- **Markdown** — a readable `.md` document with the post body and threaded comments
- **PDF** — a formatted document generated locally (via [jsPDF](https://github.com/parallax/jsPDF), bundled with the extension — no network calls), with embedded images, clickable links, and Reddit-styled vote arrows/comment threads
- **TOON** — a compact, [Token-Oriented Object Notation](https://github.com/toon-format/toon)-inspired format, useful for pasting saved posts into an LLM prompt with far fewer tokens than JSON

**Media bundling:** when a post has downloadable images/gifs (hosted on `redd.it` or `imgur.com`), exporting as JSON, Markdown, or TOON automatically packages a **`.zip`** instead of a plain file — containing the text file plus a `media/` folder, with image references rewritten to the local relative path. PDF exports embed images directly into the document instead.

Export a single post from:
- The **Saved** tab in the popup — click the download icon on a post and pick a format
- The **post viewer** (opened by clicking a saved post) — use the export toolbar at the top

Export **all** currently visible posts (respecting your search/sort) from the "Export All" button in the Saved tab.

**Limitations:** Reddit-hosted video (`v.redd.it`) is saved/exported without its audio track (Reddit serves video and audio as separate streams; muxing them requires ffmpeg, which isn't available in a browser extension). Video/gif hosted on third-party sites (gfycat, redgifs, giphy) is linked, not downloaded, since the extension only has fetch permission for Reddit's own media domains and imgur.

### Backup & Restore

Click "Import Backup" in the Saved tab and select a previously exported `.json` file (single post or bulk export) to restore posts into local storage. Existing posts with the same ID are updated in place; new ones are added — nothing is deleted.

## Features

- Automatic Reddit post detection, including right-click "Save Reddit Post" context menu
- Complete post saving: selftext, image galleries, gifs, video links, and nested comments
- Reddit-styled interface: orange accent, vote arrows, subreddit chips, grey comment thread lines — no generic chatbot look
- Media gallery in the offline viewer (inline images, autoplaying muted gifs, playable video)
- Search and sort saved posts (newest, oldest, top score, most comments)
- Export to JSON, Markdown, PDF, and TOON — per post or in bulk, with media auto-bundled as ZIP where applicable
- JSON backup/restore for migrating saved posts between browsers/machines
- Offline storage using the browser's local storage

## Technical Details

### File Structure

```
reddit-post-saver/
├── manifest.json      # Extension configuration
├── popup.html         # Main popup interface
├── popup.js           # Popup logic and functionality
├── content.js         # Reddit data + media extraction script
├── background.js      # Service worker (context menu)
├── viewer.html         # Offline post viewer
├── viewer.js           # Viewer logic, rendering, media gallery
├── js/
│   └── export.js      # Shared JSON/Markdown/TOON/PDF/ZIP export module
├── lib/
│   ├── jspdf.umd.min.js  # Vendored jsPDF (PDF generation, no network calls)
│   └── jszip.min.js      # Vendored JSZip (ZIP bundling, no network calls)
├── icons/              # Extension icons (16x16, 32x32, 48x48, 128x128)
└── README.md           # Documentation
```

### Media capture

`content.js` reads Reddit's own post JSON (`<permalink>.json`) to build a normalized `media[]` list per post:

- **Gallery posts** — every image in the gallery, in order
- **Single image / gif** — the direct image, or the gif/mp4 preview variant
- **Reddit-hosted video** (`v.redd.it`) — the video-only fallback URL (no audio)
- **External video/gif** (gfycat, redgifs, giphy, imgur `.gifv`) — linked, not downloaded

### Browser Support

- Chrome (Manifest V3)
- Chromium-based browsers

### Permissions

- `activeTab` — read current Reddit page content
- `storage` — save posts to local browser storage
- `contextMenus` — right-click "Save Reddit Post"
- `downloads` — save exported files (JSON/Markdown/PDF/TOON/ZIP) to disk
- `*://*.reddit.com/*`, `*://*.redd.it/*`, `*://i.imgur.com/*` — read Reddit pages and fetch their hosted media for export/PDF embedding

## Credits

Original project by [Rohit Kumar](https://github.com/rohityadav-sas) — [rohityadav-sas/reddit-post-saver](https://github.com/rohityadav-sas/reddit-post-saver). This fork builds on top of that work.

## License

This project is licensed under the ISC License. See the [LICENSE](./LICENSE) file for details.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
