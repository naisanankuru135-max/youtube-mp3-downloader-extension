/**
 * YouTube MP3 Downloader - Local Companion Server (Node.js)
 * Port: 8765
 * Executes yt-dlp to download highest quality MP3 directly to your Downloads folder.
 */

const http = require('http');
const { exec, spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const PORT = 8765;
// Target download directory: OneDrive 03趣味
const DOWNLOADS_DIR = path.join(os.homedir(), 'OneDrive', '03趣味');

// Ensure target folder exists
if (!fs.existsSync(DOWNLOADS_DIR)) {
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

const server = http.createServer((req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Health check endpoint
  if (req.method === 'GET' && req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ online: true, version: '1.0.0' }));
    return;
  }

  // Download endpoint
  if (req.method === 'POST' && req.url === '/download') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const { url, title } = JSON.parse(body);
        if (!url) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'URL is required' }));
          return;
        }

        console.log(`[DOWNLOAD] Request received for: ${url} (${title || 'No Title'})`);

        // Output template in Downloads folder
        const outputTemplate = path.join(DOWNLOADS_DIR, '%(title)s.%(ext)s');

        // Execute yt-dlp to extract best audio and convert to MP3
        const args = [
          '-x',
          '--audio-format', 'mp3',
          '--audio-quality', '0',
          '--no-playlist',
          '-o', outputTemplate,
          url
        ];

        console.log(`Running: yt-dlp ${args.join(' ')}`);
        const proc = spawn('yt-dlp', args);

        let procOutput = '';
        let procError = '';

        proc.stdout.on('data', data => {
          procOutput += data.toString();
          process.stdout.write(data);
        });

        proc.stderr.on('data', data => {
          procError += data.toString();
          process.stderr.write(data);
        });

        proc.on('close', code => {
          if (code === 0) {
            console.log(`[SUCCESS] Download completed for: ${title || url}`);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: 'Downloaded to Downloads folder' }));
          } else {
            console.error(`[ERROR] yt-dlp exited with code ${code}`);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: `yt-dlp failed (code ${code}). Make sure yt-dlp and ffmpeg are installed.`,
              details: procError || procOutput
            }));
          }
        });

        proc.on('error', err => {
          console.error('[ERROR] Failed to start yt-dlp:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: 'yt-dlp not found on system. Please install yt-dlp and ffmpeg, or use in-browser recording mode.',
            details: err.message
          }));
        });

      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`====================================================`);
  console.log(` YouTube MP3 Local Server running on http://127.0.0.1:${PORT}`);
  console.log(` Target download folder: ${DOWNLOADS_DIR}`);
  console.log(` Extension can now download directly via yt-dlp!`);
  console.log(`====================================================`);
});
