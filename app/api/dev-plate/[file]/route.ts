import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NextResponse } from 'next/server';

const ALLOWED_FILES: Record<string, { relPath: string; contentType: string; isPickerHtml?: boolean }> = {
  'rainier-out-1.webp': { relPath: 'creative/plates/rainier-out-1.webp', contentType: 'image/webp' },
  'rainier-out-2.webp': { relPath: 'creative/plates/rainier-out-2.webp', contentType: 'image/webp' },
  'dry-1.webp': { relPath: 'creative/plates/dry-1.webp', contentType: 'image/webp' },
  'dry-2.webp': { relPath: 'creative/plates/dry-2.webp', contentType: 'image/webp' },
  'raining-1.webp': { relPath: 'creative/plates/raining-1.webp', contentType: 'image/webp' },
  'raining-2.webp': { relPath: 'creative/plates/raining-2.webp', contentType: 'image/webp' },
  'snowing-1.webp': { relPath: 'creative/plates/snowing-1.webp', contentType: 'image/webp' },
  'snowing-2.webp': { relPath: 'creative/plates/snowing-2.webp', contentType: 'image/webp' },
  'rainier-out-veo-web.mp4': { relPath: 'creative/loops/rainier-out-veo-web.mp4', contentType: 'video/mp4' },
  'dry-veo-web.mp4': { relPath: 'creative/loops/dry-veo-web.mp4', contentType: 'video/mp4' },
  'raining-veo-web.mp4': { relPath: 'creative/loops/raining-veo-web.mp4', contentType: 'video/mp4' },
  'snowing-veo-web.mp4': { relPath: 'creative/loops/snowing-veo-web.mp4', contentType: 'video/mp4' },
  'living-plate.js': {
    relPath: 'creative/plates/living-plate.js',
    contentType: 'application/javascript; charset=utf-8',
  },
  'index.html': {
    relPath: 'creative/plates/index.html',
    contentType: 'text/html; charset=utf-8',
    isPickerHtml: true,
  },
};

/**
 * Dev-only asset endpoint powering `?plates=new` and the WebGL plate picker at
 * `/api/dev-plate/index.html` without touching `public/` production assets.
 * Always returns 404 outside development.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ file: string }> }
) {
  if (process.env.NODE_ENV !== 'development') {
    return new NextResponse(null, { status: 404 });
  }

  const { file } = await context.params;
  const entry = ALLOWED_FILES[file];
  if (!entry) {
    return new NextResponse(null, { status: 404 });
  }

  try {
    const absPath = resolve(process.cwd(), entry.relPath);
    if (entry.isPickerHtml) {
      const html = await readFile(absPath, 'utf8');
      // Rewrite relative ../../public/ links to root / paths when served over HTTP in dev
      const rewritten = html.replaceAll('../../public/', '/');
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          'Content-Type': entry.contentType,
          'Cache-Control': 'no-store',
        },
      });
    }

    const bytes = await readFile(absPath);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': entry.contentType,
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
