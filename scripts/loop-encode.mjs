#!/usr/bin/env node
/**
 * Turn a raw generated clip (creative/loops/<state>-veo-<n>.mp4) into a seamless,
 * silent, web-sized MP4 loop (~1-3 MB, H.264 720p, faststart) plus a WebP poster
 * by crossfading the tail into the opening frame with ffmpeg.
 *
 * Usage:
 *   node scripts/loop-encode.mjs <state> <inputMp4> [crossfadeSec=1.0]
 * Example:
 *   node scripts/loop-encode.mjs rainier-out creative/loops/rainier-out-veo-1.mp4 1.0
 */

import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';

const [stateSlug, inputArg, fadeArg] = process.argv.slice(2);
if (!stateSlug || !inputArg) {
  console.error('Usage: node scripts/loop-encode.mjs <state> <inputMp4> [crossfadeSec=1.0]');
  process.exit(1);
}

const fade = Number(fadeArg || '1.0');
const inputPath = resolve(process.cwd(), inputArg);
const outMp4 = resolve(process.cwd(), `creative/loops/${stateSlug}-veo-web.mp4`);
const outPoster = resolve(process.cwd(), `creative/loops/${stateSlug}-veo-poster.webp`);

// Probe duration
const probe = spawnSync(
  'ffprobe',
  ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', inputPath],
  { encoding: 'utf8' }
);
if (probe.status !== 0) {
  console.error('ffprobe failed:', probe.stderr);
  process.exit(1);
}
const duration = Number(probe.stdout.trim());
if (!Number.isFinite(duration) || duration <= fade * 2 + 0.5) {
  console.error(`Clip duration (${duration}s) is too short for a ${fade}s loop crossfade.`);
  process.exit(1);
}

const bodyLen = Number((duration - fade).toFixed(3));
// Blend the final `fade` seconds smoothly into the first `fade` seconds so frame 0 matches end frame.
const filter = [
  `[0:v]scale=-2:720,fps=24,format=yuv420p,split=2[main][tailSrc]`,
  `[main]trim=start=${fade}:end=${duration},setpts=PTS-STARTPTS[body]`,
  `[tailSrc]trim=start=0:end=${fade},setpts=PTS-STARTPTS[head]`,
  `[body]split=2[bodyKeep][bodyEndSrc]`,
  `[bodyKeep]trim=start=0:end=${(bodyLen - fade).toFixed(3)},setpts=PTS-STARTPTS[mid]`,
  `[bodyEndSrc]trim=start=${(bodyLen - fade).toFixed(3)}:end=${bodyLen},setpts=PTS-STARTPTS[tail]`,
  `[tail][head]xfade=transition=fade:duration=${fade}:offset=0[seam]`,
  `[mid][seam]concat=n=2:v=1:a=0[vout]`,
].join(';');

const enc = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-i', inputPath,
    '-filter_complex', filter,
    '-map', '[vout]',
    '-an',
    '-c:v', 'libx264',
    '-preset', 'slow',
    '-crf', '24',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    outMp4,
  ],
  { stdio: 'inherit' }
);
if (enc.status !== 0) {
  process.exit(enc.status || 1);
}

const poster = spawnSync(
  'ffmpeg',
  ['-y', '-i', outMp4, '-vframes', '1', '-q:v', '84', outPoster],
  { stdio: 'inherit' }
);
if (poster.status !== 0) {
  process.exit(poster.status || 1);
}

const mp4Kb = (statSync(outMp4).size / 1024).toFixed(1);
const posterKb = (statSync(outPoster).size / 1024).toFixed(1);
console.log(`Encoded ${outMp4} (${mp4Kb} KB) + ${outPoster} (${posterKb} KB)`);
