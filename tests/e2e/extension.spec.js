const path = require("path");
const fs = require("fs");
const os = require("os");
const { test, expect, chromium } = require("@playwright/test");

const EXTENSION_PATH = path.resolve(__dirname, "..", "..");

const YOUTUBE_HOME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>YouTube Mock</title>
  <style>
    body { font-family: sans-serif; padding: 16px; }
    ytd-guide-entry-renderer,
    ytd-reel-shelf-renderer,
    ytd-rich-section-renderer,
    ytd-rich-shelf-renderer,
    ytd-video-renderer { display: block; margin: 8px 0; padding: 8px; border: 1px solid #ccc; }
  </style>
</head>
<body>
  <nav>
    <ytd-guide-entry-renderer id="sidebar-shorts">
      <a title="Shorts" href="/shorts">Shorts</a>
    </ytd-guide-entry-renderer>
    <ytd-guide-entry-renderer id="sidebar-home">
      <a title="Home" href="/">Home</a>
    </ytd-guide-entry-renderer>
  </nav>

  <main>
    <ytd-reel-shelf-renderer id="reel-shelf">Shorts Shelf</ytd-reel-shelf-renderer>

    <ytd-rich-section-renderer id="rich-shorts-section">
      <ytd-rich-shelf-renderer is-shorts="">Home Shorts Section</ytd-rich-shelf-renderer>
    </ytd-rich-section-renderer>

    <ytd-video-renderer id="short-video-card">
      <a id="short-card-link" href="/shorts/click123">Short Video Card</a>
    </ytd-video-renderer>

    <ytd-video-renderer id="normal-video-card">
      <a id="normal-video-link" href="/watch?v=dQw4w9WgXcQ">Normal Long-Form Video</a>
    </ytd-video-renderer>

    <button id="spa-shorts-btn" type="button">Trigger YouTube SPA Navigation to Shorts</button>
  </main>

  <script>
    document.getElementById("spa-shorts-btn").addEventListener("click", () => {
      history.pushState({}, "", "/shorts/spa456");
      window.dispatchEvent(new Event("yt-navigate-finish"));
    });
  </script>
</body>
</html>`;

const YOUTUBE_NORMAL_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><title>YouTube Normal Page</title></head>
<body><h1 id="page-heading">Regular YouTube Page</h1></body>
</html>`;

let context;
let serviceWorker;
let userDataDir;
let extensionId;

async function resetExtensionState() {
  await serviceWorker.evaluate(async () => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
    await chrome.storage.local.set({
      totalBlocked: 0,
      dailyCounts: {},
      estimatedMinutesPerBlock: 10,
      firstInstalledDate: todayKey,
      hideShortsUI: true,
      personalGoal: "Protect your focus. You didn't open your browser to scroll endlessly.",
      productiveUrl: "",
      productiveLabel: "Open Focus Link"
    });
  });
}

test.describe("NoMoreShorts Chrome Extension E2E", () => {
  test.beforeAll(async () => {
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nomoreshorts-e2e-"));

    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`
      ]
    });

    // Wait for MV3 service worker to register and extract extension ID
    [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent("serviceworker");
    }
    extensionId = serviceWorker.url().split("/")[2];
    expect(extensionId).toBeTruthy();

    // Mock YouTube pages so tests are 100% deterministic and work offline.
    // Note: Chrome's declarativeNetRequest intercepts /shorts/* at the network layer
    // before routes are fulfilled.
    await context.route(/^https?:\/\/(www\.|m\.)?youtube\.com\/.*/i, async (route) => {
      const url = new URL(route.request().url());
      const body = url.pathname === "/" ? YOUTUBE_HOME_HTML : YOUTUBE_NORMAL_PAGE_HTML;
      await route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body
      });
    });
  });

  test.afterAll(async () => {
    if (context) {
      await context.close();
    }
    if (userDataDir) {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test.beforeEach(async () => {
    await resetExtensionState();
  });

  test("blocks direct YouTube Shorts URLs via declarativeNetRequest and records stats", async () => {
    const page = await context.newPage();

    await page.goto("https://www.youtube.com/shorts/abc123XYZ");
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/blocked.html`);
    await expect(page.locator("#blockedToday")).toHaveText("1");
    await expect(page.locator("#totalBlocked")).toHaveText("1");
    await expect(page.locator("#timeSaved")).toHaveText("10 min");

    // Also blocks root /shorts and mobile m.youtube.com/shorts/...
    await page.goto("https://www.youtube.com/shorts");
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/blocked.html`);
    await expect(page.locator("#totalBlocked")).toHaveText("2");

    await page.goto("https://m.youtube.com/shorts/mobile789");
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/blocked.html`);
    await expect(page.locator("#totalBlocked")).toHaveText("3");
    await expect(page.locator("#timeSaved")).toHaveText("30 min");

    await page.close();
  });

  test("does NOT block regular YouTube URLs or URLs merely containing the word shorts", async () => {
    const page = await context.newPage();

    const allowedUrls = [
      "https://www.youtube.com/",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/results?search_query=shorts",
      "https://www.youtube.com/@shortschannel",
      "https://www.youtube.com/shortsfilm"
    ];

    for (const url of allowedUrls) {
      await page.goto(url);
      expect(page.url()).toBe(url);
    }

    await page.close();
  });

  test("does NOT double-count when refreshing blocked.html or opening preview mode", async () => {
    const page = await context.newPage();

    await page.goto("https://www.youtube.com/shorts/once123");
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/blocked.html`);
    await expect(page.locator("#totalBlocked")).toHaveText("1");

    // Reloading blocked.html must NOT increment
    await page.reload();
    await expect(page.locator("#totalBlocked")).toHaveText("1");

    // Opening preview mode from popup must NOT increment
    await page.goto(`chrome-extension://${extensionId}/blocked.html?preview=1`);
    await expect(page.locator("#totalBlocked")).toHaveText("1");

    await page.close();
  });

  test("intercepts in-page Shorts link clicks and YouTube SPA pushState navigations", async () => {
    const page = await context.newPage();

    // 1. Direct click on an <a href="/shorts/..."> link inside YouTube
    await page.goto("https://www.youtube.com/");
    await page.locator("#short-card-link").dispatchEvent("click");
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/blocked.html`);
    await expect(page.locator("#totalBlocked")).toHaveText("1");

    // 2. Client-side YouTube SPA history.pushState('/shorts/spa456')
    await page.goto("https://www.youtube.com/");
    await page.locator("#spa-shorts-btn").click();
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/blocked.html`);
    await expect(page.locator("#totalBlocked")).toHaveText("2");

    await page.close();
  });

  test("hides Shorts UI elements on YouTube and toggles live from the popup", async () => {
    const ytPage = await context.newPage();
    await ytPage.goto("https://www.youtube.com/");

    // Shorts elements should be hidden by default, while normal content stays visible
    await expect(ytPage.locator("#sidebar-shorts")).toBeHidden();
    await expect(ytPage.locator("#reel-shelf")).toBeHidden();
    await expect(ytPage.locator("#rich-shorts-section")).toBeHidden();
    await expect(ytPage.locator("#short-video-card")).toBeHidden();
    await expect(ytPage.locator("#sidebar-home")).toBeVisible();
    await expect(ytPage.locator("#normal-video-card")).toBeVisible();

    // Open popup and toggle "Hide Shorts from YouTube UI" OFF
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.locator("#hideShortsToggle")).toBeChecked();
    await popup.locator('label[for="hideShortsToggle"]').click();
    await expect(popup.locator("#hideShortsToggle")).not.toBeChecked();

    // YouTube tab should reveal Shorts elements LIVE without reload
    await expect(ytPage.locator("#sidebar-shorts")).toBeVisible();
    await expect(ytPage.locator("#reel-shelf")).toBeVisible();
    await expect(ytPage.locator("#short-video-card")).toBeVisible();

    // Toggle back ON -> hides again live
    await popup.locator('label[for="hideShortsToggle"]').click();
    await expect(ytPage.locator("#sidebar-shorts")).toBeHidden();
    await expect(ytPage.locator("#reel-shelf")).toBeHidden();

    await popup.close();
    await ytPage.close();
  });

  test("persists personal reminder, validates focus link, and resets stats via popup", async () => {
    const blockedPage = await context.newPage();
    await blockedPage.goto("https://www.youtube.com/shorts/settings123");
    await expect(blockedPage).toHaveURL(`chrome-extension://${extensionId}/blocked.html`);
    await expect(blockedPage.locator("#totalBlocked")).toHaveText("1");

    // Edit personal reminder inline on blocked.html
    await blockedPage.locator("#editGoalBtn").click();
    await blockedPage.locator("#goalInput").fill("Ship my side project instead of scrolling!");
    await blockedPage.locator('#goalForm button[type="submit"]').click();
    await expect(blockedPage.locator("#goalText")).toHaveText(
      "Ship my side project instead of scrolling!"
    );

    // Open popup, verify reminder synced, reject unsafe URL, then save valid Focus Link
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.locator("#goalInput")).toHaveValue(
      "Ship my side project instead of scrolling!"
    );

    // Reject javascript: URL
    await popup.locator("#productiveUrlInput").evaluate((el) => {
      el.type = "text"; // Bypass HTML5 type="url" to test JS validation directly
    });
    await popup.locator("#productiveUrlInput").fill("javascript:alert(1)");
    await popup.locator(".btn-save").click();
    await expect(popup.locator("#saveStatus")).toContainText("https://");

    // Save valid Focus Link
    await popup.locator("#productiveUrlInput").fill("https://docs.python.org/3/");
    await popup.locator("#productiveLabelInput").fill("Read Python Docs");
    await popup.locator(".btn-save").click();
    await expect(popup.locator("#saveStatus")).toHaveText("Saved!");

    // Verify Focus Link button renders on blocked.html
    await blockedPage.reload();
    const focusBtn = blockedPage.locator("#productiveBtn");
    await expect(focusBtn).toBeVisible();
    await expect(focusBtn).toHaveText("Read Python Docs");
    await expect(focusBtn).toHaveAttribute("href", "https://docs.python.org/3/");

    // Two-click stats reset in popup
    await popup.locator("#resetStatsBtn").click();
    await expect(popup.locator("#resetStatsBtn")).toHaveText("Click again to confirm");
    await popup.locator("#resetStatsBtn").click();
    await expect(popup.locator("#statTotal")).toHaveText("0");
    await expect(popup.locator("#statToday")).toHaveText("0");

    await popup.close();
    await blockedPage.close();
  });
});
