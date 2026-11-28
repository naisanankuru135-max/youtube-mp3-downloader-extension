#!/usr/bin/env python3
"""
YouTube MP3 Downloader - Local Companion Server (Python)
Port: 8765
Executes yt-dlp to download highest quality MP3 directly to your Downloads folder.
"""

import http.server
import json
import os
import subprocess
import sys
from pathlib import Path

PORT = 8765
# Target download directory: OneDrive 03趣味
DOWNLOADS_DIR = str(Path.home() / "OneDrive" / "03趣味")

class DownloaderHandler(http.server.BaseHTTPRequestHandler):
    def _set_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204)
        self._set_cors_headers()
        self.end_headers()

    def do_GET(self):
        if self.path == "/status":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self._set_cors_headers()
            self.end_headers()
            self.wfile.write(json.dumps({"online": True, "version": "1.0.0"}).encode("utf-8"))
            return

        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        if self.path == "/download":
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length).decode("utf-8")

            try:
                data = json.loads(body)
                url = data.get("url")
                title = data.get("title", "No Title")

                if not url:
                    self.send_response(400)
                    self.send_header("Content-Type", "application/json")
                    self._set_cors_headers()
                    self.end_headers()
                    self.wfile.write(json.dumps({"error": "URL is required"}).encode("utf-8"))
                    return

                print(f"[DOWNLOAD] Request received for: {url} ({title})")
                output_template = os.path.join(DOWNLOADS_DIR, "%(title)s.%(ext)s")

                cmd = [
                    "yt-dlp",
                    "-x",
                    "--audio-format", "mp3",
                    "--audio-quality", "0",
                    "--no-playlist",
                    "-o", output_template,
                    url
                ]

                print(f"Running: {' '.join(cmd)}")
                result = subprocess.run(cmd, capture_output=True, text=True)

                if result.returncode == 0:
                    print(f"[SUCCESS] Download completed for: {title}")
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self._set_cors_headers()
                    self.end_headers()
                    self.wfile.write(json.dumps({
                        "success": True,
                        "message": "Downloaded to Downloads folder"
                    }).encode("utf-8"))
                else:
                    print(f"[ERROR] yt-dlp failed: {result.stderr}")
                    self.send_response(500)
                    self.send_header("Content-Type", "application/json")
                    self._set_cors_headers()
                    self.end_headers()
                    self.wfile.write(json.dumps({
                        "error": "yt-dlp execution failed. Make sure yt-dlp and ffmpeg are installed.",
                        "details": result.stderr
                    }).encode("utf-8"))

            except Exception as e:
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self._set_cors_headers()
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode("utf-8"))
            return

        self.send_response(404)
        self.end_headers()

def run():
    server_address = ("127.0.0.1", PORT)
    httpd = http.server.HTTPServer(server_address, DownloaderHandler)
    print("=" * 52)
    print(f" YouTube MP3 Local Server running on http://127.0.0.1:{PORT}")
    print(f" Target download folder: {DOWNLOADS_DIR}")
    print(" Extension can now download directly via yt-dlp!")
    print("=" * 52)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")

if __name__ == "__main__":
    run()
