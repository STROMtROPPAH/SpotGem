import fs from 'node:fs';
import path from 'node:path';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

export interface ScrapedPostData {
  success: boolean;
  platform: string;
  resolvedUrl: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  captionAndContent: string;
  errorMessage: string;
  comments: string[];
}

export interface ImportResult {
  success: boolean;
  platform: string;
  provider: string;
  canonicalUrl: string;
  title: string;
  author: string;
  description: string;
  thumbnailUrl: string;
  attribution: string;
  publicNotes: string[];
  hasReliableCoords: boolean;
  latitude: number;
  longitude: number;
  coordinateSource: string;
  limitations: string[];
  errorMessage: string;
}

export function getGooglePlacesApiKey(): string | null {
  const envKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (envKey && !envKey.startsWith('YOUR_')) {
    return envKey;
  }
  const candidates = [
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
          if (line.startsWith('GOOGLE_PLACES_API_KEY=')) {
            const key = line.slice('GOOGLE_PLACES_API_KEY='.length).trim();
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

function redditShareFallbackNotice(): string {
  return (
    'This is a Reddit share link and Reddit did not expose the canonical post publicly. ' +
    'Open the share link in a browser, copy the full reddit.com/r/.../comments/... post URL ' +
    '(or paste a text excerpt you have permission to share), and scan that instead.'
  );
}

function hasRedditShareCode(url: string): boolean {
  const idx = url.toLowerCase().indexOf('/s/');
  return idx !== -1 && idx + 3 < url.length;
}

function isCanonicalRedditPostUrl(url: string): boolean {
  const lower = url.toLowerCase();
  const idx = lower.indexOf('/comments/');
  if (idx === -1) return false;
  const after = lower.slice(idx + '/comments/'.length);
  return after.includes('/');
}

function stripQueryString(url: string): string {
  const qIdx = url.indexOf('?');
  return qIdx === -1 ? url : url.slice(0, qIdx);
}

async function fetchHttpText(targetUrl: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(targetUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP code ${res.status}`);
    }
    const text = await res.text();
    return text.slice(0, 250000);
  } finally {
    clearTimeout(timer);
  }
}

async function resolveRedirects(startUrl: string, maxHops = 6): Promise<string> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < maxHops; hop++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (loc) {
          currentUrl = loc.startsWith('http') ? loc : new URL(loc, currentUrl).toString();
          continue;
        }
      }
      break;
    } catch {
      break;
    }
  }
  return currentUrl;
}

function extractMetaTag(html: string, attributeMatch: string): string {
  const idx = html.indexOf(attributeMatch);
  if (idx === -1) return '';
  const tagStart = html.lastIndexOf('<meta', idx);
  const tagEnd = html.indexOf('>', idx);
  if (tagStart === -1 || tagEnd === -1) return '';
  const metaTag = html.slice(tagStart, tagEnd + 1);
  const contentMatch = metaTag.match(/content="([^"]*)"/i);
  return contentMatch ? contentMatch[1] : '';
}

function recoverCanonicalFromLandingPage(html: string, shareUrl: string): string | null {
  const codeIdx = shareUrl.lastIndexOf('/s/');
  if (codeIdx === -1) return null;
  const shareCode = shareUrl.slice(codeIdx + 3).split('?')[0];
  if (!shareCode) return null;

  let searchFrom = 0;
  while (true) {
    const codePos = html.indexOf(shareCode, searchFrom);
    if (codePos === -1) break;
    searchFrom = codePos + shareCode.length;

    const windowStart = Math.max(0, codePos - 2000);
    const windowEnd = Math.min(html.length, codePos + shareCode.length + 2000);
    const slice = html.slice(windowStart, windowEnd);
    const linkIdx = slice.indexOf('/comments/');
    if (linkIdx === -1) continue;

    const quoteBefore = slice.lastIndexOf('"', linkIdx);
    const quoteAfter = slice.indexOf('"', linkIdx);
    if (quoteBefore !== -1 && quoteAfter > quoteBefore) {
      let candidate = slice.slice(quoteBefore + 1, quoteAfter);
      if (candidate.startsWith('/')) candidate = 'https://www.reddit.com' + candidate;
      if (candidate.includes('reddit.com') && candidate.includes('/comments/')) {
        let clean = stripQueryString(candidate);
        if (clean.endsWith('/')) clean = clean.slice(0, -1);
        return clean;
      }
    }
  }
  return null;
}

function extractRedditComments(obj: unknown, out: string[], max = 20): void {
  if (out.length >= max || !obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (out.length >= max) break;
      extractRedditComments(item, out, max);
    }
    return;
  }
  const record = obj as Record<string, unknown>;
  if (typeof record.body === 'string') {
    const clean = record.body.replace(/\n/g, ' ').trim();
    if (!clean.includes('I am a bot') && !clean.startsWith('Automoderator') && clean.length > 5) {
      out.push(clean);
    }
  }
  for (const val of Object.values(record)) {
    if (out.length >= max) break;
    if (val && typeof val === 'object') {
      extractRedditComments(val, out, max);
    }
  }
}

export async function scanLink(inputUrl: string): Promise<ScrapedPostData> {
  const result: ScrapedPostData = {
    success: false,
    platform: 'Web',
    resolvedUrl: '',
    title: '',
    author: '',
    thumbnailUrl: '',
    captionAndContent: '',
    errorMessage: '',
    comments: [],
  };

  if (!inputUrl || !inputUrl.trim()) {
    result.errorMessage = 'URL cannot be empty';
    return result;
  }

  let url = inputUrl.trim();
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  const originalUrl = url;

  try {
    const resolved = await resolveRedirects(url, 6);
    result.resolvedUrl = resolved;

    if (resolved.includes('tiktok.com')) {
      result.platform = 'TikTok';
      try {
        const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(resolved)}`;
        const json = JSON.parse(await fetchHttpText(oembedUrl)) as Record<string, unknown>;
        result.title = String(json.title ?? '');
        result.author = String(json.author_name ?? '');
        result.thumbnailUrl = String(json.thumbnail_url ?? '');
        if (result.title) result.captionAndContent = result.title;
      } catch {
        // ignore
      }
      try {
        const html = await fetchHttpText(resolved);
        const ogDesc = extractMetaTag(html, 'property="og:description"') || extractMetaTag(html, 'name="description"');
        if (ogDesc && ogDesc.length > result.captionAndContent.length) {
          result.captionAndContent = ogDesc;
        }
        const ogImage = extractMetaTag(html, 'property="og:image"');
        if (!result.thumbnailUrl && ogImage) result.thumbnailUrl = ogImage;
      } catch {
        // ignore
      }
    } else if (resolved.includes('reddit.com')) {
      result.platform = 'Reddit';
      let redditUrl = stripQueryString(hasRedditShareCode(originalUrl) ? originalUrl : resolved);
      const wasShareLink = hasRedditShareCode(redditUrl);

      if (!isCanonicalRedditPostUrl(redditUrl)) {
        try {
          const html = await fetchHttpText(resolved);
          const canonical = recoverCanonicalFromLandingPage(html, redditUrl);
          if (!canonical) {
            result.errorMessage = redditShareFallbackNotice();
            return result;
          }
          redditUrl = canonical;
        } catch {
          result.errorMessage = redditShareFallbackNotice();
          return result;
        }
      }

      if (redditUrl.endsWith('/')) redditUrl = redditUrl.slice(0, -1);
      if (!redditUrl.endsWith('.json')) redditUrl += '.json';

      try {
        const parsed = JSON.parse(await fetchHttpText(redditUrl)) as unknown;
        const listings = Array.isArray(parsed) ? parsed : [parsed];
        const firstPost = (listings[0] as { data?: { children?: Array<{ data?: Record<string, unknown> }> } })?.data
          ?.children?.[0]?.data;
        if (firstPost) {
          result.title = String(firstPost.title ?? '');
          result.author = String(firstPost.author ?? '');
          const selftext = String(firstPost.selftext ?? '');
          result.captionAndContent = `${result.title}\n${selftext}`.trim();
        }
        if (listings.length > 1) {
          extractRedditComments(listings[1], result.comments, 20);
        }
      } catch (err) {
        if (wasShareLink && !result.errorMessage) {
          const msg = err instanceof Error ? err.message : String(err);
          result.errorMessage = `${redditShareFallbackNotice()} (Reddit also blocked or limited the public JSON view: ${msg})`;
        }
      }
    } else {
      result.platform = 'Web Link';
      try {
        const html = await fetchHttpText(resolved);
        result.title = extractMetaTag(html, 'property="og:title"');
        if (!result.title) {
          const m = html.match(/<title>([\s\S]*?)<\/title>/i);
          if (m) result.title = m[1].trim();
        }
        const desc = extractMetaTag(html, 'property="og:description"') || extractMetaTag(html, 'name="description"');
        result.captionAndContent = desc || result.title;
        result.thumbnailUrl = extractMetaTag(html, 'property="og:image"');
      } catch {
        // ignore
      }
    }

    const hasPublicDetails = Boolean(result.title || result.captionAndContent || result.comments.length > 0);
    if (hasPublicDetails) {
      result.success = true;
    } else if (!result.errorMessage) {
      result.errorMessage = 'No public post details were available. Paste review text you have permission to share.';
    }
  } catch (err) {
    result.success = false;
    result.errorMessage = `Failed to fetch link: ${err instanceof Error ? err.message : String(err)}`;
  }

  return result;
}

function extractMapsQuery(url: string): string {
  const lower = url.toLowerCase();
  const qIdx = lower.indexOf('q=');
  const placeIdx = lower.indexOf('/place/');
  const searchIdx = lower.indexOf('/search/');
  if (qIdx !== -1) {
    const q = url.slice(qIdx + 2).split('&')[0];
    try {
      return decodeURIComponent(q.replace(/\+/g, ' '));
    } catch {
      return q;
    }
  }
  if (placeIdx !== -1) {
    const p = url.slice(placeIdx + '/place/'.length).split('/')[0];
    try {
      return decodeURIComponent(p.replace(/\+/g, ' '));
    } catch {
      return p;
    }
  }
  if (searchIdx !== -1) {
    const p = url.slice(searchIdx + '/search/'.length).split('/')[0];
    try {
      return decodeURIComponent(p.replace(/\+/g, ' '));
    } catch {
      return p;
    }
  }
  return '';
}

function inMalaysiaBounds(lat: number, lon: number): boolean {
  return lat >= 0.0 && lat <= 8.0 && lon >= 99.0 && lon <= 120.0;
}

export async function importLink(inputUrl: string): Promise<ImportResult> {
  const r: ImportResult = {
    success: false,
    platform: 'Web',
    provider: '',
    canonicalUrl: '',
    title: '',
    author: '',
    description: '',
    thumbnailUrl: '',
    attribution: '',
    publicNotes: [],
    hasReliableCoords: false,
    latitude: 0.0,
    longitude: 0.0,
    coordinateSource: '',
    limitations: [],
    errorMessage: '',
  };

  if (!inputUrl || !inputUrl.trim()) {
    r.errorMessage = 'URL cannot be empty.';
    return r;
  }

  let url = inputUrl.trim();
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  const lower = url.toLowerCase();

  try {
    if (lower.includes('reddit.com')) {
      r.platform = 'Reddit';
      let canonical = stripQueryString(url);
      const wasShareLink = hasRedditShareCode(canonical);

      if (wasShareLink) {
        const resolved = await resolveRedirects(url, 5);
        if (isCanonicalRedditPostUrl(resolved)) {
          canonical = stripQueryString(resolved);
        } else {
          let recovered: string | null = null;
          try {
            const html = await fetchHttpText(resolved);
            recovered = recoverCanonicalFromLandingPage(html, canonical);
          } catch {
            recovered = null;
          }
          if (!recovered) {
            r.errorMessage = redditShareFallbackNotice();
            r.limitations.push('Reddit share links resolve client-side and Reddit does not publish the mapping publicly.');
            return r;
          }
          canonical = recovered;
        }
      }

      if (!isCanonicalRedditPostUrl(canonical)) {
        r.errorMessage = 'Please paste the canonical reddit.com/r/.../comments/... post URL (or a text excerpt you have permission to share).';
        return r;
      }

      const cleanCanon = canonical.endsWith('/') ? canonical.slice(0, -1) : canonical;
      const jsonUrl = `${cleanCanon}.json?limit=15`;
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(await fetchHttpText(jsonUrl));
      } catch {
        parsed = null;
      }

      if (!parsed) {
        r.errorMessage =
          'Reddit did not return public post JSON (it may be blocking this client or the post may be restricted). Paste a permitted text excerpt instead.';
        return r;
      }

      const listings = Array.isArray(parsed) ? parsed : [parsed];
      const postData = (listings[0] as { data?: { children?: Array<{ data?: Record<string, unknown> }> } })?.data
        ?.children?.[0]?.data;
      if (!postData) {
        r.errorMessage = 'The share link could not be verified against the same post. Paste the canonical reddit.com/r/.../comments/... URL instead.';
        return r;
      }

      r.provider = 'Reddit public post JSON';
      r.canonicalUrl = canonical;
      r.title = String(postData.title ?? '');
      r.author = String(postData.author ?? '');
      const selftext = String(postData.selftext ?? '');
      r.description = `${r.title}${selftext ? `\n${selftext}` : ''}`.trim();
      const subreddit = String(postData.subreddit_name_prefixed ?? '');
      r.attribution = `Source: Reddit post by u/${r.author || 'unknown'}${subreddit ? ` in ${subreddit}` : ''} — ${canonical}`;

      const lat = typeof postData.lat === 'number' ? postData.lat : 0;
      const lon = typeof postData.lon === 'number' ? postData.lon : 0;
      if (lat !== 0 && lon !== 0 && inMalaysiaBounds(lat, lon)) {
        r.hasReliableCoords = true;
        r.latitude = lat;
        r.longitude = lon;
        r.coordinateSource = 'Reddit post geotag';
      }

      if (r.title) r.publicNotes.push(`Post: ${r.title}`);
      if (selftext) r.publicNotes.push(`Selftext (public): ${selftext.length > 300 ? selftext.slice(0, 300) + '...' : selftext}`);
      r.limitations.push("Imported from Reddit's public JSON view. Private, quarantined, or deleted posts are not accessible.");
      r.limitations.push('No claims are made about Google Maps reviews/photos or TikTok comments.');
      r.success = true;
    } else if (lower.includes('tiktok.com')) {
      r.platform = 'TikTok';
      r.provider = 'TikTok official oEmbed API';
      let oembedTarget = url;
      if (lower.includes('vt.tiktok.com') || lower.includes('tiktok.com/t/')) {
        const resolved = await resolveRedirects(url, 5);
        if (resolved.toLowerCase().includes('www.tiktok.com') || resolved.toLowerCase().includes('/video/')) {
          oembedTarget = stripQueryString(resolved);
          r.canonicalUrl = oembedTarget;
        }
      }
      try {
        const json = JSON.parse(
          await fetchHttpText(`https://www.tiktok.com/oembed?url=${encodeURIComponent(oembedTarget)}`)
        ) as Record<string, unknown>;
        r.canonicalUrl = String(json.author_url ?? '') || oembedTarget;
        r.title = String(json.title ?? '');
        r.author = String(json.author_name ?? '');
        r.thumbnailUrl = String(json.thumbnail_url ?? '');
        r.description = r.title;
        r.attribution = `Source: TikTok oEmbed — @${r.author} — ${oembedTarget}`;
        if (r.title) r.publicNotes.push(`oEmbed title: ${r.title}`);
        r.success = Boolean(r.title || r.author);
      } catch {
        // ignore
      }
      if (!r.success) {
        r.errorMessage =
          "TikTok's official oEmbed API returned no public details for this link (private, removed, or region-locked videos return nothing). Paste a permitted excerpt instead.";
      }
      r.limitations.push('TikTok oEmbed exposes only title/author/thumbnail. Comments are NOT available via any official public API and are never imported.');
      r.limitations.push('No scraping, login bypass, rate-limit or CAPTCHA circumvention is performed.');
      if (!r.canonicalUrl) r.canonicalUrl = oembedTarget;
    } else if (lower.includes('instagram.com')) {
      r.platform = 'Instagram';
      r.provider = 'None (official API requires a developer access token)';
      r.canonicalUrl = url;
      r.errorMessage =
        'Instagram public data requires the official Instagram Graph API with a developer access token (oEmbed requires an app token too). SpotGem does not scrape or bypass login, so this link cannot be imported automatically. Paste a permitted text excerpt below instead.';
      r.limitations.push('No scraping, login bypass, rate-limit or CAPTCHA circumvention is performed.');
      r.limitations.push('With a configured Instagram Graph API token, public media metadata could be imported officially.');
    } else if (lower.includes('facebook.com') || lower.includes('fb.com') || lower.includes('fb.watch')) {
      r.platform = 'Facebook';
      r.provider = 'None (official API requires a developer access token)';
      r.canonicalUrl = url;
      r.errorMessage =
        'Facebook public data requires the official Facebook Graph API with a developer access token. SpotGem does not scrape or bypass login, so this link cannot be imported automatically. Paste a permitted text excerpt below instead.';
      r.limitations.push('No scraping, login bypass, rate-limit or CAPTCHA circumvention is performed.');
      r.limitations.push('With a configured Facebook Graph API token, public Page post metadata could be imported officially.');
    } else if (lower.includes('google.com/maps') || lower.includes('maps.google.com') || lower.includes('goo.gl/maps')) {
      r.platform = 'Google Maps';
      r.canonicalUrl = url;
      const key = getGooglePlacesApiKey();
      if (!key) {
        r.provider = 'None (no Google Places API key configured)';
        r.errorMessage =
          'Google Maps import needs a Google Places API key configured privately (GOOGLE_PLACES_API_KEY in data/config.txt or as an environment variable). Without your own key, SpotGem does not claim any Google reviews/photos. You can still paste permitted review text below.';
        r.limitations.push("A demo/absent key provides NO reviews, photos, or place details. Billing, quotas and attribution are the key owner's responsibility.");
        return r;
      }

      const query = extractMapsQuery(url);
      if (!query) {
        r.provider = 'Google Places API (key configured)';
        r.errorMessage = 'Could not read a place name from this Maps URL to search the Places API. Paste the place name or permitted review text instead.';
        return r;
      }

      const searchUrl = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`;
      const data = JSON.parse(await fetchHttpText(searchUrl)) as {
        status?: string;
        results?: Array<{
          name?: string;
          formatted_address?: string;
          geometry?: { location?: { lat?: number; lng?: number } };
        }>;
      };
      const status = data.status ?? '';
      if (status !== 'OK' && status !== 'ZERO_RESULTS') {
        r.provider = 'Google Places API (key configured)';
        r.errorMessage = `Google Places API returned status ${status} (billing/quotas/key restrictions are common causes). No data was assumed.`;
        r.limitations.push('Check the Google Cloud console: Places API enabled, billing active, key restrictions.');
        return r;
      }
      if (status === 'ZERO_RESULTS' || !data.results || data.results.length === 0) {
        r.provider = 'Google Places API (key configured)';
        r.errorMessage = 'Places API found no match for this Maps link. Paste the place name or permitted review text instead.';
        return r;
      }

      const first = data.results[0];
      r.provider = 'Google Places API (official, key configured)';
      r.title = first.name ?? '';
      r.description = first.formatted_address ?? '';
      r.attribution = `Source: Google Places API — ${r.title}`;
      const lat = first.geometry?.location?.lat ?? 0;
      const lng = first.geometry?.location?.lng ?? 0;
      if (lat !== 0 && lng !== 0) {
        r.hasReliableCoords = true;
        r.latitude = lat;
        r.longitude = lng;
        r.coordinateSource = 'Google Places API geometry';
      }
      r.publicNotes.push(`Places API match: ${r.title} — ${r.description}`);
      r.limitations.push("Details/reviews/photos come only from the configured key; respect Google's limits, quotas, billing and attribution requirements.");
      r.limitations.push('Photo URLs are not stored to avoid hotlinking/billing surprises; fetch via the Places API when needed.');
      r.success = true;
    } else {
      r.platform = 'Web Link';
      r.provider = 'Public page metadata (OpenGraph/HTML title)';
      r.canonicalUrl = url;
      try {
        const html = await fetchHttpText(url);
        r.title = extractMetaTag(html, 'property="og:title"');
        if (!r.title) {
          const m = html.match(/<title>([\s\S]*?)<\/title>/i);
          if (m) r.title = m[1].trim();
        }
        const desc = extractMetaTag(html, 'property="og:description"') || extractMetaTag(html, 'name="description"');
        if (desc) r.description = desc;
        r.thumbnailUrl = extractMetaTag(html, 'property="og:image"');
        r.attribution = `Source: ${url}`;
        if (r.title) r.publicNotes.push(`Public page title: ${r.title}`);
        if (r.title || r.description) r.success = true;
      } catch {
        // ignore
      }
      if (!r.success) {
        r.errorMessage = 'The page did not expose public metadata (title/description). Paste permitted text instead.';
      }
      r.limitations.push('Only publicly exposed metadata is read; no login-protected content, comments, or private data.');
    }
  } catch (err) {
    r.success = false;
    r.errorMessage = `Import failed: ${err instanceof Error ? err.message : String(err)}`;
  }

  if (r.success && !r.attribution) {
    r.attribution = `Source: ${r.canonicalUrl}`;
  }

  return r;
}
