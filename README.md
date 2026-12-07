# NoMoreShorts — YouTube Shorts Blocker

A lightweight Manifest V3 Chrome extension that strictly blocks YouTube Shorts, removes Shorts from YouTube's UI, and redirects you to a motivating 404 page with stats and practical focus insights.

## Features
- **Instant Shorts Blocking (No Escape Hatch):**
  - Uses Chrome's `declarativeNetRequest` to block direct URLs (`youtube.com/shorts/...`) before the page renders.
  - Uses `webNavigation` + a content script to catch in-page YouTube SPA clicks immediately with zero audio leak.
- **Hide Shorts from YouTube UI:** Removes the Shorts sidebar button, Shorts shelves on Home/Subscriptions/Search, Shorts cards, and channel Shorts tabs (toggleable live from the popup).
- **Motivating 404 Blocked Page:**
  - Rotating playful 404 headlines.
  - Editable personal "Why" reminder.
  - Live stats: Blocked Today, This Week, Total Blocked, Days Protected, and Estimated Time Saved.
  - Rotating science-backed focus insights.
  - Quick exits: Back to YouTube Home, optional custom Focus Link, or Close Tab.

## Install in Chrome (Load Unpacked)
1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select this folder (`yt-shorts-blocker`).
5. Pin **NoMoreShorts** to your toolbar (puzzle icon → pin) to view stats and customize your reminder / focus link.

## How to Test

### Automated End-to-End Tests (Playwright + Real Chromium)
```bash
npm install
npx playwright install chromium
npm test
```

The E2E suite loads the real unpacked Manifest V3 extension in headless Chromium and verifies:
- Direct Shorts URLs (`youtube.com/shorts*`, `m.youtube.com/shorts*`) redirect via `declarativeNetRequest`
- Regular YouTube pages (`/`, `/watch`, search queries, `@shorts*` channels) are never blocked
- Refreshing `blocked.html` and opening `?preview=1` do not double-count stats
- In-page link clicks and YouTube SPA `history.pushState` transitions redirect cleanly
- `hide-shorts.css` hides Shorts UI elements and toggles live from `popup.html`
- Personal reminder editing, Focus Link URL validation, and stats reset persist properly

### Pre-Commit Hook
This repo includes a versioned pre-commit hook in `.githooks/pre-commit` that validates `manifest.json` / `rules.json` and runs `npm test` automatically before every commit. Running `npm install` activates it via `git config core.hooksPath .githooks`.

### Manual Test in Chrome
1. Paste `https://www.youtube.com/shorts` or any Shorts URL directly in the address bar → immediately redirects to the custom 404 page.
2. Open `https://www.youtube.com/` → Shorts sidebar entry and Shorts shelves are hidden.
3. Click the extension icon in Chrome's toolbar to customize your reminder, set an optional Focus Link, or preview the 404 page.
