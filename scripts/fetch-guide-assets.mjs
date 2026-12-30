import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const OUT_DIR = resolve(ROOT_DIR, 'public/assets/dofus');
const API_BASE = 'https://api.dofusdu.de/dofus3/v1/fr';

function normalize(str) {
  return String(str ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function pickBestMatch(results, queries) {
  if (!Array.isArray(results) || results.length === 0) return null;
  for (const q of queries) {
    const nq = normalize(q);
    const exact = results.find((r) => normalize(r.name) === nq && hasAnyImage(r));
    if (exact) return exact;
  }
  for (const q of queries) {
    const nq = normalize(q);
    const starts = results.find(
      (r) => normalize(r.name).startsWith(nq) && hasAnyImage(r)
    );
    if (starts) return starts;
  }
  for (const q of queries) {
    const nq = normalize(q);
    const contains = results.find(
      (r) => normalize(r.name).includes(nq) && hasAnyImage(r)
    );
    if (contains) return contains;
  }
  return results.find((r) => hasAnyImage(r)) ?? null;
}

function hasAnyImage(entry) {
  const urls = entry?.image_urls;
  return Boolean(urls && (urls.hq || urls.sd || urls.icon));
}

function pickImageUrl(entry) {
  const urls = entry?.image_urls;
  if (!urls) return null;
  return urls.hq || urls.sd || urls.icon || null;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Elevage.opti-AssetFetcher/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function searchItem(queries) {
  for (const q of queries) {
    const url = `${API_BASE}/items/search?query=${encodeURIComponent(q)}&limit=15`;
    try {
      const data = await fetchJson(url);
      const list = Array.isArray(data) ? data : data?.items ?? [];
      const best = pickBestMatch(list, queries);
      if (best) return best;
    } catch (err) {
      console.warn(`  [warn] items/search failed for "${q}": ${err.message}`);
    }
  }
  return null;
}

async function searchMountWithFallback(mountQuery, certQuery) {
  try {
    const url = `${API_BASE}/mounts/search?query=${encodeURIComponent(mountQuery)}&limit=10`;
    const data = await fetchJson(url);
    const list = Array.isArray(data) ? data : data?.mounts ?? [];
    const bestMount = pickBestMatch(list, [mountQuery]);
    if (bestMount && pickImageUrl(bestMount)) {
      return { source: 'mounts/search', entry: bestMount };
    }
  } catch (err) {
    console.warn(`  [warn] mounts/search failed for "${mountQuery}": ${err.message}`);
  }

  const certEntry = await searchItem([certQuery]);
  if (certEntry && pickImageUrl(certEntry)) {
    return { source: 'items/search (certificat fallback)', entry: certEntry };
  }
  return null;
}

async function downloadBinary(url, destPath) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Elevage.opti-AssetFetcher/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(destPath, buf);
  return buf.byteLength;
}

const ITEM_TASKS = [
  {
    file: 'filet-universel.png',
    queries: ['Filet de capture universel', 'Filet de capture'],
  },
  {
    file: 'filet-multiplicateur.png',
    queries: ['Filet multiplicateur de Dragodinde', 'Filet multiplicateur'],
  },
  {
    file: 'filet-renforce.png',
    queries: ['Filet à Dragodinde renforcé', 'Filet renforcé'],
  },
  {
    file: 'filet-multiplicateur-renforce.png',
    queries: ['Filet multiplicateur de Dragodinde renforcé', 'Filet multiplicateur renforcé'],
  },
  {
    file: 'carburant-extrait.png',
    queries: ["Extrait d'amour", "Extrait d'endurance", 'Extrait de maturité'],
  },
  {
    file: 'carburant-philtre.png',
    queries: ["Philtre d'amour", "Philtre d'endurance", 'Philtre de maturité'],
  },
  {
    file: 'carburant-potion.png',
    queries: ["Potion d'amour", "Potion d'endurance", 'Potion de maturité'],
  },
  {
    file: 'carburant-elixir.png',
    queries: ["Élixir d'amour", "Élixir d'endurance", 'Élixir de maturité'],
  },
  {
    file: 'optimakina.png',
    queries: ['Optimakina'],
  },
  {
    file: 'animakina.png',
    queries: ['Animakina'],
  },
  {
    file: 'kromakina.png',
    queries: ['Kromakina'],
  },
  {
    file: 'geneton.png',
    queries: ['Généton'],
  },
  {
    file: 'ressource-dragodinde.png',
    queries: ['Neurone de dragodinde'],
  },
  {
    file: 'ressource-muldo.png',
    queries: ['Ambre de muldo'],
  },
  {
    file: 'ressource-volkorne.png',
    queries: ['Corne de volkorne'],
  },
  {
    file: 'almanax.png',
    queries: ['Dolmanax'],
  },
  {
    file: 'gauge-ser-neg.png',
    queries: ['Extrait de perte de Sérénité'],
  },
  {
    file: 'gauge-ser-pos.png',
    queries: ['Extrait de gain de Sérénité'],
  },
  {
    file: 'gauge-endu.png',
    queries: ["Extrait d'Endurance"],
  },
  {
    file: 'gauge-matu.png',
    queries: ['Extrait de Maturité'],
  },
  {
    file: 'gauge-amour.png',
    queries: ["Extrait d'Amour"],
  },
  {
    file: 'gauge-xp.png',
    queries: ["Extrait d'Expérience de monture"],
  },
];

const MOUNT_TASKS = [
  {
    file: 'mount-dragodinde.png',
    mountQuery: 'Dragodinde Rousse',
    certQuery: 'Certificat de Dragodinde Rousse',
  },
  {
    file: 'mount-muldo.png',
    mountQuery: 'Muldo Indigo',
    certQuery: 'Certificat de Muldo Indigo',
  },
  {
    file: 'mount-volkorne.png',
    mountQuery: 'Volkorne Indigo',
    certQuery: 'Certificat de Volkorne Indigo',
  },
];

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const downloaded = [];
  const missing = [];

  console.log(`Fetching Dofus 3.7 guide assets from ${API_BASE} -> ${OUT_DIR}\n`);

  for (const task of ITEM_TASKS) {
    const match = await searchItem(task.queries);
    const imgUrl = pickImageUrl(match);
    if (!match || !imgUrl) {
      missing.push({ file: task.file, queries: task.queries });
      console.log(`✗ MISSING  ${task.file} (searched: ${task.queries.join(' | ')})`);
      continue;
    }
    const dest = resolve(OUT_DIR, task.file);
    const bytes = await downloadBinary(imgUrl, dest);
    downloaded.push({ file: task.file, name: match.name, url: imgUrl, bytes });
    console.log(`✓ SAVED    ${task.file} <- "${match.name}" (${bytes} bytes) [${imgUrl}]`);
  }

  for (const task of MOUNT_TASKS) {
    const found = await searchMountWithFallback(task.mountQuery, task.certQuery);
    const imgUrl = pickImageUrl(found?.entry);
    if (!found || !imgUrl) {
      missing.push({
        file: task.file,
        queries: [task.mountQuery, task.certQuery],
      });
      console.log(
        `✗ MISSING  ${task.file} (searched: ${task.mountQuery} | ${task.certQuery})`
      );
      continue;
    }
    const dest = resolve(OUT_DIR, task.file);
    const bytes = await downloadBinary(imgUrl, dest);
    downloaded.push({
      file: task.file,
      name: `${found.entry.name} via ${found.source}`,
      url: imgUrl,
      bytes,
    });
    console.log(
      `✓ SAVED    ${task.file} <- "${found.entry.name}" (${found.source}, ${bytes} bytes) [${imgUrl}]`
    );
  }

  console.log(`\nSummary: ${downloaded.length} downloaded, ${missing.length} missing.`);
  if (missing.length > 0) {
    console.log('Missing items:', JSON.stringify(missing, null, 2));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
