# Emacs Tab Switcher for Firefox

A Firefox extension that provides Emacs-like tab management with fuzzy search and quick switching.

## Features

- **Alt+X** keyboard shortcut (like M-x in Emacs) to open tab switcher
- **Fuzzy search** through all open tabs by title and URL
- **Recency-based sorting** - most recently used tabs appear first
- **Keyboard navigation**:
  - Type to search
  - Arrow keys or Tab to navigate
  - Enter to switch
  - Escape to cancel
- **Visual highlights** for matched characters
- **Configurable settings** for search sensitivity and display options

## Installation

1. Download all files to a folder
2. Open Firefox and navigate to `about:debugging`
3. Click "This Firefox" in the sidebar
4. Click "Load Temporary Add-on"
5. Select the `manifest.json` file

For permanent installation, you'll need to sign the extension through Mozilla.

## Usage

1. Press **Alt+X** to open the tab switcher
2. Start typing to filter tabs
3. Use arrow keys to select
4. Press Enter to switch to the selected tab

## Hiding Firefox's Native Tab Bar

To completely hide Firefox's tab bar:

1. Type `about:config` in the address bar
2. Search for `toolkit.legacyUserProfileCustomizations.stylesheets`
3. Set it to `true`
4. Find your Firefox profile folder (`about:support` → Profile Folder)
5. Create a `chrome` folder in your profile folder
6. Copy the provided `userChrome.css` file into the chrome folder
7. Restart Firefox

## Configuration

Access settings through the extension's options page:
- Adjust fuzzy search sensitivity
- Toggle URL display
- Toggle window number display

## Keyboard Shortcuts

- **Alt+X**: Open tab switcher
- **Arrow Up/Down**: Navigate through tabs
- **Tab**: Next tab
- **Enter**: Switch to selected tab
- **Escape**: Close switcher

## Files

- `manifest.json` - Extension configuration
- `popup.html/js/css` - Tab switcher interface
- `background.js` - Tab tracking and management
- `options.html/js/css` - Settings page
- `userChrome.css` - CSS to hide Firefox tab bar
- `fuse.min.js` - Fuzzy search library
- `icon.png` - Extension icon