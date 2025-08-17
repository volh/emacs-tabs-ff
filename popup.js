let allTabs = [];
let filteredTabs = [];
let selectedIndex = 0;
let fuse;
let lastAccessTimes = {};

async function loadLastAccessTimes() {
  const stored = await browser.storage.local.get('lastAccessTimes');
  if (stored.lastAccessTimes) {
    lastAccessTimes = stored.lastAccessTimes;
  }
}

async function updateLastAccessTime(tabId) {
  lastAccessTimes[tabId] = Date.now();
  await browser.storage.local.set({ lastAccessTimes });
}

async function getAllTabs() {
  await loadLastAccessTimes();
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
  
  return tabs.map(tab => ({
    id: tab.id,
    title: tab.title || 'Untitled',
    url: tab.url || '',
    favIconUrl: tab.favIconUrl || '',
    windowId: tab.windowId,
    active: tab.active
  }));
}

function highlightMatch(text, indices) {
  if (!indices || indices.length === 0) return escapeHtml(text);
  
  let result = '';
  let lastIndex = 0;
  
  for (const [start, end] of indices) {
    result += escapeHtml(text.substring(lastIndex, start));
    result += `<span class="highlight">${escapeHtml(text.substring(start, end + 1))}</span>`;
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
  const tabList = document.getElementById('tab-list');
  tabList.innerHTML = '';
  
  filteredTabs.forEach((item, index) => {
    const tab = item.item || item;
    const tabItem = document.createElement('div');
    tabItem.className = 'tab-item';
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

async function switchToTab(tabId) {
  await updateLastAccessTime(tabId);
  await browser.tabs.update(tabId, { active: true });
  const tab = await browser.tabs.get(tabId);
  await browser.windows.update(tab.windowId, { focused: true });
  window.close();
}

function filterTabs(query) {
  if (!query) {
    filteredTabs = allTabs;
  } else {
    const results = fuse.search(query);
    filteredTabs = results;
  }
  selectedIndex = 0;
  renderTabs();
}

async function applyTheme() {
  const storage = await browser.storage.local.get('settings');
  const settings = storage.settings || { theme: 'light' };
  document.documentElement.setAttribute('data-theme', settings.theme);
}

async function init() {
  await applyTheme();
  allTabs = await getAllTabs();
  filteredTabs = allTabs;
  
  // Initialize Fuse.js for fuzzy search
  fuse = new Fuse(allTabs, {
    keys: ['title', 'url'],
    threshold: 0.3,
    includeMatches: true,
    ignoreLocation: true,
    useExtendedSearch: false
  });
  
  renderTabs();
  
  const searchInput = document.getElementById('search-input');
  searchInput.focus();
  
  searchInput.addEventListener('input', (e) => {
    filterTabs(e.target.value);
  });
  
  searchInput.addEventListener('keydown', (e) => {
    const tabList = document.getElementById('tab-list');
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
        window.close();
        break;
    }
  });
}

document.addEventListener('DOMContentLoaded', init);