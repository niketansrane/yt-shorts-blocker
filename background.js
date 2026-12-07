const SHORTS_URL_REGEX = /^https?:\/\/(www\.|m\.)?youtube\.com\/shorts(\/|\?|#|$)/i;
const MAX_DAILY_HISTORY_DAYS = 90;

const recentRedirects = new Map();
let storageQueue = Promise.resolve();

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDefaults() {
  return {
    totalBlocked: 0,
    dailyCounts: {},
    estimatedMinutesPerBlock: 10,
    firstInstalledDate: getLocalDateKey(),
    hideShortsUI: true,
    personalGoal: "Protect your focus. You didn't open your browser to scroll endlessly.",
    productiveUrl: "",
    productiveLabel: "Open Focus Link"
  };
}

function enqueueStorageTask(task) {
  storageQueue = storageQueue.then(task, task);
  return storageQueue;
}

async function ensureStateInitialized() {
  const defaults = getDefaults();
  const current = await chrome.storage.local.get(Object.keys(defaults));
  const missing = {};
  let hasMissing = false;

  for (const [key, value] of Object.entries(defaults)) {
    if (current[key] === undefined) {
      missing[key] = value;
      hasMissing = true;
    }
  }

  if (hasMissing) {
    await chrome.storage.local.set(missing);
  }

  return { ...defaults, ...current, ...missing };
}

function pruneDailyCounts(dailyCounts) {
  const keys = Object.keys(dailyCounts || {}).sort();
  if (keys.length <= MAX_DAILY_HISTORY_DAYS) {
    return dailyCounts || {};
  }
  const keptKeys = keys.slice(-MAX_DAILY_HISTORY_DAYS);
  const pruned = {};
  for (const key of keptKeys) {
    pruned[key] = dailyCounts[key];
  }
  return pruned;
}

function computeDerivedStats(state) {
  const todayKey = getLocalDateKey();
  const dailyCounts = state.dailyCounts || {};
  const blockedToday = dailyCounts[todayKey] || 0;

  // Sum last 7 days including today
  let blockedThisWeek = 0;
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = getLocalDateKey(d);
    blockedThisWeek += dailyCounts[key] || 0;
  }

  // Compute days protected since install (inclusive)
  let daysProtected = 1;
  if (state.firstInstalledDate) {
    const [y, m, d] = state.firstInstalledDate.split("-").map(Number);
    if (y && m && d) {
      const start = new Date(y, m - 1, d);
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const diffDays = Math.floor((today - start) / (1000 * 60 * 60 * 24));
      daysProtected = Math.max(1, diffDays + 1);
    }
  }

  const minutesSavedTotal = (state.totalBlocked || 0) * (state.estimatedMinutesPerBlock || 10);
  const minutesSavedToday = blockedToday * (state.estimatedMinutesPerBlock || 10);

  return {
    ...state,
    todayKey,
    blockedToday,
    blockedThisWeek,
    daysProtected,
    minutesSavedTotal,
    minutesSavedToday
  };
}

function isShortsUrl(url) {
  return typeof url === "string" && SHORTS_URL_REGEX.test(url);
}

function redirectTabToBlocked(tabId) {
  if (typeof tabId !== "number" || tabId < 0) return;

  const now = Date.now();
  const lastRedirect = recentRedirects.get(tabId) || 0;
  if (now - lastRedirect < 800) {
    return;
  }
  recentRedirects.set(tabId, now);

  // Clean up stale entries occasionally
  if (recentRedirects.size > 50) {
    for (const [id, ts] of recentRedirects.entries()) {
      if (now - ts > 5000) {
        recentRedirects.delete(id);
      }
    }
  }

  const blockedUrl = chrome.runtime.getURL("blocked.html");
  chrome.tabs.update(tabId, { url: blockedUrl }).catch(() => {
    // Tab may have been closed before update completed
  });
}

chrome.runtime.onInstalled.addListener(() => {
  enqueueStorageTask(() => ensureStateInitialized());
});

// Catch YouTube SPA client-side route transitions (history.pushState / replaceState)
chrome.webNavigation.onHistoryStateUpdated.addListener(
  (details) => {
    if (details.frameId === 0 && isShortsUrl(details.url)) {
      redirectTabToBlocked(details.tabId);
    }
  },
  { url: [{ hostSuffix: "youtube.com" }] }
);

// Fallback for standard navigations if DNR wasn't triggered
chrome.webNavigation.onBeforeNavigate.addListener(
  (details) => {
    if (details.frameId === 0 && isShortsUrl(details.url)) {
      redirectTabToBlocked(details.tabId);
    }
  },
  { url: [{ hostSuffix: "youtube.com" }] }
);

// Secondary safety net for tab URL updates
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url && isShortsUrl(changeInfo.url)) {
    redirectTabToBlocked(tabId);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === "REDIRECT_SHORTS") {
    if (sender.tab && typeof sender.tab.id === "number") {
      redirectTabToBlocked(sender.tab.id);
    }
    sendResponse({ ok: true });
    return;
  }

  if (message.type === "CLOSE_CURRENT_TAB") {
    if (sender.tab && typeof sender.tab.id === "number") {
      chrome.tabs.remove(sender.tab.id).catch(() => {});
    }
    sendResponse({ ok: true });
    return;
  }

  if (message.type === "GET_STATE") {
    enqueueStorageTask(async () => {
      const state = await ensureStateInitialized();
      return computeDerivedStats(state);
    })
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === "RECORD_BLOCK") {
    enqueueStorageTask(async () => {
      const state = await ensureStateInitialized();
      const todayKey = getLocalDateKey();
      const dailyCounts = pruneDailyCounts({ ...(state.dailyCounts || {}) });
      dailyCounts[todayKey] = (dailyCounts[todayKey] || 0) + 1;

      const updated = {
        ...state,
        totalBlocked: (state.totalBlocked || 0) + 1,
        dailyCounts
      };

      await chrome.storage.local.set({
        totalBlocked: updated.totalBlocked,
        dailyCounts: updated.dailyCounts
      });

      return computeDerivedStats(updated);
    })
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === "UPDATE_SETTINGS") {
    enqueueStorageTask(async () => {
      const state = await ensureStateInitialized();
      const allowedKeys = [
        "hideShortsUI",
        "personalGoal",
        "productiveUrl",
        "productiveLabel",
        "estimatedMinutesPerBlock"
      ];
      const patch = {};

      for (const key of allowedKeys) {
        if (message.patch && message.patch[key] !== undefined) {
          patch[key] = message.patch[key];
        }
      }

      if (Object.keys(patch).length > 0) {
        await chrome.storage.local.set(patch);
      }

      return computeDerivedStats({ ...state, ...patch });
    })
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === "RESET_STATS") {
    enqueueStorageTask(async () => {
      const state = await ensureStateInitialized();
      const patch = {
        totalBlocked: 0,
        dailyCounts: {},
        firstInstalledDate: getLocalDateKey()
      };
      await chrome.storage.local.set(patch);
      return computeDerivedStats({ ...state, ...patch });
    })
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});
