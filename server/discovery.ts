const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&q=';
const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2';
const PHOTON_SEARCH = 'https://photon.komoot.io/api/';
const WIKIPEDIA_SEARCH = 'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=4&srsearch=';
const USER_AGENT = 'SpotGemAtlas/2.0 (global community local atlas)';
const MIN_REQUEST_INTERVAL_MS = 1050;

let lastRequestTime = 0;

export interface DiscoveredPlace {
  name: string;
  detail: string;
  address: string;
  latitude: number;
  longitude: number;
  osmType: string;
  sourceUrl: string;
}

export interface DiscoveryResult {
  success: boolean;
  query: string;
  places: DiscoveredPlace[];
  attribution: string;
  errorMessage: string;
}

export interface WebSnippet {
  title: string;
  snippet: string;
  url: string;
}

const FILLER_WORDS = new Set([
  'best', 'good', 'great', 'top', 'nice', 'trending', 'viral', 'popular', 'famous',
  'near', 'me', 'nearby', 'around', 'here', 'close', 'by', 'area',
  'the', 'a', 'an', 'is', 'are', 'any', 'some', 'please', 'can', 'you', 'im', "i'm",
  'where', 'find', 'looking', 'for', 'show', 'want', 'i', 'to', 'give', 'tell',
  'recommend', 'recommendations', 'suggestion', 'suggest', 'what', 'whats', 'how', 'my',
  'in', 'at', 'on', 'of', 'and', 'or', 'do', 'does', 'with', 'from', 'about',
  'google', 'reviews', 'review', 'tiktok', 'reddit', 'maps', 'search', 'trends', 'trend',
  'places', 'place', 'spots', 'spot', 'local', 'favorites', 'favourite', 'favorites',
]);

export function cleanDiscoveryQuery(raw: string): string {
  const words = (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[?!.,;:"'()]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER_WORDS.has(w));
  const result = words.join(' ').trim();
  return result || (raw ?? '').trim();
}

export function isProximityQuery(raw: string): boolean {
  return /\b(near me|nearby|around here|close by|closest|walking distance)\b/i.test(raw ?? '');
}

async function waitForThrottle(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < MIN_REQUEST_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_REQUEST_INTERVAL_MS - elapsed));
  }
  lastRequestTime = Date.now();
}

interface NominatimItem {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  type?: string;
  class?: string;
  osm_type?: string;
  osm_id?: number | string;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    osm_key?: string;
    osm_value?: string;
    osm_type?: string;
    osm_id?: number | string;
    street?: string;
    housenumber?: string;
    city?: string;
    state?: string;
    country?: string;
  };
}

function dedupePlaces(list: DiscoveredPlace[]): DiscoveredPlace[] {
  const seen = new Set<string>();
  const out: DiscoveredPlace[] = [];
  for (const p of list) {
    const key = `${p.name.toLowerCase().trim()}_${p.latitude.toFixed(3)}_${p.longitude.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

async function queryPhoton(cleanedQuery: string, biasCoords?: { lat: number; lng: number }): Promise<DiscoveredPlace[]> {
  try {
    const params = new URLSearchParams({ q: cleanedQuery, limit: '8', lang: 'en' });
    if (biasCoords && Number.isFinite(biasCoords.lat) && Number.isFinite(biasCoords.lng)) {
      params.set('lat', biasCoords.lat.toFixed(4));
      params.set('lon', biasCoords.lng.toFixed(4));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(`${PHOTON_SEARCH}?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    const features = Array.isArray(data.features) ? data.features : [];
    const out: DiscoveredPlace[] = [];

    for (const f of features) {
      const coords = f.geometry?.coordinates;
      const props = f.properties;
      if (!coords || coords.length < 2 || !props) continue;
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const parts = [
        props.housenumber && props.street ? `${props.housenumber} ${props.street}` : props.street,
        props.city,
        props.state,
        props.country,
      ].filter(Boolean);
      const name = (props.name || props.street || props.city || 'Discovered spot').trim();
      const osmTypeRaw = String(props.osm_type ?? 'N').toUpperCase();
      const osmType = osmTypeRaw === 'W' ? 'way' : osmTypeRaw === 'R' ? 'relation' : 'node';
      const osmId = String(props.osm_id ?? '');

      out.push({
        name,
        detail: String(props.osm_value || props.osm_key || 'place'),
        address: parts.join(', ') || name,
        latitude: lat,
        longitude: lon,
        osmType: `${osmType}/${osmId}`,
        sourceUrl: osmId ? `https://www.openstreetmap.org/${osmType}/${osmId}` : 'https://www.openstreetmap.org/',
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function queryNominatim(cleanedQuery: string, biasCoords?: { lat: number; lng: number }): Promise<DiscoveredPlace[]> {
  await waitForThrottle();
  try {
    let url = `${NOMINATIM_SEARCH}${encodeURIComponent(cleanedQuery)}`;
    if (biasCoords && Number.isFinite(biasCoords.lat) && Number.isFinite(biasCoords.lng)) {
      const d = 0.25;
      url += `&viewbox=${(biasCoords.lng - d).toFixed(3)},${(biasCoords.lat + d).toFixed(3)},${(biasCoords.lng + d).toFixed(3)},${(biasCoords.lat - d).toFixed(3)}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'en',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return [];
    const items = (await response.json()) as NominatimItem[];
    if (!Array.isArray(items)) return [];

    const out: DiscoveredPlace[] = [];
    for (const item of items.slice(0, 8)) {
      const lat = Number.parseFloat(String(item.lat ?? ''));
      const lon = Number.parseFloat(String(item.lon ?? ''));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const displayName = String(item.display_name ?? '');
      const fallbackName = displayName.split(',')[0]?.trim() ?? 'Discovered spot';
      const name = (item.name && item.name.trim()) || fallbackName;
      const osmType = String(item.osm_type ?? 'node');
      const osmId = String(item.osm_id ?? '');

      out.push({
        name,
        detail: String(item.type || item.class || 'place'),
        address: displayName || name,
        latitude: lat,
        longitude: lon,
        osmType: `${osmType}/${osmId}`,
        sourceUrl: osmId ? `https://www.openstreetmap.org/${osmType}/${osmId}` : 'https://www.openstreetmap.org/',
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function searchWikipediaSnippets(query: string): Promise<WebSnippet[]> {
  const cleaned = cleanDiscoveryQuery(query);
  if (!cleaned) return [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${WIKIPEDIA_SEARCH}${encodeURIComponent(cleaned)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string; pageid?: number }> };
    };
    const rows = data.query?.search ?? [];
    return rows.slice(0, 3).map((r) => ({
      title: r.title ?? 'Wikipedia',
      snippet: String(r.snippet ?? '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim(),
      url: r.pageid
        ? `https://en.wikipedia.org/?curid=${r.pageid}`
        : `https://en.wikipedia.org/wiki/${encodeURIComponent(String(r.title ?? '').replace(/\s+/g, '_'))}`,
    }));
  } catch {
    return [];
  }
}

export async function searchOpenStreetMap(
  query: string,
  originCoords?: { lat: number; lng: number },
  forceBias = false
): Promise<DiscoveryResult> {
  const result: DiscoveryResult = {
    success: false,
    query: '',
    places: [],
    attribution: '© OpenStreetMap & Photon contributors',
    errorMessage: '',
  };

  if (!query || !query.trim()) {
    result.errorMessage = "Type what you are looking for, e.g. 'ramen in Tokyo' or 'matcha cafe London'.";
    return result;
  }

  result.query = cleanDiscoveryQuery(query);
  const biasCoords = (forceBias || isProximityQuery(query)) ? originCoords : undefined;

  // Query Photon + Nominatim globally (no country restriction)
  const [photonHits, nominatimHits] = await Promise.all([
    queryPhoton(result.query, biasCoords),
    queryNominatim(result.query, biasCoords),
  ]);

  // Prioritize POIs (restaurants, cafes, attractions, etc.) over broad admin boundaries if both exist
  const combined = dedupePlaces([...photonHits, ...nominatimHits]);
  combined.sort((a, b) => {
    const aIsBoundary = /^(administrative|city|town|country|state)$/i.test(a.detail) ? 1 : 0;
    const bIsBoundary = /^(administrative|city|town|country|state)$/i.test(b.detail) ? 1 : 0;
    return aIsBoundary - bIsBoundary;
  });

  result.places = combined.slice(0, 6);
  result.success = result.places.length > 0;
  if (!result.success) {
    result.errorMessage = `No global OpenStreetMap places matched '${result.query}'. Try adding a city or neighborhood name.`;
  }
  return result;
}

export async function geocodeBestMatch(query: string): Promise<{ latitude: number; longitude: number; address?: string } | null> {
  const cleaned = (query ?? '').trim();
  if (!cleaned) return null;
  const photonHits = await queryPhoton(cleaned);
  if (photonHits.length > 0) {
    return { latitude: photonHits[0].latitude, longitude: photonHits[0].longitude, address: photonHits[0].address };
  }
  const nomHits = await queryNominatim(cleaned);
  if (nomHits.length > 0) {
    return { latitude: nomHits[0].latitude, longitude: nomHits[0].longitude, address: nomHits[0].address };
  }
  return null;
}

export async function reverseGeocodeCity(lat: number, lon: number): Promise<{ city: string; countryCode: string; label: string }> {
  try {
    await waitForThrottle();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `${NOMINATIM_REVERSE}&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=10`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en', Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { city: 'Global Map', countryCode: 'WORLD', label: `${lat.toFixed(2)}, ${lon.toFixed(2)}` };
    const data = (await res.json()) as {
      address?: {
        city?: string;
        town?: string;
        village?: string;
        suburb?: string;
        state?: string;
        country?: string;
        country_code?: string;
      };
    };
    const addr = data.address ?? {};
    const city = addr.city || addr.town || addr.suburb || addr.village || addr.state || addr.country || 'World Atlas';
    const cc = (addr.country_code || 'WORLD').toUpperCase();
    return { city, countryCode: cc, label: `${city} (${cc})` };
  } catch {
    return { city: 'World Atlas', countryCode: 'GLOBAL', label: `${lat.toFixed(2)}, ${lon.toFixed(2)}` };
  }
}
