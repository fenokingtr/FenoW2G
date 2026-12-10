<div align="center">
  <h1>FenoW2G <kbd>v2.0</kbd></h1>
  <p><strong>Real-Time Synchronized Watch-Together Cinema Platform</strong></p>
  <p>
    <a href="https://w2g.fenokingtr.xyz">
      <img src="https://img.shields.io/badge/LIVE%20DEMO-w2g.fenokingtr.xyz-e11d48?style=for-the-badge&labelColor=111114&logo=googlechrome&logoColor=f4f4f6" alt="Live Demo" />
    </a>
    <img src="https://img.shields.io/badge/TypeScript-5.7-111114?style=for-the-badge&labelColor=17171c&logo=typescript&logoColor=e11d48" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-19-111114?style=for-the-badge&labelColor=17171c&logo=react&logoColor=f4f4f6" alt="React 19" />
    <img src="https://img.shields.io/badge/Socket.io-4-111114?style=for-the-badge&labelColor=17171c&logo=socketdotio&logoColor=f4f4f6" alt="Socket.io" />
    <img src="https://img.shields.io/badge/WebRTC-Enabled-111114?style=for-the-badge&labelColor=17171c&logo=webrtc&logoColor=f4f4f6" alt="WebRTC" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-e11d48?style=for-the-badge&labelColor=111114" alt="MIT License" />
    </a>
  </p>
</div>

---

**FenoW2G** is a full-stack TypeScript **Watch-Together** cinema platform engineered for millisecond-accurate synchronized viewing with friends — wrapped in a refined **Obsidian & Crimson** cinema interface.

---

## Highlights

### Synchronization & Multi-Source Playback
- **Server-Authoritative Clock Engine**: Periodic RTT latency measurement, automatic drift compensation, playback speed sync (`0.5x – 2x`), and a one-click **"Unmute & Sync"** overlay to handle browser autoplay restrictions cleanly.
- **Full YouTube Support**: Standard videos, Shorts, livestreams, oEmbed title/thumbnail previews, and **in-room YouTube search**.
- **HTML5 & Live Streams**: Direct `.mp4`/`.webm` playback, **HLS (`.m3u8`)** via `hls.js`, and local `.vtt`/`.srt` subtitle track loading.
- **Multi-Platform Embeds & Media Resolver**: Supports Vimeo, Dailymotion, Twitch, Kick, and an SSRF-protected generic web media extractor.
- **Local File Sync & WebRTC Screen/Tab Sharing**: Watch matching local video files in sync or broadcast any browser tab with audio directly to everyone in the room.

### Room Governance, Playlists & Persistence
- **Zero-Setup SQLite Persistence**: Powered by Node 22's built-in `node:sqlite` engine — rooms, settings, playlists, watch history, and recent chat survive server restarts without external database setup.
- **Smart Playlist Queue**: Drag-and-drop reordering, auto-advance to next item, single/queue loop modes, shuffle, and instant replay from watch history.
- **Host & Moderator Controls**: Switch between *"Everyone"* and *"Host & Mods Only"* playback permissions, promote moderators, transfer ownership, mute/kick members, and automatic host handover with a 15-second refresh grace window.
- **Room Privacy**: Private invite-link rooms, `scrypt`-hashed room PIN passwords, and room locking.

### Chat, Social Reactions & WebRTC Comms
- **Rich Room Chat**: Clickable video timestamps (typing `12:40` jumps to that exact second), message replies, emoji picker, typing indicators, and optional notification audio.
- **Floating Live Reactions & Polls**: Animated on-screen reactions (`🔥😂😱❤️👏🍿`) and real-time in-room polls.
- **WebRTC Voice & Video Chat**: Mic/camera toggles, **Push-to-Talk (`V`)**, active speaker indicators, and per-participant volume control.

### Design, Security & Production Readiness
- **Obsidian & Crimson Design System**: Obsidian, OLED Black, and Light themes, optional Cinema Ambient Glow, Theater Mode, collapsible side panel, and participant browser badges.
- **Bilingual i18n**: Full Turkish and English interface support.
- **Security Hardening**: `Helmet` + CSP headers, `Zod` schema validation, API & Socket rate-limiting, and SSRF protection blocking private/internal network IPs.

---

## Quick Start

**Prerequisite:** Node.js `>= 22.5.0`

```bash
git clone https://github.com/fenokingtr/FenoW2G.git
cd FenoW2G
cp .env.example .env
npm install
```

### Development Mode (Vite HMR + Backend Watch)
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API & Socket.IO: `http://localhost:3000`

### Production Build & Start
```bash
npm run build
npm start
```

### Type Checking & Tests
```bash
npm run typecheck
npm test
```

### Docker Deployment
```bash
docker compose up -d --build
```

---

## Environment Variables (`.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP / Socket.IO server port |
| `DATABASE_PATH` | `./data/fenow2g.db` | SQLite database file path (supports `:memory:`) |
| `CORS_ORIGIN` | `*` | Allowed CORS origin list |
| `YOUTUBE_API_KEY` | *(empty)* | Optional YouTube Data API v3 key (falls back to built-in search adapter when empty) |
| `WEBRTC_ICE_SERVERS` | Google STUN | Optional JSON array of custom STUN/TURN servers |
| `ROOM_RETENTION_DAYS` | `14` | Inactive room cleanup retention period (days) |

---

## License

MIT License — see [LICENSE](./LICENSE) for details.

---

<div align="center">
  <sub>Built by <a href="https://github.com/fenokingtr"><strong>Bedrettin Kökcü (FenoKingTR)</strong></a> · <a href="https://w2g.fenokingtr.xyz">Live Demo</a> · <a href="https://fenokingtr.xyz">fenokingtr.xyz</a></sub>
</div>
