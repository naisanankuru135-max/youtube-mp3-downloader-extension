/**
 * YouTube Player In-Browser Audio Capture & MP3 Encoder
 * Uses Web Audio API and lamejs for client-side MP3 conversion
 */

class YouTubeAudioRecorder {
  constructor() {
    this.isRecording = false;
    this.audioContext = null;
    this.sourceNode = null;
    this.processorNode = null;
    this.gainNode = null;
    this.mp3Encoder = null;
    this.mp3Chunks = [];
    this.originalState = null;
    this.onProgressCallback = null;
    this.onStatusChangeCallback = null;
    this.onFinishedCallback = null;
    this.lastRecordedBlob = null;
  }

  /**
   * Start recording the current video
   * @param {HTMLVideoElement} videoElement 
   * @param {Object} options { speed: 4, bitrate: 192, muteOutput: true }
   */
  async startRecording(videoElement, options = {}) {
    if (this.isRecording) {
      throw new Error('既に録音処理が進行中です');
    }
    if (!videoElement) {
      throw new Error('YouTubeの動画要素が見つかりませんでした');
    }

    const speed = options.speed || 4;
    const bitrate = options.bitrate || 192;
    const muteOutput = options.muteOutput !== false;

    // Save original video player state
    this.originalState = {
      playbackRate: videoElement.playbackRate,
      currentTime: videoElement.currentTime,
      paused: videoElement.paused,
      muted: videoElement.muted
    };

    this.isRecording = true;
    this.lastRecordedBlob = null;
    this.mp3Chunks = [];

    // Create stream from video
    let stream;
    if (typeof videoElement.captureStream === 'function') {
      stream = videoElement.captureStream();
    } else if (typeof videoElement.mozCaptureStream === 'function') {
      stream = videoElement.mozCaptureStream();
    } else {
      throw new Error('ブラウザが音声ストリームのキャプチャをサポートしていません');
    }

    const audioTracks = stream.getAudioTracks();
    if (!audioTracks || audioTracks.length === 0) {
      throw new Error('動画の音声トラックを取得できませんでした。動画を一度再生してください。');
    }

    // AudioContext with matching sample rate (44100 or 48000)
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioContext = new AudioCtx();
    const sampleRate = this.audioContext.sampleRate;

    // Initialize lamejs MP3 encoder (2 channels, stereo)
    if (typeof lamejs === 'undefined' || !lamejs.Mp3Encoder) {
      throw new Error('lamejs MP3エンコーダーがロードされていません');
    }
    this.mp3Encoder = new lamejs.Mp3Encoder(2, sampleRate, bitrate);

    // Setup audio graph
    this.sourceNode = this.audioContext.createMediaStreamSource(stream);
    
    // Buffer size 4096 gives balanced latency and performance
    const bufferSize = 4096;
    console.info('[YouTube MP3] 音声プロセッサを初期化中... (※ScriptProcessorNodeの非推奨表示はChromeの標準通知であり、録音・変換の動作には影響ありません)');
    this.processorNode = this.audioContext.createScriptProcessor(bufferSize, 2, 2);

    // Mute node so user doesn't hear screeching fast-forwarded sound
    this.gainNode = this.audioContext.createGain();
    this.gainNode.gain.value = muteOutput ? 0.0 : 1.0;

    // Process audio frames into MP3
    this.processorNode.onaudioprocess = (e) => {
      if (!this.isRecording) return;

      const inputBuffer = e.inputBuffer;
      const left = inputBuffer.getChannelData(0);
      const right = inputBuffer.numberOfChannels > 1 ? inputBuffer.getChannelData(1) : left;

      // Convert Float32Array (-1.0 to 1.0) to Int16Array (-32768 to 32767)
      const numSamples = left.length;
      const leftInt16 = new Int16Array(numSamples);
      const rightInt16 = new Int16Array(numSamples);

      for (let i = 0; i < numSamples; i++) {
        let l = Math.max(-1, Math.min(1, left[i]));
        let r = Math.max(-1, Math.min(1, right[i]));
        leftInt16[i] = l < 0 ? l * 0x8000 : l * 0x7fff;
        rightInt16[i] = r < 0 ? r * 0x8000 : r * 0x7fff;
      }

      // Encode chunk with lamejs
      const mp3buf = this.mp3Encoder.encodeBuffer(leftInt16, rightInt16);
      if (mp3buf.length > 0) {
        this.mp3Chunks.push(mp3buf);
      }
    };

    // Connect graph: source -> processor -> gain -> destination
    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(this.gainNode);
    this.gainNode.connect(this.audioContext.destination);

    // Start video playback from current position or beginning if ended
    if (videoElement.ended || videoElement.currentTime >= videoElement.duration - 0.5) {
      videoElement.currentTime = 0;
    }

    // Set playback speed
    videoElement.playbackRate = speed;
    if (videoElement.paused) {
      await videoElement.play().catch(err => console.warn('Play error:', err));
    }

    // Progress updates
    this.progressInterval = setInterval(() => {
      if (!this.isRecording || !videoElement) return;
      const duration = videoElement.duration || 1;
      const currentTime = videoElement.currentTime;
      const percent = Math.min(100, Math.round((currentTime / duration) * 100));

      if (this.onProgressCallback) {
        this.onProgressCallback(percent, currentTime, duration);
      }

      // Check if finished
      if (videoElement.ended || (duration > 0 && currentTime >= duration - 0.3)) {
        this.finishRecording(videoElement);
      }
    }, 250);

    // Watch for ended event
    this.endedHandler = () => {
      this.finishRecording(videoElement);
    };
    videoElement.addEventListener('ended', this.endedHandler, { once: true });

    if (this.onStatusChangeCallback) {
      this.onStatusChangeCallback('recording');
    }
  }

  /**
   * Stop recording and get the resulting MP3 Blob
   */
  async stopRecording(videoElement) {
    return this.finishRecording(videoElement);
  }

  async finishRecording(videoElement) {
    // If already finished, return cached blob
    if (!this.isRecording) {
      return this.lastRecordedBlob;
    }
    this.isRecording = false;

    if (this.progressInterval) {
      clearInterval(this.progressInterval);
      this.progressInterval = null;
    }

    if (this.endedHandler && videoElement) {
      videoElement.removeEventListener('ended', this.endedHandler);
      this.endedHandler = null;
    }

    // Restore video state
    if (videoElement && this.originalState) {
      videoElement.playbackRate = this.originalState.playbackRate;
      videoElement.pause();
    }

    // Disconnect audio nodes
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        await this.audioContext.close();
      } catch (e) {
        console.warn('AudioContext close error:', e);
      }
      this.audioContext = null;
    }

    // Flush MP3 buffer
    if (this.mp3Encoder) {
      const finalBuf = this.mp3Encoder.flush();
      if (finalBuf.length > 0) {
        this.mp3Chunks.push(finalBuf);
      }
      this.mp3Encoder = null;
    }

    // Create Blob and cache it
    const mp3Blob = new Blob(this.mp3Chunks, { type: 'audio/mp3' });
    this.lastRecordedBlob = mp3Blob;
    this.mp3Chunks = [];

    if (this.onStatusChangeCallback) {
      this.onStatusChangeCallback('finished');
    }

    if (this.onFinishedCallback) {
      this.onFinishedCallback(mp3Blob);
    }

    return mp3Blob;
  }
}

window.YouTubeAudioRecorder = YouTubeAudioRecorder;
