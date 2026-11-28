/**
 * YouTube MP3 Downloader - Background Service Worker
 * Handles file downloads, message routing, and local server connectivity checks.
 */

// Initialize default settings on install
chrome.runtime.onInstalled.addListener(async () => {
  const currentSettings = await chrome.storage.local.get(['speed', 'bitrate', 'muteOutput']);
  if (currentSettings.speed === undefined) {
    await chrome.storage.local.set({
      speed: 4,          // 4x recording speed
      bitrate: 192,      // 192 kbps MP3 quality
      muteOutput: true   // Mute speaker output during fast-forward capture
    });
  }
  console.log('YouTube MP3 Downloader installed successfully.');
});

// Handle messages from content script or popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'check_local_server') {
    (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1500);
        const res = await fetch('http://127.0.0.1:8765/status', {
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          sendResponse({ online: true, version: data.version || '1.0' });
        } else {
          sendResponse({ online: false });
        }
      } catch (e) {
        sendResponse({ online: false });
      }
    })();
    return true; // Keep message channel open for async response
  }

  if (message.action === 'download_file') {
    (async () => {
      try {
        const downloadId = await chrome.downloads.download({
          url: message.url,
          filename: message.filename || 'download.mp3',
          saveAs: false
        });
        sendResponse({ success: true, downloadId });
      } catch (err) {
        console.error('Download error:', err);
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }
});
