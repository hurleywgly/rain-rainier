#!/usr/bin/env node
/**
 * Generate a gentle, locked-off Seattle weather video loop from a starting plate
 * using Google's Gemini Interactions API (gemini-omni-1.2-flash).
 *
 * Reads API key solely from process.env.GEMINI_API_KEY (never prints or logs it).
 *
 * Usage:
 *   node scripts/gen-loop.mjs <state> <attempt> <platePath> <prompt>
 * Example:
 *   node scripts/gen-loop.mjs rainier-out 1 creative/plates/rainier-out-1.png "..."
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';

const MODEL = process.env.GEMINI_VIDEO_MODEL || 'gemini-omni-1.2-flash';
const RESOLUTION = '720p';
const DURATION_SEC = 8;
const COST_PER_SEC_USD = 0.07; // 720p: 5,792 video tokens/sec @ $12 / 1M tokens (~$0.07/s)
const EST_CALL_COST_USD = Number((DURATION_SEC * COST_PER_SEC_USD + 0.01).toFixed(2)); // $0.57
const HARD_BUDGET_CAP_USD = 10.0;
const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const SPEND_LOG_PATH = resolve(process.cwd(), 'creative/loops/veo-spend.md');

function getCurrentSpendUsd() {
  if (!existsSync(SPEND_LOG_PATH)) return 0;
  const content = readFileSync(SPEND_LOG_PATH, 'utf8');
  const matches = [...content.matchAll(/\|\s*\$(\d+(?:\.\d+)?)\s*\|\s*\$(\d+(?:\.\d+)?)\s*\|/g)];
  if (matches.length === 0) return 0;
  return Number(matches[matches.length - 1][2]);
}

function getMimeType(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  throw new Error(`Unsupported image extension: ${ext}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function redactForLog(obj) {
  return JSON.stringify(
    obj,
    (_k, v) => (typeof v === 'string' && v.length > 240 ? `<redacted len=${v.length}>` : v),
    2
  );
}

function findVideoOutput(payload) {
  if (!payload || typeof payload !== 'object') return null;

  if (payload.output_video?.data) {
    return { data: payload.output_video.data };
  }
  if (payload.output_video?.uri) {
    return { uri: payload.output_video.uri };
  }

  const arrays = [payload.outputs, payload.output, payload.result?.outputs].filter(Array.isArray);
  for (const list of arrays) {
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'video' || String(item.mime_type || '').startsWith('video/')) {
        if (item.data) return { data: item.data };
        if (item.uri) return { uri: item.uri };
        if (item.video?.data) return { data: item.video.data };
        if (item.video?.uri) return { uri: item.video.uri };
      }
      if (item.inline_data?.mime_type?.startsWith('video/') && item.inline_data?.data) {
        return { data: item.inline_data.data };
      }
      if (item.file_data?.file_uri && String(item.file_data?.mime_type || '').startsWith('video/')) {
        return { uri: item.file_data.file_uri };
      }
    }
  }
  return null;
}

async function main() {
  const [stateSlug, attemptStr, plateArg, ...promptParts] = process.argv.slice(2);
  const prompt = promptParts.join(' ').trim();

  if (!stateSlug || !attemptStr || !plateArg || !prompt) {
    console.error('Usage: node scripts/gen-loop.mjs <state> <attempt> <platePath> <prompt>');
    process.exit(1);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY environment variable is not set.');
    process.exit(1);
  }

  const runningTotal = getCurrentSpendUsd();
  const projectedTotal = Number((runningTotal + EST_CALL_COST_USD).toFixed(2));
  if (projectedTotal > HARD_BUDGET_CAP_USD) {
    console.error(
      `BUDGET CAP BLOCK: running total $${runningTotal.toFixed(2)} + next call $${EST_CALL_COST_USD.toFixed(2)} = $${projectedTotal.toFixed(2)} exceeds $${HARD_BUDGET_CAP_USD.toFixed(2)} cap.`
    );
    process.exit(2);
  }

  const platePath = resolve(process.cwd(), plateArg);
  const imageBytes = readFileSync(platePath);
  const mimeType = getMimeType(platePath);
  const base64Image = imageBytes.toString('base64');

  const outDir = resolve(process.cwd(), 'creative/loops');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, `${stateSlug}-veo-${attemptStr}.mp4`);

  const fullPrompt = [
    prompt,
    `Generate an ${DURATION_SEC}-second 720p 16:9 silent ambient video clip (no audio, no music, no speech).`,
    'Keep the camera completely locked off on a tripod with zero zoom, zero pan, and zero camera movement.',
    'Keep framing, horizon, buildings, and colors identical to the starting frame.',
    'Motion must be subtle, photographic, natural, and return smoothly to the starting state so the clip loops cleanly.',
  ].join(' ');

  const body = {
    model: MODEL,
    input: [
      {
        type: 'image',
        data: base64Image,
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: fullPrompt,
      },
    ],
    response_modalities: ['video'],
    background: true,
    store: true,
  };

  console.log(
    `Submitting ${stateSlug} (attempt ${attemptStr}) to ${MODEL} (${DURATION_SEC}s ${RESOLUTION}, est $${EST_CALL_COST_USD.toFixed(2)}, projected total $${projectedTotal.toFixed(2)}/$${HARD_BUDGET_CAP_USD.toFixed(2)})...`
  );

  const createRes = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  const createJson = await createRes.json();
  if (!createRes.ok) {
    console.error('Create interaction failed:', createRes.status, JSON.stringify(createJson, null, 2));
    process.exit(1);
  }

  const interactionId = createJson.id || createJson.name;
  console.log('Interaction started:', interactionId, 'status:', createJson.status);

  let latest = createJson;
  const maxPolls = 120; // up to 10 minutes
  for (let i = 0; i < maxPolls; i += 1) {
    const status = String(latest.status || '').toLowerCase();
    if (status === 'completed' || status === 'succeeded' || status === 'done') {
      break;
    }
    if (status === 'failed' || status === 'cancelled' || status === 'error') {
      console.error('Interaction failed:', redactForLog(latest));
      process.exit(1);
    }
    await sleep(5000);
    const pollRes = await fetch(`${INTERACTIONS_URL}/${encodeURIComponent(interactionId)}`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    latest = await pollRes.json();
    if (!pollRes.ok) {
      console.error('Poll failed:', pollRes.status, JSON.stringify(latest, null, 2));
      process.exit(1);
    }
    console.log(`Poll ${i + 1}: status=${latest.status}`);
  }

  const videoOut = findVideoOutput(latest);
  if (!videoOut) {
    // Log response shape (without dumping giant base64 blobs) to debug schema if needed
    const redacted = JSON.stringify(latest, (k, v) =>
      typeof v === 'string' && v.length > 200 ? `<string len=${v.length}>` : v
    );
    console.error('No video output found in completed interaction:', redacted);
    process.exit(1);
  }

  let mp4Bytes;
  if (videoOut.data) {
    mp4Bytes = Buffer.from(videoOut.data, 'base64');
  } else if (videoOut.uri) {
    const dlUrl = videoOut.uri.includes('?') ? `${videoOut.uri}&alt=media` : `${videoOut.uri}?alt=media`;
    const dlRes = await fetch(dlUrl, { headers: { 'x-goog-api-key': apiKey } });
    if (!dlRes.ok) {
      // Retry without alt=media in case URI is already a signed download URL
      const retryRes = await fetch(videoOut.uri, { headers: { 'x-goog-api-key': apiKey } });
      if (!retryRes.ok) {
        console.error('Failed to download video URI:', dlRes.status, retryRes.status);
        process.exit(1);
      }
      mp4Bytes = Buffer.from(await retryRes.arrayBuffer());
    } else {
      mp4Bytes = Buffer.from(await dlRes.arrayBuffer());
    }
  }

  writeFileSync(outPath, mp4Bytes);
  const sizeKb = (mp4Bytes.length / 1024).toFixed(1);
  console.log(`Saved ${outPath} (${sizeKb} KB)`);
  if (latest.usage) {
    console.log('Usage:', JSON.stringify(latest.usage));
  }
}

main().catch((err) => {
  console.error('Unexpected error:', err.message);
  process.exit(1);
});
