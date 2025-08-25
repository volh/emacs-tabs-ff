// Notify content scripts of cache invalidation
async function notifyCacheInvalidation() {
  try {
    const tabs = await browser.tabs.query({});
    for (const tab of tabs) {
      try {
        await browser.tabs.sendMessage(tab.id, { action: 'invalidateCache' });
      } catch (error) {
        // Content script may not be loaded on this tab
      }
    }
  } catch (error) {
    // Error querying tabs
  }
}

// Throttle invalidation messages to avoid spamming all tabs
let invalidateTimer = null;
function scheduleCacheInvalidation() {
  if (invalidateTimer) return;
  invalidateTimer = setTimeout(() => {
    invalidateTimer = null;
    notifyCacheInvalidation();
  }, 100);
}

// Track tab access times for recency sorting
browser.tabs.onActivated.addListener(async (activeInfo) => {
  const storage = await browser.storage.local.get('lastAccessTimes');
  const lastAccessTimes = storage.lastAccessTimes || {};
  lastAccessTimes[activeInfo.tabId] = Date.now();
  await browser.storage.local.set({ lastAccessTimes });
  
  // Invalidate cache when tab order changes
  scheduleCacheInvalidation();
});

// Clean up stored times when tabs are closed
browser.tabs.onRemoved.addListener(async (tabId) => {
  const storage = await browser.storage.local.get('lastAccessTimes');
  const lastAccessTimes = storage.lastAccessTimes || {};
  delete lastAccessTimes[tabId];
  await browser.storage.local.set({ lastAccessTimes });
  
  // Invalidate cache when tabs are removed
  scheduleCacheInvalidation();
});

// Invalidate cache when new tabs are created
browser.tabs.onCreated.addListener(async (tab) => {
  scheduleCacheInvalidation();
});

// Invalidate cache when tabs are updated (title/URL changes)
browser.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.title || changeInfo.url) {
    scheduleCacheInvalidation();
  }
});

// Handle browser action click and keyboard shortcut
async function toggleTabSwitcher(tab) {
  try {
    // Inject CSS and JS into the active tab
    await browser.tabs.insertCSS(tab.id, { file: "content.css" });
    await browser.tabs.executeScript(tab.id, { file: "content.js" });
    
    // Try to inject fuse.js - if it fails, content script will use simple search
    try {
      await browser.tabs.executeScript(tab.id, { file: "fuse.min.js" });
    } catch (fuseError) {
      // Silently fall back to simple search
    }
    
    // Wait a bit for content script to initialize
    setTimeout(async () => {
      try {
        await browser.tabs.sendMessage(tab.id, { action: 'toggleTabSwitcher' });
      } catch (msgError) {
        // Content script may not be ready yet
      }
    }, 100);
  } catch (error) {
    // Extension cannot run on this page
  }
}

// Handle browser action click
browser.browserAction.onClicked.addListener(async (tab) => {
  await toggleTabSwitcher(tab);
});

// Handle keyboard shortcut
browser.commands.onCommand.addListener(async (command) => {
  if (command === "_execute_browser_action") {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (tabs[0]) {
      await toggleTabSwitcher(tabs[0]);
    }
  }
});

// Handle messages from content scripts
browser.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.action === 'getAllTabs') {
    const lastAccessStorage = await browser.storage.local.get('lastAccessTimes');
    const lastAccessTimes = lastAccessStorage.lastAccessTimes || {};
    
    const tabs = await browser.tabs.query({});
    const currentTab = await browser.tabs.query({ active: true, currentWindow: true });
    const currentTabId = currentTab[0].id;
    
    // Create a mapping of window IDs to user-friendly numbers
    const uniqueWindowIds = [...new Set(tabs.map(tab => tab.windowId))];
    uniqueWindowIds.sort(); // Sort for consistent numbering
    const windowMapping = {};
    uniqueWindowIds.forEach((windowId, index) => {
      windowMapping[windowId] = index + 1;
    });
    
    // Sort by recency (last access time) and move current tab to end
    tabs.sort((a, b) => {
      if (a.id === currentTabId) return 1;
      if (b.id === currentTabId) return -1;
      
      const timeA = lastAccessTimes[a.id] || 0;
      const timeB = lastAccessTimes[b.id] || 0;
      return timeB - timeA;
    });
    
    const formattedTabs = tabs.map(tab => ({
      id: tab.id,
      title: tab.title || 'Untitled',
      url: tab.url || '',
      favIconUrl: tab.favIconUrl || '',
      windowId: tab.windowId,
      windowNumber: windowMapping[tab.windowId],
      active: tab.active
    }));
    
    return Promise.resolve({
      tabs: formattedTabs,
      lastAccessTimes: lastAccessTimes
    });
  }
  
  if (message.action === 'switchToTab') {
    const tabId = message.tabId;
    
    // Update last access time
    const storage = await browser.storage.local.get('lastAccessTimes');
    const lastAccessTimes = storage.lastAccessTimes || {};
    lastAccessTimes[tabId] = Date.now();
    await browser.storage.local.set({ lastAccessTimes });
    
    // Switch to tab
    await browser.tabs.update(tabId, { active: true });
    const tab = await browser.tabs.get(tabId);
    await browser.windows.update(tab.windowId, { focused: true });
    
    return Promise.resolve({ success: true });
  }
});

// Initialize storage on install
browser.runtime.onInstalled.addListener(async () => {
  // Set default settings
  const settings = await browser.storage.local.get('settings');
  if (!settings.settings) {
    await browser.storage.local.set({
      settings: {
        shortcut: 'Ctrl+.',
        fuzzyThreshold: 0.3,
        showUrls: true,
        showWindowNumbers: true,
        theme: 'light',
        placement: 'top-center',
        keybinding: 'Ctrl+Period',
        maxItems: 20
      }
    });
  }
  
  // Initialize last access times for existing tabs
  const tabs = await browser.tabs.query({});
  const lastAccessTimes = {};
  tabs.forEach((tab, index) => {
    lastAccessTimes[tab.id] = Date.now() - (tabs.length - index) * 1000;
  });
  await browser.storage.local.set({ lastAccessTimes });
});