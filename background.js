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

// Handle browser action click and keyboard shortcut
async function toggleTabSwitcher(tab) {
  console.log('toggleTabSwitcher called for tab:', tab.id, tab.url);
  try {
    // Inject CSS and JS into the active tab
    console.log('Injecting CSS...');
    await browser.tabs.insertCSS(tab.id, { file: "content.css" });
    
    console.log('Injecting content.js...');
    await browser.tabs.executeScript(tab.id, { file: "content.js" });
    
    // Try to inject fuse.js - if it fails, content script will use simple search
    try {
      console.log('Injecting fuse.min.js...');
      await browser.tabs.executeScript(tab.id, { file: "fuse.min.js" });
      console.log('Fuse.js injected successfully');
    } catch (fuseError) {
      console.warn('Fuse.js injection failed, using simple search:', fuseError);
    }
    
    console.log('Sending toggle message...');
    // Send message to toggle the switcher
    await browser.tabs.sendMessage(tab.id, { action: 'toggleTabSwitcher' });
    console.log('Toggle message sent successfully');
  } catch (error) {
    console.error('Failed to inject content script:', error);
  }
}

// Handle browser action click
browser.browserAction.onClicked.addListener(async (tab) => {
  console.log('Browser action clicked');
  await toggleTabSwitcher(tab);
});

// Handle keyboard shortcut
browser.commands.onCommand.addListener(async (command) => {
  console.log('Command received:', command);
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