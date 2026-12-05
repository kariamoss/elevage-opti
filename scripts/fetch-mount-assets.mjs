import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPECIES_LIST, SPECIES_REGISTRY, resolveMountLabel } from '../src/data';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const OUT_DIR = resolve(ROOT_DIR, 'public/assets/dofus/mounts');
const API_URL = 'https://api.dofusdu.de/dofus3/v1/fr/mounts/all';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fileExistsNonEmpty(p) {
  try {
    const s = await stat(p);
    return s.size > 0;
  } catch {
    return false;
  }
}

async function downloadBinary(url, destPath) {
  let attempt = 0;
  while (attempt < 6) {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Elevage.opti-AssetFetcher/1.0' },
    });
    if (res.status === 429 || res.status >= 500) {
      attempt++;
      const retryAfter = Number(res.headers.get('retry-after')) || 0;
      const delayMs = Math.max(retryAfter * 1000, 800 * attempt);
      await sleep(delayMs);
      continue;
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${url}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await writeFile(destPath, buf);
    return buf.byteLength;
  }
  throw new Error(`Failed after retries downloading ${url}`);
}

async function main() {
  console.log(`Fetching all mounts from ${API_URL}...`);
  const res = await fetch(API_URL, {
    headers: { Accept: 'application/json', 'User-Agent': 'Elevage.opti-AssetFetcher/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${API_URL}`);
  }
  const data = await res.json();
  const apiMounts = Array.isArray(data?.mounts) ? data.mounts : [];

  const urlByKey = new Map();
  for (const m of apiMounts) {
    const resolved = resolveMountLabel(m.name);
    if (!resolved) continue;
    const imgUrl = m.image_urls?.icon || m.image_urls?.sd;
    if (!imgUrl) continue;
    urlByKey.set(`${resolved.species}:${resolved.node_id}`, {
      apiName: m.name,
      imgUrl,
    });
  }

  const jobs = [];
  const missing = [];
  let skipped = 0;

  for (const sp of SPECIES_LIST) {
    await mkdir(resolve(OUT_DIR, sp), { recursive: true });
    for (const node of SPECIES_REGISTRY[sp].nodes) {
      const key = `${sp}:${node.id}`;
      const found = urlByKey.get(key);
      if (!found) {
        missing.push(key);
        continue;
      }
      const dest = resolve(OUT_DIR, sp, `${node.id}.png`);
      if (await fileExistsNonEmpty(dest)) {
        skipped++;
        continue;
      }
      jobs.push({ key, dest, url: found.imgUrl });
    }
  }

  console.log(
    `Found ${urlByKey.size} mounts. Existing: ${skipped}, to download: ${jobs.length}, missing: ${missing.length}.`
  );

  let totalBytes = 0;
  let downloaded = 0;
  const CONCURRENCY = 3;

  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const batch = jobs.slice(i, i + CONCURRENCY);
    const sizes = await Promise.all(
      batch.map((job) => downloadBinary(job.url, job.dest))
    );
    for (const b of sizes) {
      totalBytes += b;
      downloaded++;
    }
    if (downloaded % 45 === 0 || i + CONCURRENCY >= jobs.length) {
      console.log(`Progress: ${downloaded}/${jobs.length} downloaded...`);
    }
    await sleep(150);
  }

  console.log(
    `Done: ${downloaded} downloaded (${(totalBytes / 1024).toFixed(1)} KB), ${skipped} already present, ${missing.length} missing.`
  );
  if (missing.length > 0) {
    console.warn('Missing:', missing);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
