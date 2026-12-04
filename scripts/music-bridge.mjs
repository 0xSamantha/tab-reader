#!/usr/bin/env node
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const HOST = process.env.MUSIC_BRIDGE_HOST ?? '127.0.0.1';
const PORT = Number(process.env.MUSIC_BRIDGE_PORT ?? 8787);
const GAP_MS = Number(process.env.MUSIC_GAP_MS ?? 5000);
const MAX_BODY_BYTES = 16 * 1024;

const PLAY_PAUSE = 'tell application "Music" to playpause';
const PAUSE = 'tell application "Music" to pause';
const NEXT_AND_PLAY = `tell application "Music"
  next track
  play
end tell`;
const PREVIOUS_AND_PLAY = `tell application "Music"
  previous track
  play
end tell`;

const STATUS = `
tell application "Music"
  try
    set st to (player state as string)
    if st is "stopped" then
      return "stopped\t0\t0\t"
    end if
    set pos to player position
    set dur to duration of current track
    set nm to name of current track
    return st & "\t" & pos & "\t" & dur & "\t" & nm
  on error errMsg
    return "error\t0\t0\t" & errMsg
  end try
end tell
`;

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

let busy = false;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function osascript(script) {
  try {
    const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 12000 });
    return stdout.trim();
  } catch (error) {
    const message = String(error?.stderr || error?.message || error).trim();
    throw new Error(message || 'osascript failed');
  }
}

async function readStatus() {
  const line = await osascript(STATUS);
  const [state, position, duration, ...trackParts] = line.split('\t');
  const track = trackParts.join('\t');
  if (state === 'error') {
    throw new Error(track || 'Music reported an error');
  }
  return {
    state,
    position: Number(position) || 0,
    duration: Number(duration) || 0,
    track,
    playing: state === 'playing',
  };
}

async function perform(command) {
  if (busy) {
    const error = new Error('Another Music command is still running.');
    error.statusCode = 429;
    throw error;
  }

  busy = true;
  try {
    if (command === 'playpause') {
      await osascript(PLAY_PAUSE);
      return { command };
    }
    if (command === 'previous') {
      await osascript(PREVIOUS_AND_PLAY);
      return { command };
    }
    if (command === 'next') {
      if (GAP_MS > 0) {
        await osascript(PAUSE);
        await delay(GAP_MS);
      }
      await osascript(NEXT_AND_PLAY);
      return { command, gapMs: GAP_MS };
    }
    const error = new Error(`Unknown command: ${command}`);
    error.statusCode = 400;
    throw error;
  } finally {
    busy = false;
  }
}

function commandForZone(zone) {
  if (zone === 'left') {
    return 'previous';
  }
  if (zone === 'right') {
    return 'next';
  }
  if (zone === 'center') {
    return 'playpause';
  }
  return null;
}

function corsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function sendJson(res, status, payload, origin) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...corsHeaders(origin),
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Request body must be JSON.'));
      }
    });
    req.on('error', reject);
  });
}

async function handleCommand(command, res, origin) {
  const result = await perform(command);
  sendJson(res, 200, { ok: true, ...result }, origin);
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin));
    res.end();
    return;
  }

  if (origin && !LOCAL_ORIGIN.test(origin)) {
    sendJson(res, 403, { ok: false, error: 'Origin not allowed.' }, undefined);
    return;
  }

  try {
    const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true, app: 'Music', platform: process.platform }, origin);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/status') {
      const status = await readStatus();
      sendJson(res, 200, { ok: true, ...status }, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/gesture') {
      const body = await readJson(req);
      const command = commandForZone(body.zone);
      if (!command) {
        sendJson(res, 400, { ok: false, error: 'zone must be left, center, or right.' }, origin);
        return;
      }
      await handleCommand(command, res, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/command') {
      const body = await readJson(req);
      if (!['playpause', 'previous', 'next'].includes(body.command)) {
        sendJson(
          res,
          400,
          { ok: false, error: 'command must be playpause, previous, or next.' },
          origin,
        );
        return;
      }
      await handleCommand(body.command, res, origin);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Not found.' }, origin);
  } catch (error) {
    const status = error?.statusCode ?? 500;
    sendJson(res, status, { ok: false, error: error?.message ?? 'Unexpected error.' }, origin);
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Set MUSIC_BRIDGE_PORT to another port.`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log(`Music bridge listening on http://${HOST}:${PORT}`);
  console.log(`Next-track gap: ${GAP_MS}ms (set MUSIC_GAP_MS to change).`);
  console.log('Keep this running while using the tab reader. The first command may prompt macOS to allow Music control.');
});
