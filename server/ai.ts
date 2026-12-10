import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  AIServiceException,
  CategoryCode,
  getSpecificAttributeSummary,
  PlaceRecord,
  ReviewRecord,
} from './types.ts';
import { scanLink } from './social.ts';
import { cleanDiscoveryQuery, geocodeBestMatch, isProximityQuery, searchOpenStreetMap, searchWikipediaSnippets } from './discovery.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const ILMU_MODEL_NAME = 'ilmu-mini-v3.3';
const ILMU_API_ENDPOINT = 'https://api.ilmu.ai/v1/chat/completions';

const LOCAL_PHOTO_POOL: Record<string, string[]> = {
  nasi_lemak: [
    '/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg',
    '/src/assets/images/kl_mee_tarik_noodles_1796874255955.jpg',
    '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
  ],
  noodles: [
    '/src/assets/images/kl_mee_tarik_noodles_1796874255955.jpg',
    '/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg',
    '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
  ],
  matcha: [
    '/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg',
    '/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg',
    '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
  ],
  chinatown: [
    '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
    '/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg',
    '/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg',
  ],
  nature: [
    '/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg',
    '/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg',
    '/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg',
  ],
  indie_cafe: [
    '/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg',
    '/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg',
    '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
  ],
};

function selectPhotoTriplet(theme?: string, categoryCode?: string, textHint = ''): string[] {
  const hint = `${theme ?? ''} ${textHint}`.toLowerCase();
  if (hint.includes('padang') || hint.includes('nasi') || hint.includes('lemak') || hint.includes('kandar') || hint.includes('curry')) {
    return LOCAL_PHOTO_POOL.nasi_lemak;
  }
  if (hint.includes('noodle') || hint.includes('mee') || hint.includes('ramen') || hint.includes('laksa')) {
    return LOCAL_PHOTO_POOL.noodles;
  }
  if (hint.includes('matcha') || hint.includes('coffee') || hint.includes('cafe') || hint.includes('tea') || hint.includes('latte')) {
    return LOCAL_PHOTO_POOL.matcha;
  }
  if (hint.includes('park') || hint.includes('trail') || hint.includes('hike') || hint.includes('forest') || hint.includes('lake') || hint.includes('garden')) {
    return LOCAL_PHOTO_POOL.nature;
  }
  if (hint.includes('chinatown') || hint.includes('petaling') || hint.includes('heritage') || hint.includes('bar')) {
    return LOCAL_PHOTO_POOL.chinatown;
  }
  if (categoryCode === 'EAT') return LOCAL_PHOTO_POOL.nasi_lemak;
  if (categoryCode === 'HAN') return LOCAL_PHOTO_POOL.nature;
  return LOCAL_PHOTO_POOL.indie_cafe;
}

const HYPE_WORDS = [
  'viral', 'tiktok made me', 'must try', 'aesthetic af', '10/10', 'insane',
  'blew my mind', 'unreal', 'trending', 'influencer', '#ad', 'sponsored',
];

const CRITICISM_WORDS = [
  'overpriced', 'disappointing', 'waited', 'queue', 'average', 'mediocre',
  'not worth', 'bad service', 'noisy', 'waste of money', 'expensive',
];

const AUTHENTIC_WORDS = [
  'generous', 'family run', 'reasonable', 'cheap', 'affordable', 'authentic',
  'friendly uncle', 'friendly auntie', 'quiet', 'peaceful', 'student friendly',
  'homely', 'fresh', 'hidden gem',
];

function readConfigKey(varName: string): string | null {
  const envVal = process.env[varName]?.trim();
  if (envVal && !envVal.startsWith('YOUR_')) {
    return envVal.replace(/^['"]|['"]$/g, '');
  }
  const candidates = [
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), 'data', 'config.txt'),
    path.join(process.cwd(), 'config.txt'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        const lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/);
        for (const raw of lines) {
          const line = raw.trim();
          if (!line || line.startsWith('#')) continue;
          const prefix = `${varName}=`;
          if (line.startsWith(prefix)) {
            const key = line.slice(prefix.length).trim().replace(/^['"]|['"]$/g, '');
            if (key && !key.startsWith('YOUR_')) return key;
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export function getGeminiApiKey(): string | null {
  return readConfigKey('GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getIlmuApiKey(): string | null {
  return readConfigKey('ILMU_API_KEY');
}

const CONFIGURABLE_KEY_VARS = ['GEMINI_API_KEY', 'ILMU_API_KEY', 'GOOGLE_PLACES_API_KEY'] as const;

export type ConfigurableKeyVar = (typeof CONFIGURABLE_KEY_VARS)[number];

export function saveConfigKeys(keys: Partial<Record<ConfigurableKeyVar, string>>): void {
  const configPath = path.join(process.cwd(), 'data', 'config.txt');
  fs.mkdirSync(path.dirname(configPath), { recursive: true });

  const existing = new Map<string, string>();
  try {
    const lines = fs.readFileSync(configPath, 'utf-8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq > 0) existing.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
    }
  } catch {
    // no existing config file
  }

  for (const varName of CONFIGURABLE_KEY_VARS) {
    const incoming = keys[varName]?.trim();
    if (incoming && !incoming.startsWith('YOUR_')) existing.set(varName, incoming);
  }

  const content =
    '# SpotGem configuration (keys submitted via the app Settings panel)\n' +
    [...existing.entries()].map(([k, v]) => `${k}=${v}`).join('\n') +
    '\n';
  fs.writeFileSync(configPath, content, 'utf-8');
}

export function logAiReply(prompt: string, reply: string): void {
  try {
    const logPath = path.join(process.cwd(), 'data', 'ai_log.txt');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const entry =
      `==================================================\n` +
      `[TIMESTAMP] ${ts}\n` +
      `[PROMPT]    ${prompt.slice(0, 800)}\n` +
      `[AI REPLY]\n` +
      `${reply.slice(0, 2000)}\n` +
      `==================================================\n\n`;
    fs.appendFileSync(logPath, entry, 'utf-8');
  } catch {
    // ignore log failure in ephemeral environments
  }
}

export async function askIlmu(prompt: string, options?: { maxTokens?: number }): Promise<string> {
  if (!prompt || !prompt.trim()) {
    throw new AIServiceException('Prompt cannot be empty.');
  }

  const apiKey = getIlmuApiKey();
  if (!apiKey) {
    const msg = 'API Key not found in environment or config.txt.';
    logAiReply(prompt, `[AI ERROR] ${msg}`);
    throw new AIServiceException(msg);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    const response = await fetch(ILMU_API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: ILMU_MODEL_NAME,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        max_tokens: options?.maxTokens ?? 512,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      const errText = await response.text();
      const msg = `ILMU API returned HTTP ${response.status}: ${errText}`;
      logAiReply(prompt, `[AI ERROR] ${msg}`);
      throw new AIServiceException(msg);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const answer = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!answer) {
      const msg = 'ILMU API response did not contain a chat completion.';
      logAiReply(prompt, `[AI ERROR] ${msg}`);
      throw new AIServiceException(msg);
    }

    logAiReply(prompt, answer);
    return answer;
  } catch (err) {
    if (err instanceof AIServiceException) throw err;
    const msg = `Network or connection error during AI request: ${err instanceof Error ? err.message : String(err)}`;
    logAiReply(prompt, `[AI ERROR] ${msg}`);
    throw new AIServiceException(msg);
  }
}

async function askPreferredTextAi(prompt: string): Promise<{ text: string; engine: string }> {
  const gemini = getGeminiClient();
  if (gemini) {
    try {
      const response = await gemini.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
      });
      const text = response.text?.trim() ?? '';
      if (text) {
        logAiReply(prompt, text);
        return { text, engine: 'Gemini AI (Live)' };
      }
    } catch {
      // fall through to ILMU if configured
    }
  }
  const reply = await askIlmu(prompt);
  return { text: reply, engine: 'ILMU AI (Live)' };
}

// =========================================================================
// Ask Maps — Web-Grounded Search (Google Search + Reddit + TikTok + Catalog)
// =========================================================================

export interface AskMapsSpotCard {
  name: string;
  area: string;
  categoryCode: CategoryCode;
  cuisineOrType: string;
  rating: number | null;
  reviewCount: number | null;
  priceRange: string;
  hoursStatus: string;
  description: string;
  googleReviewSnippet: string;
  socialBuzzSnippet: string;
  sources: string[];
  photos: string[];
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  savedPlaceId: string | null;
}

export interface AskMapsSection {
  title: string;
  places: AskMapsSpotCard[];
}

export interface AskMapsWebSource {
  title: string;
  url: string;
}

export interface AskMapsResponse {
  success: boolean;
  engine: string;
  webGroundingActive: boolean;
  summary: string;
  sections: AskMapsSection[];
  webSources: AskMapsWebSource[];
  errorMessage?: string;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (v: number) => (v * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function inValidWorldBounds(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function extractJsonBlock(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const BROAD_CATEGORY_WORDS = new Set([
  'cafe', 'cafes', 'coffee', 'food', 'eat', 'restaurant', 'restaurants',
  'spot', 'spots', 'place', 'places', 'gem', 'gems', 'hidden', 'hangout',
  'hangouts', 'drink', 'drinks', 'park', 'parks', 'study', 'work',
  'bar', 'bars', 'shop', 'shops', 'area', 'city', 'town', 'country',
  'world', 'things', 'weekend', 'today', 'tonight', 'night', 'morning',
]);

export async function askMapsWithWebSearch(
  question: string,
  places: PlaceRecord[],
  reviews: ReviewRecord[],
  originCoords?: { lat: number; lng: number }
): Promise<AskMapsResponse> {
  const cleanQuestion = (question ?? '').trim();
  if (!cleanQuestion) {
    return {
      success: false,
      engine: 'Input check',
      webGroundingActive: false,
      summary: 'Ask a question about food, hidden gems, cafes, or sights anywhere in the world.',
      sections: [],
      webSources: [],
      errorMessage: 'Question cannot be empty.',
    };
  }

  const originLat = originCoords && Number.isFinite(originCoords.lat) ? originCoords.lat : 3.139;
  const originLng = originCoords && Number.isFinite(originCoords.lng) ? originCoords.lng : 101.6869;

  // Pick catalog spots closest to the active map viewport for optional cross-referencing
  const nearbyCatalog = [...places]
    .sort(
      (a, b) =>
        haversineKm(originLat, originLng, a.latitude, a.longitude) -
        haversineKm(originLat, originLng, b.latitude, b.longitude)
    )
    .slice(0, 14);

  const catalogContext = nearbyCatalog
    .map(
      (p) =>
        `- [${p.id}] ${p.name} (${p.type}, ${p.address}, rating ${p.rating}/5, coords ${p.latitude},${p.longitude}): ${p.description}`
    )
    .join('\n');

  const reviewContext = reviews
    .slice(0, 10)
    .map((r) => `- ${r.placeId} (${r.reviewerName}, ${r.rating}/5, via ${r.sourcePlatform}): ${r.comment}`)
    .join('\n');

  const gemini = getGeminiClient();
  if (gemini) {
    const prompt = `You are "Ask Maps" for SpotGem, an intelligent worldwide local-discovery atlas.
The user asked: "${cleanQuestion}"
Active map viewport center: ${originLat.toFixed(4)}, ${originLng.toFixed(4)}.

INSTRUCTIONS:
1. Use Google Search grounding to find real, verified, current places ANYWHERE IN THE WORLD matching the exact city, neighborhood, or dish asked for (if they say "near me" or omit a city, search around the active map coordinates ${originLat.toFixed(4)}, ${originLng.toFixed(4)}). Synthesize Google listings/reviews, Reddit discussions, TikTok trends, and local travel guides — plus cross-reference SpotGem's catalog below only if relevant to the requested location.
2. Group recommendations into 1 to 3 clear sections tailored to the query (e.g., "TikTok & Social Favorites", "Top-Rated Local Picks", "Reddit Community Picks"). Return 2 to 4 places total, never unrelated cities.
3. Only state ratings, review counts, price ranges, or hours that you found or summarize consensus cleanly. Include accurate neighborhood + city names in "area" and accurate world coordinates.
4. Return ONLY valid JSON (no commentary outside JSON) with this exact shape:
{
  "summary": "2-3 sentence friendly answer summarizing the best matching places across Google, Reddit, TikTok, and local guides for the user's requested area.",
  "sections": [
    {
      "title": "Section title",
      "places": [
        {
          "name": "Exact Place Name",
          "area": "Street or neighborhood, City, Country",
          "categoryCode": "EAT or GEM or HAN",
          "cuisineOrType": "e.g. Ramen shop or Specialty Cafe or Cultural Landmark",
          "rating": 4.6,
          "reviewCount": 420,
          "priceRange": "e.g. $10-20 or RM 15-30",
          "hoursStatus": "e.g. Open daily 11 am - 10 pm",
          "description": "1-2 sentence overview of what makes this spot special.",
          "googleReviewSnippet": "1-2 sentence summary of what Google reviewers highlight or caution against.",
          "socialBuzzSnippet": "1-2 sentence summary of Reddit/TikTok discussion or local buzz.",
          "sources": ["Google", "TikTok", "Reddit"],
          "photoTheme": "nasi_lemak or noodles or matcha or chinatown or nature or indie_cafe",
          "latitude": 35.6595,
          "longitude": 139.7004
        }
      ]
    }
  ]
}

SAVED SPOTGEM CATALOG NEAR VIEWPORT (only use if matching query & location):
${catalogContext}

RECENT SPOTGEM NOTES:
${reviewContext}`;

    try {
      const response = await gemini.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = response.text?.trim() ?? '';
      logAiReply(`ASK_MAPS: ${cleanQuestion}`, rawText);

      const webSources: AskMapsWebSource[] = [];
      const seenUrls = new Set<string>();
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const chunk of chunks) {
          const uri = chunk?.web?.uri;
          const title = chunk?.web?.title || 'Web source';
          if (uri && !seenUrls.has(uri)) {
            seenUrls.add(uri);
            webSources.push({ title, url: uri });
          }
        }
      }

      const parsed = extractJsonBlock(rawText);
      if (parsed && Array.isArray(parsed.sections)) {
        const rawSections = parsed.sections as Array<{
          title?: unknown;
          places?: Array<Record<string, unknown>>;
        }>;
        const enrichedSections: AskMapsSection[] = [];
        let geocodeBudget = 4;

        for (const sec of rawSections.slice(0, 3)) {
          const rawPlaces = Array.isArray(sec.places) ? sec.places.slice(0, 4) : [];
          const cards: AskMapsSpotCard[] = [];

          for (const item of rawPlaces) {
            const name = String(item.name ?? '').trim();
            if (!name) continue;
            const area = String(item.area ?? 'Global').trim();
            const catRaw = String(item.categoryCode ?? 'EAT').toUpperCase();
            const categoryCode: CategoryCode = catRaw === 'GEM' || catRaw === 'HAN' ? catRaw : 'EAT';

            const lowerName = name.toLowerCase();
            const savedMatch = places.find(
              (p) =>
                p.name.toLowerCase() === lowerName ||
                (lowerName.length >= 5 && p.name.toLowerCase().includes(lowerName))
            );

            let lat = typeof item.latitude === 'number' ? item.latitude : Number.parseFloat(String(item.latitude ?? ''));
            let lng = typeof item.longitude === 'number' ? item.longitude : Number.parseFloat(String(item.longitude ?? ''));

            if (savedMatch) {
              lat = savedMatch.latitude;
              lng = savedMatch.longitude;
            } else if (!inValidWorldBounds(lat, lng) && geocodeBudget > 0) {
              geocodeBudget--;
              const geo = await geocodeBestMatch(`${name} ${area}`);
              if (geo) {
                lat = geo.latitude;
                lng = geo.longitude;
              }
            }

            const validCoords = inValidWorldBounds(lat, lng);
            const ratingNum =
              typeof item.rating === 'number' && Number.isFinite(item.rating)
                ? Math.round(item.rating * 10) / 10
                : savedMatch?.rating ?? null;
            const revCount =
              typeof item.reviewCount === 'number' && Number.isFinite(item.reviewCount)
                ? Math.round(item.reviewCount)
                : savedMatch?.totalReviews ?? null;

            const theme = String(item.photoTheme ?? '');
            const photos = selectPhotoTriplet(theme, categoryCode, `${name} ${item.cuisineOrType ?? ''} ${area}`);
            if (savedMatch?.imageUrl && savedMatch.imageUrl.startsWith('/src/assets/')) {
              photos[0] = savedMatch.imageUrl;
            }

            const sourcesArr = Array.isArray(item.sources)
              ? item.sources.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
              : ['Google', 'Web'];
            if (savedMatch && !sourcesArr.includes('SpotGem')) {
              sourcesArr.unshift('SpotGem');
            }

            cards.push({
              name,
              area: savedMatch ? savedMatch.address : area,
              categoryCode,
              cuisineOrType: String(item.cuisineOrType ?? (savedMatch?.type || 'Local spot')).trim(),
              rating: ratingNum,
              reviewCount: revCount,
              priceRange: String(item.priceRange ?? (savedMatch?.categoryCode === 'EAT' ? savedMatch.priceRange : 'Moderate')).trim(),
              hoursStatus: String(item.hoursStatus ?? 'Check hours before visiting').trim(),
              description: String(item.description ?? savedMatch?.description ?? '').trim(),
              googleReviewSnippet: String(item.googleReviewSnippet ?? '').trim(),
              socialBuzzSnippet: String(item.socialBuzzSnippet ?? '').trim(),
              sources: sourcesArr,
              photos,
              latitude: validCoords ? lat : null,
              longitude: validCoords ? lng : null,
              distanceKm: validCoords ? haversineKm(originLat, originLng, lat, lng) : null,
              savedPlaceId: savedMatch?.id ?? null,
            });
          }

          if (cards.length > 0) {
            enrichedSections.push({
              title: String(sec.title ?? 'Recommended Spots').trim(),
              places: cards,
            });
          }
        }

        return {
          success: true,
          engine: 'Ask Maps · Gemini + Google Search Grounding',
          webGroundingActive: true,
          summary: String(parsed.summary ?? 'Here are verified spots found across Google, Reddit, TikTok, and local guides.').trim(),
          sections: enrichedSections,
          webSources,
        };
      }

      if (rawText) {
        return {
          success: true,
          engine: 'Ask Maps · Gemini Web Search',
          webGroundingActive: true,
          summary: rawText.replace(/```[\s\S]*?```/g, '').trim(),
          sections: [],
          webSources,
        };
      }
    } catch (err) {
      logAiReply(
        `ASK_MAPS ERROR: ${cleanQuestion}`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // ILMU AI fallback: no Gemini key, but an ILMU key is configured — use it for
  // natural-language synthesis over the catalog + live web lookups.
  if (!gemini && getIlmuApiKey()) {
    try {
      const ilmuPrompt =
        `You are "Ask Maps" for SpotGem, a worldwide local-discovery atlas.\n` +
        `The user asked: "${cleanQuestion}"\n` +
        `Active map viewport center: ${originLat.toFixed(4)}, ${originLng.toFixed(4)}.\n\n` +
        `INSTRUCTIONS: Recommend 2-4 real places matching the requested city/area (or near the viewport if the user says "near me"). ` +
        `Cross-reference the saved catalog below when relevant. Only state ratings/hours you are confident about.\n` +
        `Return ONLY valid JSON (no commentary outside JSON) shaped as:\n` +
        `{"summary":"2-3 sentence friendly answer","sections":[{"title":"Section title","places":[{"name":"Place Name","area":"Neighborhood, City, Country","categoryCode":"EAT or GEM or HAN","cuisineOrType":"type of spot","rating":4.5,"reviewCount":100,"priceRange":"e.g. $10-20","hoursStatus":"e.g. Open daily 11 am - 10 pm","description":"1-2 sentence overview","googleReviewSnippet":"what reviewers say","socialBuzzSnippet":"social media buzz","sources":["Google","Reddit"],"latitude":35.0,"longitude":139.0}]}\n]}\n\n` +
        `SAVED SPOTGEM CATALOG NEAR VIEWPORT:\n${catalogContext}\n\nRECENT SPOTGEM NOTES:\n${reviewContext}`;

      const { text: ilmuReply, engine: ilmuEngine } = await (async () => {
        const reply = await askIlmu(ilmuPrompt, { maxTokens: 2048 });
        return { text: reply, engine: 'ILMU AI (Live)' };
      })();
      logAiReply(`ASK_MAPS: ${cleanQuestion}`, ilmuReply);

      const parsed = extractJsonBlock(ilmuReply);
      if (parsed && Array.isArray(parsed.sections)) {
        const rawSections = parsed.sections as Array<{
          title?: unknown;
          places?: Array<Record<string, unknown>>;
        }>;
        const enrichedSections: AskMapsSection[] = [];
        let geocodeBudget = 4;

        for (const sec of rawSections.slice(0, 3)) {
          const rawPlaces = Array.isArray(sec.places) ? sec.places.slice(0, 4) : [];
          const cards: AskMapsSpotCard[] = [];

          for (const item of rawPlaces) {
            const name = String(item.name ?? '').trim();
            if (!name) continue;
            const area = String(item.area ?? 'Global').trim();
            const catRaw = String(item.categoryCode ?? 'EAT').toUpperCase();
            const categoryCode: CategoryCode = catRaw === 'GEM' || catRaw === 'HAN' ? catRaw : 'EAT';

            const lowerName = name.toLowerCase();
            const savedMatch = places.find(
              (p) =>
                p.name.toLowerCase() === lowerName ||
                (lowerName.length >= 5 && p.name.toLowerCase().includes(lowerName))
            );

            let lat = typeof item.latitude === 'number' ? item.latitude : Number.parseFloat(String(item.latitude ?? ''));
            let lng = typeof item.longitude === 'number' ? item.longitude : Number.parseFloat(String(item.longitude ?? ''));

            if (savedMatch) {
              lat = savedMatch.latitude;
              lng = savedMatch.longitude;
            } else if (!inValidWorldBounds(lat, lng) && geocodeBudget > 0) {
              geocodeBudget--;
              const geo = await geocodeBestMatch(`${name} ${area}`);
              if (geo) {
                lat = geo.latitude;
                lng = geo.longitude;
              }
            }

            const validCoords = inValidWorldBounds(lat, lng);
            const ratingNum =
              typeof item.rating === 'number' && Number.isFinite(item.rating)
                ? Math.round(item.rating * 10) / 10
                : savedMatch?.rating ?? null;
            const revCount =
              typeof item.reviewCount === 'number' && Number.isFinite(item.reviewCount)
                ? Math.round(item.reviewCount)
                : savedMatch?.totalReviews ?? null;

            const photos = selectPhotoTriplet('', categoryCode, `${name} ${item.cuisineOrType ?? ''} ${area}`);
            if (savedMatch?.imageUrl && savedMatch.imageUrl.startsWith('/src/assets/')) {
              photos[0] = savedMatch.imageUrl;
            }

            const sourcesArr = Array.isArray(item.sources)
              ? item.sources.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
              : ['ILMU AI', 'Web'];
            if (savedMatch && !sourcesArr.includes('SpotGem')) {
              sourcesArr.unshift('SpotGem');
            }

            cards.push({
              name,
              area: savedMatch ? savedMatch.address : area,
              categoryCode,
              cuisineOrType: String(item.cuisineOrType ?? (savedMatch?.type || 'Local spot')).trim(),
              rating: ratingNum,
              reviewCount: revCount,
              priceRange: String(item.priceRange ?? (savedMatch?.categoryCode === 'EAT' ? savedMatch.priceRange : 'Moderate')).trim(),
              hoursStatus: String(item.hoursStatus ?? 'Check hours before visiting').trim(),
              description: String(item.description ?? savedMatch?.description ?? '').trim(),
              googleReviewSnippet: String(item.googleReviewSnippet ?? '').trim(),
              socialBuzzSnippet: String(item.socialBuzzSnippet ?? '').trim(),
              sources: sourcesArr,
              photos,
              latitude: validCoords ? lat : null,
              longitude: validCoords ? lng : null,
              distanceKm: validCoords ? haversineKm(originLat, originLng, lat, lng) : null,
              savedPlaceId: savedMatch?.id ?? null,
            });
          }

          if (cards.length > 0) {
            enrichedSections.push({
              title: String(sec.title ?? 'Recommended Spots').trim(),
              places: cards,
            });
          }
        }

        if (enrichedSections.length > 0) {
          return {
            success: true,
            engine: 'Ask Maps · ILMU AI (Live)',
            webGroundingActive: true,
            summary: String(parsed.summary ?? 'Here are spots synthesized by ILMU AI.').trim(),
            sections: enrichedSections,
            webSources: [],
          };
        }
      }

      if (ilmuReply.trim()) {
        return {
          success: true,
          engine: 'Ask Maps · ILMU AI (Live)',
          webGroundingActive: true,
          summary: ilmuReply.replace(/```[\s\S]*?```/g, '').trim(),
          sections: [],
          webSources: [],
        };
      }
    } catch (err) {
      logAiReply(
        `ASK_MAPS ILMU ERROR: ${cleanQuestion}`,
        err instanceof Error ? err.message : String(err)
      );
      // fall through to OSM/Wikipedia fallback
    }
  }

  // Live OpenStreetMap (Photon + Nominatim) & Wikipedia web fallback (global, query-specific)
  const cleanedTokens = cleanDiscoveryQuery(cleanQuestion)
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const specificTokens = cleanedTokens.filter((w) => !BROAD_CATEGORY_WORDS.has(w));
  const matchTokens = specificTokens.length > 0 ? specificTokens : cleanedTokens;

  const [osmRes, wikiSnippets] = await Promise.all([
    searchOpenStreetMap(cleanQuestion, originCoords),
    searchWikipediaSnippets(cleanQuestion),
  ]);

  // If OSM returned places far outside KL (> 80km from KL), assume user asked about another global region
  // so only match saved catalog places if their exact name appears in the query.
  const osmOutsideKL =
    osmRes.places.length > 0 &&
    osmRes.places.every((o) => haversineKm(3.139, 101.6869, o.latitude, o.longitude) > 80);

  const catalogMatches = places
    .map((p) => {
      const pName = p.name.toLowerCase();
      const pAddr = p.address.toLowerCase();
      const pBody = `${p.description} ${getSpecificAttributeSummary(p)}`.toLowerCase();
      let score = 0;

      if (osmOutsideKL) {
        if (cleanQuestion.toLowerCase().includes(pName)) score += 10;
        return { p, score };
      }

      for (const kw of matchTokens) {
        if (pName.includes(kw)) score += 5;
        else if (pAddr.includes(kw)) score += 4;
        else if (pBody.includes(kw)) score += 3;
      }

      // Apply proximity check if user asks near their active map center
      if (isProximityQuery(cleanQuestion) && score >= 3) {
        const dist = haversineKm(originLat, originLng, p.latitude, p.longitude);
        if (dist <= 10) score += 2;
      }

      return { p, score };
    })
    .filter((x) => x.score >= 5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.p);

  const sections: AskMapsSection[] = [];
  const webSources: AskMapsWebSource[] = wikiSnippets.map((w) => ({ title: `Wikipedia: ${w.title}`, url: w.url }));

  if (osmRes.success && osmRes.places.length > 0) {
    const primaryOsm = osmRes.places.slice(0, 4);
    primaryOsm.forEach((o) => {
      if (o.sourceUrl) webSources.push({ title: `OpenStreetMap: ${o.name}`, url: o.sourceUrl });
    });

    const leadWiki = wikiSnippets[0]?.snippet ?? '';
    sections.push({
      title: `Live Global Map Matches for "${osmRes.query}"`,
      places: primaryOsm.map((osm, idx) => {
        const catCode: CategoryCode = /cafe|restaurant|food|kopitiam|nasi|ramen|sushi|noodle|bakery|pizza|bistro|coffee|tea|pub/i.test(`${osm.name} ${osm.detail}`)
          ? 'EAT'
          : /park|garden|trail|library|study|museum|square|beach/i.test(`${osm.name} ${osm.detail}`)
          ? 'HAN'
          : 'GEM';
        const matchingWiki = wikiSnippets.find((w) =>
          w.title.toLowerCase().includes(osm.name.toLowerCase()) ||
          osm.name.toLowerCase().includes(w.title.toLowerCase())
        );
        const typeLabel = osm.detail ? osm.detail.replace(/_/g, ' ') : 'Global POI';
        return {
          name: osm.name,
          area: osm.address,
          categoryCode: catCode,
          cuisineOrType: typeLabel.charAt(0).toUpperCase() + typeLabel.slice(1),
          rating: null,
          reviewCount: null,
          priceRange: catCode === 'EAT' ? 'Varies locally' : 'Open access',
          hoursStatus: `Live coordinates: ${osm.latitude.toFixed(4)}, ${osm.longitude.toFixed(4)}`,
          description: osm.address,
          googleReviewSnippet: matchingWiki
            ? matchingWiki.snippet
            : `${osm.name} (${typeLabel}) matched "${cleanQuestion}" at ${osm.address}.`,
          socialBuzzSnippet: idx === 0 && leadWiki
            ? `Context: ${leadWiki}`
            : `Pin to your map or add GEMINI_API_KEY on the server for live Google/Reddit/TikTok summaries.`,
          sources: matchingWiki ? ['OpenStreetMap', 'Wikipedia'] : ['OpenStreetMap', 'Photon'],
          photos: selectPhotoTriplet('', catCode, `${osm.name} ${osm.detail}`),
          latitude: osm.latitude,
          longitude: osm.longitude,
          distanceKm: haversineKm(originLat, originLng, osm.latitude, osm.longitude),
          savedPlaceId: null,
        };
      }),
    });
  }

  if (catalogMatches.length > 0) {
    sections.push({
      title: 'Matching Saved SpotGem Picks',
      places: catalogMatches.map((p) => {
        const spotReviews = reviews.filter((r) => r.placeId === p.id);
        const topNote = spotReviews[0]?.comment ?? p.description;
        return {
          name: p.name,
          area: p.address,
          categoryCode: p.categoryCode,
          cuisineOrType: p.type,
          rating: p.rating,
          reviewCount: p.totalReviews,
          priceRange: p.categoryCode === 'EAT' ? p.priceRange : 'Varies',
          hoursStatus: p.categoryCode === 'HAN' ? p.bestTimeToVisit : 'Saved in SpotGem',
          description: p.description,
          googleReviewSnippet: topNote,
          socialBuzzSnippet: getSpecificAttributeSummary(p),
          sources: ['SpotGem'],
          photos: [
            p.imageUrl && p.imageUrl.startsWith('/src/assets/')
              ? p.imageUrl
              : selectPhotoTriplet('', p.categoryCode, p.name)[0],
            ...selectPhotoTriplet('', p.categoryCode, p.name).slice(1),
          ],
          latitude: p.latitude,
          longitude: p.longitude,
          distanceKm: haversineKm(originLat, originLng, p.latitude, p.longitude),
          savedPlaceId: p.id,
        };
      }),
    });
  }

  const hasResults = sections.length > 0;
  const wikiLead = wikiSnippets[0]?.snippet;
  const summaryText = hasResults
    ? `Found ${sections.reduce((acc, s) => acc + s.places.length, 0)} matching spot(s) for "${cleanQuestion}".${wikiLead ? ` Web context: ${wikiLead}` : ''}`
    : wikiLead
    ? `Web context for "${cleanQuestion}": ${wikiLead} Try adding a city or district name (e.g. "ramen Shibuya Tokyo" or "espresso Soho London") for map pins.`
    : `No exact map pins matched "${cleanQuestion}". Try searching a dish + city (e.g. "ramen Tokyo", "tacos Austin", "matcha KL").`;

  return {
    success: true,
    engine: gemini
      ? 'Global OpenStreetMap + Wikipedia fallback'
      : getIlmuApiKey()
      ? 'Global OpenStreetMap + Wikipedia fallback (ILMU AI could not answer this query)'
      : 'Global OpenStreetMap + Wikipedia (set GEMINI_API_KEY or ILMU_API_KEY in .env for AI synthesis)',
    webGroundingActive: hasResults || wikiSnippets.length > 0,
    summary: summaryText,
    sections,
    webSources: webSources.slice(0, 6),
  };
}

// =========================================================================
// Existing AI Services (Hype Analyzer, Review Insights, Map Guide, Extract)
// =========================================================================

export interface AnalysisResult {
  hypeIndex: number;
  sentimentScore: number;
  riskLevel: string;
  isHypeFlagged: boolean;
  verdictTitle: string;
  explanation: string;
  recommendedAction: string;
  engineUsed: string;
  realScannedContent: string;
  detectedKeywords: string[];
}

function detectKeywords(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const kw of HYPE_WORDS) {
    if (lower.includes(kw) && found.length < 10) found.push(kw);
  }
  for (const kw of AUTHENTIC_WORDS) {
    if (lower.includes(kw) && found.length < 10) found.push(kw);
  }
  return found;
}

function runOfflineHeuristic(text: string, scannedNotes: string, reason: string): AnalysisResult {
  const lower = text.toLowerCase();
  let hypePoints = 0;
  let authenticPoints = 0;
  let criticismPoints = 0;
  const detectedKeywords: string[] = [];

  for (const w of HYPE_WORDS) {
    if (lower.includes(w)) {
      hypePoints += 25;
      if (detectedKeywords.length < 10) detectedKeywords.push(w);
    }
  }
  for (const w of AUTHENTIC_WORDS) {
    if (lower.includes(w)) {
      authenticPoints += 20;
      if (detectedKeywords.length < 10) detectedKeywords.push(w);
    }
  }
  for (const w of CRITICISM_WORDS) {
    if (lower.includes(w)) criticismPoints += 15;
  }

  let score = 15.0 + hypePoints - authenticPoints * 0.7 + criticismPoints * 0.5;
  if (score < 5.0) score = 5.0;
  if (score > 95.0) score = 95.0;
  score = Math.round(score * 10.0) / 10.0;

  const engineUsed = `Offline NLP Fallback (${reason.includes('config.txt') || reason.includes('API Key') ? 'No API Key' : 'Offline'})`;

  if (score >= 65.0) {
    return {
      hypeIndex: score,
      sentimentScore: -0.3,
      riskLevel: 'High Promotional Alert',
      isHypeFlagged: true,
      verdictTitle: 'CAUTION: HIGH MARKETING HYPE DETECTED',
      explanation: 'Detected aggressive promotional buzzwords and influencer marketing phrases. Check real student reviews before visiting.',
      recommendedAction: 'Wait for peer community verification or visit during off-peak hours.',
      engineUsed,
      realScannedContent: scannedNotes,
      detectedKeywords,
    };
  }
  if (score >= 40.0) {
    return {
      hypeIndex: score,
      sentimentScore: 0.2,
      riskLevel: 'Moderate Buzz',
      isHypeFlagged: false,
      verdictTitle: 'MODERATE SOCIAL MEDIA BUZZ',
      explanation: 'Spot has active social media mentions with mixed community opinions.',
      recommendedAction: 'Good for aesthetic photos, but manage expectations on queues and pricing.',
      engineUsed,
      realScannedContent: scannedNotes,
      detectedKeywords,
    };
  }
  return {
    hypeIndex: score,
    sentimentScore: 0.7,
    riskLevel: 'Low Risk / Genuine',
    isHypeFlagged: false,
    verdictTitle: 'GENUINE LOCAL COMMUNITY GEM',
    explanation: 'Natural, unforced review tone. Signals indicate authentic food quality and fair student-friendly pricing.',
    recommendedAction: 'Highly recommended for students and locals looking for a relaxed, authentic experience!',
    engineUsed,
    realScannedContent: scannedNotes,
    detectedKeywords,
  };
}

export async function analyzeSocialPost(postText: string, sourceUrl: string): Promise<AnalysisResult> {
  let content = (postText ?? '').trim();
  let scannedNotes = '';

  if ((!content || content.startsWith('http')) && sourceUrl && sourceUrl.trim()) {
    const scraped = await scanLink(sourceUrl);
    if (scraped.success) {
      content = `${scraped.title} ${scraped.captionAndContent}`.trim();
      scannedNotes = scraped.captionAndContent;
    }
  }

  if (!content) {
    return {
      hypeIndex: 15,
      sentimentScore: 0.6,
      riskLevel: 'Not enough evidence',
      isHypeFlagged: false,
      verdictTitle: 'NO REVIEW VERDICT AVAILABLE',
      explanation: 'SpotGem could not read review text from this link. No hype or authenticity judgment was made.',
      recommendedAction: 'Paste public post text or a community observation you have permission to share, then try again.',
      engineUsed: 'Insufficient public text',
      realScannedContent: '',
      detectedKeywords: [],
    };
  }

  const prompt =
    `You are SpotGem Anti-Hype AI for Kuala Lumpur community discovery.\n` +
    `Analyze this post / caption / review for promotional marketing hype vs genuine local quality:\n` +
    `"${content}"\n\n` +
    `Respond ONLY in this format:\n` +
    `HYPE_INDEX: <number between 0 and 100>\n` +
    `SENTIMENT: <number between -1.0 and 1.0>\n` +
    `RISK: <Low Risk / Genuine | Moderate Hype | High Promotional Alert>\n` +
    `VERDICT: <short uppercase verdict title>\n` +
    `EXPLANATION: <2-3 sentence analysis>\n` +
    `ACTION: <1 sentence student advice>`;

  try {
    const { text: reply, engine } = await askPreferredTextAi(prompt);
    let hypeIndex = 15;
    let sentimentScore = 0.6;
    let riskLevel = 'Low Risk / Genuine';
    let verdictTitle = 'GENUINE LOCAL COMMUNITY GEM';
    let explanation = 'Review language reflects authentic, unforced personal experience.';
    let recommendedAction = 'Highly recommended for students looking for a genuine experience!';

    for (const rawLine of reply.split('\n')) {
      const line = rawLine.trim();
      if (line.startsWith('HYPE_INDEX:')) {
        const parsed = Number.parseFloat(line.slice('HYPE_INDEX:'.length).trim());
        if (!Number.isNaN(parsed)) hypeIndex = parsed;
      } else if (line.startsWith('SENTIMENT:')) {
        const parsed = Number.parseFloat(line.slice('SENTIMENT:'.length).trim());
        if (!Number.isNaN(parsed)) sentimentScore = parsed;
      } else if (line.startsWith('RISK:')) {
        riskLevel = line.slice('RISK:'.length).trim();
      } else if (line.startsWith('VERDICT:')) {
        verdictTitle = line.slice('VERDICT:'.length).trim();
      } else if (line.startsWith('EXPLANATION:')) {
        explanation = line.slice('EXPLANATION:'.length).trim();
      } else if (line.startsWith('ACTION:')) {
        recommendedAction = line.slice('ACTION:'.length).trim();
      }
    }

    return {
      hypeIndex: Math.round(hypeIndex * 10) / 10,
      sentimentScore: Math.round(sentimentScore * 100) / 100,
      riskLevel,
      isHypeFlagged: hypeIndex >= 60,
      verdictTitle,
      explanation,
      recommendedAction,
      engineUsed: engine,
      realScannedContent: scannedNotes,
      detectedKeywords: detectKeywords(content),
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    const fallback = runOfflineHeuristic(content, scannedNotes, reason);
    logAiReply(
      prompt,
      `[OFFLINE FALLBACK]\nENGINE: ${fallback.engineUsed}\nVERDICT: ${fallback.verdictTitle}\nHYPE_INDEX: ${fallback.hypeIndex}`
    );
    return fallback;
  }
}

function findLabeledLine(text: string, label: string): string {
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (line.toUpperCase().startsWith(label)) {
      return line.slice(label.length).trim();
    }
  }
  return '';
}

function countTerms(text: string, terms: string[]): number {
  let count = 0;
  for (const term of terms) {
    let idx = 0;
    while (idx < text.length) {
      const found = text.indexOf(term, idx);
      if (found === -1) break;
      count++;
      idx = found + term.length;
    }
  }
  return count;
}

export async function summarizeCommunityReviews(place: PlaceRecord, reviews: ReviewRecord[]) {
  if (reviews.length === 0) {
    return {
      success: true,
      evidenceCount: 0,
      averageRating: 0,
      engine: 'No review data',
      summary: 'No community notes have been added yet.',
      strengths: 'Add the first note to start building a local picture.',
      concerns: 'There is not enough evidence to identify concerns.',
      recommendation: 'Check the place details and add an observation after visiting.',
    };
  }

  const included = Math.min(reviews.length, 20);
  let ratingTotal = 0;
  let flaggedCount = 0;
  let evidence = '';
  for (let i = 0; i < included; i++) {
    const r = reviews[i];
    ratingTotal += r.rating;
    if (r.isHypeFlagged) flaggedCount++;
    evidence += `Note ${i + 1} (rating ${r.rating}, source ${r.sourcePlatform}): ${r.comment.replace(/\n/g, ' ')}\n`;
  }
  const average = Math.round((ratingTotal / included) * 10.0) / 10.0;

  const prompt =
    `You are SpotGem's community review summarizer. Summarize only the supplied stored notes. ` +
    `Separate reported observations from assumptions and mention when evidence is limited.\n` +
    `Place: ${place.name}\nAverage rating from ${included} notes: ${average}/5. Notes flagged by anti-hype check: ${flaggedCount}.\n` +
    `<community-notes>\n${evidence}</community-notes>\n` +
    `Reply in four short labeled lines:\nSUMMARY: (one sentence)\nSTRENGTHS: (one sentence)\n` +
    `WATCH: (one sentence; say none reported if appropriate)\nFIT: (one sentence about who may enjoy it)`;

  try {
    const { text: reply, engine } = await askPreferredTextAi(prompt);
    const summary = findLabeledLine(reply, 'SUMMARY:') || reply.trim();
    const strengths = findLabeledLine(reply, 'STRENGTHS:') || 'See the summary of the stored community notes.';
    const concerns = findLabeledLine(reply, 'WATCH:') || 'No repeated concern highlighted.';
    const recommendation =
      findLabeledLine(reply, 'FIT:') || 'Use the notes and your own needs to decide whether it is a good fit.';
    return {
      success: true,
      evidenceCount: included,
      averageRating: average,
      engine,
      summary,
      strengths,
      concerns,
      recommendation,
    };
  } catch {
    const text = evidence.toLowerCase();
    const quiet = countTerms(text, ['quiet', 'peaceful', 'calm', 'study']);
    const value = countTerms(text, ['cheap', 'affordable', 'student-friendly', 'rm']);
    const service = countTerms(text, ['friendly', 'helpful', 'fast service']);
    const queues = countTerms(text, ['queue', 'wait', 'crowded', 'busy']);
    const cost = countTerms(text, ['expensive', 'overpriced', 'pricey']);
    const heat = countTerms(text, ['hot', 'heat', 'sunny']);

    let strengths =
      (quiet > 0 ? 'Quiet or study-friendly notes appear. ' : '') +
      (value > 0 ? 'Some notes mention value or student-friendly prices. ' : '') +
      (service > 0 ? 'Positive service comments appear. ' : '');
    if (!strengths) strengths = 'The stored notes do not show a repeated positive theme yet.';

    let concerns =
      (queues > 0 ? 'Some notes mention queues or crowds. ' : '') +
      (cost > 0 ? 'Some notes mention high prices. ' : '') +
      (heat > 0 ? 'Some notes mention heat or sun exposure. ' : '');
    if (!concerns) concerns = 'No repeated concern was found in the stored notes.';

    const summary = `The stored notes average ${average}/5 across ${included} entries; this offline summary reflects only those entries.`;
    const recommendation =
      flaggedCount > 0
        ? `${flaggedCount} note(s) carry an anti-hype flag; compare them with the other observations.`
        : 'The notes are a small community sample, so check current conditions before visiting.';

    return {
      success: true,
      evidenceCount: included,
      averageRating: average,
      engine: 'Offline review patterns',
      summary,
      strengths,
      concerns,
      recommendation,
    };
  }
}

export async function answerMapQuestion(question: string, places: PlaceRecord[], reviews: ReviewRecord[]) {
  const cleanQuestion = (question ?? '').trim();
  if (!cleanQuestion) {
    return { success: true, answer: 'Please enter a question about places in the SpotGem map.', engine: 'Input check' };
  }
  const askRes = await askMapsWithWebSearch(cleanQuestion, places, reviews);
  return {
    success: askRes.success,
    answer: askRes.summary,
    engine: askRes.engine,
  };
}

export async function answerChatQuestion(
  question: string,
  places: PlaceRecord[],
  reviews: ReviewRecord[],
  importedContext: string
) {
  if (!question || !question.trim()) {
    return { success: false, engine: '', answer: '', errorMessage: 'Please type a question first.' };
  }

  let context = `PLACES (${places.length}):\n`;
  for (const p of places.slice(0, 20)) {
    context += `- ${p.name} [${p.type}] @ ${p.address} rating ${p.rating} (${p.totalReviews} notes) description: ${p.description}\n`;
  }
  context += `COMMUNITY NOTES (${reviews.length}):\n`;
  for (const rv of reviews.slice(0, 15)) {
    const comment = rv.comment.length > 120 ? rv.comment.slice(0, 120) + '...' : rv.comment;
    context += `- ${rv.reviewerName}: ${comment}\n`;
  }
  if (importedContext && importedContext.trim()) {
    const trimmed = importedContext.trim();
    context += `IMPORTED LINK SUMMARY:\n${trimmed.length > 400 ? trimmed.slice(0, 400) + '...' : trimmed}\n`;
  }

  const prompt =
    `You are the SpotGem assistant for a worldwide community atlas. Answer concisely using plain text (no markdown headers).\n\n` +
    `APP DATA:\n${context}\n\nUSER QUESTION: ${question.trim()}`;

  try {
    const { text, engine } = await askPreferredTextAi(prompt);
    return {
      success: true,
      engine,
      answer: text,
      errorMessage: '',
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const lower = question.toLowerCase();
    const matches = places.filter(
      (p) => p.name.toLowerCase().includes(lower) || p.description.toLowerCase().includes(lower) || p.address.toLowerCase().includes(lower)
    ).slice(0, 5);

    let answer = matches.length
      ? `Matching saved SpotGem places:\n` + matches.map((p, i) => `${i + 1}. ${p.name} (${p.type}) — ${p.address}, rating ${p.rating}`).join('\n')
      : `Saved catalog: ${places.length} places, ${reviews.length} notes. Try asking in Ask Maps for web + social search.`;

    return {
      success: true,
      engine: 'Offline catalog guide',
      answer,
      errorMessage,
    };
  }
}

export async function extractSpotDetails(rawText: string) {
  if (!rawText || !rawText.trim()) {
    return { success: false, errorMessage: 'Text is empty' };
  }

  try {
    const prompt =
      `Extract the place details from this post caption for a city guide app:\n` +
      `"${rawText}"\n\n` +
      `Respond ONLY in this exact JSON format:\n` +
      `{"suggestedName": "<Name of place>", "categoryCode": "GEM" or "EAT" or "HAN", "categoryName": "Hidden Gem" or "Food & Cafe" or "Hangout Spot", "locationHint": "<City or area>"}`;
    const { text: reply } = await askPreferredTextAi(prompt);
    const start = reply.indexOf('{');
    const end = reply.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const parsed = JSON.parse(reply.slice(start, end + 1)) as Record<string, unknown>;
      return { success: true, ...parsed };
    }
  } catch {
    // Fallback below
  }

  const lower = rawText.toLowerCase();
  let categoryCode = 'GEM';
  let categoryName = 'Hidden Gem';
  if (['cafe', 'coffee', 'food', 'makan', 'restaurant', 'noodles', 'matcha', 'tea', 'nasi'].some((k) => lower.includes(k))) {
    categoryCode = 'EAT';
    categoryName = 'Food & Cafe';
  } else if (['study', 'park', 'hangout', 'wifi', 'walk', 'trail', 'thrift', 'vintage'].some((k) => lower.includes(k))) {
    categoryCode = 'HAN';
    categoryName = 'Hangout Spot';
  }

  let locationHint = 'Discovered City / Local District';
  if (lower.includes('chinatown') || lower.includes('petaling')) locationHint = 'Chinatown, Petaling Street, KL';
  else if (lower.includes('bangsar')) locationHint = 'Bangsar, KL';
  else if (lower.includes('bukit bintang')) locationHint = 'Bukit Bintang, KL';
  else if (lower.includes('tokyo') || lower.includes('shibuya')) locationHint = 'Shibuya, Tokyo';
  else if (lower.includes('london') || lower.includes('soho')) locationHint = 'Soho, London';
  else if (lower.includes('um') || lower.includes('universiti malaya')) locationHint = 'Universiti Malaya Campus Area';
  else if (lower.includes('pj') || lower.includes('petaling jaya')) locationHint = 'Petaling Jaya';

  const firstLine = rawText.split('\n')[0]?.trim() ?? '';
  let suggestedName = firstLine.length > 3 ? firstLine : 'Discovered Spot';
  if (suggestedName.length > 40) suggestedName = suggestedName.slice(0, 40) + '...';

  return {
    success: true,
    suggestedName,
    categoryCode,
    categoryName,
    locationHint,
    extractedVibe: 'Extracted from social recommendation',
  };
}
