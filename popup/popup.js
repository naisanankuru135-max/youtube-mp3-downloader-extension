/**
 * YouTube MP3 Downloader - Popup Script
 */

document.addEventListener('DOMContentLoaded', async () => {
  const speedSelect = document.getElementById('speedSelect');
  const bitrateSelect = document.getElementById('bitrateSelect');
  const muteCheckbox = document.getElementById('muteCheckbox');
  const saveBtn = document.getElementById('saveBtn');
  const savedMsg = document.getElementById('savedMsg');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const statusDetail = document.getElementById('statusDetail');

  // Load saved settings
  const settings = await chrome.storage.local.get({
    speed: 4,
    bitrate: 192,
    muteOutput: true
  });

  speedSelect.value = String(settings.speed);
  bitrateSelect.value = String(settings.bitrate);
  muteCheckbox.checked = Boolean(settings.muteOutput);

  // Check local server connection status
  checkServerStatus();

  async function checkServerStatus() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'check_local_server' });
      if (response && response.online) {
        statusDot.className = 'status-indicator online';
        statusText.textContent = 'ローカルサーバー: 接続中 (高速モード可)';
        statusDetail.textContent = `yt-dlp 連携準備完了 (v${response.version || '1.0'})`;
      } else {
        statusDot.className = 'status-indicator offline';
        statusText.textContent = 'ローカルサーバー: 未起動';
        statusDetail.textContent = 'ブラウザ内録音またはWeb連携が利用可能です';
      }
    } catch (e) {
      statusDot.className = 'status-indicator offline';
      statusText.textContent = 'ローカルサーバー: 未起動';
      statusDetail.textContent = 'ブラウザ内録音またはWeb連携が利用可能です';
    }
  }

  // Save settings
  saveBtn.addEventListener('click', async () => {
    await chrome.storage.local.set({
      speed: Number(speedSelect.value),
      bitrate: Number(bitrateSelect.value),
      muteOutput: muteCheckbox.checked
    });

    savedMsg.classList.add('show');
    setTimeout(() => {
      savedMsg.classList.remove('show');
    }, 2000);
  });
});
