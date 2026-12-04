import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const APK_DOWNLOAD_URL =
  'https://github.com/mdtamim1/EMBER/releases/download/latest-android-apk/EMBER-release.apk';
const VERSION_MANIFEST_URL =
  'https://github.com/mdtamim1/EMBER/releases/download/latest-android-apk/version.json';
const RELEASE_TAG_URL = 'https://github.com/mdtamim1/EMBER/releases/tag/latest-android-apk';

interface ReleaseVersionPayload {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  notes: string;
  publishedAt?: string;
}

const DEFAULT_FALLBACK: ReleaseVersionPayload = {
  versionCode: 23,
  versionName: '1.1.13',
  apkUrl: APK_DOWNLOAD_URL,
  notes:
    'Latest Oida Oiday Android update with Money Settlement, offline check-in, in-app updater, and shop GPS lock.',
};

async function fetchManifestVersion(): Promise<ReleaseVersionPayload | null> {
  try {
    const res = await fetch(`${VERSION_MANIFEST_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Partial<ReleaseVersionPayload>;
    if (
      typeof json.versionCode !== 'number' ||
      !Number.isFinite(json.versionCode) ||
      typeof json.versionName !== 'string'
    ) {
      return null;
    }
    return {
      versionCode: json.versionCode,
      versionName: json.versionName,
      apkUrl:
        typeof json.apkUrl === 'string' &&
        json.apkUrl.startsWith('https://github.com/mdtamim1/EMBER/')
          ? json.apkUrl
          : APK_DOWNLOAD_URL,
      notes:
        typeof json.notes === 'string' && json.notes.trim() ? json.notes : DEFAULT_FALLBACK.notes,
      ...(typeof json.publishedAt === 'string' ? { publishedAt: json.publishedAt } : {}),
    };
  } catch {
    return null;
  }
}

async function fetchReleaseTagFallback(): Promise<ReleaseVersionPayload | null> {
  try {
    const res = await fetch(RELEASE_TAG_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/v(\d+\.\d+\.\d+)\s*\/\s*build\s*(\d+)/i);
    if (!match) return null;
    const versionCode = Number(match[2]);
    if (!Number.isFinite(versionCode)) return null;
    return {
      versionCode,
      versionName: match[1],
      apkUrl: APK_DOWNLOAD_URL,
      notes: DEFAULT_FALLBACK.notes,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const fromManifest = await fetchManifestVersion();
  const resolved = fromManifest ?? (await fetchReleaseTagFallback()) ?? DEFAULT_FALLBACK;
  return NextResponse.json(resolved, {
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
