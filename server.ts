import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GITHUB_RELEASE_API =
  'https://api.github.com/repos/ste143248-wq/Motorsport/releases/tags/v1.0-tracks';
const RELEASE_BASE =
  'https://github.com/ste143248-wq/Motorsport/releases/download/v1.0-tracks/';

// Strict allowlist of all 15 official GitHub Release GLB tracks (zero open proxy / SSRF risk)
const ALLOWED_TRACKS: Record<string, string> = {
  albert_park: `${RELEASE_BASE}albert_park_circuit_melbourne_2018_layout.glb`,
  imola: `${RELEASE_BASE}imola_circuit_2024_layout.glb`,
  barcelona: `${RELEASE_BASE}barcelona-catalunya_grand_prix_2023_layout.glb`,
  silverstone: `${RELEASE_BASE}silverstone_circuit_2024_layout.glb`,
  hungaroring: `${RELEASE_BASE}hungaroring_2020_layout.glb`,
  spa: `${RELEASE_BASE}circuit_de_spa-francorchamps_2022_layout.glb`,
  zolder: `${RELEASE_BASE}circuit_zolder.glb`,
  nurburgring: `${RELEASE_BASE}nurburgring_gp_2022_layout.glb`,
  motegi: `${RELEASE_BASE}mobility_resort_motegi_twin_ring.glb`,
  monza: `${RELEASE_BASE}autodromo_nazionale_monza_circuit_2020_layout.glb`,
  marina_bay: `${RELEASE_BASE}marina_bay_street_circuit.glb`,
  yas_marina: `${RELEASE_BASE}yas_marina_circuit_abu_dhabi_2021_layout.glb`,
  bahrain: `${RELEASE_BASE}bahrain_international_circuit.glb`,
  shanghai: `${RELEASE_BASE}shanghai_international_circuit_2018_layout.glb`,
  suzuka: `${RELEASE_BASE}suzuka_circuit_2001_layout.glb`,
};

interface ReleaseAssetEntry {
  name: string;
  size: number;
  url: string;
}

let cachedReleaseAssets: { fetchedAt: number; assets: ReleaseAssetEntry[] } | null = null;
const RELEASE_CACHE_TTL_MS = 10 * 60 * 1000;

function isTrustedGithubAssetUrl(url: string): boolean {
  return (
    url.startsWith('https://github.com/ste143248-wq/Motorsport/releases/download/') ||
    url.startsWith('https://release-assets.githubusercontent.com/')
  );
}

async function fetchReleaseGlbAssets(forceRefresh = false): Promise<ReleaseAssetEntry[]> {
  if (
    !forceRefresh &&
    cachedReleaseAssets &&
    Date.now() - cachedReleaseAssets.fetchedAt < RELEASE_CACHE_TTL_MS
  ) {
    return cachedReleaseAssets.assets;
  }

  const res = await fetch(GITHUB_RELEASE_API, {
    headers: {
      'User-Agent': 'MotorsportManagerWeb/1.0',
      Accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
  };

  const assets: ReleaseAssetEntry[] = [];
  for (const a of json.assets ?? []) {
    if (
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.glb') &&
      typeof a.browser_download_url === 'string' &&
      isTrustedGithubAssetUrl(a.browser_download_url)
    ) {
      assets.push({
        name: a.name,
        size: typeof a.size === 'number' ? a.size : 0,
        url: a.browser_download_url,
      });
    }
  }

  cachedReleaseAssets = { fetchedAt: Date.now(), assets };
  return assets;
}

function matchAssetFromList(
  trackKey: string,
  expectedFileName: string | null,
  assets: ReleaseAssetEntry[]
): string | null {
  const normKey = trackKey.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (expectedFileName) {
    const exact = assets.find((a) => a.name.toLowerCase() === expectedFileName.toLowerCase());
    if (exact) return exact.url;
  }
  const byName = assets.find((a) =>
    a.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(normKey)
  );
  return byName?.url ?? null;
}

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  // Serve compressed local 3D .glb circuits directly with binary MIME type (zero CORS, instant load!)
  const modelsDir = isProd
    ? path.resolve(__dirname, 'dist', 'models')
    : path.resolve(__dirname, 'public', 'models');
  app.use(
    '/models',
    express.static(modelsDir, {
      maxAge: '365d',
      immutable: true,
      setHeaders: (res, filePath) => {
        if (filePath.toLowerCase().endsWith('.glb')) {
          res.setHeader('Content-Type', 'model/gltf-binary');
        }
      },
    })
  );

  // Lists all .glb assets dynamically from the official v1.0-tracks GitHub Release (10-min cache)
  app.get('/api/tracks-manifest', async (_req: Request, res: Response) => {
    try {
      const assets = await fetchReleaseGlbAssets(false);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ assets });
    } catch (err) {
      console.error('[tracks-manifest] error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Failed to read GitHub Release manifest' });
    }
  });

  // Same-origin streaming proxy for all 15 official GitHub Release GLBs with automatic API discovery fallback
  app.get('/api/tracks/:trackKey', async (req: Request, res: Response) => {
    const rawKey = Array.isArray(req.params.trackKey)
      ? req.params.trackKey[0]
      : req.params.trackKey;
    const cleaned = String(rawKey ?? '').trim();
    const trackKey = cleaned.replace(/\.glb$/i, '');

    if (!/^[a-zA-Z0-9_-]+$/.test(trackKey)) {
      res.status(400).json({ error: 'Invalid track key' });
      return;
    }

    const staticUrl = Object.prototype.hasOwnProperty.call(ALLOWED_TRACKS, trackKey)
      ? ALLOWED_TRACKS[trackKey]
      : null;

    // Only allow known keys directly; unknown keys must match an actual .glb inside v1.0-tracks release
    let upstreamUrl = staticUrl;
    if (!upstreamUrl) {
      try {
        const assets = await fetchReleaseGlbAssets(false);
        upstreamUrl = matchAssetFromList(trackKey, `${trackKey}.glb`, assets);
      } catch {
        upstreamUrl = null;
      }
    }

    if (!upstreamUrl || !isTrustedGithubAssetUrl(upstreamUrl)) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    const headers: Record<string, string> = {
      'User-Agent': 'MotorsportManagerWeb/1.0',
    };
    if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range)) {
      headers['Range'] = req.headers.range;
    }

    const tryUpstream = (url: string) =>
      fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers,
        signal: controller.signal,
      });

    try {
      let upstream = await tryUpstream(upstreamUrl);

      // Automatic GitHub Release API asset name recovery if static URL returns 404/error
      if (!upstream.ok || !upstream.body) {
        try {
          const expectedFile = staticUrl ? path.posix.basename(staticUrl) : `${trackKey}.glb`;
          const assets = await fetchReleaseGlbAssets(true);
          const discovered = matchAssetFromList(trackKey, expectedFile, assets);
          if (discovered && discovered !== upstreamUrl && isTrustedGithubAssetUrl(discovered)) {
            upstream = await tryUpstream(discovered);
          }
        } catch {
          // keep original failed response
        }
      }

      if (!upstream.ok || !upstream.body) {
        res.status(upstream.status || 502).json({ error: 'Upstream download failed' });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) {
        res.setHeader('Content-Range', contentRange);
      }
      const acceptRanges = upstream.headers.get('accept-ranges');
      if (acceptRanges) {
        res.setHeader('Accept-Ranges', acceptRanges);
      }

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('stream/web').ReadableStream
      );
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('[track-proxy] error:', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to stream track model' });
      }
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
