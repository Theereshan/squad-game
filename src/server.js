// src/server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const registerHandlers = require('./handlers/gameHandlers');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingTimeout: 30000,
  pingInterval: 10000,
});

// Serve static files
app.use(express.static(path.join(__dirname, '../public')));

// Health check for Render
app.get('/health', (_, res) => res.json({ status: 'ok', ts: Date.now() }));

// SPA fallback
app.get('*', (_, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Register all Socket.IO game handlers
registerHandlers(io);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎮 Party Game server running on http://localhost:${PORT}`);
});
