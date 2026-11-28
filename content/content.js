/**
 * YouTube MP3 Downloader - Content Script
 * Injects MP3 download button into YouTube video pages and manages download flows.
 */

(function () {
  'use strict';

  // Prevent multiple injections
  if (window.__yt_mp3_downloader_injected) return;
  window.__yt_mp3_downloader_injected = true;

  let currentRecorder = null;
  let activeToast = null;

  /**
   * Sanitize string for valid filenames
   */
  function sanitizeFilename(title) {
    if (!title) return 'youtube-audio';
    return title
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/[\x00-\x1f\x80-\x9f]/g, '')
      .trim()
      .substring(0, 100);
  }

  /**
   * Get current video title
   */
  function getVideoTitle() {
    // 1. YouTube title element
    const titleEl = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1 yt-formatted-string, h1.title');
    if (titleEl && titleEl.textContent) {
      return titleEl.textContent.trim();
    }
    // 2. document.title fallback (strip " - YouTube")
    return document.title.replace(/\s*-\s*YouTube$/, '').trim() || 'youtube-audio';
  }

  /**
   * Show stylish in-page toast notification
   */
  function showToast(options) {
    if (activeToast) {
      activeToast.remove();
      activeToast = null;
    }

    const toast = document.createElement('div');
    toast.className = 'yt-mp3-toast';

    const header = document.createElement('div');
    header.className = 'yt-mp3-toast-header';

    const titleEl = document.createElement('div');
    titleEl.className = 'yt-mp3-toast-title';
    titleEl.innerHTML = options.title || '🎵 MP3 ダウンローダー';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'yt-mp3-toast-close';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => {
      toast.remove();
      if (activeToast === toast) activeToast = null;
    };

    header.appendChild(titleEl);
    header.appendChild(closeBtn);
    toast.appendChild(header);

    if (options.body) {
      const body = document.createElement('div');
      body.style.fontSize = '13px';
      body.style.lineHeight = '1.4';
      body.style.color = '#cccccc';
      body.innerHTML = options.body;
      toast.appendChild(body);
    }

    if (options.showProgress) {
      const progressBg = document.createElement('div');
      progressBg.className = 'yt-mp3-progress-bar-bg';
      const progressFill = document.createElement('div');
      progressFill.className = 'yt-mp3-progress-bar-fill';
      progressBg.appendChild(progressFill);
      toast.appendChild(progressBg);

      const footer = document.createElement('div');
      footer.className = 'yt-mp3-toast-footer';
      
      const statusText = document.createElement('span');
      statusText.textContent = options.statusText || '準備中...';

      const actionBtn = document.createElement('button');
      actionBtn.className = 'yt-mp3-toast-btn primary';
      actionBtn.textContent = '今すぐ保存';
      actionBtn.onclick = options.onActionClick || (() => {});

      footer.appendChild(statusText);
      footer.appendChild(actionBtn);
      toast.appendChild(footer);

      toast._updateProgress = (percent, text) => {
        progressFill.style.width = `${percent}%`;
        if (text) statusText.textContent = text;
      };
    }

    document.body.appendChild(toast);
    toast.style.display = 'block';
    activeToast = toast;

    if (options.autoClose) {
      setTimeout(() => {
        if (activeToast === toast) {
          toast.remove();
          activeToast = null;
        }
      }, options.autoClose);
    }

    return toast;
  }

  /**
   * Action 1: Local yt-dlp server download (Fastest & Best Quality)
   */
  async function downloadViaLocalServer(videoUrl, videoTitle) {
    const toast = showToast({
      title: '⚡ ローカル高速保存中...',
      body: `「${videoTitle}」を高音質MP3としてダウンロードしています...`,
      showProgress: true,
      statusText: 'ローカルサーバーに接続中...'
    });

    try {
      // Send request to local server via service worker or directly
      const response = await fetch('http://127.0.0.1:8765/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: videoUrl, title: videoTitle })
      }).catch(() => null);

      if (!response || !response.ok) {
        toast.remove();
        showToast({
          title: '⚠️ ローカルサーバー未検出',
          body: 'ローカルの <code>server.py</code> が起動していません。<br>「🎙️ ブラウザ内録音」または「🌐 Webダウンローダー」をご利用ください。',
          autoClose: 6000
        });
        return;
      }

      const result = await response.json();
      toast.remove();
      showToast({
        title: '✅ ダウンロード完了',
        body: `「${result.filename || videoTitle + '.mp3'}」をPCのダウンロードフォルダに保存しました！`,
        autoClose: 5000
      });
    } catch (err) {
      console.error(err);
      toast.remove();
      showToast({
        title: '❌ エラー',
        body: `ダウンロード中にエラーが発生しました: ${err.message}`,
        autoClose: 5000
      });
    }
  }

  /**
   * Directly triggers download for a Blob using DOM MouseEvent without bubbling
   */
  function triggerDirectDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    (document.documentElement || document.body).appendChild(a);

    // Dispatch click with bubbles: false to prevent YouTube router interception
    const evt = new MouseEvent('click', {
      view: window,
      bubbles: false,
      cancelable: true
    });
    a.dispatchEvent(evt);

    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 60000);
  }

  /**
   * Action 2: In-Browser Video Audio Capture (100% works without any server)
   */
  async function downloadViaAudioCapture(videoElement, videoTitle) {
    if (currentRecorder && currentRecorder.isRecording) {
      showToast({
        title: '⚠️ 録音中',
        body: '既に別の録音処理が進行中です。',
        autoClose: 3000
      });
      return;
    }

    // Load settings from storage
    const settings = await chrome.storage.local.get({
      speed: 4,
      bitrate: 192,
      muteOutput: true
    });

    const speed = settings.speed;
    const recorder = new YouTubeAudioRecorder();
    currentRecorder = recorder;
    let saved = false;

    const handleSave = async (blob) => {
      if (saved) return;
      saved = true;
      currentRecorder = null;

      if (!blob || blob.size === 0) {
        if (activeToast === toast) {
          toast.remove();
          activeToast = null;
        }
        showToast({
          title: '⚠️ 保存失敗',
          body: '音声データを取得できませんでした。動画を少し再生してから再度お試しください。',
          autoClose: 5000
        });
        return;
      }

      const safeTitle = sanitizeFilename(videoTitle);
      const filename = `${safeTitle}.mp3`;
      const sizeMB = (blob.size / (1024 * 1024)).toFixed(2);

      // 1. Attempt automatic download immediately
      try {
        triggerDirectDownload(blob, filename);
      } catch (err) {
        console.warn('Direct download attempt failed:', err);
      }

      // 2. Remove progress toast and show completion toast with manual download button
      if (activeToast === toast) {
        toast.remove();
        activeToast = null;
      }

      const successToast = showToast({
        title: '✅ 録音・MP3変換完了！',
        body: `「${videoTitle}」<br><span style="font-size:11px;color:#888;">サイズ: ${sizeMB} MB</span><br><span style="font-size:11px;color:#00e676;">自動でダウンロードを開始しました。</span>`,
        autoClose: 20000
      });

      // Add prominent green download button as guaranteed fallback
      const dlBtn = document.createElement('button');
      dlBtn.className = 'yt-mp3-toast-btn success';
      dlBtn.innerHTML = `📥 MP3ファイルを保存する (${sizeMB} MB)`;
      dlBtn.onclick = () => {
        triggerDirectDownload(blob, filename);
      };

      successToast.appendChild(dlBtn);
    };

    const toast = showToast({
      title: `🎙️ ブラウザ内録音中 (${speed}倍速)`,
      body: `「${videoTitle}」の音声を抽出中... (再生速度: ${speed}x)`,
      showProgress: true,
      statusText: '0%',
      onActionClick: async () => {
        // Force finish and download immediately
        const blob = await recorder.stopRecording(videoElement);
        handleSave(blob);
      }
    });

    recorder.onProgressCallback = (percent, currentTime, duration) => {
      const currentMin = Math.floor(currentTime / 60);
      const currentSec = Math.floor(currentTime % 60).toString().padStart(2, '0');
      const totalMin = Math.floor(duration / 60);
      const totalSec = Math.floor(duration % 60).toString().padStart(2, '0');
      toast._updateProgress(percent, `${percent}% (${currentMin}:${currentSec} / ${totalMin}:${totalSec})`);
    };

    // Callback when recording naturally finishes
    recorder.onFinishedCallback = (blob) => {
      handleSave(blob);
    };

    try {
      await recorder.startRecording(videoElement, {
        speed: speed,
        bitrate: settings.bitrate,
        muteOutput: settings.muteOutput
      });
    } catch (err) {
      console.error(err);
      if (activeToast === toast) {
        toast.remove();
        activeToast = null;
      }
      currentRecorder = null;
      showToast({
        title: '❌ 録音エラー',
        body: `${err.message}<br>動画を一度再生してから再度お試しください。`,
        autoClose: 5000
      });
    }
  }

  /**
   * Action 3: Web Downloader Direct Link (Fallback)
   */
  function openWebDownloader(videoUrl) {
    const videoId = new URL(videoUrl).searchParams.get('v');
    const downloaderUrl = videoId
      ? `https://y2mate.nu/en1/?url=${encodeURIComponent(videoUrl)}`
      : `https://dirpy.com/studio?url=${encodeURIComponent(videoUrl)}`;
    
    window.open(downloaderUrl, '_blank');
  }

  /**
   * Inject MP3 Button into YouTube Actions Bar
   */
  function injectMp3Button() {
    // Check if on video watch page
    if (!location.pathname.startsWith('/watch') && !location.pathname.startsWith('/shorts')) {
      return;
    }

    // Check if already injected
    if (document.querySelector('.yt-mp3-btn-container')) {
      return;
    }

    // Candidate target containers
    const target = document.querySelector(
      '#top-level-buttons-computed, ytd-menu-renderer #top-level-buttons-computed, #actions #top-level-buttons-computed, #actions-inner, #owner'
    );

    if (!target) return;

    // Create container
    const container = document.createElement('div');
    container.className = 'yt-mp3-btn-container';

    // Main button
    const btn = document.createElement('button');
    btn.className = 'yt-mp3-btn';
    btn.title = '動画音声をMP3でダウンロード';
    btn.innerHTML = `
      <svg class="yt-mp3-icon" viewBox="0 0 24 24">
        <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/>
      </svg>
      <span>MP3保存</span>
      <svg class="yt-mp3-arrow" viewBox="0 0 24 24">
        <path d="M7 10l5 5 5-5z"/>
      </svg>
    `;

    // Dropdown menu
    const menu = document.createElement('div');
    menu.className = 'yt-mp3-menu';
    menu.innerHTML = `
      <div class="yt-mp3-menu-header">ダウンロード方式の選択</div>
      
      <div class="yt-mp3-menu-item" data-action="audio-capture">
        <span class="yt-mp3-menu-item-icon">🎙️</span>
        <div class="yt-mp3-menu-item-text">
          <span class="yt-mp3-menu-item-title">ブラウザ内録音 (おすすめ・確実)</span>
          <span class="yt-mp3-menu-item-desc">外部サーバー不要！動画の音声を倍速キャプチャしてMP3化</span>
        </div>
      </div>

      <div class="yt-mp3-menu-item" data-action="local-server">
        <span class="yt-mp3-menu-item-icon">⚡</span>
        <div class="yt-mp3-menu-item-text">
          <span class="yt-mp3-menu-item-title">ローカル高速保存 (yt-dlp)</span>
          <span class="yt-mp3-menu-item-desc">PCのyt-dlpサーバー経由で一瞬で最高音質保存</span>
        </div>
      </div>

      <div class="yt-mp3-menu-item" data-action="web-downloader">
        <span class="yt-mp3-menu-item-icon">🌐</span>
        <div class="yt-mp3-menu-item-text">
          <span class="yt-mp3-menu-item-title">Webダウンローダーで開く</span>
          <span class="yt-mp3-menu-item-desc">外部変換サイト(y2mate等)をワンクリックで開く</span>
        </div>
      </div>

      <div class="yt-mp3-menu-divider"></div>

      <div class="yt-mp3-menu-item" data-action="copy-cmd">
        <span class="yt-mp3-menu-item-icon">📋</span>
        <div class="yt-mp3-menu-item-text">
          <span class="yt-mp3-menu-item-title">yt-dlp コマンドをコピー</span>
          <span class="yt-mp3-menu-item-desc"><code>yt-dlp -x --audio-format mp3 &lt;URL&gt;</code></span>
        </div>
      </div>
    `;

    container.appendChild(btn);
    container.appendChild(menu);

    // Toggle dropdown menu
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = menu.classList.contains('show');
      if (isOpen) {
        menu.classList.remove('show');
        btn.classList.remove('open');
      } else {
        menu.classList.add('show');
        btn.classList.add('open');
      }
    });

    // Close menu when clicking outside
    document.addEventListener('click', () => {
      menu.classList.remove('show');
      btn.classList.remove('open');
    });

    // Handle menu item clicks
    menu.addEventListener('click', async (e) => {
      e.stopPropagation();
      menu.classList.remove('show');
      btn.classList.remove('open');

      const item = e.target.closest('.yt-mp3-menu-item');
      if (!item) return;

      const action = item.getAttribute('data-action');
      const videoElement = document.querySelector('video.html5-main-video') || document.querySelector('video');
      const videoTitle = getVideoTitle();
      const videoUrl = window.location.href;

      if (action === 'audio-capture') {
        if (!videoElement) {
          showToast({ title: '⚠️ エラー', body: '動画プレイヤーが見つかりませんでした。', autoClose: 3000 });
          return;
        }
        downloadViaAudioCapture(videoElement, videoTitle);
      } else if (action === 'local-server') {
        downloadViaLocalServer(videoUrl, videoTitle);
      } else if (action === 'web-downloader') {
        openWebDownloader(videoUrl);
      } else if (action === 'copy-cmd') {
        const cmd = `yt-dlp -x --audio-format mp3 "${videoUrl}"`;
        await navigator.clipboard.writeText(cmd);
        showToast({
          title: '📋 コピー完了',
          body: `コマンドをクリップボードにコピーしました:<br><code>${cmd}</code>`,
          autoClose: 3500
        });
      }
    });

    target.appendChild(container);
  }

  // Observe DOM for dynamic page transitions
  const observer = new MutationObserver(() => {
    injectMp3Button();
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // YouTube navigation events
  window.addEventListener('yt-navigate-finish', injectMp3Button);
  window.addEventListener('spfdone', injectMp3Button);
  window.addEventListener('load', injectMp3Button);

  // Initial attempt
  setTimeout(injectMp3Button, 1000);
})();
