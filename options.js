// Load saved settings
async function loadSettings() {
  const storage = await browser.storage.local.get('settings');
  const settings = storage.settings || {
    fuzzyThreshold: 0.3,
    showUrls: true,
    showWindowNumbers: true,
    theme: 'light'
  };
  
  document.getElementById('fuzzy-threshold').value = settings.fuzzyThreshold;
  document.getElementById('threshold-value').textContent = settings.fuzzyThreshold;
  document.getElementById('show-urls').checked = settings.showUrls;
  document.getElementById('show-window-numbers').checked = settings.showWindowNumbers;
  document.getElementById('theme-select').value = settings.theme;
  
  // Apply theme to options page
  document.documentElement.setAttribute('data-theme', settings.theme);
}

// Save settings
async function saveSettings() {
  const settings = {
    fuzzyThreshold: parseFloat(document.getElementById('fuzzy-threshold').value),
    showUrls: document.getElementById('show-urls').checked,
    showWindowNumbers: document.getElementById('show-window-numbers').checked,
    theme: document.getElementById('theme-select').value
  };
  
  await browser.storage.local.set({ settings });
  
  // Show status message
  const status = document.getElementById('status');
  status.classList.remove('hidden');
  setTimeout(() => {
    status.classList.add('hidden');
  }, 2000);
}

// Update threshold value display
document.getElementById('fuzzy-threshold').addEventListener('input', (e) => {
  document.getElementById('threshold-value').textContent = e.target.value;
});

// Live theme preview
document.getElementById('theme-select').addEventListener('change', (e) => {
  document.documentElement.setAttribute('data-theme', e.target.value);
});

// Save button
document.getElementById('save').addEventListener('click', saveSettings);

// Copy CSS button
document.getElementById('copy-css').addEventListener('click', () => {
  const cssContent = `/* Hide Firefox Tab Bar - Add this to your userChrome.css file */
/* Location: Firefox Profile Folder/chrome/userChrome.css */

/* Hide main tab bar */
#TabsToolbar {
  visibility: collapse !important;
}

/* Hide sidebar header tabs */
#sidebar-header {
  visibility: collapse !important;
}

/* Optional: Hide title bar (be careful with this on some systems) */
#titlebar {
  visibility: collapse !important;
}

/* Optional: Adjust toolbar spacing */
#nav-bar {
  margin-top: -2px !important;
}

/* Show tab bar on hover (safety feature) */
/* Uncomment if you want to be able to access tabs by hovering at the top */
/*
#navigator-toolbox:hover #TabsToolbar {
  visibility: visible !important;
}
*/`;
  
  navigator.clipboard.writeText(cssContent).then(() => {
    const copied = document.getElementById('css-copied');
    copied.classList.remove('hidden');
    setTimeout(() => {
      copied.classList.add('hidden');
    }, 2000);
  });
});

// Load settings on page load
document.addEventListener('DOMContentLoaded', loadSettings);