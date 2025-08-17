// Track tab access times for recency sorting
browser.tabs.onActivated.addListener(async (activeInfo) => {
  const storage = await browser.storage.local.get('lastAccessTimes');
  const lastAccessTimes = storage.lastAccessTimes || {};
  lastAccessTimes[activeInfo.tabId] = Date.now();
  await browser.storage.local.set({ lastAccessTimes });
});

// Clean up stored times when tabs are closed
browser.tabs.onRemoved.addListener(async (tabId) => {
  const storage = await browser.storage.local.get('lastAccessTimes');
  const lastAccessTimes = storage.lastAccessTimes || {};
  delete lastAccessTimes[tabId];
  await browser.storage.local.set({ lastAccessTimes });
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
        maxResults: 50,
        showUrls: true,
        showWindowNumbers: true,
        theme: 'light'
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