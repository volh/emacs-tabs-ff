// Avoid conflicts if already injected
(function() {
  if (window.emacsTabSwitcherLoaded) {
    // Try to toggle existing instance
    if (window.toggleExistingTabSwitcher) {
      window.toggleExistingTabSwitcher();
    }
    return;
  }
  window.emacsTabSwitcherLoaded = true;

  // Add message listener immediately
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'toggleTabSwitcher') {
      try {
        if (isOverlayVisible) {
          hideOverlay();
        } else {
          showOverlay();
        }
      } catch (error) {
        // Error handling
      }
    } else if (message.action === 'invalidateCache') {
      // Cache invalidation from background script
      cacheValid = false;
      updateTabCache();
    }
  });

let allTabs = [];
let filteredTabs = [];
let selectedIndex = 0;
let fuse;
let lastAccessTimes = {};
let isOverlayVisible = false;

// Performance caching
let cachedTabs = [];
let cachedFuse = null;
let cacheValid = false;
let cacheUpdatePending = false;

// Create overlay HTML
function createOverlay() {
  // Remove any existing overlay first
  const existing = document.getElementById('emacs-tab-switcher-overlay');
  if (existing) {
    existing.remove();
  }

  const overlay = document.createElement('div');
  overlay.id = 'emacs-tab-switcher-overlay';
  overlay.innerHTML = `
    <div class="emacs-header">
      <input type="text" id="emacs-tab-switcher-search" placeholder="Switch to tab (fuzzy search)..." autocomplete="off">
      <button id="emacs-close-btn" title="Close (Esc)">✕</button>
    </div>
    <div id="emacs-tab-switcher-list"></div>
  `;

  document.body.appendChild(overlay);

  const searchInput = document.getElementById('emacs-tab-switcher-search');
  const closeBtn = document.getElementById('emacs-close-btn');

  // Event listeners
  searchInput.addEventListener('input', (e) => {
    filterTabs(e.target.value);
  });
  
  // Close button listener
  closeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideOverlay();
  });

  // Add Escape handling directly to input with high priority
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hideOverlay();
      return;
    }
    handleKeydown(e);
  });

  // Close on outside click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      hideOverlay();
    }
  });
}

function handleKeydown(e) {
  const tabList = document.getElementById('emacs-tab-switcher-list');
  const tabCount = tabList.children.length;

  switch(e.key) {
    case 'ArrowDown':
    case 'Tab':
      e.preventDefault();
      selectedIndex = (selectedIndex + 1) % tabCount;
      renderTabs();
      break;

    case 'ArrowUp':
      e.preventDefault();
      selectedIndex = (selectedIndex - 1 + tabCount) % tabCount;
      renderTabs();
      break;

    case 'j':
      if (e.ctrlKey) {
        e.preventDefault();
        selectedIndex = (selectedIndex + 1) % tabCount;
        renderTabs();
      }
      break;

    case 'k':
      if (e.ctrlKey) {
        e.preventDefault();
        selectedIndex = (selectedIndex - 1 + tabCount) % tabCount;
        renderTabs();
      }
      break;

    case 'g':
      if (e.ctrlKey) {
        e.preventDefault();
        hideOverlay();
      }
      break;

    case 'Enter':
      e.preventDefault();
      if (filteredTabs[selectedIndex]) {
        const tab = filteredTabs[selectedIndex].item || filteredTabs[selectedIndex];
        switchToTab(tab.id);
      }
      break;

    case 'Escape':
      e.preventDefault();
      hideOverlay();
      break;
  }
}

function highlightMatch(text, indices) {
  if (!indices || indices.length === 0) return escapeHtml(text);

  let result = '';
  let lastIndex = 0;

  for (const [start, end] of indices) {
    result += escapeHtml(text.substring(lastIndex, start));
    result += `<span class="emacs-highlight">${escapeHtml(text.substring(start, end + 1))}</span>`;
    lastIndex = end + 1;
  }

  result += escapeHtml(text.substring(lastIndex));
  return result;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function renderTabs() {
  const tabList = document.getElementById('emacs-tab-switcher-list');
  tabList.innerHTML = '';

  filteredTabs.forEach((item, index) => {
    const tab = item.item || item;
    const tabItem = document.createElement('div');
    tabItem.className = 'emacs-tab-item';
    if (index === selectedIndex) {
      tabItem.classList.add('selected');
    }

    let titleHtml = tab.title;
    let urlHtml = tab.url;

    if (item.matches) {
      item.matches.forEach(match => {
        if (match.key === 'title') {
          titleHtml = highlightMatch(tab.title, match.indices);
        } else if (match.key === 'url') {
          urlHtml = highlightMatch(tab.url, match.indices);
        }
      });
    }

    const faviconHtml = tab.favIconUrl
      ? `<img class="favicon" src="${tab.favIconUrl}" onerror="this.style.display='none'">`
      : '<div class="favicon"></div>';

    tabItem.innerHTML = `
      ${faviconHtml}
      <div class="tab-info">
        <div class="tab-title">${titleHtml}</div>
        <div class="tab-url">${urlHtml}</div>
      </div>
      <div class="tab-window">Window ${tab.windowNumber}</div>
    `;

    tabItem.addEventListener('click', () => switchToTab(tab.id));
    tabList.appendChild(tabItem);
  });

  // Scroll selected item into view
  const selected = tabList.children[selectedIndex];
  if (selected) {
    selected.scrollIntoView({ block: 'nearest' });
  }

  // Ensure input stays focused after rendering
  const searchInput = document.getElementById('emacs-tab-switcher-search');
  if (searchInput && document.activeElement !== searchInput) {
    searchInput.focus();
  }
}

// Optimized rendering with batching for better performance
function renderTabsOptimized() {
  const tabList = document.getElementById('emacs-tab-switcher-list');
  
  // Use DocumentFragment for efficient DOM manipulation
  const fragment = document.createDocumentFragment();
  const batchSize = 10; // Render in batches to avoid blocking
  
  function renderBatch(startIndex) {
    const endIndex = Math.min(startIndex + batchSize, filteredTabs.length);
    
    for (let index = startIndex; index < endIndex; index++) {
      const item = filteredTabs[index];
      const tab = item.item || item;
      const tabItem = document.createElement('div');
      tabItem.className = 'emacs-tab-item';
      if (index === selectedIndex) {
        tabItem.classList.add('selected');
      }
      
      let titleHtml = tab.title;
      let urlHtml = tab.url;
      
      if (item.matches) {
        item.matches.forEach(match => {
          if (match.key === 'title') {
            titleHtml = highlightMatch(tab.title, match.indices);
          } else if (match.key === 'url') {
            urlHtml = highlightMatch(tab.url, match.indices);
          }
        });
      }
      
      const faviconHtml = tab.favIconUrl 
        ? `<img class="favicon" src="${tab.favIconUrl}" onerror="this.style.display='none'">`
        : '<div class="favicon"></div>';
      
      tabItem.innerHTML = `
        ${faviconHtml}
        <div class="tab-info">
          <div class="tab-title">${titleHtml}</div>
          <div class="tab-url">${urlHtml}</div>
        </div>
        <div class="tab-window">Window ${tab.windowNumber}</div>
      `;
      
      tabItem.addEventListener('click', () => switchToTab(tab.id));
      fragment.appendChild(tabItem);
    }
    
    // If this is the first batch, clear and add immediately
    if (startIndex === 0) {
      tabList.innerHTML = '';
      tabList.appendChild(fragment.cloneNode(true));
      
      // Scroll selected item into view
      const selected = tabList.children[selectedIndex];
      if (selected) {
        selected.scrollIntoView({ block: 'nearest' });
      }
      
      // Clear fragment for next batch
      while (fragment.firstChild) {
        fragment.removeChild(fragment.firstChild);
      }
    } else {
      // Append subsequent batches
      tabList.appendChild(fragment.cloneNode(true));
      while (fragment.firstChild) {
        fragment.removeChild(fragment.firstChild);
      }
    }
    
    // Schedule next batch
    if (endIndex < filteredTabs.length) {
      requestAnimationFrame(() => renderBatch(endIndex));
    } else {
      // Ensure input stays focused after all batches complete
      const searchInput = document.getElementById('emacs-tab-switcher-search');
      if (searchInput && document.activeElement !== searchInput) {
        searchInput.focus();
      }
    }
  }
  
  // Start rendering from first batch
  if (filteredTabs.length > 0) {
    renderBatch(0);
  } else {
    tabList.innerHTML = '';
  }
}

// Simple search fallback if Fuse.js isn't available
function simpleSearch(tabs, query) {
  const lowerQuery = query.toLowerCase();
  return tabs.filter(tab =>
    tab.title.toLowerCase().includes(lowerQuery) ||
    tab.url.toLowerCase().includes(lowerQuery)
  ).map(tab => ({ item: tab }));
}

function filterTabs(query) {
  if (!query) {
    filteredTabs = allTabs;
  } else {
    if (typeof Fuse !== 'undefined' && fuse) {
      // Use Fuse.js if available
      const results = fuse.search(query);
      filteredTabs = results;
    } else {
      // Use simple search fallback
      filteredTabs = simpleSearch(allTabs, query);
    }
  }
  selectedIndex = 0;
  renderTabsOptimized();
}

async function switchToTab(tabId) {
  // Send message to background script to switch tab
  browser.runtime.sendMessage({
    action: 'switchToTab',
    tabId: tabId
  });
  hideOverlay();
}

async function applySettings() {
  const result = await browser.storage.local.get('settings');
  const settings = result.settings || {
    theme: 'light',
    placement: 'top-center',
    keybinding: 'Ctrl+Period',
    maxItems: 20
  };

  document.documentElement.setAttribute('data-theme', settings.theme);

  // Apply placement
  const overlay = document.getElementById('emacs-tab-switcher-overlay');
  if (overlay) {
    overlay.className = 'visible ' + settings.placement;
  }

  return settings;
}

// Expose toggle function globally
window.toggleExistingTabSwitcher = function() {
  if (isOverlayVisible) {
    hideOverlay();
  } else {
    showOverlay();
  }
};

async function showOverlay() {
  if (isOverlayVisible) return;

  // Step 1: Show overlay immediately with cached data
  createOverlay();
  const settings = cachedSettings;
  
  const overlay = document.getElementById('emacs-tab-switcher-overlay');
  const searchInput = document.getElementById('emacs-tab-switcher-search');
  
  // Apply cached settings immediately
  document.documentElement.setAttribute('data-theme', settings.theme || 'light');
  overlay.className = 'visible ' + (settings.placement || 'top-center');
  searchInput.value = '';
  searchInput.focus();
  isOverlayVisible = true;

  // Step 2: Use cached data if available, otherwise load fresh
  if (cacheValid && cachedTabs.length > 0) {
    // Use cached data for instant display
    allTabs = cachedTabs;
    fuse = cachedFuse;
    filteredTabs = cachedTabs;
    selectedIndex = 0;
    renderTabsOptimized();
  } else {
    // Fallback to loading fresh data
    try {
      const response = await browser.runtime.sendMessage({ action: 'getAllTabs' });
      allTabs = response.tabs;
      lastAccessTimes = response.lastAccessTimes;

      // Apply max items limit
      const limitedTabs = allTabs.slice(0, settings.maxItems || 20);
      filteredTabs = limitedTabs;

      // Initialize Fuse.js for fuzzy search if available
      if (typeof Fuse !== 'undefined') {
        fuse = new Fuse(limitedTabs, {
          keys: ['title', 'url'],
          threshold: settings.fuzzyThreshold || 0.3,
          includeMatches: true,
          ignoreLocation: true,
          useExtendedSearch: false
        });
      } else {
        fuse = null;
      }

      selectedIndex = 0;
      renderTabsOptimized();
      
      // Update cache for next time
      cachedTabs = limitedTabs;
      cachedFuse = fuse;
      cacheValid = true;
    } catch (error) {
      // Handle error gracefully
      filteredTabs = [];
      renderTabsOptimized();
    }
  }
}

function hideOverlay() {
  const overlay = document.getElementById('emacs-tab-switcher-overlay');
  if (overlay) {
    overlay.classList.remove('visible');
  }
  isOverlayVisible = false;
}

// Message listener is now at the top of the script

// Cache settings to avoid async calls on every keypress
let cachedSettings = { keybinding: 'Ctrl+Period' };

// Update cached settings when they change
async function updateCachedSettings() {
  const result = await browser.storage.local.get('settings');
  cachedSettings = result.settings || { keybinding: 'Ctrl+Period' };
  
  // Invalidate cache when settings change
  cacheValid = false;
}

// Background cache update function
async function updateTabCache() {
  if (cacheUpdatePending) return;
  cacheUpdatePending = true;
  
  try {
    // Get fresh data
    const response = await browser.runtime.sendMessage({ action: 'getAllTabs' });
    const freshTabs = response.tabs;
    const freshLastAccessTimes = response.lastAccessTimes;
    
    // Apply max items limit
    const settings = cachedSettings;
    const limitedTabs = freshTabs.slice(0, settings.maxItems || 20);
    
    // Pre-initialize Fuse.js
    let newFuse = null;
    if (typeof Fuse !== 'undefined') {
      newFuse = new Fuse(limitedTabs, {
        keys: ['title', 'url'],
        threshold: settings.fuzzyThreshold || 0.3,
        includeMatches: true,
        ignoreLocation: true,
        useExtendedSearch: false
      });
    }
    
    // Update cache atomically
    cachedTabs = limitedTabs;
    cachedFuse = newFuse;
    lastAccessTimes = freshLastAccessTimes;
    cacheValid = true;
  } catch (error) {
    // Fallback to live data if cache update fails
  } finally {
    cacheUpdatePending = false;
  }
}

// Initialize cached settings and start background caching
updateCachedSettings();

// Initialize cache immediately
updateTabCache();

// Proactive cache updates (when likely to be used soon)
let lastInteractionTime = 0;
const CACHE_REFRESH_DELAY = 2000; // 2 seconds after user interaction

function scheduleProactiveUpdate() {
  lastInteractionTime = Date.now();
  setTimeout(() => {
    // Only update if no recent interaction (avoid interfering with active use)
    if (Date.now() - lastInteractionTime >= CACHE_REFRESH_DELAY && !isOverlayVisible) {
      updateTabCache();
    }
  }, CACHE_REFRESH_DELAY);
}

// Update cache on likely trigger events
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    scheduleProactiveUpdate();
  }
});

// Note: Keyboard activity detection is handled in the main keydown listener below

// Global keyboard shortcut listener (using capture phase for overlay keys)
document.addEventListener('keydown', (e) => {
  // Handle overlay-specific keys when overlay is visible
  if (isOverlayVisible) {
    if (e.key === 'Escape' || (e.ctrlKey && e.key === 'g')) {
      e.preventDefault();
      e.stopPropagation();
      hideOverlay();
      return;
    }
  }
  
  // Proactive cache update on Ctrl key activity
  if (e.ctrlKey && !isOverlayVisible) {
    scheduleProactiveUpdate();
  }

  // Use cached settings to avoid async delay
  const settings = cachedSettings;

  // Parse the keybinding
  const parts = settings.keybinding.split('+');
  const needsCtrl = parts.includes('Ctrl');
  const needsAlt = parts.includes('Alt');
  const needsShift = parts.includes('Shift');
  const needsMeta = parts.includes('Meta');
  const keyPart = parts[parts.length - 1];

  // Convert key names back to event.key values
  let targetKey = keyPart;
  if (keyPart === 'Period') targetKey = '.';
  else if (keyPart === 'Space') targetKey = ' ';
  else if (keyPart === 'Backtick') targetKey = '`';
  else if (keyPart === 'Semicolon') targetKey = ';';

  // Check if current key combination matches
  const matches = (
    e.ctrlKey === needsCtrl &&
    e.altKey === needsAlt &&
    e.shiftKey === needsShift &&
    e.metaKey === needsMeta &&
    e.key === targetKey
  );

  if (matches) {
    e.preventDefault();
    if (isOverlayVisible) {
      hideOverlay();
    } else {
      showOverlay();
    }
  }
}, true); // Use capture phase for higher priority

})(); // Close the IIFE wrapper
