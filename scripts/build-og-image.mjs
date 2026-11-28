import { execFileSync } from 'node:child_process';
import { statSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const SOURCE_PLATE = resolve(ROOT, 'creative/plates/rainier-out-1.png');
const FONT_DIDOT_BOLD = resolve(ROOT, 'public/fonts/Didot-Bold.ttf');
const OUT_OG = resolve(ROOT, 'public/og-image.png');
const TMP_TEXT = resolve(ROOT, 'public/.og-text-tmp.png');
const TMP_SHADOW = resolve(ROOT, 'public/.og-shadow-tmp.png');

const WIDTH = 1200;
const HEIGHT = 630;
const MAX_BYTES = 600 * 1024;

function escapeFfmpegPath(p) {
  return p.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function renderTextLayer(outPath, color) {
  const font = escapeFfmpegPath(FONT_DIDOT_BOLD);
  // Safe-area placement: upper-left twilight sky (x=82, y=50..198), clear of both
  // the Space Needle spire (below y=200) and Mount Rainier's sunlit summit (right third),
  // and well inside X/LinkedIn/iMessage center-crop margins.
  const vf = [
    'format=rgba',
    'geq=r=0:g=0:b=0:a=0',
    `drawtext=fontfile='${font}':text='Seattle,':fontcolor=${color}:fontsize=58:x=84:y=48`,
    `drawtext=fontfile='${font}':text='Rainier is Out.':fontcolor=${color}:fontsize=86:x=80:y=114`,
  ].join(',');

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      `nullsrc=s=${WIDTH}x${HEIGHT}:d=1`,
      '-frames:v',
      '1',
      '-pix_fmt',
      'rgba',
      '-vf',
      vf,
      outPath,
    ],
    { stdio: 'inherit' }
  );
}

async function main() {
  try {
    // 1. Render crisp cream Didot Bold text & matching indigo shadow source using native FreeType
    renderTextLayer(TMP_TEXT, '0xFAF6C2@1.0');
    renderTextLayer(TMP_SHADOW, '0x0B1324@0.62');

    // Soft feathered drop shadow behind the letters only (zero scrim over the sky or mountain)
    const softShadow = await sharp(TMP_SHADOW)
      .blur(12)
      .toBuffer();

    const tightShadow = await sharp(TMP_SHADOW)
      .blur(2.5)
      .toBuffer();

    // 2. Crop 1376x768 -> 1376x722 (exact 1.9058:1 -> 1200x630), trimming 10px top sky & 36px dark lower trees
    const baseBuffer = await sharp(SOURCE_PLATE)
      .extract({ left: 0, top: 10, width: 1376, height: 722 })
      .resize(WIDTH, HEIGHT, { kernel: sharp.kernel.lanczos3 })
      .composite([
        { input: softShadow, left: 0, top: 5 },
        { input: tightShadow, left: 0, top: 2 },
        { input: TMP_TEXT, left: 0, top: 0 },
      ])
      .toBuffer();

    // 3. Encode optimized PNG under 600 KB while preserving smooth sky gradients
    let savedBytes = Infinity;
    for (const opts of [
      { compressionLevel: 9, adaptiveFiltering: true, effort: 10 },
      { palette: true, quality: 96, colors: 256, dither: 0.75, compressionLevel: 9, effort: 10 },
      { palette: true, quality: 90, colors: 256, dither: 0.7, compressionLevel: 9, effort: 10 },
    ]) {
      await sharp(baseBuffer).png(opts).toFile(OUT_OG);
      savedBytes = statSync(OUT_OG).size;
      if (savedBytes < MAX_BYTES) {
        console.log(
          JSON.stringify({
            out: OUT_OG,
            width: WIDTH,
            height: HEIGHT,
            bytes: savedBytes,
            kb: Number((savedBytes / 1024).toFixed(1)),
            options: opts,
          })
        );
        break;
      }
    }

    if (savedBytes >= MAX_BYTES) {
      throw new Error(`Generated OG image is ${savedBytes} bytes (>= ${MAX_BYTES} bytes limit)`);
    }
  } finally {
    for (const f of [TMP_TEXT, TMP_SHADOW]) {
      try {
        unlinkSync(f);
      } catch {
        // Ignore missing temp files
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
