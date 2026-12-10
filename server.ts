import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response } from 'express';
import { SpotGemStore } from './server/storage.ts';
import { CommunityStore } from './server/community.ts';
import { geocodeBestMatch, reverseGeocodeCity, searchOpenStreetMap } from './server/discovery.ts';
import {
  AIServiceException,
  calculateAuthenticityScore,
  DuplicatePlaceException,
  EmptyReviewException,
  InvalidInputException,
  InvalidRatingException,
  LoginFailedException,
  PlaceNotFoundException,
  PlaceRecord,
  publicUserJson,
  ReviewRecord,
  StorageCapacityException,
  UserRecord,
} from './server/types.ts';
import {
  analyzeSocialPost,
  answerChatQuestion,
  answerMapQuestion,
  askMapsWithWebSearch,
  extractSpotDetails,
  getGeminiApiKey,
  getIlmuApiKey,
  saveConfigKeys,
  summarizeCommunityReviews,
} from './server/ai.ts';
import { importLink, scanLink } from './server/social.ts';
import { getTripWeather } from './server/weather.ts';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const HOST = '0.0.0.0';

const app = express();
const runtimeRoot = process.env.VERCEL ? path.join('/tmp', 'spotgem') : process.cwd();
if (process.env.VERCEL) {
  const dataDir = path.join(runtimeRoot, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const target = path.join(dataDir, 'places.txt');
  const source = path.join(process.cwd(), 'data', 'places.txt');
  if (!fs.existsSync(target) && fs.existsSync(source)) fs.copyFileSync(source, target);
}
const store = new SpotGemStore(runtimeRoot);
const communityStore = new CommunityStore(runtimeRoot);

app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// Serve generated photography assets cleanly under /src/assets
app.use('/src/assets', express.static(path.join(process.cwd(), 'src', 'assets')));

// --- Places API ---
app.get('/api/places', (req: Request, res: Response) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const minRatingStr = typeof req.query.minRating === 'string' ? req.query.minRating : '0';
  const minRating = Number.parseFloat(minRatingStr) || 0;
  res.json(store.filterPlaces(category, search, minRating));
});

app.post('/api/places', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const catCode = String(body.categoryCode ?? 'GEM').trim().toUpperCase();
  const name = String(body.name ?? '');
  const address = String(body.address ?? '');
  const latitude = typeof body.latitude === 'number' ? body.latitude : Number.parseFloat(String(body.latitude ?? 3.139)) || 3.139;
  const longitude = typeof body.longitude === 'number' ? body.longitude : Number.parseFloat(String(body.longitude ?? 101.6869)) || 101.6869;
  const rating = typeof body.rating === 'number' ? body.rating : Number.parseFloat(String(body.rating ?? 4.8)) || 4.8;
  const description = String(body.description ?? '');
  const fallbackImg =
    catCode === 'EAT'
      ? '/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg'
      : catCode === 'HAN'
      ? '/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg'
      : '/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg';
  const imageUrl = String(body.imageUrl ?? '').trim() || String(body.photoUrl ?? '').trim() || fallbackImg;

  const id = store.generateNextPlaceId(catCode);
  const dateAdded = new Date().toISOString().slice(0, 10);

  let place: PlaceRecord;
  if (catCode === 'EAT') {
    const base = {
      id,
      type: 'Food & Cafe' as const,
      categoryCode: 'EAT' as const,
      name,
      address,
      latitude,
      longitude,
      rating,
      totalReviews: 1,
      description,
      dateAdded,
      imageUrl,
      cuisineType: String(body.cuisineType ?? '') || 'Local Food',
      priceRange: String(body.priceRange ?? '') || '$',
      isHalal: body.isHalal !== undefined ? Boolean(body.isHalal) : true,
      signatureDish: String(body.signatureDish ?? '') || 'Specialty dish',
    };
    place = { ...base, authenticityScore: calculateAuthenticityScore(base) };
  } else if (catCode === 'HAN') {
    const base = {
      id,
      type: 'Hangout Spot' as const,
      categoryCode: 'HAN' as const,
      name,
      address,
      latitude,
      longitude,
      rating,
      totalReviews: 1,
      description,
      dateAdded,
      imageUrl,
      activityType: String(body.activityType ?? '') || 'Study & Social',
      hasFreeWifi: body.hasFreeWifi !== undefined ? Boolean(body.hasFreeWifi) : true,
      hasPowerSockets: body.hasPowerSockets !== undefined ? Boolean(body.hasPowerSockets) : true,
      bestTimeToVisit: String(body.bestTimeToVisit ?? '') || 'Afternoon',
    };
    place = { ...base, authenticityScore: calculateAuthenticityScore(base) };
  } else {
    const base = {
      id,
      type: 'Hidden Gem' as const,
      categoryCode: 'GEM' as const,
      name,
      address,
      latitude,
      longitude,
      rating,
      totalReviews: 1,
      description,
      dateAdded,
      imageUrl,
      discoveredBy: String(body.discoveredBy ?? '') || 'student_explorer',
      obscurityLevel: Number.parseInt(String(body.obscurityLevel ?? 8), 10) || 8,
      secretVibe: String(body.secretVibe ?? '') || 'Quiet & Authentic',
    };
    place = { ...base, authenticityScore: calculateAuthenticityScore(base) };
  }

  try {
    store.addPlace(place);
    res.status(201).json({ success: true, message: 'Place added successfully!', id, place });
  } catch (err) {
    if (err instanceof InvalidInputException) {
      res.status(400).json({ error: 'InvalidInputException', message: err.message });
    } else if (err instanceof DuplicatePlaceException) {
      res.status(400).json({ error: 'DuplicatePlaceException', message: err.message });
    } else if (err instanceof StorageCapacityException) {
      res.status(507).json({ error: 'StorageCapacityException', message: err.message });
    } else {
      res.status(500).json({ error: 'ServerError', message: err instanceof Error ? err.message : String(err) });
    }
  }
});

app.delete('/api/places', (req: Request, res: Response) => {
  const placeId = typeof req.query.id === 'string' ? req.query.id : '';
  const username = typeof req.query.username === 'string' ? req.query.username : 'admin';
  const actor = store.findUserByUsername(username);
  if (actor && !actor.canModerateReviews) {
    res.status(403).json({ error: 'Unauthorized', message: 'Only Admin users can remove places.' });
    return;
  }
  try {
    store.removePlace(placeId);
    res.json({ success: true, message: 'Place removed and places.txt updated.' });
  } catch (err) {
    if (err instanceof PlaceNotFoundException) {
      res.status(404).json({ error: 'PlaceNotFoundException', message: err.message });
    } else {
      res.status(500).json({ error: 'ServerError', message: err instanceof Error ? err.message : String(err) });
    }
  }
});

// --- Reviews API ---
app.get('/api/reviews', (req: Request, res: Response) => {
  const placeId = typeof req.query.placeId === 'string' ? req.query.placeId : '';
  res.json(placeId ? store.getReviewsForPlace(placeId) : store.getAllReviews());
});

app.post('/api/reviews', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const placeId = String(body.placeId ?? '');
  const reviewerName = String(body.author ?? body.reviewerName ?? '');
  const rating = typeof body.rating === 'number' ? body.rating : Number.parseFloat(String(body.rating ?? 0));
  const comment = String(body.comment ?? '');
  const sourcePlatform = String(body.sourcePlatform ?? '') || 'Community';
  const sourceUrl = String(body.sourceLink ?? body.sourceUrl ?? '') || 'N/A';
  const isHypeFlagged = Boolean(body.isHypeFlagged);

  const review: ReviewRecord = {
    reviewId: store.generateNextReviewId(),
    placeId,
    reviewerName,
    rating,
    comment,
    date: new Date().toISOString().slice(0, 10),
    sourcePlatform,
    sourceUrl,
    isHypeFlagged,
  };

  try {
    store.addReview(review);
    res.status(201).json({ success: true, message: 'Review added successfully!' });
  } catch (err) {
    if (err instanceof InvalidRatingException) {
      res.status(400).json({ error: 'InvalidRatingException', message: err.message });
    } else if (err instanceof EmptyReviewException) {
      res.status(400).json({ error: 'EmptyReviewException', message: err.message });
    } else if (err instanceof PlaceNotFoundException) {
      res.status(404).json({ error: 'PlaceNotFoundException', message: err.message });
    } else {
      res.status(500).json({ error: 'ServerError', message: err instanceof Error ? err.message : String(err) });
    }
  }
});

app.delete('/api/reviews', (req: Request, res: Response) => {
  const reviewId = typeof req.query.id === 'string' ? req.query.id : '';
  const username = typeof req.query.username === 'string' ? req.query.username : 'admin';
  const actor = store.findUserByUsername(username);
  if (actor && !actor.canModerateReviews) {
    res.status(403).json({ error: 'Unauthorized', message: 'Only Admin users can moderate reviews.' });
    return;
  }
  try {
    store.removeReview(reviewId);
    res.json({ success: true, message: 'Review removed and reviews.txt updated.' });
  } catch (err) {
    if (err instanceof PlaceNotFoundException) {
      res.status(404).json({ error: 'PlaceNotFoundException', message: err.message });
    } else {
      res.status(500).json({ error: 'ServerError', message: err instanceof Error ? err.message : String(err) });
    }
  }
});

// --- Users API ---
app.get('/api/users', (_req: Request, res: Response) => {
  res.json(store.getAllUsers().map(publicUserJson));
});

app.post('/api/users/login', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const username = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  try {
    const user = store.authenticate(username, password);
    res.json({ success: true, user: publicUserJson(user) });
  } catch (err) {
    if (err instanceof LoginFailedException) {
      res.status(401).json({ error: 'LoginFailedException', message: err.message });
    } else {
      res.status(500).json({ error: 'ServerError', message: err instanceof Error ? err.message : String(err) });
    }
  }
});

app.post('/api/users/register', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const username = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  const fullName = String(body.fullName ?? '').trim() || username;
  const email = String(body.email ?? '').trim();
  const newUser: UserRecord = {
    role: 'MEMBER',
    roleTitle: 'Community Member',
    username,
    password,
    fullName,
    email,
    joinedDate: new Date().toISOString().slice(0, 10),
    spotsContributed: 0,
    canVerifyHiddenGems: false,
    canModerateReviews: false,
  };
  try {
    store.addUser(newUser);
    res.status(201).json({ success: true, user: publicUserJson(newUser) });
  } catch (err) {
    if (err instanceof InvalidInputException) {
      res.status(400).json({ error: 'InvalidInputException', message: err.message });
    } else if (err instanceof StorageCapacityException) {
      res.status(507).json({ error: 'StorageCapacityException', message: err.message });
    } else {
      res.status(500).json({ error: 'ServerError', message: err instanceof Error ? err.message : String(err) });
    }
  }
});

// --- Community Feed API ---
app.get('/api/community', (_req: Request, res: Response) => {
  res.json(communityStore.getAllPostsNewestFirst());
});

app.post('/api/community', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const username = String(body.username ?? '').trim();
  const user = store.findUserByUsername(username);
  if (!user) {
    res.status(401).json({ success: false, message: 'You must log in with a valid SpotGem account before posting.' });
    return;
  }
  const placeId = String(body.placeId ?? '').trim();
  let placeName = String(body.placeName ?? '').trim();
  if (placeId && !placeName) {
    try {
      placeName = store.getPlaceById(placeId).name;
    } catch {
      // ignore if optional place lookup misses
    }
  }
  try {
    const post = communityStore.createPost({
      type: String(body.type ?? 'REVIEW'),
      authorUsername: user.username,
      authorFullName: user.fullName,
      authorRole: user.roleTitle,
      placeId,
      placeName,
      title: String(body.title ?? ''),
      body: String(body.body ?? ''),
      mediaUrl: String(body.mediaUrl ?? ''),
      liveUpdate: Boolean(body.isLiveUpdate),
    });
    res.status(201).json({ success: true, post });
  } catch (err) {
    if (err instanceof EmptyReviewException || err instanceof InvalidInputException) {
      res.status(400).json({ success: false, error: err.name, message: err.message });
    } else if (err instanceof StorageCapacityException) {
      res.status(507).json({ success: false, error: err.name, message: err.message });
    } else {
      res.status(500).json({ success: false, message: err instanceof Error ? err.message : String(err) });
    }
  }
});

app.post('/api/community/reply', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const postId = String(body.postId ?? '');
  const author = String(body.author ?? '').trim() || 'Guest';
  const replyText = String(body.body ?? '');
  try {
    const post = communityStore.addReply(postId, author, replyText);
    res.json({ success: true, post });
  } catch (err) {
    if (err instanceof EmptyReviewException) {
      res.status(400).json({ success: false, error: err.name, message: err.message });
    } else if (err instanceof PlaceNotFoundException) {
      res.status(404).json({ success: false, error: err.name, message: err.message });
    } else {
      res.status(500).json({ success: false, message: err instanceof Error ? err.message : String(err) });
    }
  }
});

app.post('/api/community/like', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const postId = String(body.postId ?? '');
  const result = communityStore.likePost(postId);
  if (!result.liked) {
    res.status(404).json({ success: false, message: 'Post not found.' });
    return;
  }
  res.json({ success: true, likes: result.likes });
});

// --- Global Discovery & Geocoding APIs ---
app.get('/api/discover', async (req: Request, res: Response) => {
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const lat = Number.parseFloat(String(req.query.lat ?? ''));
  const lng = Number.parseFloat(String(req.query.lng ?? ''));
  const originCoords = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
  const result = await searchOpenStreetMap(query, originCoords, Boolean(originCoords));
  res.json(result);
});

app.get('/api/geocode/reverse', async (req: Request, res: Response) => {
  const lat = Number.parseFloat(String(req.query.lat ?? ''));
  const lon = Number.parseFloat(String(req.query.lon ?? ''));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    res.status(400).json({ city: 'World Atlas', countryCode: 'GLOBAL', label: 'Provide valid lat & lon' });
    return;
  }
  const info = await reverseGeocodeCity(lat, lon);
  res.json(info);
});

app.get('/api/geocode/search', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.status(400).json({ found: false, message: 'Provide a city, neighborhood, or place query.' });
    return;
  }
  const match = await geocodeBestMatch(q);
  if (!match) {
    res.json({ found: false, message: `No global location found for "${q}".` });
    return;
  }
  res.json({ found: true, ...match });
});

app.get('/api/locate-ip', async (req: Request, res: Response) => {
  const rawFwd = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'] : '';
  const clientIp = rawFwd.split(',')[0]?.trim();
  const isPrivateIp = !clientIp || clientIp === '127.0.0.1' || clientIp === '::1' || clientIp.startsWith('10.') || clientIp.startsWith('192.168.');
  const endpoints = isPrivateIp
    ? ['https://ipwho.is/', 'https://get.geojs.io/v1/ip/geo.json']
    : [`https://ipwho.is/${encodeURIComponent(clientIp)}`, `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(clientIp)}.json`];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const resp = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!resp.ok) continue;
      const data = (await resp.json()) as Record<string, unknown>;
      const lat = Number(data.latitude);
      const lon = Number(data.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        res.json({
          found: true,
          latitude: lat,
          longitude: lon,
          city: String(data.city ?? data.region ?? 'Your area'),
          countryCode: String(data.country_code ?? data.country ?? '').toUpperCase().slice(0, 3) || 'WORLD',
        });
        return;
      }
    } catch {
      // try next provider
    } finally {
      clearTimeout(timer);
    }
  }
  res.status(502).json({ found: false, message: 'Approximate IP lookup unavailable.' });
});

app.get('/api/ai/status', (_req: Request, res: Response) => {
  const geminiConfigured = Boolean(getGeminiApiKey());
  const ilmuConfigured = Boolean(getIlmuApiKey());
  res.json({
    geminiConfigured,
    ilmuConfigured,
    globalDiscoveryReady: true,
  });
});

app.post('/api/ai/keys', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const asKey = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const gemini = asKey(body.GEMINI_API_KEY);
  const ilmu = asKey(body.ILMU_API_KEY);
  const places = asKey(body.GOOGLE_PLACES_API_KEY);
  if (!gemini && !ilmu && !places) {
    res.status(400).json({ success: false, message: 'Provide at least one API key.' });
    return;
  }
  try {
    saveConfigKeys({
      GEMINI_API_KEY: gemini,
      ILMU_API_KEY: ilmu,
      GOOGLE_PLACES_API_KEY: places,
    });
    res.json({
      success: true,
      message: 'API key(s) saved to data/config.txt. Live AI features are active immediately.',
      geminiConfigured: Boolean(getGeminiApiKey()),
      ilmuConfigured: Boolean(getIlmuApiKey()),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/download-zip', (_req: Request, res: Response) => {
  const zipPath = path.join(process.cwd(), 'public', 'spotgem-updated.zip');
  if (!fs.existsSync(zipPath)) {
    res.status(404).json({ error: 'ZipNotFound', message: 'Updated project zip archive has not been generated yet.' });
    return;
  }
  res.download(zipPath, 'spotgem-updated.zip');
});

// --- AI & Social Verification APIs ---
app.post('/api/ai/ask-maps', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const question = String(body.question ?? '');
  const lat = Number.parseFloat(String(body.lat ?? ''));
  const lng = Number.parseFloat(String(body.lng ?? ''));
  const originCoords = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
  const result = await askMapsWithWebSearch(question, store.getAllPlaces(), store.getAllReviews(), originCoords);
  res.json(result);
});

app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await analyzeSocialPost(String(body.text ?? ''), String(body.url ?? ''));
  res.json(result);
});

app.post('/api/ai/review-insights', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const placeId = String(body.placeId ?? '');
  try {
    const place = store.getPlaceById(placeId);
    const reviews = store.getReviewsForPlace(placeId);
    const result = await summarizeCommunityReviews(place, reviews);
    res.json(result);
  } catch (err) {
    if (err instanceof PlaceNotFoundException) {
      res.status(404).json({ error: 'PlaceNotFoundException', message: err.message });
    } else {
      res.status(500).json({ error: 'ServerError', message: err instanceof Error ? err.message : String(err) });
    }
  }
});

app.post('/api/ai/map-guide', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const question = String(body.question ?? '');
  if (!question.trim()) {
    res.status(400).json({ success: false, message: 'Enter a question first.' });
    return;
  }
  const result = await answerMapQuestion(question, store.getAllPlaces(), store.getAllReviews());
  res.json(result);
});

app.post('/api/ai/extract', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await extractSpotDetails(String(body.text ?? ''));
  res.json(result);
});

app.post('/api/ai/chat', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const question = String(body.question ?? '');
  const importedContext = String(body.importedContext ?? '');
  const result = await answerChatQuestion(question, store.getAllPlaces(), store.getAllReviews(), importedContext);
  res.json(result);
});

app.post('/api/social/scan-link', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await scanLink(String(body.url ?? ''));
  res.json(result);
});

app.post('/api/import/pin', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const imported = await importLink(String(body.url ?? ''));
  if (!imported.success || !imported.hasReliableCoords) {
    res.json(imported);
    return;
  }

  try {
    const newId = store.generateNextPlaceId('GEM');
    const today = new Date().toISOString().slice(0, 10);
    const base = {
      id: newId,
      type: 'Hidden Gem' as const,
      categoryCode: 'GEM' as const,
      name: imported.title || 'Imported link place',
      address: imported.description || imported.attribution || imported.canonicalUrl,
      latitude: imported.latitude,
      longitude: imported.longitude,
      rating: 0.0,
      totalReviews: 0,
      description: imported.description || imported.title || 'Imported from public link',
      dateAdded: today,
      imageUrl: imported.thumbnailUrl || '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
      discoveredBy: 'Link import',
      obscurityLevel: 5,
      secretVibe: `Imported from ${imported.platform}`,
    };
    store.addPlace({ ...base, authenticityScore: calculateAuthenticityScore(base) });

    const attributionNote = `Imported from ${imported.platform} (${imported.provider}). ${
      imported.attribution || `Source: ${imported.canonicalUrl}`
    }`;
    store.addAttributionNote({
      reviewId: store.generateNextReviewId(),
      placeId: newId,
      reviewerName: `Link import (${imported.platform})`,
      rating: 0.0,
      comment: attributionNote,
      date: today,
      sourcePlatform: imported.platform,
      sourceUrl: imported.canonicalUrl,
      isHypeFlagged: false,
    });

    res.json({
      ...imported,
      pinCreated: true,
      pinId: newId,
      coordinateSource: imported.coordinateSource,
    });
  } catch (err) {
    res.json({
      ...imported,
      pinCreated: false,
      pinError: err instanceof Error ? err.message : String(err),
    });
  }
});

// --- Weather, Stats, Reports, Exception Demo ---
app.get('/api/weather', async (req: Request, res: Response) => {
  const lat = Number.parseFloat(String(req.query.lat ?? ''));
  const lon = Number.parseFloat(String(req.query.lon ?? ''));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    res.status(400).json({ available: false, message: 'Provide valid lat and lon coordinates.' });
    return;
  }
  const forecast = await getTripWeather(lat, lon);
  res.json(forecast);
});

app.all('/api/stats', (_req: Request, res: Response) => {
  res.json(store.getStats());
});

app.all('/api/report', (_req: Request, res: Response) => {
  try {
    const report = store.generateSummaryReport();
    res.json({
      status: 'SUCCESS',
      reportFile: 'reports/summary_report.txt',
      report,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/demo-exception', (req: Request, res: Response) => {
  const type = String(req.query.type ?? '').toLowerCase();
  try {
    if (type === 'invalid_rating') {
      store.addReview({
        reviewId: 'R-ERR',
        placeId: 'GEM-001',
        reviewerName: 'Tester',
        rating: 6.5,
        comment: 'Too high!',
        date: '2026-11-24',
        sourcePlatform: 'Community',
        sourceUrl: '',
        isHypeFlagged: false,
      });
      res.json({ status: 'FAIL', message: 'Should have thrown InvalidRatingException' });
    } else if (type === 'not_found') {
      store.getPlaceById('NON-EXISTENT-999');
      res.json({ status: 'FAIL', message: 'Should have thrown PlaceNotFoundException' });
    } else if (type === 'duplicate') {
      const base = {
        id: 'GEM-001',
        type: 'Hidden Gem' as const,
        categoryCode: 'GEM' as const,
        name: 'Duplicate Test',
        address: 'KL',
        latitude: 3.1,
        longitude: 101.6,
        rating: 5.0,
        totalReviews: 1,
        description: 'Desc',
        dateAdded: '2026',
        imageUrl: '',
        discoveredBy: 'user',
        obscurityLevel: 5,
        secretVibe: 'vibe',
      };
      store.addPlace({ ...base, authenticityScore: calculateAuthenticityScore(base) });
      res.json({ status: 'FAIL', message: 'Should have thrown DuplicatePlaceException' });
    } else if (type === 'empty_review') {
      store.addReview({
        reviewId: 'R-ERR2',
        placeId: 'GEM-001',
        reviewerName: '',
        rating: 4.0,
        comment: '',
        date: '2026-11-24',
        sourcePlatform: 'Community',
        sourceUrl: '',
        isHypeFlagged: false,
      });
      res.json({ status: 'FAIL', message: 'Should have thrown EmptyReviewException' });
    } else if (type === 'invalid_input') {
      const base = {
        id: 'GEM-ERR',
        type: 'Hidden Gem' as const,
        categoryCode: 'GEM' as const,
        name: '',
        address: '',
        latitude: 3.1,
        longitude: 101.6,
        rating: 5.0,
        totalReviews: 1,
        description: 'Desc',
        dateAdded: '2026',
        imageUrl: '',
        discoveredBy: 'user',
        obscurityLevel: 5,
        secretVibe: 'vibe',
      };
      store.addPlace({ ...base, authenticityScore: calculateAuthenticityScore(base) });
      res.json({ status: 'FAIL', message: 'Should have thrown InvalidInputException' });
    } else if (type === 'login_failed') {
      store.authenticate('', '');
      res.json({ status: 'FAIL', message: 'Should have thrown LoginFailedException' });
    } else if (type === 'ai_service') {
      throw new AIServiceException('Gemini / ILMU API unavailable. Offline fallback activated.');
    } else if (type === 'storage_capacity') {
      throw new StorageCapacityException('Maximum storage limit of 1000 places reached.');
    } else if (type === 'generate_report') {
      store.generateSummaryReport();
      res.json({
        status: 'REPORT_GENERATED',
        message: 'Summary report successfully saved to reports/summary_report.txt!',
      });
    } else {
      res.json({
        status: 'OK',
        message:
          "Pass 'type' parameter: invalid_rating, not_found, duplicate, empty_review, invalid_input, login_failed, ai_service, storage_capacity, generate_report",
      });
    }
  } catch (err) {
    const exception = err instanceof Error ? err.name : 'Error';
    const message = err instanceof Error ? err.message : String(err);
    res.json({ status: 'CAUGHT_SUCCESSFULLY', exception, message });
  }
});

// Serve static frontend from /web
const webDir = path.join(process.cwd(), 'web');
app.use(express.static(webDir));
app.get('/{*path}', (_req: Request, res: Response) => {
  res.sendFile(path.join(webDir, 'index.html'));
});

if (!process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`SpotGem Node.js server listening on http://${HOST}:${PORT}`);
  });
}

export default app;
