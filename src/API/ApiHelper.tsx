import {
  getFirestore,
  collection,
  getDocs,
  query,
  limit,
  startAfter,
  DocumentData,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import { initializeApp } from 'firebase/app';

// 🔹 Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyD1QSD-C73Ji7mxga56AwMKKDlv-fjmJPM",
  projectId: "wallflash-2f185",
  storageBucket: "wallflash-2f185.firebasestorage.app",
  messagingSenderId: "356851868754",
  appId: "1:356851868754:android:d846d6ecd3ac07f1546b8b"
};

// 🔹 Initialize Firebase App & Firestore 
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// ✅ Function to Check if Image Exists
const isValidImage = async (url: string): Promise<boolean> => {
  if (!url || typeof url !== 'string' || !url.startsWith('http')) return false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const response = await fetch(url, { method: 'HEAD', signal: controller.signal });
    clearTimeout(timeout);
    return response.ok;
  } catch {
    return true;
  }
};

// 🔄 Track last document fetched for each collection
const lastDocs: { [collectionName: string]: QueryDocumentSnapshot<DocumentData> | null } = {};
export const hasMoreDocs: { [collectionName: string]: boolean } = {};
export const PAGE_LIMIT = 15;

export const PREMIUM_WALLPAPER_COLLECTIONS = [
  'PrimeGod', 'PrimeCars', 'PrimeAnime', 'PrimeDark', 'PrimeGirls',
  'PrimeMen', 'PrimeNature', 'PrimeQuotes', 'PrimeStock', 'PrimeSuperheroes',
] as const;

export type PremiumWallpaperCollection = typeof PREMIUM_WALLPAPER_COLLECTIONS[number];
export type PremiumWallpaperCursors = Partial<Record<PremiumWallpaperCollection, QueryDocumentSnapshot<DocumentData> | null>>;

const PREMIUM_WALLPAPER_PAGE_SIZE = 20;

export async function fetchPremiumWallpaperPage(cursors: PremiumWallpaperCursors) {
  const pending = PREMIUM_WALLPAPER_COLLECTIONS.filter(name => cursors[name] !== null);
  const perCollectionLimit = Math.floor(PREMIUM_WALLPAPER_PAGE_SIZE / Math.max(1, pending.length));
  const results = await Promise.allSettled(pending.map(async name => {
    const source = collection(db, name);
    const cursor = cursors[name];
    const page = cursor
      ? query(source, startAfter(cursor), limit(perCollectionLimit))
      : query(source, limit(perCollectionLimit));
    const {docs} = await getDocs(page);
    return {
      name,
      urls: docs.map(doc => httpUrl(doc.data().url)).filter((url): url is string => Boolean(url)),
      next: docs.length === perCollectionLimit ? docs[docs.length - 1] : null,
    };
  }));

  const nextCursors: PremiumWallpaperCursors = {...cursors};
  const collections: string[][] = [];
  let failed = false;
  for (const result of results) {
    if (result.status === 'fulfilled') {
      const {name, urls, next} = result.value;
      collections.push(urls);
      nextCursors[name] = next;
    } else {
      failed = true;
    }
  }

  const urls = Array.from({length: perCollectionLimit}, (_, index) =>
    collections.flatMap(items => items[index] ? [items[index]] : []),
  ).flat();

  return {
    urls,
    nextCursors,
    failed,
    hasMore: PREMIUM_WALLPAPER_COLLECTIONS.some(name => nextCursors[name] !== null),
  };
}

export type LiveWallpaper = {
  id: string;
  videoUrl: string;
  previewUrl?: string;
  thumbnailUrl?: string;
  title?: string;
};

export type LiveWallpaperCursor = QueryDocumentSnapshot<DocumentData>;

const LIVE_WALLPAPER_PAGE_SIZE = 12;
const IMAGE_EXTENSION = /\.(avif|bmp|gif|heic|heif|jpe?g|png|svg|webp)$/i;

function httpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const url = value.trim();
  return /^https?:\/\/[^/\s]+/i.test(url) ? url : undefined;
}

function mediaPath(url: string): string {
  return url.split(/[?#]/, 1)[0].replace(/%2e/gi, '.');
}

function videoFileUrl(value: unknown): string | undefined {
  const url = httpUrl(value);
  if (!url) {
    return undefined;
  }
  const path = mediaPath(url);
  // The catalog needs a downloadable video file for Android's wallpaper picker.
  return IMAGE_EXTENSION.test(path) || /\.(m3u8|mpd)$/i.test(path) ? undefined : url;
}

export async function fetchLiveWallpaperPage(cursor: LiveWallpaperCursor | null) {
  const catalog = collection(db, 'LiveWallpapers');
  const pageQuery = cursor
    ? query(catalog, startAfter(cursor), limit(LIVE_WALLPAPER_PAGE_SIZE))
    : query(catalog, limit(LIVE_WALLPAPER_PAGE_SIZE));
  const {docs} = await getDocs(pageQuery);
  const items: LiveWallpaper[] = [];

  for (const document of docs) {
    const data = document.data();
    const videoUrl = videoFileUrl(data.videoUrl) ?? videoFileUrl(data.url);
    if (videoUrl) {
      const legacyUrl = httpUrl(data.url);
      const coverUrl = legacyUrl && IMAGE_EXTENSION.test(mediaPath(legacyUrl)) ? legacyUrl : undefined;
      items.push({
        id: document.id,
        videoUrl,
        previewUrl: httpUrl(data.previewUrl),
        thumbnailUrl: httpUrl(data.thumbnailUrl) ?? coverUrl,
        title: typeof data.title === 'string' ? data.title.trim() || undefined : undefined,
      });
    }
  }

  return {
    items,
    nextCursor: docs.length === LIVE_WALLPAPER_PAGE_SIZE ? docs[docs.length - 1] : null,
  };
}

export const fetchImagesFromFirestore = async (
  collections: string[],
  reset: boolean = false
): Promise<string[]> => {
  try {
    if (reset) {
      // 🔁 Clear lastDocs if it's a fresh fetch (e.g. pull to refresh)
      for (const name of collections) {
        lastDocs[name] = null;
        hasMoreDocs[name] = true;
      }
    }

    const perCollectionLimit = Math.ceil(PAGE_LIMIT / collections.length);

    const fetchPromises = collections.map(async (collectionName) => {
      // If we already know this collection has no more docs, skip it
      if (!reset && hasMoreDocs[collectionName] === false) {
        return [];
      }

      const collRef = collection(db, collectionName);
      let q;

      const lastDoc = lastDocs[collectionName];
      if (lastDoc) {
        q = query(collRef, limit(perCollectionLimit), startAfter(lastDoc));
      } else {
        q = query(collRef, limit(perCollectionLimit));
      }

      const snapshot = await getDocs(q);

      if (!snapshot.empty) {
        lastDocs[collectionName] = snapshot.docs[snapshot.docs.length - 1];
      }

      // If snapshot returned fewer docs than requested, this collection reached the end
      hasMoreDocs[collectionName] = snapshot.docs.length >= perCollectionLimit;

      const urls = snapshot.docs.map(doc => doc.data()?.url).filter(Boolean);
      const validUrls = await Promise.all(
        urls.map(async (url) => (await isValidImage(url)) ? url : null)
      );
      return validUrls.filter(Boolean) as string[];
    });

    const allResults = await Promise.all(fetchPromises);
    const combined = allResults.flat();

    return combined.sort(() => Math.random() - 0.5); // ✅ Shuffle but don't limit again
  } catch (error) {
    console.log('❌ Error in paginated fetch:', error);
    return [];
  }
};

export interface SeasonData {
  title?: string;
  stitle?: string;
  description?: string;
  imageUrl?: string;
  simageUrl?: string;
  tag?: string;
  whatsapp?: boolean;
}

export const fetchSeasonData = async (): Promise<SeasonData | null> => {
  try {
    const collRef = collection(db, 'SeasonData');
    const snapshot = await getDocs(query(collRef, limit(1)));
    if (!snapshot.empty) {
      const data = snapshot.docs[0].data();
      return {
        title: data?.title || '',
        stitle: data?.stitle || '',
        description: data?.description || '',
        imageUrl: data?.imageUrl || '',
        simageUrl: data?.simageUrl || '',
        tag: data?.tag || '',
        whatsapp: Boolean(data?.whatsapp),
      };
    }
    return null;
  } catch (error) {
    console.log('❌ Error fetching SeasonData:', error);
    return null;
  }
};
