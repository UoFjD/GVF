import {
  ActPackSchema,
  BookManifestSchema,
  ExtrasPackSchema,
  LexiconEntrySchema,
  type ActPack,
  type BookManifest,
  type ExtrasPack,
  type LexiconEntry,
} from '../domain/schema';

export interface CorePacks {
  manifest: BookManifest;
  lexicon: LexiconEntry[];
  extras: ExtrasPack;
}

const actCache = new Map<number, ActPack>();
let corePacksPromise: Promise<CorePacks> | null = null;

async function fetchJson(relativePath: string): Promise<unknown> {
  const res = await fetch(`./packs/${relativePath}`);
  if (!res.ok) {
    throw new Error(`Failed to load pack ${relativePath} (HTTP ${res.status})`);
  }
  return res.json();
}

export function resetPackLoaderCache(): void {
  actCache.clear();
  corePacksPromise = null;
}

export async function loadCorePacks(): Promise<CorePacks> {
  if (!corePacksPromise) {
    corePacksPromise = (async () => {
      const [manifestRaw, lexiconRaw, extrasRaw] = await Promise.all([
        fetchJson('manifest.json'),
        fetchJson('lexicon.json'),
        fetchJson('extras.json'),
      ]);

      const manifest = BookManifestSchema.parse(manifestRaw);
      const lexicon = (lexiconRaw as unknown[]).map((item) =>
        LexiconEntrySchema.parse(item)
      );
      const extras = ExtrasPackSchema.parse(extrasRaw);

      return { manifest, lexicon, extras };
    })();
  }
  return corePacksPromise;
}

export async function loadActPack(
  manifest: BookManifest,
  actNumber: number
): Promise<ActPack> {
  const cached = actCache.get(actNumber);
  if (cached) {
    prefetchNextAct(manifest, actNumber);
    return cached;
  }

  const meta = manifest.acts.find((a) => a.actNumber === actNumber) ?? manifest.acts[0];
  if (!meta) {
    throw new Error(`No act pack found for act ${actNumber}`);
  }

  const raw = await fetchJson(meta.file);
  const parsed = ActPackSchema.parse(raw);
  actCache.set(parsed.actNumber, parsed);

  prefetchNextAct(manifest, parsed.actNumber);
  return parsed;
}

function prefetchNextAct(manifest: BookManifest, currentActNumber: number): void {
  const nextMeta = manifest.acts.find((a) => a.actNumber === currentActNumber + 1);
  if (!nextMeta || actCache.has(nextMeta.actNumber)) return;

  void fetchJson(nextMeta.file)
    .then((raw) => {
      const parsed = ActPackSchema.parse(raw);
      actCache.set(parsed.actNumber, parsed);
    })
    .catch(() => {
      // Best-effort background prefetch
    });
}
