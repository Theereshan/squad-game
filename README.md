# 🎮 SQUAD GAME — Real-time Multiplayer Party Game

A hybrid team-building party game for 30+ players built with Node.js, Express, and Socket.IO.

## Game Modes

| Mode | Description |
|------|-------------|
| 👀 **Most Likely** | Vote for the player most likely to match the prompt |
| 🤔 **Would You Rather** | Choose between two options; see the group split |
| 🔒 **Anonymous** | Submit secret answers; vote for the best one |

## Scoring

- **Most Likely**: Voted player gets 10pts; correct voters get 5pts
- **Would You Rather**: No points (fun-only round)
- **Anonymous**: Best answer winner gets 15pts

---

## 🚀 Run Locally

### Prerequisites
- Node.js 18+
- npm

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Start the server
npm start

# 3. Open in browser
open http://localhost:3000
```

For development with auto-reload:
```bash
npm run dev
```

### Playing Locally

1. Open `http://localhost:3000` in your browser
2. Click **Host Game** → enter your name → get a 6-character game code
3. Share the code with others (they open the same URL on your network or via ngrok)
4. Once 2+ players have joined, hit **START GAME**

> **Tip:** For local multiplayer testing, open multiple browser tabs.

---

## ☁️ Deploy on Render (Free Tier)

### Step 1 — Push to GitHub

```bash
git init
git add .
git commit -m "Initial commit"
gh repo create squad-game --public --push
# or: git remote add origin <your-repo-url> && git push -u origin main
```

### Step 2 — Connect to Render

1. Go to [render.com](https://render.com) and sign up / log in
2. Click **New** → **Web Service**
3. Connect your GitHub account and select your `squad-game` repo
4. Configure the service:

| Setting | Value |
|---------|-------|
| **Name** | `squad-game` (or anything you like) |
| **Runtime** | `Node` |
| **Build Command** | `npm install` |
| **Start Command** | `npm start` |
| **Instance Type** | `Free` |

5. Click **Create Web Service**

### Step 3 — Done! 🎉

Render will build and deploy your app. You'll get a URL like:
```
https://squad-game-xxxx.onrender.com
```

Share this URL with your players!

> **Note on Render Free Tier:** Free instances spin down after 15 minutes of inactivity. The first request after a spin-down takes ~30s to wake up. For events, open the URL a minute before you start.

---

## 📁 Project Structure

```
party-game/
├── src/
│   ├── server.js              # Express + Socket.IO server
│   ├── handlers/
│   │   └── gameHandlers.js    # All socket event handlers
│   └── game/
│       └── state.js           # Game state, prompts, logic
├── public/
│   ├── index.html             # Single-page app
│   ├── css/
│   │   └── style.css          # Mobile-first styles
│   └── js/
│       └── app.js             # Client-side game logic
├── package.json
└── README.md
```

## ⚙️ Architecture

- **State**: In-memory per game (no database needed)
- **Real-time**: Socket.IO rooms per game code
- **Game flow**: Admin-controlled with auto-advance timers
- **Disconnect handling**: Players marked inactive; game auto-advances if all active players respond
- **Cleanup**: Empty games removed after 10 minutes

## 🔧 Configuration

| Env Var | Default | Description |
|---------|---------|-------------|
| `PORT` | `3000` | Server port |

## 📝 Adding More Prompts

Edit `src/game/state.js` — each mode has a `PROMPTS` array you can extend freely.
