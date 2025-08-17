// Avoid conflicts if already injected
(function() {
  if (window.emacsTabSwitcherLoaded) {
    console.log('Emacs tab switcher already loaded, skipping');
    return;
  }
  window.emacsTabSwitcherLoaded = true;
  console.log('Emacs tab switcher content script loaded');

let allTabs = [];
let filteredTabs = [];
let selectedIndex = 0;
let fuse;
let lastAccessTimes = {};
let isOverlayVisible = false;

// Create overlay HTML
function createOverlay() {
  if (document.getElementById('emacs-tab-switcher-overlay')) {
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = 'emacs-tab-switcher-overlay';
  overlay.innerHTML = `
    <input type="text" id="emacs-tab-switcher-search" placeholder="Switch to tab (fuzzy search)..." autocomplete="off">
    <div id="emacs-tab-switcher-list"></div>
  `;
  
  document.body.appendChild(overlay);
  
  const searchInput = document.getElementById('emacs-tab-switcher-search');
  
  // Event listeners
  searchInput.addEventListener('input', (e) => {
    filterTabs(e.target.value);
  });
  
  searchInput.addEventListener('keydown', handleKeydown);
  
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
      
    case 'Enter':
      e.preventDefault();
      if (filteredTabs[selectedIndex]) {
        const tab = filteredTabs[selectedIndex].item || filteredTabs[selectedIndex];
        switchToTab(tab.id);
      }
      break;
      
    case 'Escape':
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
      <div class="tab-window">Window ${tab.windowId}</div>
    `;
    
    tabItem.addEventListener('click', () => switchToTab(tab.id));
    tabList.appendChild(tabItem);
  });
  
  // Scroll selected item into view
  const selected = tabList.children[selectedIndex];
  if (selected) {
    selected.scrollIntoView({ block: 'nearest' });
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
      console.log('Using simple search fallback');
      filteredTabs = simpleSearch(allTabs, query);
    }
  }
  selectedIndex = 0;
  renderTabs();
}

async function switchToTab(tabId) {
  // Send message to background script to switch tab
  browser.runtime.sendMessage({
    action: 'switchToTab',
    tabId: tabId
  });
  hideOverlay();
}

async function applyTheme() {
  const result = await browser.storage.local.get('settings');
  const settings = result.settings || { theme: 'light' };
  document.documentElement.setAttribute('data-theme', settings.theme);
}

async function showOverlay() {
  if (isOverlayVisible) return;
  
  createOverlay();
  await applyTheme();
  
  // Get tabs from background script
  const response = await browser.runtime.sendMessage({ action: 'getAllTabs' });
  allTabs = response.tabs;
  lastAccessTimes = response.lastAccessTimes;
  filteredTabs = allTabs;
  
  // Initialize Fuse.js for fuzzy search if available
  if (typeof Fuse !== 'undefined') {
    console.log('Initializing Fuse.js');
    fuse = new Fuse(allTabs, {
      keys: ['title', 'url'],
      threshold: 0.3,
      includeMatches: true,
      ignoreLocation: true,
      useExtendedSearch: false
    });
  } else {
    console.log('Fuse.js not available, will use simple search');
    fuse = null;
  }
  
  selectedIndex = 0;
  renderTabs();
  
  const overlay = document.getElementById('emacs-tab-switcher-overlay');
  const searchInput = document.getElementById('emacs-tab-switcher-search');
  
  overlay.classList.add('visible');
  searchInput.value = '';
  searchInput.focus();
  
  isOverlayVisible = true;
}

function hideOverlay() {
  const overlay = document.getElementById('emacs-tab-switcher-overlay');
  if (overlay) {
    overlay.classList.remove('visible');
  }
  isOverlayVisible = false;
}

// Listen for messages from background script
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('Content script received message:', message);
  if (message.action === 'toggleTabSwitcher') {
    console.log('Toggling tab switcher, currently visible:', isOverlayVisible);
    if (isOverlayVisible) {
      hideOverlay();
    } else {
      showOverlay();
    }
  }
});

// Global keyboard shortcut listener
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === '.') {
    e.preventDefault();
    if (isOverlayVisible) {
      hideOverlay();
    } else {
      showOverlay();
    }
  }
});

})(); // Close the IIFE wrapper