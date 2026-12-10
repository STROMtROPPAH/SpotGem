/**
 * SpotGem Frontend Controller
 * Interactive KL Map, Local Vibe Discovery, Community Field Notes, and Web-Grounded Ask Maps.
 */

let map;
let markers = [];
let catalogMarkerLayer = null;
let discoveryMarkerLayer = null;
let userLocationMarker = null;
let allPlaces = [];
let allReviews = [];
let latestStats = null;
let currentCategory = 'ALL';
let currentSearch = '';
let currentMinRating = 0;
let selectedPlace = null;
let plannerPlaces = [];
let currentUser = null;
let communityPostType = 'REVIEW';
let communityFeedFilter = 'ALL';
let activeAskMiniMaps = [];
let activeCityName = 'Kuala Lumpur';
let activeCountryCode = 'MY';
let viewportSyncTimer = null;

const FALLBACK_IMAGES = {
  GEM: '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
  EAT: '/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg',
  HAN: '/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg',
};

function getFallbackImg(categoryCode) {
  return FALLBACK_IMAGES[categoryCode] || FALLBACK_IMAGES.GEM;
}

document.addEventListener('DOMContentLoaded', () => {
  const isDark = localStorage.getItem('spotgem-dark-mode') === 'true';
  document.body.classList.toggle('dark-mode', isDark);

  try {
    const savedUser = localStorage.getItem('spotgem-user');
    if (savedUser) setCurrentUser(JSON.parse(savedUser));
  } catch {
    // ignore invalid local storage
  }

  initMap();
  bindEvents();
  loadPlaces();
  loadAllReviews();
  loadStats();
  loadAiStatus();
  loadWeatherCard();
  updateCategorySpecificFields('GEM');
});

// -------------------------------------------------------------
// Toast Notification System (replaces window.alert)
// -------------------------------------------------------------
function showToast(message, type = 'info') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const item = document.createElement('div');
  item.className = `toast-item ${type}`;
  item.textContent = message;
  stack.appendChild(item);
  setTimeout(() => {
    item.style.opacity = '0';
    item.style.transition = 'opacity 0.25s ease';
    setTimeout(() => item.remove(), 260);
  }, 3600);
}

// -------------------------------------------------------------
// Safe HTML & URL Helpers
// -------------------------------------------------------------
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function toSafeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function toggleDarkMode() {
  const next = !document.body.classList.contains('dark-mode');
  document.body.classList.toggle('dark-mode', next);
  localStorage.setItem('spotgem-dark-mode', String(next));
}

// -------------------------------------------------------------
// 1. Map Initialization
// -------------------------------------------------------------
function initMap() {
  map = L.map('map', { zoomControl: false }).setView([3.1390, 101.6869], 13);

  const osmLight = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  const osmDark = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    className: 'dark-map-tiles',
  });

  if (document.body.classList.contains('dark-mode')) osmDark.addTo(map);
  else osmLight.addTo(map);

  catalogMarkerLayer = L.layerGroup().addTo(map);
  discoveryMarkerLayer = L.layerGroup().addTo(map);
  setTimeout(() => map?.invalidateSize(), 200);

  const themeObserver = new MutationObserver(() => {
    const dark = document.body.classList.contains('dark-mode');
    if (dark) {
      if (map.hasLayer(osmLight)) map.removeLayer(osmLight);
      if (!map.hasLayer(osmDark)) osmDark.addTo(map);
    } else {
      if (map.hasLayer(osmDark)) map.removeLayer(osmDark);
      if (!map.hasLayer(osmLight)) osmLight.addTo(map);
    }
  });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  map.on('click', (e) => {
    const lat = e.latlng.lat.toFixed(5);
    const lng = e.latlng.lng.toFixed(5);
    const latInput = document.getElementById('newLat');
    const lngInput = document.getElementById('newLng');
    if (latInput) latInput.value = lat;
    if (lngInput) lngInput.value = lng;
    updateLocationPickerText(lat, lng);

    const addModal = document.getElementById('addModal');
    const pickBtn = document.getElementById('btnPickOnMap');
    const pickerArmed = pickBtn?.dataset.armed === 'true';
    const hint = document.getElementById('mapOverlayHint');
    if (hint) hint.style.display = 'none';

    if (pickerArmed) {
      pickBtn.dataset.armed = 'false';
      pickBtn.textContent = 'Pick on map';
      document.getElementById('locationPicker')?.classList.remove('picking');
      openModal('addModal');
    } else if (addModal && addModal.style.display === 'flex') {
      showToast(`Pinned location updated: ${lat}, ${lng}`, 'info');
    }
  });

  map.on('moveend', () => {
    if (viewportSyncTimer) clearTimeout(viewportSyncTimer);
    viewportSyncTimer = setTimeout(() => {
      const center = map.getCenter();
      updateViewportContext(center.lat, center.lng);
    }, 750);
  });
}

async function updateViewportContext(lat, lng) {
  loadWeatherCard(lat, lng);
  try {
    const res = await fetch(`/api/geocode/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`);
    if (!res.ok) return;
    const info = await res.json();
    if (info && info.city) {
      activeCityName = info.city;
      activeCountryCode = info.countryCode || 'WORLD';
      const titleEl = document.getElementById('cityChipTitle');
      const metaEl = document.getElementById('cityChipMeta');
      const regionCodeEl = document.getElementById('headerRegionCode');
      const lvSub = document.getElementById('lvSubtitle');
      if (titleEl) titleEl.textContent = activeCityName;
      if (metaEl) metaEl.textContent = `WORLD ATLAS · ${activeCountryCode}`;
      if (regionCodeEl) regionCodeEl.textContent = activeCountryCode;
      if (lvSub) lvSub.textContent = `Curated spots & live vibe around ${activeCityName}`;
    }
  } catch {
    // ignore transient reverse geocode timeout
  }
}

async function detectCurrentPosition() {
  const tryBrowserGeo = () =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation unsupported'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          city: '',
          source: 'gps',
        }),
        (err) => reject(err),
        { enableHighAccuracy: true, timeout: 3800, maximumAge: 120000 }
      );
    });

  try {
    return await tryBrowserGeo();
  } catch {
    // Fallback for sandboxed iframes (where browser Permissions-Policy blocks navigator.geolocation)
  }

  const clientIpProviders = [
    'https://get.geojs.io/v1/ip/geo.json',
    'https://ipwho.is/',
    '/api/locate-ip',
  ];
  for (const url of clientIpProviders) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      const lat = Number(data.latitude);
      const lng = Number(data.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return {
          lat,
          lng,
          city: data.city || data.region || '',
          source: 'ip',
        };
      }
    } catch {
      // try next fallback provider
    }
  }
  throw new Error('Could not determine location. Click the map or enter coordinates manually.');
}

function setUserLocationPin(lat, lng, source, cityHint) {
  if (!map) return;
  const userIcon = L.divIcon({
    className: 'user-location-pin',
    html: '<div class="user-loc-dot"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
  if (userLocationMarker) {
    map.removeLayer(userLocationMarker);
  }
  const sourceLabel = source === 'gps' ? 'Exact GPS location' : 'Approximate area via IP';
  const popupText = `<div style="font-family:inherit;min-width:170px;">
    <strong style="font-size:13px;color:#0f172a;display:block;">You are here</strong>
    <span style="font-size:11px;color:#64748b;display:block;margin-top:2px;">${escapeHtml(cityHint || `${lat.toFixed(4)}, ${lng.toFixed(4)}`)}</span>
    <span style="font-size:10.5px;color:#2563eb;font-weight:600;display:block;margin-top:4px;">${sourceLabel}</span>
  </div>`;

  userLocationMarker = L.marker([lat, lng], { icon: userIcon, zIndexOffset: 600 }).addTo(map).bindPopup(popupText);
  const latInput = document.getElementById('tripOriginLat');
  const lngInput = document.getElementById('tripOriginLng');
  const labelInput = document.getElementById('tripOriginLabel');
  if (latInput) latInput.value = lat.toFixed(5);
  if (lngInput) lngInput.value = lng.toFixed(5);
  if (labelInput) labelInput.value = cityHint ? `Near ${cityHint}` : 'Current location';
}

async function locateUserOnMap() {
  const btn = document.getElementById('mapLocateBtn');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('is-locating');
  }
  try {
    const loc = await detectCurrentPosition();
    setUserLocationPin(loc.lat, loc.lng, loc.source, loc.city);
    map.flyTo([loc.lat, loc.lng], loc.source === 'gps' ? 15 : 13, { duration: 1.0 });
    updateViewportContext(loc.lat, loc.lng);
    if (loc.source === 'gps') {
      showToast('Centered map on your current GPS location.', 'success');
    } else {
      showToast(`Centered near ${loc.city || 'your area'} (approximate IP location — iframe blocked GPS).`, 'info');
    }
    // Also discover nearby places around the user's real location
    try {
      const discQuery = loc.city ? `cafe ${loc.city}` : 'cafe';
      const discRes = await fetch(`/api/discover?q=${encodeURIComponent(discQuery)}&lat=${encodeURIComponent(loc.lat)}&lng=${encodeURIComponent(loc.lng)}`);
      if (discRes.ok) {
        const discData = await discRes.json();
        const hits = discData.places || discData.results || [];
        if (Array.isArray(hits) && hits.length > 0) {
          renderDiscoveredMarkers(hits);
        }
      }
    } catch {
      // optional nearby pin discovery
    }
  } catch (err) {
    showToast(err.message || 'Location unavailable in this preview.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('is-locating');
    }
  }
}

function renderDiscoveredMarkers(items) {
  if (!map || !discoveryMarkerLayer || !Array.isArray(items)) return;
  discoveryMarkerLayer.clearLayers();
  items.forEach((spot) => {
    const lat = Number(spot.latitude);
    const lng = Number(spot.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const categoryCode = spot.categoryCode || (spot.category === 'EAT' ? 'EAT' : spot.category === 'HAN' ? 'HAN' : 'GEM');
    const color = categoryCode === 'EAT' ? '#d97706' : categoryCode === 'HAN' ? '#059669' : '#4338ca';
    const icon = L.divIcon({
      className: 'custom-map-pin',
      html: `<div style="background-color:${color};width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 6px 12px rgba(15,23,42,0.3);cursor:pointer;"><span style="transform:rotate(45deg);color:#fff;font-size:12px;font-weight:700;">★</span></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
      popupAnchor: [0, -26],
    });

    const popupNode = document.createElement('div');
    popupNode.style.cssText = 'font-family:inherit;width:215px;padding:2px;';
    const areaText = spot.address || spot.area || 'Live OpenStreetMap pin';
    const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
    popupNode.innerHTML = `
      <strong style="font-size:13px;font-weight:700;color:#0f172a;display:block;line-height:1.3;">${escapeHtml(spot.name)}</strong>
      <span style="font-size:11px;color:#64748b;display:block;margin-top:2px;">${escapeHtml(areaText)}</span>
      <span style="font-size:10.5px;color:#0e5c38;font-weight:600;display:block;margin-top:5px;">Live global discovery · ${escapeHtml(spot.category || spot.cuisineOrType || 'Local spot')}</span>
      <div style="display:flex;gap:6px;margin-top:10px;">
        <a href="${dirUrl}" target="_blank" rel="noopener noreferrer"
          style="flex:1;text-align:center;background:#f1f5f9;color:#0f172a;text-decoration:none;padding:6px;border-radius:7px;font-size:11px;font-weight:600;">
          Directions
        </a>
        <button type="button" class="disc-pin-btn"
          style="flex:1;background:#0e5c38;color:white;border:none;padding:6px;border-radius:7px;font-size:11px;font-weight:600;cursor:pointer;">
          Save pin
        </button>
      </div>`;

    const pinBtn = popupNode.querySelector('.disc-pin-btn');
    pinBtn?.addEventListener('click', () => handleAskMapsPinAction({
      name: spot.name,
      area: areaText,
      latitude: lat,
      longitude: lng,
      categoryCode,
      cuisineOrType: spot.category || spot.cuisineOrType || 'Local Spot',
      description: spot.description || `Discovered at ${areaText}`,
    }, pinBtn));

    L.marker([lat, lng], { icon, zIndexOffset: 150 }).addTo(discoveryMarkerLayer).bindPopup(popupNode);
  });
}

async function jumpMapToQuery(rawQuery) {
  const q = (rawQuery || '').trim();
  if (!q) {
    showToast('Enter a city, district, or landmark to jump the map.', 'info');
    return;
  }

  // First check if it directly matches an existing saved catalog spot
  const lower = q.toLowerCase();
  const localMatch = allPlaces.find(
    (p) => p.name.toLowerCase().includes(lower) || p.address.toLowerCase().includes(lower)
  );

  try {
    const res = await fetch(`/api/geocode/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (data && data.found && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
      map.flyTo([data.latitude, data.longitude], 13, { duration: 1.0 });
      showToast(`Moved map to ${data.address || q}`, 'success');
      try {
        const discRes = await fetch(`/api/discover?q=${encodeURIComponent(q)}&lat=${encodeURIComponent(data.latitude)}&lng=${encodeURIComponent(data.longitude)}`);
        if (discRes.ok) {
          const discData = await discRes.json();
          const hits = discData.places || discData.results || [];
          if (Array.isArray(hits) && hits.length > 0) {
            renderDiscoveredMarkers(hits);
          }
        }
      } catch {
        // optional live discovery pins
      }
      return;
    }
    if (localMatch) {
      highlightAndCenterMap(localMatch);
      showToast(`Centered on ${localMatch.name}`, 'success');
      return;
    }
    showToast(data?.message || `Could not locate "${q}" on the world map.`, 'info');
  } catch (err) {
    if (localMatch) {
      highlightAndCenterMap(localMatch);
    } else {
      showToast(`Location search failed: ${err.message}`, 'error');
    }
  }
}

function updateLocationPickerText(lat, lng) {
  const text = document.getElementById('locationPickerText');
  if (!text) return;
  text.textContent = `Location set: ${lat}, ${lng} (from map click)`;
  text.parentElement?.classList.add('has-location');
}

function getMarkerIcon(type) {
  let color = '#4338ca';
  let iconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';

  if (type === 'Food & Cafe') {
    color = '#d97706';
    iconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/></svg>';
  } else if (type === 'Hangout Spot') {
    color = '#059669';
    iconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
  }

  return L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="background-color:${color};width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 6px 14px rgba(15,23,42,0.34);cursor:pointer;"><span style="transform:rotate(45deg);display:flex;align-items:center;justify-content:center;">${iconSvg}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28],
  });
}

// -------------------------------------------------------------
// 2. Places, Reviews & Stats Loaders
// -------------------------------------------------------------
async function loadPlaces() {
  const listContainer = document.getElementById('placesList');
  if (!listContainer) return;
  listContainer.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading catalog spots...</p></div>';

  try {
    const url = `/api/places?category=${encodeURIComponent(currentCategory)}&search=${encodeURIComponent(currentSearch)}&minRating=${currentMinRating}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    allPlaces = await res.json();
    renderPlacesList(allPlaces);
    renderMapMarkers(allPlaces);
    populateCommunityPlaceSelect(allPlaces);

    const countEl = document.getElementById('placesCountText');
    if (countEl) countEl.textContent = `Showing ${allPlaces.length} spot${allPlaces.length === 1 ? '' : 's'}`;

    if (document.getElementById('localVibeDrawer')?.classList.contains('is-open')) {
      renderLocalVibe();
    }
  } catch (err) {
    listContainer.innerHTML = `<div class="loading-state"><p style="color:var(--semantic-red);">Failed to load places: ${escapeHtml(err.message)}</p></div>`;
  }
}

async function loadAllReviews() {
  try {
    const res = await fetch('/api/reviews');
    if (res.ok) {
      allReviews = await res.json();
      if (document.getElementById('localVibeDrawer')?.classList.contains('is-open')) {
        renderLocalVibe();
      }
    }
  } catch {
    // ignore optional pre-fetch
  }
}

function populateCommunityPlaceSelect(places) {
  const select = document.getElementById('communityPlaceSelect');
  if (!select) return;
  const previous = select.value;
  select.innerHTML = '<option value="">Tag a place (optional)...</option>';
  places.forEach((p) => {
    select.add(new Option(`${p.name} (${p.type})`, p.id));
  });
  if (previous) select.value = previous;
}

function renderPlacesList(places) {
  const container = document.getElementById('placesList');
  container.innerHTML = '';

  if (places.length === 0) {
    container.innerHTML = `
      <div style="text-align:center;padding:42px 20px;color:var(--text-muted);">
        <p style="font-size:13px;font-weight:600;color:var(--text-secondary);">No places match the selected filters</p>
        <p style="font-size:11.5px;margin-top:4px;">Adjust search keywords or click "Ask Maps" to search Google, Reddit &amp; TikTok.</p>
      </div>`;
    return;
  }

  places.forEach((p) => {
    const badgeClass = p.categoryCode === 'EAT' ? 'badge-eat' : p.categoryCode === 'HAN' ? 'badge-han' : 'badge-gem';
    const fallback = getFallbackImg(p.categoryCode);
    const imgUrl = p.imageUrl || fallback;

    const card = document.createElement('div');
    card.className = 'place-card';
    card.id = `card-${p.id}`;
    card.innerHTML = `
      <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.name)}" class="card-thumb" referrerpolicy="no-referrer">
      <div class="card-details">
        <div class="card-tag-row">
          <span class="badge ${badgeClass}">${escapeHtml(p.type)}</span>
          <span class="authenticity-badge">${escapeHtml(p.authenticityScore)}% verified</span>
        </div>
        <h3 class="card-title">${escapeHtml(p.name)}</h3>
        <p class="card-address">${escapeHtml(p.address)}</p>
        <div class="card-meta-row">
          <span class="card-rating">★ ${Number(p.rating).toFixed(1)} <small style="color:var(--text-muted);">(${escapeHtml(p.totalReviews)})</small></span>
          <button type="button" class="card-reviews-btn">View</button>
        </div>
      </div>`;

    const imgEl = card.querySelector('img');
    imgEl.addEventListener('error', () => {
      if (imgEl.dataset.fallbackApplied) return;
      imgEl.dataset.fallbackApplied = 'true';
      imgEl.src = fallback;
    });

    card.querySelector('.card-reviews-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      openPlaceDetails(p.id);
    });

    card.addEventListener('click', () => {
      highlightAndCenterMap(p);
    });

    container.appendChild(card);
  });
}

function renderMapMarkers(places) {
  if (!map) return;
  if (!catalogMarkerLayer) catalogMarkerLayer = L.layerGroup().addTo(map);
  catalogMarkerLayer.clearLayers();
  markers = [];

  places.forEach((p) => {
    const lat = Number(p.latitude);
    const lng = Number(p.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const icon = getMarkerIcon(p.type);
    const marker = L.marker([lat, lng], { icon, zIndexOffset: 250 }).addTo(catalogMarkerLayer);
    const fallback = getFallbackImg(p.categoryCode);

    const popupNode = document.createElement('div');
    popupNode.style.cssText = 'font-family:inherit;width:215px;padding:2px;';
    popupNode.innerHTML = `
      <img src="${escapeHtml(p.imageUrl || fallback)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer"
           style="width:100%;height:96px;object-fit:cover;border-radius:8px;margin-bottom:8px;border:1px solid rgba(15,23,42,0.08);">
      <strong style="font-size:13px;font-weight:700;color:#0f172a;display:block;line-height:1.3;">${escapeHtml(p.name)}</strong>
      <span style="font-size:11px;color:#64748b;display:block;margin-top:2px;">${escapeHtml(p.address)}</span>
      <div style="margin-top:8px;display:flex;justify-content:space-between;align-items:baseline;font-family:'JetBrains Mono',monospace;">
        <span style="color:#0f172a;font-weight:600;font-size:11px;">★ ${Number(p.rating).toFixed(1)}</span>
        <span style="font-size:11px;color:#15803d;font-weight:600;">${escapeHtml(p.authenticityScore)}% verified</span>
      </div>
      <button type="button" class="popup-view-btn"
        style="width:100%;margin-top:10px;background:#0e5c38;color:white;border:none;padding:7px;border-radius:7px;font-size:11.5px;font-weight:600;cursor:pointer;">
        View place &amp; notes
      </button>`;

    const popupImg = popupNode.querySelector('img');
    popupImg.addEventListener('error', () => {
      if (popupImg.dataset.fallbackApplied) return;
      popupImg.dataset.fallbackApplied = 'true';
      popupImg.src = fallback;
    });
    popupNode.querySelector('.popup-view-btn').addEventListener('click', () => openPlaceDetails(p.id));

    marker.bindPopup(popupNode);
    markers.push(marker);
  });
}

function highlightAndCenterMap(place) {
  map.flyTo([place.latitude, place.longitude], 15, { duration: 0.9 });
  document.querySelectorAll('.place-card').forEach((c) => c.classList.remove('active-card'));
  const targetCard = document.getElementById(`card-${place.id}`);
  if (targetCard) {
    targetCard.classList.add('active-card');
    targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

async function loadStats() {
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) return;
    latestStats = await res.json();
    updateCategoryCards(latestStats);
  } catch {
    // ignore offline stat failure
  }
}

function updateCategoryCards(stats) {
  if (!stats) return;
  const total = Math.max(1, stats.totalPlaces || 1);
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set('catGems', stats.hiddenGems ?? 0);
  set('catFood', stats.eateries ?? 0);
  set('catHangouts', stats.hangouts ?? 0);

  const bar = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.style.width = `${Math.round(((v || 0) / total) * 100)}%`;
  };
  bar('catGemsBar', stats.hiddenGems);
  bar('catFoodBar', stats.eateries);
  bar('catHangoutsBar', stats.hangouts);
}

async function loadAiStatus() {
  const badge = document.getElementById('settingsAiBadge');
  const txt = document.getElementById('settingsAiStatusText');
  const engineLabel = document.getElementById('aiChatEngine');
  try {
    const res = await fetch('/api/ai/status');
    const data = await res.json();
    if (data.geminiConfigured) {
      if (badge) {
        badge.textContent = 'Gemini + OSM + Wiki';
        badge.classList.add('ready');
      }
      if (txt) {
        txt.textContent = 'Live Gemini + Google Search grounding is active on the server, alongside global OpenStreetMap and Wikipedia lookup.';
      }
      if (engineLabel) {
        engineLabel.textContent = 'Gemini Google Search · OpenStreetMap · Wikipedia';
      }
    } else if (data.ilmuConfigured) {
      if (badge) {
        badge.textContent = 'ILMU + OSM + Wiki';
        badge.classList.add('ready');
      }
      if (txt) {
        txt.textContent = 'Live ILMU AI synthesis + worldwide OpenStreetMap + Wikipedia lookup is active on the server.';
      }
      if (engineLabel) {
        engineLabel.textContent = 'ILMU AI · OpenStreetMap · Wikipedia';
      }
    } else {
      if (badge) {
        badge.textContent = 'OSM + Wiki Ready';
        badge.classList.remove('ready');
      }
      if (txt) {
        txt.textContent = 'Global OpenStreetMap + Wikipedia search is active now. Add ILMU_API_KEY or GEMINI_API_KEY in data/config.txt or server Secrets for full AI synthesis.';
      }
    }
  } catch {
    if (badge) badge.textContent = 'Offline Check';
    if (txt) txt.textContent = 'Could not reach server AI status endpoint.';
  }
}

async function openStatsModal() {
  openModal('statsModal');
  const body = document.getElementById('statsModalBody');
  if (!body) return;
  body.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading atlas statistics...</p></div>';

  try {
    const [statsRes, commRes] = await Promise.all([fetch('/api/stats'), fetch('/api/community')]);
    const stats = await statsRes.json();
    latestStats = stats;
    updateCategoryCards(stats);
    const posts = commRes.ok ? await commRes.json() : [];

    const total = Math.max(1, stats.totalPlaces || 1);
    const avgRating = allPlaces.length
      ? (allPlaces.reduce((sum, p) => sum + (Number(p.rating) || 0), 0) / allPlaces.length).toFixed(2)
      : '—';

    body.innerHTML = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-card">
          <div class="stats-kpi-label">Cataloged spots</div>
          <div class="stats-kpi-value">${escapeHtml(stats.totalPlaces ?? 0)}</div>
        </div>
        <div class="stats-kpi-card">
          <div class="stats-kpi-label">Community reviews</div>
          <div class="stats-kpi-value">${escapeHtml(stats.totalReviews ?? 0)}</div>
        </div>
        <div class="stats-kpi-card">
          <div class="stats-kpi-label">Average rating</div>
          <div class="stats-kpi-value">${escapeHtml(avgRating)} ★</div>
        </div>
        <div class="stats-kpi-card">
          <div class="stats-kpi-label">Field notes</div>
          <div class="stats-kpi-value">${escapeHtml(Array.isArray(posts) ? posts.length : 0)}</div>
        </div>
        <div class="stats-kpi-card">
          <div class="stats-kpi-label">Hype alerts</div>
          <div class="stats-kpi-value">${escapeHtml(stats.hypeAlerts ?? 0)}</div>
        </div>
        <div class="stats-kpi-card">
          <div class="stats-kpi-label">Active map region</div>
          <div class="stats-kpi-value" style="font-size:15px;">${escapeHtml(activeCityName)}</div>
        </div>
      </div>

      <div class="stats-bars-card">
        <h4>Category distribution</h4>
        <div class="stats-bar-item">
          <div class="stats-bar-row"><span>Hidden gems</span><strong>${escapeHtml(stats.hiddenGems ?? 0)}</strong></div>
          <div class="stats-bar-track"><div class="stats-bar-fill" style="width:${Math.round(((stats.hiddenGems || 0) / total) * 100)}%;background:#4338ca;"></div></div>
        </div>
        <div class="stats-bar-item">
          <div class="stats-bar-row"><span>Food &amp; dining</span><strong>${escapeHtml(stats.eateries ?? 0)}</strong></div>
          <div class="stats-bar-track"><div class="stats-bar-fill" style="width:${Math.round(((stats.eateries || 0) / total) * 100)}%;background:#d97706;"></div></div>
        </div>
        <div class="stats-bar-item">
          <div class="stats-bar-row"><span>Work &amp; hangouts</span><strong>${escapeHtml(stats.hangouts ?? 0)}</strong></div>
          <div class="stats-bar-track"><div class="stats-bar-fill" style="width:${Math.round(((stats.hangouts || 0) / total) * 100)}%;background:#059669;"></div></div>
        </div>
      </div>

      <div class="btn-group" style="justify-content:flex-end;">
        <button type="button" class="btn btn-primary" id="btnStatsGenerateReport">Generate summary report</button>
      </div>`;

    document.getElementById('btnStatsGenerateReport')?.addEventListener('click', async () => {
      try {
        const res = await fetch('/api/report', { method: 'POST' });
        const data = await res.json();
        if (data.status === 'SUCCESS') showToast(`Report saved to ${data.reportFile}`, 'success');
        else showToast('Could not generate report.', 'error');
      } catch (err) {
        showToast(`Report error: ${err.message}`, 'error');
      }
    });
  } catch (err) {
    body.innerHTML = `<div class="settings-result error">Failed to load statistics: ${escapeHtml(err.message)}</div>`;
  }
}

async function loadWeatherCard(lat = 3.139, lon = 101.6869) {
  const tempEl = document.getElementById('weatherTemp');
  const noteEl = document.getElementById('weatherNote');
  const dotEl = document.getElementById('weatherDot');
  const lvTemp = document.getElementById('lvTemp');
  try {
    const res = await fetch(`/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
    const data = await res.json();
    if (data && data.available && Number.isFinite(data.temperatureC)) {
      const deg = Math.round(data.temperatureC);
      if (tempEl) tempEl.textContent = `${deg}°C`;
      if (noteEl) noteEl.textContent = data.condition || 'Live forecast';
      if (dotEl) dotEl.style.background = '#22c55e';
      if (lvTemp) lvTemp.textContent = `${deg}°`;
    } else if (data && data.available && data.current) {
      const deg = Math.round(data.current.temperature);
      if (tempEl) tempEl.textContent = `${deg}°C`;
      if (noteEl) noteEl.textContent = data.current.description || 'Live forecast';
      if (dotEl) dotEl.style.background = '#22c55e';
      if (lvTemp) lvTemp.textContent = `${deg}°`;
    } else {
      if (tempEl) tempEl.textContent = '--';
      if (noteEl) noteEl.textContent = 'Forecast unavailable';
      if (dotEl) dotEl.style.background = '#f59e0b';
      if (lvTemp) lvTemp.textContent = '--';
    }
  } catch {
    if (tempEl) tempEl.textContent = '—';
    if (noteEl) noteEl.textContent = 'Forecast offline';
    if (dotEl) dotEl.style.background = '#f59e0b';
    if (lvTemp) lvTemp.textContent = '--';
  }
}

// -------------------------------------------------------------
// 3. Local Vibe Discovery Drawer ("Better Google Maps" Explore)
// -------------------------------------------------------------
function closeRightDrawers(except) {
  if (except !== 'localVibe') {
    const lv = document.getElementById('localVibeDrawer');
    if (lv) {
      lv.classList.remove('is-open');
      lv.setAttribute('aria-hidden', 'true');
    }
  }
  if (except !== 'community') {
    const cm = document.getElementById('communityDrawer');
    if (cm) {
      cm.classList.remove('is-open');
      cm.setAttribute('aria-hidden', 'true');
    }
  }
  if (except !== 'askMaps') {
    const ai = document.getElementById('aiChatDrawer');
    const fab = document.getElementById('aiChatFab');
    if (ai) {
      ai.classList.remove('is-open');
      ai.setAttribute('aria-hidden', 'true');
    }
    if (fab) fab.setAttribute('aria-expanded', 'false');
  }
}

function toggleLocalVibeDrawer() {
  const drawer = document.getElementById('localVibeDrawer');
  if (!drawer) return;
  const willOpen = !drawer.classList.contains('is-open');
  if (willOpen) closeRightDrawers('localVibe');
  drawer.classList.toggle('is-open', willOpen);
  drawer.setAttribute('aria-hidden', String(!willOpen));
  if (willOpen) renderLocalVibe();
}

function renderLocalVibe() {
  const trendingRow = document.getElementById('lvTrendingRow');
  const foodieRow = document.getElementById('lvFoodieDropRow');
  const sightsRow = document.getElementById('lvSightsRow');
  if (!trendingRow || !foodieRow || !sightsRow || allPlaces.length === 0) return;

  // 1. Trending on Maps (top-rated spots with review quotes)
  const trending = [...allPlaces]
    .sort((a, b) => (b.rating * 10 + b.authenticityScore * 0.05) - (a.rating * 10 + a.authenticityScore * 0.05))
    .slice(0, 6);

  trendingRow.innerHTML = '';
  trending.forEach((p) => {
    const matchedRev = allReviews.find((r) => r.placeId === p.id);
    const quote = matchedRev ? matchedRev.comment : p.description;
    const price = p.categoryCode === 'EAT' ? `${p.priceRange === '$' ? 'RM 1–20' : p.priceRange === '$$' ? 'RM 20–45' : 'RM 45+'}` : 'Free / Entry varies';
    const card = document.createElement('article');
    card.className = 'lv-trend-card';
    card.innerHTML = `
      <div class="lv-trend-media">
        <img src="${escapeHtml(p.imageUrl || getFallbackImg(p.categoryCode))}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer">
        <span class="lv-trend-badge">📣 Trending on Maps</span>
        <div class="lv-quote-overlay">
          <strong>“${escapeHtml(quote)}”</strong>
          <span class="lv-quote-meta">${escapeHtml(matchedRev ? matchedRev.reviewerName : p.type)} · ${escapeHtml(p.address.split(',')[0])}</span>
        </div>
      </div>
      <div class="lv-trend-foot">
        <h4>${escapeHtml(p.name)}</h4>
        <div class="lv-card-sub">${Number(p.rating).toFixed(1)} <span class="lv-star">★</span> (${escapeHtml(p.totalReviews)}) · ${escapeHtml(price)} · ${escapeHtml(p.type)}</div>
        <div class="lv-status-open">${escapeHtml(p.authenticityScore)}% community verified</div>
      </div>`;
    const imgEl = card.querySelector('img');
    imgEl.addEventListener('error', () => {
      if (!imgEl.dataset.fb) { imgEl.dataset.fb = '1'; imgEl.src = getFallbackImg(p.categoryCode); }
    });
    card.addEventListener('click', () => {
      highlightAndCenterMap(p);
      openPlaceDetails(p.id);
    });
    trendingRow.appendChild(card);
  });

  // 2. The Foodie Drop (2x2 curated collage groups)
  const drops = [
    {
      title: 'Kuala Lumpur Comfort Food',
      subtitle: 'Nasi lemak, hand-pulled noodles & kopitiam classics',
      prompt: 'Best nasi lemak, mee tarik, and kopitiam breakfast spots in KL & PJ according to Google reviews and TikTok',
      photos: [
        '/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg',
        '/src/assets/images/kl_mee_tarik_noodles_1796874255955.jpg',
        '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
        '/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg',
      ],
      alt: false,
    },
    {
      title: 'Matcha & Indie Heritage Lofts',
      subtitle: 'Chinatown hideouts, specialty tea & late study corners',
      prompt: 'Best matcha cafes and heritage upstairs coffee lofts in Chinatown KL from Reddit and TikTok',
      photos: [
        '/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg',
        '/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg',
        '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg',
        '/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg',
      ],
      alt: true,
    },
  ];
  foodieRow.innerHTML = '';
  drops.forEach((drop) => {
    const card = document.createElement('article');
    card.className = `lv-foodie-card${drop.alt ? ' alt' : ''}`;
    card.innerHTML = `
      <div class="lv-collage">
        ${drop.photos.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(drop.title)}" referrerpolicy="no-referrer">`).join('')}
      </div>
      <div class="lv-foodie-meta">
        <h4>${escapeHtml(drop.title)}</h4>
        <p>${escapeHtml(drop.subtitle)}</p>
      </div>`;
    card.addEventListener('click', () => openAskMapsWithQuery(drop.prompt));
    foodieRow.appendChild(card);
  });

  // 3. Signature Sights (Gems & Hangouts)
  const sights = allPlaces.filter((p) => p.categoryCode === 'GEM' || p.categoryCode === 'HAN').slice(0, 6);
  sightsRow.innerHTML = '';
  sights.forEach((p) => {
    const card = document.createElement('article');
    card.className = 'lv-sight-card';
    card.innerHTML = `
      <img src="${escapeHtml(p.imageUrl || getFallbackImg(p.categoryCode))}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer">
      <div class="lv-sight-foot">
        <h4>${escapeHtml(p.name)}</h4>
        <div class="lv-card-sub">${Number(p.rating).toFixed(1)} <span class="lv-star">★</span> (${escapeHtml(p.totalReviews)}) · ${escapeHtml(p.type)}</div>
        <div class="lv-status-open">${escapeHtml(p.address.split(',')[0])}</div>
      </div>`;
    const imgEl = card.querySelector('img');
    imgEl.addEventListener('error', () => {
      if (!imgEl.dataset.fb) { imgEl.dataset.fb = '1'; imgEl.src = getFallbackImg(p.categoryCode); }
    });
    card.addEventListener('click', () => {
      highlightAndCenterMap(p);
      openPlaceDetails(p.id);
    });
    sightsRow.appendChild(card);
  });
}

// -------------------------------------------------------------
// 4. Ask Maps (Google + Reddit + TikTok Web Search + Mini-Maps)
// -------------------------------------------------------------
function toggleAiChatDrawer() {
  const drawer = document.getElementById('aiChatDrawer');
  const fab = document.getElementById('aiChatFab');
  if (!drawer || !fab) return;
  const willOpen = !drawer.classList.contains('is-open');
  if (willOpen) closeRightDrawers('askMaps');
  drawer.classList.toggle('is-open', willOpen);
  fab.setAttribute('aria-expanded', String(willOpen));
  drawer.setAttribute('aria-hidden', String(!willOpen));
  if (willOpen) {
    setTimeout(() => {
      activeAskMiniMaps.forEach((m) => m.invalidateSize());
      document.getElementById('aiChatInput')?.focus();
    }, 120);
  }
}

function openAskMapsWithQuery(question) {
  const drawer = document.getElementById('aiChatDrawer');
  const input = document.getElementById('aiChatInput');
  if (drawer && !drawer.classList.contains('is-open')) toggleAiChatDrawer();
  if (input && question) {
    input.value = question;
    sendAiChatMessage();
  }
}

function resetAskMapsChat() {
  activeAskMiniMaps.forEach((mm) => {
    try { mm.remove(); } catch { /* ignore */ }
  });
  activeAskMiniMaps = [];
  const box = document.getElementById('aiChatMessages');
  if (!box) return;
  box.innerHTML = `
    <div class="chat-msg chat-msg-bot">
      <div class="chat-bubble">Ask me about food, hidden gems, or cafes anywhere in the world (e.g. &ldquo;ramen in Shibuya Tokyo&rdquo;, &ldquo;espresso in Soho London&rdquo;, or &ldquo;nasi lemak near PJ&rdquo;) — every query fetches live matches and lets you pin spots to the map.</div>
    </div>`;
}

function appendChatMessage(role, text, engine, errorMessage) {
  const container = document.getElementById('aiChatMessages');
  if (!container) return;
  const wrap = document.createElement('div');
  wrap.className = `chat-msg chat-msg-${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';
  bubble.textContent = text;

  if (engine) {
    const engineLine = document.createElement('span');
    engineLine.className = 'chat-engine';
    engineLine.textContent = engine;
    bubble.appendChild(engineLine);
  }
  if (errorMessage) {
    const errLine = document.createElement('span');
    errLine.className = 'chat-error';
    errLine.textContent = errorMessage;
    bubble.appendChild(errLine);
  }

  wrap.appendChild(bubble);
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
}

function appendChatTyping() {
  const container = document.getElementById('aiChatMessages');
  if (!container) return null;
  const wrap = document.createElement('div');
  wrap.className = 'chat-msg chat-msg-bot chat-msg-typing';
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';
  bubble.innerHTML = '<span class="chat-typing"><span></span><span></span><span></span></span> <small style="margin-left:8px;color:var(--text-muted);">Searching Google, Reddit, TikTok &amp; SpotGem...</small>';
  wrap.appendChild(bubble);
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
  return wrap;
}

function appendAskMapsResponse(data) {
  const container = document.getElementById('aiChatMessages');
  if (!container) return;

  const wrap = document.createElement('div');
  wrap.className = 'chat-msg chat-msg-bot chat-msg-wide';

  const cardShell = document.createElement('div');
  cardShell.className = 'ask-maps-response';

  if (data.summary) {
    const summaryEl = document.createElement('p');
    summaryEl.className = 'ask-maps-summary';
    summaryEl.textContent = data.summary;
    cardShell.appendChild(summaryEl);
  }

  const sections = Array.isArray(data.sections) ? data.sections : [];
  sections.forEach((sec) => {
    const sectionEl = document.createElement('div');
    sectionEl.className = 'ask-maps-section';

    const titleEl = document.createElement('h4');
    titleEl.className = 'ask-maps-section-title';
    titleEl.textContent = sec.title || 'Recommended spots';
    sectionEl.appendChild(titleEl);

    const secPlaces = Array.isArray(sec.places) ? sec.places : [];
    const coordPlaces = secPlaces.filter(
      (p) => typeof p.latitude === 'number' && typeof p.longitude === 'number'
    );

    if (coordPlaces.length > 0 && typeof L !== 'undefined') {
      const mapDiv = document.createElement('div');
      mapDiv.className = 'ask-maps-minimap';
      sectionEl.appendChild(mapDiv);

      setTimeout(() => {
        try {
          const mini = L.map(mapDiv, {
            zoomControl: false,
            attributionControl: false,
          }).setView([coordPlaces[0].latitude, coordPlaces[0].longitude], 13);
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(mini);

          const latLngs = [];
          coordPlaces.forEach((cp) => {
            const pt = [cp.latitude, cp.longitude];
            latLngs.push(pt);
            const markerColor = cp.categoryCode === 'EAT' ? '#dc2626' : cp.categoryCode === 'HAN' ? '#059669' : '#4338ca';
            const pinIcon = L.divIcon({
              className: 'custom-map-pin',
              html: `<div style="background:${markerColor};color:#fff;width:24px;height:24px;border-radius:50%;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.3);display:grid;place-items:center;font-size:11px;font-weight:700;">★</div>`,
              iconSize: [24, 24],
              iconAnchor: [12, 12],
            });
            L.marker(pt, { icon: pinIcon }).addTo(mini).bindTooltip(cp.name, { direction: 'top' });
          });
          if (latLngs.length > 1) {
            mini.fitBounds(latLngs, { padding: [24, 24], maxZoom: 14 });
          }
          mini.invalidateSize();
          activeAskMiniMaps.push(mini);
        } catch {
          // ignore mini-map render error
        }
      }, 90);
    }

    secPlaces.forEach((spot) => {
      const spotCard = document.createElement('div');
      spotCard.className = 'ask-maps-card';

      const ratingPart = spot.rating ? `${Number(spot.rating).toFixed(1)} ★` : 'New';
      const reviewsPart = spot.reviewCount ? ` (${spot.reviewCount})` : '';
      const distPart = typeof spot.distanceKm === 'number' ? ` · ${spot.distanceKm.toFixed(1)} km` : '';
      const dirDest =
        typeof spot.latitude === 'number' && typeof spot.longitude === 'number'
          ? `${spot.latitude},${spot.longitude}`
          : `${spot.name} ${spot.area}`;
      const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dirDest)}`;

      const topRow = document.createElement('div');
      topRow.className = 'ask-card-top';
      topRow.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div class="ask-card-title">${escapeHtml(spot.name)}</div>
          <div class="ask-card-meta">${ratingPart}${reviewsPart} · ${escapeHtml(spot.priceRange || 'Moderate')} · ${escapeHtml(spot.cuisineOrType || 'Local spot')}</div>
          <div class="ask-card-status">${escapeHtml(spot.hoursStatus || spot.area)}${distPart}</div>
        </div>
        <div class="ask-card-actions">
          <a class="ask-circle-btn" href="${dirUrl}" target="_blank" rel="noopener noreferrer" title="Google Maps directions" aria-label="Directions">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
          </a>
          <button type="button" class="ask-circle-btn ask-pin-btn ${spot.savedPlaceId ? 'added' : ''}" title="${spot.savedPlaceId ? 'Show on map' : 'Pin to SpotGem map'}" aria-label="Pin spot">
            ${spot.savedPlaceId
              ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>'
              : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>'}
          </button>
        </div>`;

      topRow.querySelector('.ask-card-title').addEventListener('click', () => {
        if (spot.savedPlaceId) {
          const found = allPlaces.find((p) => p.id === spot.savedPlaceId);
          if (found) {
            highlightAndCenterMap(found);
            openPlaceDetails(found.id);
          }
        } else if (typeof spot.latitude === 'number' && typeof spot.longitude === 'number') {
          map.flyTo([spot.latitude, spot.longitude], 16, { duration: 1.0 });
        }
      });

      const pinBtn = topRow.querySelector('.ask-pin-btn');
      pinBtn.addEventListener('click', () => handleAskMapsPinAction(spot, pinBtn));
      spotCard.appendChild(topRow);

      const photos = Array.isArray(spot.photos) && spot.photos.length >= 3
        ? spot.photos.slice(0, 3)
        : [getFallbackImg(spot.categoryCode), '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg', '/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg'];
      const photoGrid = document.createElement('div');
      photoGrid.className = 'ask-bento-photos';
      photoGrid.innerHTML = photos
        .map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(spot.name)}" referrerpolicy="no-referrer">`)
        .join('');
      photoGrid.querySelectorAll('img').forEach((img) => {
        img.addEventListener('error', () => {
          if (!img.dataset.fb) { img.dataset.fb = '1'; img.src = getFallbackImg(spot.categoryCode); }
        });
      });
      spotCard.appendChild(photoGrid);

      if (spot.description) {
        const desc = document.createElement('p');
        desc.className = 'ask-card-desc';
        desc.textContent = spot.description;
        spotCard.appendChild(desc);
      }

      if (spot.googleReviewSnippet || spot.socialBuzzSnippet) {
        const ul = document.createElement('ul');
        ul.className = 'ask-insights';
        if (spot.googleReviewSnippet) {
          const li = document.createElement('li');
          li.innerHTML = `<strong>Google Reviews:</strong> ${escapeHtml(spot.googleReviewSnippet)}`;
          ul.appendChild(li);
        }
        if (spot.socialBuzzSnippet) {
          const li = document.createElement('li');
          li.innerHTML = `<strong>Reddit &amp; TikTok:</strong> ${escapeHtml(spot.socialBuzzSnippet)}`;
          ul.appendChild(li);
        }
        spotCard.appendChild(ul);
      }

      if (Array.isArray(spot.sources) && spot.sources.length > 0) {
        const pills = document.createElement('div');
        pills.className = 'ask-source-pills';
        spot.sources.forEach((src) => {
          const span = document.createElement('span');
          span.className = 'ask-source-pill';
          span.textContent = src;
          pills.appendChild(span);
        });
        spotCard.appendChild(pills);
      }

      sectionEl.appendChild(spotCard);
    });

    cardShell.appendChild(sectionEl);
  });

  if (Array.isArray(data.webSources) && data.webSources.length > 0) {
    const cites = document.createElement('div');
    cites.className = 'ask-web-sources';
    cites.innerHTML = '<span class="ask-web-sources-label">Sources:</span>';
    data.webSources.slice(0, 6).forEach((src) => {
      const safeUrl = toSafeHttpUrl(src.url);
      if (!safeUrl) return;
      const a = document.createElement('a');
      a.className = 'ask-web-link';
      a.href = safeUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = src.title || safeUrl;
      cites.appendChild(a);
    });
    cardShell.appendChild(cites);
  }

  const engineNote = document.createElement('span');
  engineNote.className = 'chat-engine';
  engineNote.style.cssText = 'font:10px "JetBrains Mono",monospace;color:var(--text-muted);';
  engineNote.textContent = data.engine || 'Ask Maps';
  cardShell.appendChild(engineNote);

  wrap.appendChild(cardShell);
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;

  // Plot returned spots with coordinates directly on main map and pan if distant
  const returnedSpotsWithCoords = sections.flatMap((s) => s.places || []).filter(
    (p) => typeof p.latitude === 'number' && typeof p.longitude === 'number'
  );
  if (returnedSpotsWithCoords.length > 0) {
    renderDiscoveredMarkers(returnedSpotsWithCoords);
  }
  const firstWithCoords = returnedSpotsWithCoords[0];
  if (firstWithCoords && map) {
    const center = map.getCenter();
    const dLat = Math.abs(center.lat - firstWithCoords.latitude);
    const dLng = Math.abs(center.lng - firstWithCoords.longitude);
    if (dLat > 0.25 || dLng > 0.25) {
      map.flyTo([firstWithCoords.latitude, firstWithCoords.longitude], 13, { duration: 1.0 });
    }
  }
}

async function handleAskMapsPinAction(spot, btn) {
  if (spot.savedPlaceId) {
    const existing = allPlaces.find((p) => p.id === spot.savedPlaceId);
    if (existing) {
      highlightAndCenterMap(existing);
      openPlaceDetails(existing.id);
    }
    return;
  }

  btn.disabled = true;
  try {
    const res = await fetch('/api/places', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        categoryCode: spot.categoryCode || 'EAT',
        name: spot.name,
        address: spot.area || 'Kuala Lumpur',
        latitude: typeof spot.latitude === 'number' ? spot.latitude : 3.139,
        longitude: typeof spot.longitude === 'number' ? spot.longitude : 101.6869,
        rating: typeof spot.rating === 'number' ? spot.rating : 4.5,
        description: spot.description || spot.googleReviewSnippet || 'Added via Ask Maps web search.',
        imageUrl: (spot.photos && spot.photos[0]) || getFallbackImg(spot.categoryCode),
        cuisineType: spot.cuisineOrType || 'Local Food',
        priceRange: spot.priceRange && spot.priceRange.includes('20–40') ? '$$' : '$',
      }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      spot.savedPlaceId = data.id;
      btn.classList.add('added');
      btn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>';
      btn.title = 'Pinned to SpotGem map!';
      showToast(`Pinned "${spot.name}" to the SpotGem map!`, 'success');
      await loadPlaces();
      await loadStats();
      if (typeof spot.latitude === 'number' && typeof spot.longitude === 'number') {
        map.flyTo([spot.latitude, spot.longitude], 15, { duration: 1.0 });
      }
    } else {
      showToast(data.message || 'Could not pin place.', 'error');
    }
  } catch (err) {
    showToast(`Pin failed: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function sendAiChatMessage() {
  const input = document.getElementById('aiChatInput');
  const drawer = document.getElementById('aiChatDrawer');
  if (!input || !drawer) return;
  const question = input.value.trim();
  if (!question) return;

  if (!drawer.classList.contains('is-open')) toggleAiChatDrawer();

  appendChatMessage('user', question);
  input.value = '';
  const typingBubble = appendChatTyping();

  const lowerQ = question.toLowerCase();
  if (
    /\b(add|pin|create|put|save)\b/.test(lowerQ) &&
    /\b(place|spot|gem|location|map)\b/.test(lowerQ) &&
    !/\b(where|find|recommend|best|any|suggest|show|search|near)\b/.test(lowerQ)
  ) {
    typingBubble?.remove();
    toggleAiChatDrawer();
    openAddModalWithDefaults({ resetCoords: true });
    showToast('Click "Pick on map" or fill in the spot details below.', 'info');
    return;
  }

  try {
    const center = map ? map.getCenter() : { lat: 3.139, lng: 101.6869 };
    const res = await fetch('/api/ai/ask-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, lat: center.lat, lng: center.lng }),
    });
    const data = await res.json();
    typingBubble?.remove();

    if (data.success) {
      const engineLabel = document.getElementById('aiChatEngine');
      if (engineLabel && data.engine) engineLabel.textContent = data.engine;
      appendAskMapsResponse(data);
    } else {
      appendChatMessage('bot', data.errorMessage || 'Could not complete web search.');
    }
  } catch (err) {
    typingBubble?.remove();
    appendChatMessage('bot', `Connection error: ${err.message}. Please try again.`);
  }
}

// -------------------------------------------------------------
// 5. Place Details & Community Reviews Modal
// -------------------------------------------------------------
async function openPlaceDetails(placeId) {
  const place = allPlaces.find((p) => p.id === placeId);
  if (!place) return;
  selectedPlace = place;

  const modalBody = document.getElementById('detailModalBody');
  modalBody.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';
  openModal('detailModal');

  let reviews = [];
  try {
    const res = await fetch(`/api/reviews?placeId=${encodeURIComponent(placeId)}`);
    reviews = await res.json();
  } catch {
    reviews = [];
  }

  let specificDetailsHtml = '';
  if (place.categoryCode === 'GEM') {
    specificDetailsHtml = `
      <div class="category-box">
        <p><b>Discovered by:</b> ${escapeHtml(place.discoveredBy)}</p>
        <p><b>Obscurity index:</b> ${escapeHtml(place.obscurityLevel)} / 10</p>
        <p><b>Atmosphere:</b> ${escapeHtml(place.secretVibe)}</p>
      </div>`;
  } else if (place.categoryCode === 'EAT') {
    specificDetailsHtml = `
      <div class="category-box">
        <p><b>Cuisine:</b> ${escapeHtml(place.cuisineType)}</p>
        <p><b>Price tier:</b> ${escapeHtml(place.priceRange)}</p>
        <p><b>Dietary standard:</b> ${place.isHalal ? 'Halal certified / Muslim friendly' : 'Non-halal'}</p>
        <p><b>Signature item:</b> ${escapeHtml(place.signatureDish)}</p>
      </div>`;
  } else {
    specificDetailsHtml = `
      <div class="category-box">
        <p><b>Focus:</b> ${escapeHtml(place.activityType)}</p>
        <p><b>Free WiFi:</b> ${place.hasFreeWifi ? 'Available' : 'Unavailable'}</p>
        <p><b>Power outlets:</b> ${place.hasPowerSockets ? 'Abundant workstations' : 'Limited'}</p>
        <p><b>Best time to visit:</b> ${escapeHtml(place.bestTimeToVisit)}</p>
      </div>`;
  }

  let reviewsHtml = '';
  if (reviews.length === 0) {
    reviewsHtml = '<p style="color:var(--text-muted);font-size:12px;padding:10px 0;">No community notes yet. Add the first observation below.</p>';
  } else {
    reviewsHtml = reviews.map((r) => {
      const hypeBadge = r.isHypeFlagged
        ? '<div style="background:#fef2f2;border:1px solid #fecaca;color:#dc2626;font-size:11px;padding:4px 8px;border-radius:4px;margin-top:6px;font-weight:500;">Notice: Flagged for promotional marketing hype.</div>'
        : '';
      const sharedUrl = toSafeHttpUrl(r.sourceUrl);
      const sharedLink = sharedUrl
        ? `<a href="${escapeHtml(sharedUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:11px;display:inline-block;margin-top:4px;color:#0e5c38;">Open shared post ↗</a>`
        : '';
      return `
        <div style="border-bottom:1px solid var(--border-hairline);padding:10px 0;">
          <div style="display:flex;justify-content:space-between;align-items:baseline;">
            <strong style="font-size:12px;color:var(--text-primary);">${escapeHtml(r.reviewerName)} <span style="color:var(--text-muted);font-weight:400;font-size:11px;">&bull; via ${escapeHtml(r.sourcePlatform)}</span></strong>
            <span style="font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--text-secondary);">★ ${Number(r.rating).toFixed(1)}</span>
          </div>
          <p style="font-size:12px;color:var(--text-secondary);margin-top:4px;line-height:1.45;">${escapeHtml(r.comment)}</p>
          ${sharedLink}${hypeBadge}
          <span style="font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--text-muted);margin-top:4px;display:block;">${escapeHtml(r.date)}</span>
        </div>`;
    }).join('');
  }

  const fallback = getFallbackImg(place.categoryCode);
  const badgeClass = place.categoryCode === 'GEM' ? 'badge-gem' : place.categoryCode === 'EAT' ? 'badge-eat' : 'badge-han';
  const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${place.latitude},${place.longitude}`)}`;

  modalBody.innerHTML = `
    <div style="display:flex;gap:16px;margin-bottom:16px;flex-wrap:wrap;">
      <img id="detailModalImg" src="${escapeHtml(place.imageUrl || fallback)}" alt="${escapeHtml(place.name)}" referrerpolicy="no-referrer"
           style="width:200px;height:140px;object-fit:cover;border-radius:var(--radius-sm);border:1px solid var(--border-hairline);">
      <div style="flex:1;min-width:220px;">
        <span class="badge ${badgeClass}">${escapeHtml(place.type)}</span>
        <h2 style="font-size:17px;font-weight:700;margin:4px 0 2px;color:var(--text-primary);">${escapeHtml(place.name)}</h2>
        <p style="color:var(--text-muted);font-size:11.5px;">${escapeHtml(place.address)}</p>
        <p style="font-size:12.5px;color:var(--text-secondary);margin:8px 0;line-height:1.45;">${escapeHtml(place.description)}</p>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-family:'JetBrains Mono',monospace;">
          <span style="font-size:12px;font-weight:600;color:var(--text-primary);">★ ${Number(place.rating).toFixed(1)} (${escapeHtml(place.totalReviews)})</span>
          <span class="authenticity-badge" style="font-size:11px;">${escapeHtml(place.authenticityScore)}% verified</span>
          <a href="${dirUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary" style="height:28px;font-size:11px;text-decoration:none;">Directions ↗</a>
        </div>
      </div>
    </div>

    ${specificDetailsHtml}

    <div style="margin-top:14px;">
      <h3 style="font-size:13px;font-weight:700;border-bottom:1px solid var(--border-hairline);padding-bottom:6px;margin-bottom:8px;color:var(--text-primary);">Community reports &amp; field notes</h3>
      <div style="max-height:165px;overflow-y:auto;padding-right:4px;">${reviewsHtml}</div>
    </div>

    <div style="margin-top:12px;">
      <button type="button" class="btn btn-secondary" id="btnReviewInsights">Summarize community notes</button>
      <div class="review-insights-card" id="reviewInsightsResult" style="display:none;" aria-live="polite"></div>
    </div>

    <div style="margin-top:14px;background:var(--bg-subtle);padding:12px 14px;border-radius:var(--radius-sm);border:1px solid var(--border-hairline);">
      <h4 style="font-size:12px;font-weight:700;margin-bottom:8px;color:var(--text-primary);">Submit community note</h4>
      <form id="addReviewForm">
        <div class="form-row">
          <div class="form-group">
            <label>Contributor name</label>
            <input type="text" id="revAuthor" value="${currentUser ? escapeHtml(currentUser.fullName) : ''}" placeholder="e.g. WeiJian_UM" required>
          </div>
          <div class="form-group">
            <label>Rating (1.0 – 5.0)</label>
            <input type="number" step="0.1" min="1.0" max="5.0" id="revRating" value="4.5" required>
          </div>
        </div>
        <div class="form-group">
          <label>Observed quality and authenticity</label>
          <textarea id="revComment" rows="2" placeholder="Note down pricing, wait times, food quality, or working atmosphere..." required></textarea>
        </div>
        <div class="form-group">
          <label for="revSourceLink">Public post or video link (optional)</label>
          <input type="url" id="revSourceLink" placeholder="https://...">
        </div>
        <button type="submit" class="btn btn-primary" style="font-size:12px;height:32px;">Save review</button>
      </form>
    </div>`;

  const detailImg = document.getElementById('detailModalImg');
  detailImg.addEventListener('error', () => {
    if (!detailImg.dataset.fb) { detailImg.dataset.fb = '1'; detailImg.src = fallback; }
  });
  document.getElementById('btnReviewInsights').addEventListener('click', () => runReviewInsights(place.id));
  document.getElementById('addReviewForm').addEventListener('submit', (e) => submitReview(e, place.id));
}

async function runReviewInsights(placeId) {
  const button = document.getElementById('btnReviewInsights');
  const panel = document.getElementById('reviewInsightsResult');
  if (!button || !panel) return;
  button.disabled = true;
  panel.style.display = 'block';
  panel.textContent = 'Summarizing stored community notes...';

  try {
    const res = await fetch('/api/ai/review-insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ placeId }),
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'Could not summarize notes.');

    panel.innerHTML = `
      <h4>Community picture · ${escapeHtml(result.evidenceCount)} note(s) · ${Number(result.averageRating).toFixed(1)}/5</h4>
      <p><strong>Engine:</strong> ${escapeHtml(result.engine)}</p>
      <p><strong>Summary:</strong> ${escapeHtml(result.summary)}</p>
      <p><strong>Strengths:</strong> ${escapeHtml(result.strengths)}</p>
      <p><strong>Watch for:</strong> ${escapeHtml(result.concerns)}</p>
      <p><strong>Best fit:</strong> ${escapeHtml(result.recommendation)}</p>`;
  } catch (err) {
    panel.textContent = `Could not load insights: ${err.message}`;
  } finally {
    button.disabled = false;
  }
}

async function submitReview(e, placeId) {
  e.preventDefault();
  const author = document.getElementById('revAuthor').value.trim();
  const rating = parseFloat(document.getElementById('revRating').value);
  const comment = document.getElementById('revComment').value.trim();
  const sourceLink = document.getElementById('revSourceLink').value.trim();

  try {
    const res = await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        placeId,
        reviewerName: author,
        rating,
        comment,
        sourcePlatform: 'Community',
        sourceLink,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.message || data.error || 'Could not save review.', 'error');
      return;
    }
    showToast('Community review saved!', 'success');
    await loadPlaces();
    await loadAllReviews();
    await loadStats();
    openPlaceDetails(placeId);
  } catch (err) {
    showToast(`Error saving review: ${err.message}`, 'error');
  }
}

// -------------------------------------------------------------
// 6. Auth & Community Drawer
// -------------------------------------------------------------
function setCurrentUser(user) {
  currentUser = user;
  if (user) {
    localStorage.setItem('spotgem-user', JSON.stringify(user));
  } else {
    localStorage.removeItem('spotgem-user');
  }

  const label = document.getElementById('loginBtnLabel');
  const chip = document.getElementById('communityUserChip');
  if (user) {
    if (label) label.textContent = user.fullName.split(' ')[0];
    if (chip) {
      chip.textContent = `✓ ${user.fullName} — verified ${user.roleTitle}`;
      chip.classList.add('logged-in');
    }
  } else {
    if (label) label.textContent = 'Sign up';
    if (chip) {
      chip.textContent = 'Not logged in — sign up or log in to post';
      chip.classList.remove('logged-in');
    }
  }
  renderCommunityProfilePanel();
}

function setAuthTab(mode) {
  const isSignup = mode !== 'login';
  const signupArea = document.getElementById('registerFormArea');
  const loginArea = document.getElementById('loginFormArea');
  const tabSignup = document.getElementById('authTabSignup');
  const tabLogin = document.getElementById('authTabLogin');
  const titleEl = document.getElementById('loginModalTitle');
  if (signupArea) signupArea.style.display = isSignup ? 'block' : 'none';
  if (loginArea) loginArea.style.display = isSignup ? 'none' : 'block';
  if (tabSignup) {
    tabSignup.classList.toggle('active', isSignup);
    tabSignup.setAttribute('aria-selected', String(isSignup));
  }
  if (tabLogin) {
    tabLogin.classList.toggle('active', !isSignup);
    tabLogin.setAttribute('aria-selected', String(!isSignup));
  }
  if (titleEl) titleEl.textContent = isSignup ? 'Create your SpotGem profile' : 'Log in to SpotGem';
}

function renderCommunityProfilePanel() {
  const panel = document.getElementById('cmProfilePanel');
  if (!panel) return;
  if (!currentUser) {
    panel.innerHTML = `
      <div class="cm-profile-head">
        <div class="post-avatar">?</div>
        <div>
          <div class="post-author">Guest explorer</div>
          <div class="cm-profile-meta">Sign up or log in to post field notes, live queue updates, and questions.</div>
        </div>
      </div>
      <div class="cm-profile-actions">
        <button type="button" class="btn btn-primary" id="cmProfileLoginBtn">Sign up / Log in</button>
      </div>`;
    document.getElementById('cmProfileLoginBtn')?.addEventListener('click', () => {
      setAuthTab('signup');
      openModal('loginModal');
    });
    return;
  }

  const initials = (currentUser.fullName || 'U').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  panel.innerHTML = `
    <div class="cm-profile-head">
      <div class="post-avatar">${escapeHtml(initials)}</div>
      <div>
        <div class="post-author">${escapeHtml(currentUser.fullName)} <span class="verified-badge">✓</span></div>
        <div class="cm-profile-meta">@${escapeHtml(currentUser.username)} · ${escapeHtml(currentUser.roleTitle)}</div>
      </div>
    </div>
    <div class="cm-profile-actions">
      <button type="button" class="btn btn-secondary" id="cmProfileShareBtn">Share a visit</button>
      <button type="button" class="btn btn-ghost" id="cmProfileLogoutBtn">Log out</button>
    </div>`;
  document.getElementById('cmProfileShareBtn')?.addEventListener('click', () => setCommunityTab('share'));
  document.getElementById('cmProfileLogoutBtn')?.addEventListener('click', () => {
    setCurrentUser(null);
    showToast('Logged out of SpotGem.', 'info');
  });
}

function setCommunityTab(tabName) {
  const tabs = {
    fieldNotes: document.getElementById('cmTabFieldNotes'),
    share: document.getElementById('cmTabShare'),
    profile: document.getElementById('cmTabProfile'),
  };
  Object.entries(tabs).forEach(([key, el]) => {
    if (el) el.classList.toggle('active', key === tabName);
  });

  const composer = document.getElementById('communityCompose');
  const profilePanel = document.getElementById('cmProfilePanel');
  const filterBar = document.getElementById('cmFilterBar');

  if (tabName === 'share') {
    if (composer) composer.style.display = 'block';
    if (profilePanel) profilePanel.style.display = 'none';
    if (filterBar) filterBar.style.display = 'flex';
    document.getElementById('communityPostBody')?.focus();
  } else if (tabName === 'profile') {
    if (composer) composer.style.display = 'none';
    if (profilePanel) {
      renderCommunityProfilePanel();
      profilePanel.style.display = 'block';
    }
    if (filterBar) filterBar.style.display = 'flex';
  } else {
    if (composer) composer.style.display = 'none';
    if (profilePanel) profilePanel.style.display = 'none';
    if (filterBar) filterBar.style.display = 'flex';
  }
}

async function doLogin() {
  const resultBox = document.getElementById('loginResult');
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  resultBox.style.display = 'block';
  resultBox.classList.remove('error');
  resultBox.textContent = 'Logging in...';
  try {
    const res = await fetch('/api/users/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (data.success) {
      setCurrentUser(data.user);
      resultBox.textContent = `Welcome back, ${data.user.fullName}!`;
      showToast(`Signed in as ${data.user.fullName}`, 'success');
      setTimeout(() => closeModal('loginModal'), 500);
    } else {
      resultBox.classList.add('error');
      resultBox.textContent = data.message || 'Login failed.';
    }
  } catch (err) {
    resultBox.classList.add('error');
    resultBox.textContent = `Login error: ${err.message}`;
  }
}

async function doRegister() {
  const resultBox = document.getElementById('registerResult');
  resultBox.style.display = 'block';
  resultBox.classList.remove('error');
  resultBox.textContent = 'Creating your profile...';
  try {
    const res = await fetch('/api/users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: document.getElementById('regUsername').value.trim(),
        password: document.getElementById('regPassword').value,
        fullName: document.getElementById('regFullName').value.trim(),
        email: document.getElementById('regEmail').value.trim(),
      }),
    });
    const data = await res.json();
    if (data.success) {
      setCurrentUser(data.user);
      resultBox.textContent = 'Profile created — you are now logged in!';
      showToast(`Welcome to SpotGem, ${data.user.fullName}!`, 'success');
      setTimeout(() => closeModal('loginModal'), 500);
    } else {
      resultBox.classList.add('error');
      resultBox.textContent = data.message || 'Registration failed.';
    }
  } catch (err) {
    resultBox.classList.add('error');
    resultBox.textContent = `Registration error: ${err.message}`;
  }
}

function toggleCommunityDrawer() {
  const drawer = document.getElementById('communityDrawer');
  if (!drawer) return;
  const willOpen = !drawer.classList.contains('is-open');
  if (willOpen) closeRightDrawers('community');
  drawer.classList.toggle('is-open', willOpen);
  drawer.setAttribute('aria-hidden', String(!willOpen));
  if (willOpen) loadCommunityFeed();
}

async function loadCommunityFeed() {
  const feed = document.getElementById('communityFeed');
  if (!feed) return;
  feed.innerHTML = '<div class="community-empty">Loading community field notes...</div>';
  try {
    const res = await fetch('/api/community');
    const posts = await res.json();
    if (!Array.isArray(posts)) {
      feed.innerHTML = '<div class="community-empty">Could not load feed.</div>';
      return;
    }
    const visible = communityFeedFilter === 'ALL' ? posts : posts.filter((p) => p.type === communityFeedFilter);
    if (visible.length === 0) {
      feed.innerHTML = '<div class="community-empty">No field notes in this filter yet. Tap "Share a visit" to post one!</div>';
      return;
    }
    feed.innerHTML = '';
    visible.forEach((post) => feed.appendChild(buildCommunityPostCard(post)));
  } catch (err) {
    feed.innerHTML = `<div class="community-empty">Could not load feed: ${escapeHtml(err.message)}</div>`;
  }
}

function buildCommunityPostCard(post) {
  const card = document.createElement('article');
  card.className = `community-post${post.isLiveUpdate ? ' live' : ''}${post.type === 'QUESTION' ? ' question' : ''}`;

  const typeLabels = { REVIEW: 'Trip story', LIVE: 'Live now', QUESTION: '? Question', PHOTO: '☆ Review' };
  const tagLabel = post.isLiveUpdate
    ? '<span class="live-pulse"></span>Live now'
    : (typeLabels[post.type] || post.type);

  const initials = (post.authorFullName || 'U').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const head = document.createElement('div');
  head.className = 'post-head';
  head.innerHTML = `
    <div class="post-avatar">${escapeHtml(initials)}</div>
    <div>
      <div class="post-author">${escapeHtml(post.authorFullName)}${post.verified ? '<span class="verified-badge" title="Verified member">✓</span>' : ''}</div>
      <div class="post-meta">${escapeHtml(post.createdAt)}${post.authorRole ? ' · ' + escapeHtml(post.authorRole) : ''}</div>
    </div>
    <span class="post-type-tag ${escapeHtml(post.type)}">${tagLabel}</span>`;
  card.appendChild(head);

  if (post.mediaUrl) {
    const img = document.createElement('img');
    img.className = 'post-media';
    img.src = post.mediaUrl;
    img.alt = post.placeName || 'Community shared photo';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      if (!img.dataset.fb) {
        img.dataset.fb = '1';
        img.src = '/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg';
      }
    });
    card.appendChild(img);
  }

  if (post.placeName) {
    const placeDiv = document.createElement('div');
    placeDiv.className = 'post-place';
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = `${post.placeName} ↗`;
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const target =
        allPlaces.find((p) => p.id === post.placeId) ||
        allPlaces.find((p) => p.name.toLowerCase().includes(post.placeName.toLowerCase()));
      if (target) {
        highlightAndCenterMap(target);
        openPlaceDetails(target.id);
      } else {
        openAskMapsWithQuery(`${post.placeName} Kuala Lumpur`);
      }
    });
    placeDiv.appendChild(link);
    card.appendChild(placeDiv);
  }

  const body = document.createElement('div');
  body.className = 'post-body';
  body.textContent = post.body;
  card.appendChild(body);

  const foot = document.createElement('div');
  foot.className = 'post-foot';
  const likeBtn = document.createElement('button');
  likeBtn.type = 'button';
  likeBtn.className = 'post-action';
  likeBtn.innerHTML = `♥ <span>${post.likes}</span>`;
  likeBtn.addEventListener('click', async () => {
    if (likeBtn.classList.contains('liked')) return;
    likeBtn.classList.add('liked');
    try {
      const res = await fetch('/api/community/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: post.id }),
      });
      const data = await res.json();
      if (data.success) likeBtn.querySelector('span').textContent = String(data.likes);
    } catch {
      likeBtn.querySelector('span').textContent = String((post.likes || 0) + 1);
    }
  });
  foot.appendChild(likeBtn);
  card.appendChild(foot);

  const conversationWrap = document.createElement('div');
  conversationWrap.className = 'open-conversation-area';
  conversationWrap.style.display = 'none';

  if (post.replyCount > 0 && Array.isArray(post.replies)) {
    const replies = document.createElement('div');
    replies.className = 'post-replies';
    post.replies.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'community-reply';
      const rInit = (r.author || 'G').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
      row.innerHTML = `
        <div class="reply-avatar">${escapeHtml(rInit)}</div>
        <div class="reply-content">
          <div class="reply-author">${escapeHtml(r.author)}</div>
          <div class="reply-body">${escapeHtml(r.body)}</div>
        </div>`;
      replies.appendChild(row);
    });
    conversationWrap.appendChild(replies);
  }

  const compose = document.createElement('div');
  compose.className = 'reply-compose';
  const replyInput = document.createElement('input');
  replyInput.type = 'text';
  replyInput.placeholder = post.type === 'QUESTION' ? 'Answer this local question...' : 'Write a reply...';
  const replyBtn = document.createElement('button');
  replyBtn.type = 'button';
  replyBtn.className = 'btn btn-secondary';
  replyBtn.textContent = 'Reply';
  replyBtn.addEventListener('click', async () => {
    const text = replyInput.value.trim();
    if (!text) return;
    const authorName = currentUser ? currentUser.fullName : 'Guest Explorer';
    try {
      const res = await fetch('/api/community/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: post.id, author: authorName, body: text }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Reply added!', 'success');
        await loadCommunityFeed();
      } else {
        showToast(data.message || 'Reply failed.', 'error');
      }
    } catch (err) {
      showToast(`Reply error: ${err.message}`, 'error');
    }
  });
  compose.appendChild(replyInput);
  compose.appendChild(replyBtn);
  conversationWrap.appendChild(compose);

  const openConv = document.createElement('button');
  openConv.type = 'button';
  openConv.className = 'open-conversation';
  const replyCountTxt = post.replyCount > 0 ? ` (${post.replyCount})` : '';
  openConv.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
    <span>Open conversation${replyCountTxt}</span>`;
  openConv.addEventListener('click', () => {
    const shown = conversationWrap.style.display !== 'none';
    conversationWrap.style.display = shown ? 'none' : 'block';
    openConv.classList.toggle('is-open', !shown);
  });

  card.appendChild(openConv);
  card.appendChild(conversationWrap);
  return card;
}

async function createCommunityPost() {
  const bodyEl = document.getElementById('communityPostBody');
  const mediaEl = document.getElementById('communityPostMedia');
  const placeSel = document.getElementById('communityPlaceSelect');
  const body = bodyEl.value.trim();

  if (!body) {
    showToast('Write your field note or question first.', 'error');
    return;
  }
  if (!currentUser) {
    showToast('Please log in to share a community field note.', 'info');
    openModal('loginModal');
    return;
  }

  const placeId = placeSel ? placeSel.value : '';
  const selectedSpot = allPlaces.find((p) => p.id === placeId);

  try {
    const res = await fetch('/api/community', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: currentUser.username,
        type: communityPostType,
        placeId,
        placeName: selectedSpot ? selectedSpot.name : '',
        body,
        mediaUrl: mediaEl.value.trim(),
        isLiveUpdate: communityPostType === 'LIVE',
      }),
    });
    const data = await res.json();
    if (data.success) {
      bodyEl.value = '';
      mediaEl.value = '';
      if (placeSel) placeSel.value = '';
      const presetSel = document.getElementById('communityPhotoPreset');
      if (presetSel) presetSel.value = '';
      showToast('Posted to SpotGem community!', 'success');
      setCommunityTab('fieldNotes');
      loadCommunityFeed();
    } else {
      showToast(data.message || 'Could not publish post.', 'error');
    }
  } catch (err) {
    showToast(`Post failed: ${err.message}`, 'error');
  }
}

// -------------------------------------------------------------
// 7. Social Link Scanner, Hype Check & Spot Extraction
// -------------------------------------------------------------
async function fetchWithTimeout(url, options = {}, timeoutMs = 18000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function openAddModalWithDefaults(prefill = {}) {
  const catEl = document.getElementById('newCategory');
  const nameEl = document.getElementById('newName');
  const addrEl = document.getElementById('newAddress');
  const descEl = document.getElementById('newDesc');
  const imgEl = document.getElementById('newImageUrl');
  const latEl = document.getElementById('newLat');
  const lngEl = document.getElementById('newLng');
  const pickBtn = document.getElementById('btnPickOnMap');
  const pickerText = document.getElementById('locationPickerText');

  const cat = prefill.categoryCode || (catEl ? catEl.value : 'GEM') || 'GEM';
  if (catEl) catEl.value = cat;
  updateCategorySpecificFields(cat);

  if (prefill.name !== undefined && nameEl) nameEl.value = prefill.name;
  if (prefill.address !== undefined && addrEl) addrEl.value = prefill.address;
  if (prefill.description !== undefined && descEl) descEl.value = prefill.description;
  if (prefill.imageUrl !== undefined && imgEl) imgEl.value = prefill.imageUrl;

  if (pickBtn) {
    pickBtn.dataset.armed = 'false';
    pickBtn.textContent = 'Pick on map';
  }
  document.getElementById('locationPicker')?.classList.remove('picking');

  const hasPrefillCoords = Number.isFinite(Number(prefill.latitude)) && Number.isFinite(Number(prefill.longitude)) &&
    (Math.abs(Number(prefill.latitude)) > 0.001 || Math.abs(Number(prefill.longitude)) > 0.001);

  if (hasPrefillCoords) {
    const latStr = Number(prefill.latitude).toFixed(5);
    const lngStr = Number(prefill.longitude).toFixed(5);
    if (latEl) latEl.value = latStr;
    if (lngEl) lngEl.value = lngStr;
    if (pickerText) {
      pickerText.textContent = `Location set: ${latStr}, ${lngStr}${prefill.coordLabel ? ` (${prefill.coordLabel})` : ''}`;
      pickerText.parentElement?.classList.add('has-location');
    }
  } else if (map) {
    const center = map.getCenter();
    if (latEl && (!latEl.value || !Number.isFinite(parseFloat(latEl.value)) || prefill.resetCoords)) {
      latEl.value = center.lat.toFixed(5);
    }
    if (lngEl && (!lngEl.value || !Number.isFinite(parseFloat(lngEl.value)) || prefill.resetCoords)) {
      lngEl.value = center.lng.toFixed(5);
    }
    if (pickerText && prefill.resetCoords) {
      pickerText.textContent = `Using map center (${latEl?.value}, ${lngEl?.value}) — or click "Pick on map"`;
      pickerText.parentElement?.classList.remove('has-location');
    }
  }

  openModal('addModal');
}

async function scanSocialLink(url) {
  if (!url || !url.trim()) return null;
  const badge = document.getElementById('scannedLinkBadge');
  const textArea = document.getElementById('aiRawText');
  const scanBtn = document.getElementById('btnScanLink');

  if (badge) {
    badge.style.display = 'block';
    badge.innerHTML = '<div style="display:flex;align-items:center;gap:8px;"><div class="spinner" style="width:14px;height:14px;"></div><span style="font-size:12px;color:var(--text-secondary);">Scanning link details...</span></div>';
  }
  if (scanBtn) {
    scanBtn.disabled = true;
    scanBtn.textContent = 'Scanning...';
  }

  try {
    const res = await fetchWithTimeout('/api/social/scan-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url.trim() }),
    }, 15000);
    const data = await res.json();

    if (data.success) {
      let combined = '';
      if (data.title) combined += `[${data.platform}] ${data.title}\n\n`;
      if (data.captionAndContent && data.captionAndContent !== data.title) combined += `${data.captionAndContent}\n\n`;
      if (Array.isArray(data.comments) && data.comments.length > 0) {
        combined += '--- Community Notes ---\n';
        data.comments.forEach((c, idx) => { combined += `Note #${idx + 1}: ${c}\n`; });
      }
      if (combined.trim() && textArea) textArea.value = combined.trim();

      if (badge) {
        badge.innerHTML = `
          <strong style="color:#15803d;font-size:12px;">Read public ${escapeHtml(data.platform)} details</strong>
          ${data.author ? `<span style="font-size:11px;color:var(--text-muted);"> · @${escapeHtml(data.author)}</span>` : ''}
          <p style="font-size:11px;color:var(--text-secondary);margin-top:2px;">${escapeHtml(data.title || data.captionAndContent || data.resolvedUrl)}</p>`;
      }
      return data;
    }
    if (badge) {
      badge.innerHTML = `<span style="color:var(--semantic-red);font-size:12px;">Notice: ${escapeHtml(data.errorMessage || 'Unable to parse URL automatically — paste caption or click Extract & fill spot to open the form.')}</span>`;
    }
    return data;
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'Link scan timed out.' : err.message;
    if (badge) {
      badge.innerHTML = `<span style="color:var(--semantic-red);font-size:12px;">Connection error: ${escapeHtml(msg)}</span>`;
    }
    return null;
  } finally {
    if (scanBtn) {
      scanBtn.disabled = false;
      scanBtn.textContent = 'Scan link';
    }
  }
}

async function runAiHypeAnalysis() {
  const url = document.getElementById('aiSourceUrl')?.value.trim() || '';
  let text = document.getElementById('aiRawText')?.value.trim() || '';
  const btn = document.getElementById('btnRunAiAnalysis');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Analyzing...';
  }

  try {
    if (!text && url) {
      await scanSocialLink(url);
      text = document.getElementById('aiRawText')?.value.trim() || '';
    }
    if (!text && !url) {
      showToast('Enter a social media link or paste caption/reviews first.', 'error');
      return;
    }

    const resultCard = document.getElementById('aiResultCard');
    if (resultCard) {
      resultCard.style.display = 'block';
      resultCard.innerHTML = '<div class="spinner"></div><p style="font-size:12px;margin-top:6px;">Auditing content for marketing hype...</p>';
    }

    const res = await fetchWithTimeout('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, url }),
    }, 20000);
    const result = await res.json();
    const tagsHtml = (result.detectedKeywords || []).map((k) => `<span class="ai-tag">${escapeHtml(k)}</span>`).join('');

    if (resultCard) {
      resultCard.innerHTML = `
        <div style="margin-bottom:8px;display:flex;justify-content:space-between;font-family:'JetBrains Mono',monospace;">
          <span style="font-size:11px;color:var(--text-secondary);">Engine: ${escapeHtml(result.engineUsed || 'SpotGem AI')}</span>
          <span style="font-size:11px;color:var(--text-muted);">Sentiment: ${result.sentimentScore > 0 ? '+' : ''}${escapeHtml(result.sentimentScore)}</span>
        </div>
        <div class="ai-meter-row" style="font-family:'JetBrains Mono',monospace;">
          <strong style="font-size:12px;">Hype index</strong>
          <span style="font-size:12px;font-weight:700;color:${result.isHypeFlagged ? 'var(--semantic-red)' : 'var(--semantic-green)'};">${escapeHtml(result.hypeIndex)} / 100 · ${escapeHtml(result.riskLevel)}</span>
        </div>
        <div class="ai-hype-bar-wrapper"><div class="ai-hype-bar-fill" style="width:${Number(result.hypeIndex)}%;background-color:${result.isHypeFlagged ? 'var(--semantic-red)' : 'var(--accent)'};"></div></div>
        <div style="background:var(--bg-surface);border:1px solid var(--border-hairline);border-radius:var(--radius-sm);padding:12px;margin-top:8px;">
          <h4 style="font-size:12px;color:${result.isHypeFlagged ? 'var(--semantic-red)' : 'var(--text-primary)'};">${escapeHtml(result.verdictTitle)}</h4>
          <p style="font-size:12px;color:var(--text-secondary);margin-top:4px;line-height:1.4;">${escapeHtml(result.explanation)}</p>
          <p style="font-size:11px;color:var(--text-primary);font-weight:600;margin-top:8px;border-top:1px solid var(--border-hairline);padding-top:6px;">Recommendation: ${escapeHtml(result.recommendedAction)}</p>
        </div>
        <div style="margin-top:8px;">${tagsHtml || '<span style="font-size:11px;color:var(--text-muted);">No aggressive hype markers detected.</span>'}</div>`;
    }
  } catch (err) {
    const resultCard = document.getElementById('aiResultCard');
    if (resultCard) resultCard.innerHTML = `<span style="color:var(--semantic-red);">Error: ${escapeHtml(err.message)}</span>`;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Run authenticity analysis';
    }
  }
}

async function runAiSpotExtraction() {
  const url = document.getElementById('aiSourceUrl')?.value.trim() || '';
  let text = document.getElementById('aiRawText')?.value.trim() || '';
  const btn = document.getElementById('btnRunAiExtract');
  const badge = document.getElementById('scannedLinkBadge');

  if (!text && !url) {
    showToast('Enter a link or paste post details first.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Extracting...';
  }
  if (badge) {
    badge.style.display = 'block';
    badge.innerHTML = '<div style="display:flex;align-items:center;gap:8px;"><div class="spinner" style="width:14px;height:14px;"></div><span style="font-size:12px;color:var(--text-secondary);">Extracting spot details &amp; matching map coordinates...</span></div>';
  }

  let scannedMeta = null;
  try {
    if (!text && url) {
      scannedMeta = await scanSocialLink(url);
      text = document.getElementById('aiRawText')?.value.trim() || '';
    }

    const res = await fetchWithTimeout('/api/ai/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, url }),
    }, 15000);
    const data = await res.json();

    closeModal('aiModal');
    if (data.success) {
      openAddModalWithDefaults({
        categoryCode: data.categoryCode || 'GEM',
        name: data.suggestedName || scannedMeta?.title || '',
        address: data.resolvedAddress || data.locationHint || '',
        description: text || data.rawText || (url ? `Shared from ${url}` : ''),
        imageUrl: scannedMeta?.thumbnailUrl || data.thumbnailUrl || '',
        latitude: data.latitude,
        longitude: data.longitude,
        coordLabel: Number.isFinite(Number(data.latitude)) ? 'matched location' : undefined,
        resetCoords: !Number.isFinite(Number(data.latitude)),
      });
      showToast(`Extracted "${data.suggestedName || 'spot'}" — review and save to directory.`, 'success');
    } else {
      openAddModalWithDefaults({
        categoryCode: 'GEM',
        name: scannedMeta?.title || '',
        address: '',
        description: text || (url ? `Shared from ${url}` : ''),
        imageUrl: scannedMeta?.thumbnailUrl || '',
        resetCoords: true,
      });
      showToast('Opened Add Place form — fill in the spot name and click Save to directory.', 'info');
    }
  } catch (err) {
    closeModal('aiModal');
    openAddModalWithDefaults({
      categoryCode: 'GEM',
      name: scannedMeta?.title || '',
      address: '',
      description: text || (url ? `Shared from ${url}` : ''),
      resetCoords: true,
    });
    showToast(`Opened spot form (${err.name === 'AbortError' ? 'extraction timed out' : err.message}).`, 'info');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Extract & fill spot';
    }
  }
}

async function importVerifiedPin() {
  const url = document.getElementById('aiSourceUrl')?.value.trim() || '';
  const rawText = document.getElementById('aiRawText')?.value.trim() || '';
  const badge = document.getElementById('scannedLinkBadge');
  const btn = document.getElementById('btnImportPin');

  if (!url) {
    if (rawText) {
      await runAiSpotExtraction();
      return;
    }
    showToast('Paste a Google Maps, Reddit, TikTok, or article URL first.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Importing...';
  }
  if (badge) {
    badge.style.display = 'block';
    badge.innerHTML = '<div style="display:flex;align-items:center;gap:8px;"><div class="spinner" style="width:14px;height:14px;"></div><span style="font-size:12px;color:var(--text-secondary);">Resolving link &amp; checking coordinates...</span></div>';
  }

  try {
    const res = await fetchWithTimeout('/api/import/pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }, 20000);
    const data = await res.json();

    if (data.pinCreated) {
      if (badge) {
        badge.innerHTML = `<div style="font-size:12px;color:#15803d;font-weight:700;">Verified pin created: ${escapeHtml(data.pinId)}</div><div style="font-size:11px;color:var(--text-secondary);margin-top:2px;">Coordinates: ${escapeHtml(data.latitude)}, ${escapeHtml(data.longitude)}</div>`;
      }
      showToast(`Added "${data.title || data.pinId}" to the SpotGem map!`, 'success');
      closeModal('aiModal');
      await loadPlaces();
      await loadStats();
      if (map && Number.isFinite(Number(data.latitude)) && Number.isFinite(Number(data.longitude))) {
        map.flyTo([Number(data.latitude), Number(data.longitude)], 15, { duration: 1.0 });
      }
      return;
    }

    // No reliable auto-coordinates (or platform restricts scraping): smoothly open Add Place prefilled!
    const ext = data.extractedSpot || {};
    const matchedLat = data.hasReliableCoords ? data.latitude : ext.latitude;
    const matchedLng = data.hasReliableCoords ? data.longitude : ext.longitude;
    const hasCoords = Number.isFinite(Number(matchedLat)) && Number.isFinite(Number(matchedLng)) && (Math.abs(Number(matchedLat)) > 0.001 || Math.abs(Number(matchedLng)) > 0.001);
    if (data.success || ext.suggestedName || rawText) {
      closeModal('aiModal');
      openAddModalWithDefaults({
        categoryCode: ext.categoryCode || 'GEM',
        name: ext.suggestedName || data.title || '',
        address: ext.resolvedAddress || ext.locationHint || '',
        description: rawText || data.description || data.title || `Imported from ${url}`,
        imageUrl: data.thumbnailUrl || ext.thumbnailUrl || '',
        latitude: hasCoords ? matchedLat : undefined,
        longitude: hasCoords ? matchedLng : undefined,
        coordLabel: hasCoords ? (data.hasReliableCoords ? 'verified link' : 'matched location') : undefined,
        resetCoords: !hasCoords,
      });
      showToast(
        data.pinError
          ? `${data.pinError} — edit details and save.`
          : hasCoords
            ? 'Location matched! Review details and click Save to directory.'
            : 'Link loaded! Click the map or keep center pin, then click Save to directory.',
        'info'
      );
      return;
    }

    if (badge) {
      badge.innerHTML = `
        <div style="font-size:12px;color:var(--semantic-red);margin-bottom:8px;">${escapeHtml(data.errorMessage || 'Could not auto-read this link.')}</div>
        <button type="button" class="btn btn-secondary" id="btnManualFromLink" style="font-size:11.5px;height:30px;">Open Add Place form with this link &rarr;</button>`;
      document.getElementById('btnManualFromLink')?.addEventListener('click', () => {
        closeModal('aiModal');
        openAddModalWithDefaults({
          categoryCode: 'GEM',
          name: '',
          address: '',
          description: rawText || `Source link: ${url}`,
          resetCoords: true,
        });
      });
    }
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'Import timed out — try Extract & fill spot.' : err.message;
    if (badge) {
      badge.innerHTML = `<span style="color:var(--semantic-red);font-size:12px;">Import error: ${escapeHtml(msg)}</span>`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Import as verified pin';
    }
  }
}

// -------------------------------------------------------------
// 8. Add Place Form & Weather-Aware Trip Planner
// -------------------------------------------------------------
function updateCategorySpecificFields(cat) {
  const container = document.getElementById('categorySpecificFields');
  if (!container) return;
  if (cat === 'GEM') {
    container.innerHTML = `
      <div class="form-row">
        <div class="form-group"><label>Discovered By</label><input type="text" id="gemDiscoverer" value="Student_Spotter"></div>
        <div class="form-group"><label>Obscurity Level (1-10)</label><input type="number" id="gemObscurity" min="1" max="10" value="8"></div>
      </div>
      <div class="form-group"><label>Secret Vibe</label><input type="text" id="gemVibe" placeholder="e.g. Quiet Vinyl & Matcha Loft"></div>`;
  } else if (cat === 'EAT') {
    container.innerHTML = `
      <div class="form-row">
        <div class="form-group"><label>Cuisine Type</label><input type="text" id="eatCuisine" placeholder="e.g. Padang / Mamak / Cafe"></div>
        <div class="form-group"><label>Price Range</label>
          <select id="eatPrice"><option value="$">$ (Budget &lt; RM15)</option><option value="$$">$$ (RM15-RM35)</option><option value="$$$">$$$ (&gt; RM35)</option></select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Halal Status</label><select id="eatHalal"><option value="true">Halal / Muslim Friendly</option><option value="false">Non-Halal</option></select></div>
        <div class="form-group"><label>Signature Must-Try Dish</label><input type="text" id="eatDish" placeholder="e.g. Ayam Goreng Berempah"></div>
      </div>`;
  } else {
    container.innerHTML = `
      <div class="form-row">
        <div class="form-group"><label>Activity Focus</label><input type="text" id="hanActivity" placeholder="e.g. Study, Hiking, Thrift"></div>
        <div class="form-group"><label>Best Time to Visit</label><input type="text" id="hanBestTime" placeholder="e.g. Weekday Afternoons"></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Free WiFi?</label><select id="hanWifi"><option value="true">Yes</option><option value="false">No</option></select></div>
        <div class="form-group"><label>Power Sockets?</label><select id="hanSockets"><option value="true">Yes</option><option value="false">No</option></select></div>
      </div>`;
  }
}

async function loadPlannerDestinations(preferredPlaceId) {
  const select = document.getElementById('tripDestination');
  if (!select) return;
  const previous = preferredPlaceId || select.value;
  select.innerHTML = '<option value="">Loading places...</option>';
  try {
    const res = await fetch('/api/places?category=ALL&search=&minRating=0');
    plannerPlaces = await res.json();
    select.innerHTML = '';
    plannerPlaces.forEach((p) => select.add(new Option(`${p.name} — ${p.address}`, p.id)));
    if (previous && plannerPlaces.some((p) => p.id === previous)) select.value = previous;
  } catch (err) {
    select.innerHTML = '<option value="">Could not load places</option>';
    document.getElementById('tripPlannerResult').textContent = `Could not load destinations: ${err.message}`;
  }
}

async function useCurrentLocationForTrip() {
  const btn = document.getElementById('btnUseCurrentLocation');
  if (btn) btn.disabled = true;
  try {
    const loc = await detectCurrentPosition();
    setUserLocationPin(loc.lat, loc.lng, loc.source, loc.city);
    if (loc.source === 'gps') {
      showToast('Updated starting coordinates to your current GPS location.', 'success');
    } else {
      showToast(`Set starting coordinates near ${loc.city || 'your area'} (via IP fallback).`, 'info');
    }
  } catch (err) {
    showToast(err.message || 'Could not detect your location. Enter coordinates manually.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function buildTripPlan() {
  const panel = document.getElementById('tripPlannerResult');
  const button = document.getElementById('btnBuildTripPlan');
  const originLat = parseFloat(document.getElementById('tripOriginLat').value);
  const originLng = parseFloat(document.getElementById('tripOriginLng').value);
  const destinationId = document.getElementById('tripDestination').value;
  const destination = plannerPlaces.find((p) => p.id === destinationId);
  const preference = document.getElementById('tripPreference').value;
  const preferShade = document.getElementById('tripPreferShade').checked;

  if (!Number.isFinite(originLat) || !Number.isFinite(originLng) || !destination) {
    panel.textContent = 'Choose a valid origin and destination first.';
    return;
  }

  button.disabled = true;
  panel.textContent = 'Checking destination forecast...';
  let forecast = null;
  try {
    const res = await fetch(`/api/weather?lat=${encodeURIComponent(destination.latitude)}&lon=${encodeURIComponent(destination.longitude)}`);
    forecast = await res.json();
  } catch {
    forecast = { available: false, message: 'Weather unavailable.' };
  }
  button.disabled = false;

  const dLat = ((destination.latitude - originLat) * Math.PI) / 180;
  const dLon = ((destination.longitude - originLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((originLat * Math.PI) / 180) * Math.cos((destination.latitude * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  const distance = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  const rainRisk = forecast?.available && (forecast.rainNowMm >= 0.2 || forecast.rainChanceNext6Hours >= 40);
  const heatRisk = forecast?.available && forecast.feelsLikeC >= 33;
  let recommendedMode = preference === 'fastest' || preference === 'avoid-walking' ? 'driving' : preference;
  if ((rainRisk || heatRisk) && preference === 'walking') recommendedMode = 'transit';

  const modeLabel = (m) => (m === 'transit' ? 'Public transport' : m === 'walking' ? 'Walking' : 'Driving directions');
  const makeLink = (label, mode) => {
    const aEl = document.createElement('a');
    aEl.href = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${originLat},${originLng}`)}&destination=${encodeURIComponent(`${destination.latitude},${destination.longitude}`)}&travelmode=${mode}`;
    aEl.target = '_blank';
    aEl.rel = 'noopener noreferrer';
    aEl.textContent = label;
    return aEl;
  };

  panel.innerHTML = '';
  const h = document.createElement('h3');
  h.textContent = `Trip to ${destination.name}`;
  panel.appendChild(h);

  const p1 = document.createElement('p');
  p1.textContent = `Direct distance: ~${distance.toFixed(1)} km. Recommended mode: ${modeLabel(recommendedMode)}.`;
  panel.appendChild(p1);

  const p2 = document.createElement('p');
  p2.textContent = forecast?.available
    ? `Forecast: ${forecast.condition}, ${forecast.temperatureC.toFixed(1)}°C (feels like ${forecast.feelsLikeC.toFixed(1)}°C), rain chance ${forecast.rainChanceNext6Hours}%. ${forecast.advice}`
    : (forecast?.message || 'Weather forecast unavailable.');
  panel.appendChild(p2);

  if (preferShade) {
    const p3 = document.createElement('p');
    p3.textContent = 'Tip: Check covered LRT/MRT pedestrian linkways near the destination.';
    panel.appendChild(p3);
  }

  const row = document.createElement('div');
  row.className = 'trip-route-links';
  row.appendChild(makeLink(`Open ${modeLabel(recommendedMode)} in Google Maps`, recommendedMode));
  ['transit', 'walking', 'driving']
    .filter((m) => m !== recommendedMode)
    .forEach((m) => row.appendChild(makeLink(modeLabel(m), m)));
  panel.appendChild(row);
}

async function runExceptionTest(type) {
  const term = document.getElementById('terminalOutput');
  term.textContent = `>>> Dispatching validation trigger: ${type}...\n`;
  try {
    const res = await fetch(`/api/demo-exception?type=${encodeURIComponent(type)}`);
    const data = await res.json();
    term.textContent += `[HTTP ${res.status}]\n${JSON.stringify(data, null, 2)}`;
  } catch (err) {
    term.textContent += `Error: ${err.message}`;
  }
}

// -------------------------------------------------------------
// 9. Event Bindings
// -------------------------------------------------------------
function bindEvents() {
  const sidebar = document.querySelector('.sidebar');
  const sidebarContent = document.getElementById('sidebarContent');
  const sidebarToggle = document.getElementById('sidebarToggle');
  if (sidebar && sidebarContent && sidebarToggle) {
    const setSidebarCollapsed = (collapsed) => {
      sidebar.classList.toggle('is-collapsed', collapsed);
      document.body.classList.toggle('sidebar-collapsed', collapsed);
      sidebarContent.setAttribute('aria-hidden', String(collapsed));
      sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
      sidebarToggle.querySelector('span').textContent = collapsed ? '<' : '>';
    };
    sidebarToggle.addEventListener('click', () => {
      setSidebarCollapsed(!sidebar.classList.contains('is-collapsed'));
    });
  }

  document.getElementById('mapZoomIn')?.addEventListener('click', () => map.zoomIn());
  document.getElementById('mapZoomOut')?.addEventListener('click', () => map.zoomOut());
  document.getElementById('mapLocateBtn')?.addEventListener('click', locateUserOnMap);

  document.querySelectorAll('.category-pills .pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.category-pills .pill').forEach((p) => {
        p.classList.remove('active');
        p.setAttribute('aria-pressed', 'false');
      });
      pill.classList.add('active');
      pill.setAttribute('aria-pressed', 'true');
      currentCategory = pill.dataset.category;
      loadPlaces();
    });
  });

  const searchInput = document.getElementById('searchInput');
  const headerSearch = document.getElementById('headerSearchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');

  searchInput?.addEventListener('input', (e) => {
    currentSearch = e.target.value;
    if (clearSearchBtn) clearSearchBtn.style.display = currentSearch ? 'inline' : 'none';
    loadPlaces();
  });
  headerSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      jumpMapToQuery(headerSearch.value);
    }
  });
  document.getElementById('btnHeaderJump')?.addEventListener('click', () => {
    jumpMapToQuery(headerSearch?.value || searchInput?.value || '');
  });
  clearSearchBtn?.addEventListener('click', () => {
    currentSearch = '';
    if (searchInput) searchInput.value = '';
    clearSearchBtn.style.display = 'none';
    loadPlaces();
  });

  document.getElementById('ratingFilter')?.addEventListener('change', (e) => {
    currentMinRating = parseFloat(e.target.value);
    loadPlaces();
  });

  // Theme toggles
  document.getElementById('themeToggleBtn')?.addEventListener('click', toggleDarkMode);
  document.getElementById('btnToggleThemeModal')?.addEventListener('click', toggleDarkMode);

  // City Clock
  const cityClock = document.getElementById('cityClock');
  if (cityClock) {
    const tickClock = () => {
      cityClock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    };
    tickClock();
    setInterval(tickClock, 30000);
  }

  // Local Vibe drawer bindings
  document.getElementById('mapTabLocalVibe')?.addEventListener('click', toggleLocalVibeDrawer);
  document.getElementById('localVibeClose')?.addEventListener('click', toggleLocalVibeDrawer);
  document.querySelectorAll('.lv-prompt-btn').forEach((btn) => {
    btn.addEventListener('click', () => openAskMapsWithQuery(btn.dataset.prompt || btn.textContent));
  });
  document.getElementById('lvAskTrendingBtn')?.addEventListener('click', () => {
    openAskMapsWithQuery(`Trending cafes, restaurants, and hidden gems in ${activeCityName}`);
  });
  document.getElementById('lvNavExplore')?.addEventListener('click', () => {
    document.getElementById('lvNavExplore').classList.add('active');
  });
  document.getElementById('lvNavCommunity')?.addEventListener('click', toggleCommunityDrawer);
  document.getElementById('lvNavContribute')?.addEventListener('click', () => openAddModalWithDefaults({ resetCoords: true }));

  // Community drawer bindings
  document.getElementById('mapTabCommunity')?.addEventListener('click', toggleCommunityDrawer);
  document.getElementById('communityClose')?.addEventListener('click', toggleCommunityDrawer);
  document.getElementById('cmTabFieldNotes')?.addEventListener('click', () => setCommunityTab('fieldNotes'));
  document.getElementById('cmTabShare')?.addEventListener('click', () => setCommunityTab('share'));
  document.getElementById('cmTabProfile')?.addEventListener('click', () => setCommunityTab('profile'));
  document.getElementById('btnCommunityPost')?.addEventListener('click', createCommunityPost);
  document.getElementById('cmRefresh')?.addEventListener('click', loadCommunityFeed);

  document.getElementById('communityPhotoPreset')?.addEventListener('change', (e) => {
    if (e.target.value) document.getElementById('communityPostMedia').value = e.target.value;
  });

  document.querySelectorAll('.cm-filter[data-cfilter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cm-filter[data-cfilter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      communityFeedFilter = btn.dataset.cfilter;
      loadCommunityFeed();
    });
  });

  document.querySelectorAll('#communityTypeRow .pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#communityTypeRow .pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      communityPostType = pill.dataset.ptype;
    });
  });

  // Ask Maps bindings
  document.getElementById('btnOpenChat')?.addEventListener('click', toggleAiChatDrawer);
  document.getElementById('askMapsPromo')?.addEventListener('click', toggleAiChatDrawer);
  document.getElementById('aiChatFab')?.addEventListener('click', toggleAiChatDrawer);
  document.getElementById('aiChatClose')?.addEventListener('click', toggleAiChatDrawer);
  document.getElementById('aiChatReset')?.addEventListener('click', resetAskMapsChat);
  document.getElementById('aiChatExpand')?.addEventListener('click', () => {
    document.getElementById('aiChatDrawer')?.classList.toggle('is-wide');
    setTimeout(() => activeAskMiniMaps.forEach((m) => m.invalidateSize()), 240);
  });
  document.getElementById('aiChatForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    sendAiChatMessage();
  });
  document.querySelectorAll('.chat-suggestion').forEach((chip) => {
    chip.addEventListener('click', () => {
      const input = document.getElementById('aiChatInput');
      if (input) {
        input.value = chip.dataset.question || chip.textContent;
        sendAiChatMessage();
      }
    });
  });

  // Dedicated Statistics Dashboard Modal
  document.getElementById('mapTabStats')?.addEventListener('click', openStatsModal);
  document.getElementById('closeStatsModal')?.addEventListener('click', () => closeModal('statsModal'));

  // Sign up first / Login modal
  document.getElementById('btnOpenLogin')?.addEventListener('click', () => {
    if (currentUser) {
      closeRightDrawers('community');
      document.getElementById('communityDrawer')?.classList.add('is-open');
      document.getElementById('communityDrawer')?.setAttribute('aria-hidden', 'false');
      loadCommunityFeed();
      setCommunityTab('profile');
    } else {
      setAuthTab('signup');
      openModal('loginModal');
    }
  });
  document.getElementById('authTabSignup')?.addEventListener('click', () => setAuthTab('signup'));
  document.getElementById('authTabLogin')?.addEventListener('click', () => setAuthTab('login'));
  document.getElementById('btnDoLogin')?.addEventListener('click', doLogin);
  document.getElementById('btnDoRegister')?.addEventListener('click', doRegister);
  document.getElementById('btnShowRegister')?.addEventListener('click', () => setAuthTab('signup'));
  document.getElementById('btnShowLogin')?.addEventListener('click', () => setAuthTab('login'));
  document.getElementById('closeLoginModal')?.addEventListener('click', () => closeModal('loginModal'));

  // Modals (Settings, Trip Planner, Add from Link, Add Place, Details, Exceptions)
  document.getElementById('btnOpenSettings')?.addEventListener('click', () => {
    loadAiStatus();
    openModal('settingsModal');
  });
  document.getElementById('closeSettingsModal')?.addEventListener('click', () => closeModal('settingsModal'));
  document.getElementById('btnGenerateReport')?.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/report', { method: 'POST' });
      const data = await res.json();
      if (data.status === 'SUCCESS') showToast(`Report generated at ${data.reportFile}`, 'success');
      else showToast('Could not generate report.', 'error');
    } catch (err) {
      showToast(`Report error: ${err.message}`, 'error');
    }
  });
  document.getElementById('btnOpenExceptionDemo')?.addEventListener('click', () => {
    closeModal('settingsModal');
    openModal('exceptionModal');
  });
  document.getElementById('closeExceptionModal')?.addEventListener('click', () => closeModal('exceptionModal'));
  document.querySelectorAll('.test-btn').forEach((btn) => {
    btn.addEventListener('click', () => runExceptionTest(btn.dataset.type));
  });

  document.getElementById('closeDetailModal')?.addEventListener('click', () => closeModal('detailModal'));
  document.getElementById('btnOpenTripPlanner')?.addEventListener('click', () => {
    openModal('tripPlannerModal');
    loadPlannerDestinations();
  });
  document.getElementById('closeTripPlannerModal')?.addEventListener('click', () => closeModal('tripPlannerModal'));
  document.getElementById('btnUseCurrentLocation')?.addEventListener('click', useCurrentLocationForTrip);
  document.getElementById('btnBuildTripPlan')?.addEventListener('click', buildTripPlan);

  document.getElementById('btnOpenAddModal')?.addEventListener('click', () => openAddModalWithDefaults({ resetCoords: true }));
  document.getElementById('closeAddModal')?.addEventListener('click', () => closeModal('addModal'));
  document.getElementById('cancelAddBtn')?.addEventListener('click', () => closeModal('addModal'));
  document.getElementById('newCategory')?.addEventListener('change', (e) => updateCategorySpecificFields(e.target.value));

  const btnPickOnMap = document.getElementById('btnPickOnMap');
  if (btnPickOnMap) {
    btnPickOnMap.addEventListener('click', () => {
      btnPickOnMap.dataset.armed = 'true';
      btnPickOnMap.textContent = 'Click the map...';
      document.getElementById('locationPicker')?.classList.add('picking');
      closeModal('addModal');
      const hint = document.getElementById('mapOverlayHint');
      if (hint) {
        hint.textContent = 'Click anywhere on the map to set your new place location';
        hint.style.display = 'block';
      }
    });
  }

  document.getElementById('addPlaceForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('savePlaceBtn');
    const cat = document.getElementById('newCategory')?.value || 'GEM';
    const name = document.getElementById('newName')?.value.trim() || '';
    const address = document.getElementById('newAddress')?.value.trim() || '';
    const description = document.getElementById('newDesc')?.value.trim() || '';
    const imageUrl = document.getElementById('newImageUrl')?.value.trim() || '';

    let lat = parseFloat(document.getElementById('newLat')?.value || '');
    let lng = parseFloat(document.getElementById('newLng')?.value || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      if (map) {
        const c = map.getCenter();
        lat = Number(c.lat.toFixed(5));
        lng = Number(c.lng.toFixed(5));
      } else {
        const adv = document.getElementById('advancedCoordsDetails');
        if (adv) adv.open = true;
        showToast('Enter valid latitude and longitude, or click "Pick on map".', 'error');
        return;
      }
    }

    if (!name || !address || !description) {
      showToast('Please fill in place name, address, and description.', 'error');
      return;
    }

    const payload = {
      categoryCode: cat,
      name,
      address,
      latitude: lat,
      longitude: lng,
      description,
      imageUrl,
    };
    if (cat === 'GEM') {
      payload.discoveredBy = document.getElementById('gemDiscoverer')?.value.trim() || 'Student_Spotter';
      payload.obscurityLevel = parseInt(document.getElementById('gemObscurity')?.value || '8', 10) || 8;
      payload.secretVibe = document.getElementById('gemVibe')?.value.trim() || 'Quiet & Authentic';
    } else if (cat === 'EAT') {
      payload.cuisineType = document.getElementById('eatCuisine')?.value.trim() || 'Local Food';
      payload.priceRange = document.getElementById('eatPrice')?.value || '$';
      payload.isHalal = (document.getElementById('eatHalal')?.value || 'true') === 'true';
      payload.signatureDish = document.getElementById('eatDish')?.value.trim() || 'Specialty dish';
    } else {
      payload.activityType = document.getElementById('hanActivity')?.value.trim() || 'Study & Social';
      payload.hasFreeWifi = (document.getElementById('hanWifi')?.value || 'true') === 'true';
      payload.hasPowerSockets = (document.getElementById('hanSockets')?.value || 'true') === 'true';
      payload.bestTimeToVisit = document.getElementById('hanBestTime')?.value.trim() || 'Afternoon';
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
    }

    try {
      const res = await fetchWithTimeout('/api/places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }, 15000);
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || data.error || 'Could not save place.', 'error');
        return;
      }
      showToast(`Saved "${payload.name}" to the SpotGem map!`, 'success');
      closeModal('addModal');
      document.getElementById('addPlaceForm')?.reset();
      updateCategorySpecificFields('GEM');
      const pickerText = document.getElementById('locationPickerText');
      if (pickerText) {
        pickerText.textContent = 'Click "Pick on map", then tap the map — or click the map directly.';
        pickerText.parentElement?.classList.remove('has-location');
      }
      await loadPlaces();
      await loadStats();
      if (map) map.flyTo([lat, lng], 15, { duration: 0.9 });
    } catch (err) {
      const msg = err.name === 'AbortError' ? 'Save request timed out. Please try again.' : err.message;
      showToast(`Error saving place: ${msg}`, 'error');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save to directory';
      }
    }
  });

  document.getElementById('btnOpenAiModal')?.addEventListener('click', () => openModal('aiModal'));
  document.getElementById('closeAiModal')?.addEventListener('click', () => closeModal('aiModal'));
  document.getElementById('btnRunAiAnalysis')?.addEventListener('click', runAiHypeAnalysis);
  document.getElementById('btnRunAiExtract')?.addEventListener('click', runAiSpotExtraction);
  document.getElementById('btnImportPin')?.addEventListener('click', importVerifiedPin);
  document.getElementById('btnScanLink')?.addEventListener('click', () => {
    const url = document.getElementById('aiSourceUrl').value.trim();
    if (!url) {
      showToast('Paste a TikTok, Reddit, or article link first.', 'error');
      return;
    }
    scanSocialLink(url);
  });

  const aiSourceUrlInput = document.getElementById('aiSourceUrl');
  aiSourceUrlInput?.addEventListener('paste', () => {
    setTimeout(() => {
      const url = aiSourceUrlInput.value.trim();
      if (url && (url.includes('tiktok.com') || url.includes('reddit.com') || url.startsWith('http'))) {
        scanSocialLink(url);
      }
    }, 200);
  });

  // Backdrop click closes open modals
  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = 'flex';
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = 'none';
}
