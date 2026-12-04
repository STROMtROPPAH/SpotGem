/**
 * SpotGem Frontend Controller
 * Connects Leaflet Map & Interactive UI to the Java Backend via REST endpoints.
 */

// Global State
let map;
let markers = [];
let allPlaces = [];
let currentCategory = 'ALL';
let currentSearch = '';
let currentMinRating = 0;
let selectedPlace = null;
let plannerPlaces = [];

// 3D Diorama State
let is3DMode = true;
const DEFAULT_CAM = { rx: 40, ry: -7, rz: -13, zoom: 1 };
let dioramaCam = { ...DEFAULT_CAM };

// On DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  document.body.classList.toggle('dark-mode', localStorage.getItem('spotgem-dark-mode') === 'true');
  initMap();
  initDiorama3D();
  bindEvents();
  loadPlaces();
  loadStats();
  updateCategorySpecificFields('GEM');
});

// -------------------------------------------------------------
// 1. Map Initialization
// -------------------------------------------------------------
function initMap() {
  // Center on Kuala Lumpur / Petaling Jaya (UM Area)
  map = L.map('map', { zoomControl: false }).setView([3.1390, 101.6869], 13);

  // Official OpenStreetMap tile layer (100% free forever, no API key needed, no watermarks)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  // Click on map to add spot
  map.on('click', (e) => {
    const lat = e.latlng.lat.toFixed(5);
    const lng = e.latlng.lng.toFixed(5);
    document.getElementById('newLat').value = lat;
    document.getElementById('newLng').value = lng;
    openModal('addModal');
  });
}

function getMarkerIcon(type) {
  let color = '#4338ca'; // GEM
  let iconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';
  
  if (type === 'Food & Cafe') {
    color = '#d97706';
    iconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/></svg>';
  } else if (type === 'Hangout Spot') {
    color = '#059669';
    iconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
  }

  return L.divIcon({
    className: 'custom-map-pin pin-3d-style',
    html: `<div style="
      background-color: ${color};
      width: 30px;
      height: 30px;
      border-radius: 50% 50% 50% 0;
      transform: rotate(-45deg);
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2px solid #ffffff;
      box-shadow: 0 8px 14px rgba(15,23,42,0.3);
      cursor: pointer;
    "><span style="transform: rotate(45deg); display: flex; align-items: center; justify-content: center;">${iconSvg}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28]
  });
}

// -------------------------------------------------------------
// 2. Fetch Places from Java Backend
// -------------------------------------------------------------
async function loadPlaces() {
  const listContainer = document.getElementById('placesList');
  listContainer.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Fetching places from Java backend...</p></div>';

  try {
    const url = `/api/places?category=${encodeURIComponent(currentCategory)}&search=${encodeURIComponent(currentSearch)}&minRating=${currentMinRating}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    
    allPlaces = await res.json();
    renderPlacesList(allPlaces);
    renderMapMarkers(allPlaces);
    document.getElementById('placesCountText').textContent = `Showing ${allPlaces.length} spot${allPlaces.length === 1 ? '' : 's'}`;
  } catch (err) {
    listContainer.innerHTML = `<div class="error-state">❌ Failed to connect to Java backend: ${err.message}</div>`;
  }
}

function renderPlacesList(places) {
  const container = document.getElementById('placesList');
  container.innerHTML = '';

  if (places.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 48px 24px; color: var(--text-muted);">
        <p style="font-size: 13px; font-weight: 500; color: var(--text-secondary);">No places match the selected filters</p>
        <p style="font-size: 11px; margin-top: 4px;">Adjust search keywords or click anywhere on the map to pin a new place.</p>
      </div>`;
    return;
  }

  places.forEach((p) => {
    let badgeClass = 'badge-gem';
    if (p.categoryCode === 'EAT') badgeClass = 'badge-eat';
    else if (p.categoryCode === 'HAN') badgeClass = 'badge-han';

    const card = document.createElement('div');
    card.className = 'place-card';
    card.id = `card-${p.id}`;
    card.innerHTML = `
      <img src="${p.imageUrl}" alt="${p.name}" class="card-thumb" onerror="this.src='https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=600'">
      <div class="card-details">
        <div class="card-tag-row">
          <span class="badge ${badgeClass}">${p.type}</span>
          <span class="authenticity-badge">${p.authenticityScore}% verified</span>
        </div>
        <h3 class="card-title">${p.name}</h3>
        <p class="card-address">${p.address}</p>
        <div class="card-meta-row">
          <span class="card-rating">Rating ${p.rating.toFixed(1)} <small style="color:var(--text-muted);">(${p.totalReviews})</small></span>
          <button class="card-reviews-btn" onclick="openPlaceDetails('${p.id}')">View</button>
        </div>
      </div>
    `;

    card.addEventListener('click', (e) => {
      if (e.target.tagName !== 'BUTTON') {
        highlightAndCenterMap(p);
      }
    });

    container.appendChild(card);
  });
}

function renderMapMarkers(places) {
  // Clear old markers
  markers.forEach(m => map.removeLayer(m));
  markers = [];

  places.forEach((p) => {
    const icon = getMarkerIcon(p.type);
    const marker = L.marker([p.latitude, p.longitude], { icon: icon }).addTo(map);

    const popupHtml = `
      <div style="font-family: inherit; width: 210px; padding: 2px;">
        <img src="${p.imageUrl}" style="width: 100%; height: 96px; object-fit: cover; border-radius: 6px; margin-bottom: 8px; border: 1px solid rgba(15,23,42,0.08);" onerror="this.src='https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=600'">
        <strong style="font-size: 13px; font-weight: 600; color: #0f172a; display: block; line-height: 1.3;">${p.name}</strong>
        <span style="font-size: 11px; color: #64748b; display: block; margin-top: 2px;">${p.address}</span>
        <div style="margin-top: 8px; display: flex; justify-content: space-between; align-items: baseline; font-family: 'JetBrains Mono', monospace;">
          <span style="color: #0f172a; font-weight: 500; font-size: 11px;">Rating ${p.rating.toFixed(1)}</span>
          <span style="font-size: 11px; color: #15803d; font-weight: 500;">${p.authenticityScore}% verified</span>
        </div>
        <button style="width: 100%; margin-top: 10px; background: #0f172a; color: white; border: none; padding: 6px; border-radius: 4px; font-size: 11px; font-weight: 500; cursor: pointer;" onclick="openPlaceDetails('${p.id}')">View record</button>
      </div>
    `;

    marker.bindPopup(popupHtml);
    markers.push(marker);
  });

  // Also sync live pins on the 3D KL Diorama
  renderDioramaPins(places);
}

function highlightAndCenterMap(place) {
  map.setView([place.latitude, place.longitude], 15, { animate: true });
  document.querySelectorAll('.place-card').forEach(c => c.classList.remove('active-card'));
  const targetCard = document.getElementById(`card-${place.id}`);
  if (targetCard) {
    targetCard.classList.add('active-card');
    targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // Highlight matching 3D pin
  document.querySelectorAll('.diorama-pin-badge-wrap').forEach(el => {
    el.classList.toggle('active', el.dataset.placeId === place.id);
  });
}

// -------------------------------------------------------------
// 3. Stats from Java Backend
// -------------------------------------------------------------
async function loadStats() {
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) return;
    const stats = await res.json();
    document.getElementById('statTotalPlaces').textContent = stats.totalPlaces;
    document.getElementById('statGems').textContent = stats.hiddenGems;
    document.getElementById('statHypeAlerts').textContent = stats.hypeAlerts;
    document.getElementById('statReviews').textContent = stats.totalReviews;
  } catch (err) {
    console.error('Stats error:', err);
  }
}

// -------------------------------------------------------------
// 4. Place Details & Community Reviews Modal
// -------------------------------------------------------------
async function openPlaceDetails(placeId) {
  const place = allPlaces.find(p => p.id === placeId);
  if (!place) return;
  selectedPlace = place;

  const modalBody = document.getElementById('detailModalBody');
  modalBody.innerHTML = '<div class="spinner"></div>';
  openModal('detailModal');

  // Load reviews for this place from Java backend
  let reviews = [];
  try {
    const res = await fetch(`/api/reviews?placeId=${encodeURIComponent(placeId)}`);
    reviews = await res.json();
  } catch (e) {
    console.error('Failed to load reviews:', e);
  }

  let specificDetailsHtml = '';
  if (place.categoryCode === 'GEM') {
    specificDetailsHtml = `
      <div class="category-box">
        <p><b>Discovered by:</b> ${place.discoveredBy}</p>
        <p><b>Obscurity index:</b> ${place.obscurityLevel} / 10 (Rarity from tourist crowds)</p>
        <p><b>Atmosphere:</b> ${place.secretVibe}</p>
      </div>
    `;
  } else if (place.categoryCode === 'EAT') {
    specificDetailsHtml = `
      <div class="category-box">
        <p><b>Cuisine:</b> ${place.cuisineType}</p>
        <p><b>Price tier:</b> ${place.priceRange}</p>
        <p><b>Dietary standard:</b> ${place.isHalal ? 'Halal certified / Muslim friendly' : 'Non-halal'}</p>
        <p><b>Signature item:</b> ${place.signatureDish}</p>
      </div>
    `;
  } else {
    specificDetailsHtml = `
      <div class="category-box">
        <p><b>Focus:</b> ${place.activityType}</p>
        <p><b>High-speed WiFi:</b> ${place.hasFreeWifi ? 'Available' : 'Unavailable'}</p>
        <p><b>Power outlets:</b> ${place.hasPowerSockets ? 'Abundant workstations' : 'Limited'}</p>
        <p><b>Optimal visit:</b> ${place.bestTimeToVisit}</p>
      </div>
    `;
  }

  let reviewsHtml = '';
  if (reviews.length === 0) {
    reviewsHtml = '<p style="color: var(--text-muted); font-size: 12px; padding: 12px 0;">No community reviews cataloged yet. Submit first review below.</p>';
  } else {
    reviews.forEach(r => {
      const hypeBadge = r.isHypeFlagged 
        ? `<div style="background: #fef2f2; border: 1px solid #fecaca; color: #dc2626; font-size: 11px; padding: 4px 8px; border-radius: 4px; margin-top: 6px; font-weight: 500;">Notice: Content flagged for viral promotional markers.</div>`
        : '';
      const sharedUrl = toSafeHttpUrl(r.sourceUrl);
      const sharedLink = sharedUrl
        ? `<a href="${escapeHtml(sharedUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:11px; display:inline-block; margin-top:5px;">Open community-shared post or media</a>`
        : '';

      reviewsHtml += `
        <div style="border-bottom: 1px solid var(--border-hairline); padding: 10px 0;">
          <div style="display: flex; justify-content: space-between; align-items: baseline;">
            <strong style="font-size: 12px; font-weight: 600; color: var(--text-primary);">${r.reviewerName} <span style="color: var(--text-muted); font-weight: 400; font-size: 11px;">&bull; via ${r.sourcePlatform}</span></strong>
            <span style="font-family: 'JetBrains Mono', monospace; font-size: 11px; font-weight: 500; color: var(--text-secondary);">Rating ${r.rating.toFixed(1)}</span>
          </div>
          <p style="font-size: 12px; color: var(--text-secondary); margin-top: 4px; line-height: 1.4;">${r.comment}</p>
          ${sharedLink}
          ${hypeBadge}
          <span style="font-family: 'JetBrains Mono', monospace; font-size: 10px; color: var(--text-muted); margin-top: 4px; display: block;">${r.date}</span>
        </div>
      `;
    });
  }

  modalBody.innerHTML = `
    <div style="display: flex; gap: 16px; margin-bottom: 16px;">
      <img src="${place.imageUrl}" style="width: 200px; height: 140px; object-fit: cover; border-radius: var(--radius-sm); border: 1px solid var(--border-hairline);" onerror="this.src='https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=600'">
      <div style="flex: 1; min-width: 0;">
        <span class="badge ${place.categoryCode === 'GEM' ? 'badge-gem' : (place.categoryCode === 'EAT' ? 'badge-eat' : 'badge-han')}">${place.type}</span>
        <h2 style="font-size: 17px; font-weight: 600; margin: 4px 0 2px 0; color: var(--text-primary); letter-spacing: -0.01em;">${place.name}</h2>
        <p style="color: var(--text-muted); font-size: 11px;">${place.address}</p>
        <p style="font-size: 12px; color: var(--text-secondary); margin: 8px 0; line-height: 1.4;">${place.description}</p>
        <div style="display: flex; gap: 12px; align-items: baseline; font-family: 'JetBrains Mono', monospace;">
          <span style="font-size: 12px; font-weight: 500; color: var(--text-primary);">Rating ${place.rating.toFixed(1)} (${place.totalReviews})</span>
          <span class="authenticity-badge" style="font-size: 11px;">${place.authenticityScore}% verified authenticity</span>
        </div>
      </div>
    </div>

    ${specificDetailsHtml}

    <div style="margin-top: 16px;">
      <h3 style="font-size: 13px; font-weight: 600; border-bottom: 1px solid var(--border-hairline); padding-bottom: 6px; margin-bottom: 8px; color: var(--text-primary);">Community reports & field notes</h3>
      <div style="max-height: 160px; overflow-y: auto; padding-right: 4px;">
        ${reviewsHtml}
      </div>
    </div>

    <div style="margin-top: 12px;">
      <button type="button" class="btn btn-secondary" id="btnReviewInsights">Summarize community notes</button>
      <p class="field-hint">Uses only notes stored in SpotGem; when ILMU is configured, those notes are sent to its AI service. Otherwise the summary runs offline. It does not fetch external platform reviews.</p>
      <div class="review-insights-card" id="reviewInsightsResult" style="display:none;" aria-live="polite"></div>
    </div>

    <!-- Add Review Form -->
    <div style="margin-top: 16px; background: var(--bg-subtle); padding: 12px 14px; border-radius: var(--radius-sm); border: 1px solid var(--border-hairline);">
      <h4 style="font-size: 12px; font-weight: 600; margin-bottom: 8px; color: var(--text-primary);">Submit community note</h4>
      <form id="addReviewForm" onsubmit="submitReview(event, '${place.id}')">
        <div class="form-row">
          <div class="form-group">
            <label>Contributor name</label>
            <input type="text" id="revAuthor" placeholder="e.g. WeiJian_UM" required>
          </div>
          <div class="form-group">
            <label>Rating (1.0 &ndash; 5.0)</label>
            <input type="number" step="0.1" min="1.0" max="5.0" id="revRating" value="4.5" required>
          </div>
        </div>
        <div class="form-group">
          <label>Observed quality and authenticity</label>
          <textarea id="revComment" rows="2" placeholder="Note down pricing, wait times, food quality, or working atmosphere..." required></textarea>
        </div>
        <div class="form-group">
          <label for="revSourceLink">Public post, photo, or video link (optional)</label>
          <input type="url" id="revSourceLink" placeholder="https://...">
          <span class="field-hint">The link is saved with your note. SpotGem does not download the post or media.</span>
        </div>
        <button type="submit" class="btn btn-primary" style="font-size: 12px; height: 32px;">Save review</button>
      </form>
    </div>
  `;

  document.getElementById('btnReviewInsights').addEventListener('click', () => runReviewInsights(place.id));
}

async function runReviewInsights(placeId) {
  const button = document.getElementById('btnReviewInsights');
  const panel = document.getElementById('reviewInsightsResult');
  if (!button || !panel) return;
  button.disabled = true;
  panel.style.display = 'block';
  panel.textContent = 'Summarizing the stored community notes…';

  try {
    const res = await fetch('/api/ai/review-insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ placeId: placeId })
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || result.error || 'Could not summarize notes.');

    panel.textContent = '';
    const heading = document.createElement('h4');
    heading.textContent = `Community picture · ${result.evidenceCount} note${result.evidenceCount === 1 ? '' : 's'} · ${result.averageRating.toFixed(1)}/5`;
    panel.appendChild(heading);
    const engine = document.createElement('p');
    engine.textContent = `Source: ${result.engine}`;
    panel.appendChild(engine);
    appendInsightLine(panel, 'Summary', result.summary);
    appendInsightLine(panel, 'What people like', result.strengths);
    appendInsightLine(panel, 'Watch for', result.concerns);
    appendInsightLine(panel, 'Who it may suit', result.recommendation);
  } catch (err) {
    panel.textContent = `Could not load review insights: ${err.message}`;
  } finally {
    button.disabled = false;
  }
}

function appendInsightLine(panel, label, value) {
  const paragraph = document.createElement('p');
  const strong = document.createElement('strong');
  strong.textContent = `${label}: `;
  paragraph.appendChild(strong);
  paragraph.appendChild(document.createTextNode(value || 'No detail available.'));
  panel.appendChild(paragraph);
}

function toSafeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch (_) {
    return '';
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

async function askMapGuide() {
  const question = document.getElementById('mapGuideQuestion').value.trim();
  const button = document.getElementById('btnAskMapGuide');
  const panel = document.getElementById('mapGuideAnswer');
  if (!question) {
    panel.style.display = 'block';
    panel.textContent = 'Enter a question about places in the map first.';
    return;
  }
  button.disabled = true;
  panel.style.display = 'block';
  panel.textContent = 'Checking the SpotGem catalog and community notes…';
  try {
    const response = await fetch('/api/ai/map-guide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question })
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Could not answer that question.');
    panel.textContent = '';
    const source = document.createElement('p');
    source.textContent = `Guide: ${result.engine}`;
    const answer = document.createElement('p');
    answer.style.whiteSpace = 'pre-wrap';
    answer.textContent = result.answer;
    panel.appendChild(source);
    panel.appendChild(answer);
  } catch (error) {
    panel.textContent = `Could not load map suggestions: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function submitReview(e, placeId) {
  e.preventDefault();
  const author = document.getElementById('revAuthor').value;
  const rating = parseFloat(document.getElementById('revRating').value);
  const comment = document.getElementById('revComment').value;
  const sourceLink = document.getElementById('revSourceLink').value.trim();

  try {
    const res = await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        placeId: placeId,
        reviewerName: author,
        rating: rating,
        comment: comment,
        sourcePlatform: 'Community',
        sourceLink: sourceLink
      })
    });

    const data = await res.json();
    if (!res.ok) {
      alert(`Backend Exception: ${data.error}\nMessage: ${data.message}`);
      return;
    }

    alert('Review submitted and saved to reviews.txt successfully!');
    loadPlaces();
    loadStats();
    openPlaceDetails(placeId); // refresh
  } catch (err) {
    alert('Error connecting to backend: ' + err.message);
  }
}

// -------------------------------------------------------------
// 5. Add New Spot Form
// -------------------------------------------------------------
function updateCategorySpecificFields(cat) {
  const container = document.getElementById('categorySpecificFields');
  if (cat === 'GEM') {
    container.innerHTML = `
      <div class="form-row">
        <div class="form-group">
          <label>Discovered By (Student / Handle)</label>
          <input type="text" id="gemDiscoverer" value="Student_Spotter">
        </div>
        <div class="form-group">
          <label>Obscurity Level (1-10)</label>
          <input type="number" id="gemObscurity" min="1" max="10" value="8">
        </div>
      </div>
      <div class="form-group">
        <label>Secret Vibe</label>
        <input type="text" id="gemVibe" placeholder="e.g. Quiet Vinyl & Matcha Loft">
      </div>
    `;
  } else if (cat === 'EAT') {
    container.innerHTML = `
      <div class="form-row">
        <div class="form-group">
          <label>Cuisine Type</label>
          <input type="text" id="eatCuisine" placeholder="e.g. Hainanese / Mamak / Japanese">
        </div>
        <div class="form-group">
          <label>Price Range</label>
          <select id="eatPrice">
            <option value="$">$ (Student Budget < RM15)</option>
            <option value="$$">$$ (Moderate RM15-RM35)</option>
            <option value="$$$">$$$ (Splurge > RM35)</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Halal Status</label>
          <select id="eatHalal">
            <option value="true">Halal / Muslim Friendly</option>
            <option value="false">Non-Halal</option>
          </select>
        </div>
        <div class="form-group">
          <label>Signature Must-Try Dish</label>
          <input type="text" id="eatDish" placeholder="e.g. Salted Egg Chicken">
        </div>
      </div>
    `;
  } else {
    container.innerHTML = `
      <div class="form-row">
        <div class="form-group">
          <label>Activity Focus</label>
          <input type="text" id="hanActivity" placeholder="e.g. Study, Thrift, Jogging">
        </div>
        <div class="form-group">
          <label>Best Time to Visit</label>
          <input type="text" id="hanBestTime" placeholder="e.g. Weekday Afternoons">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Free High-Speed WiFi?</label>
          <select id="hanWifi">
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </div>
        <div class="form-group">
          <label>Power Sockets Available?</label>
          <select id="hanSockets">
            <option value="true">Yes (Abundant)</option>
            <option value="false">No</option>
          </select>
        </div>
      </div>
    `;
  }
}

// -------------------------------------------------------------
// 6. AI Social Post Analyzer (Track 7 Special Feature)
// -------------------------------------------------------------
async function scanSocialLink(url) {
  if (!url || !url.trim()) return null;
  const badge = document.getElementById('scannedLinkBadge');
  const textArea = document.getElementById('aiRawText');

  badge.style.display = 'block';
  badge.innerHTML = '<div style="display:flex; align-items:center; gap:8px;"><div class="spinner" style="width:14px; height:14px;"></div><span style="font-size:12px; color:var(--text-secondary);">Checking for publicly available page details...</span></div>';

  try {
    const res = await fetch('/api/social/scan-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url.trim() })
    });
    const data = await res.json();

    if (data.success) {
      let combined = '';
      if (data.title) combined += `[${data.platform}] ${data.title}\n\n`;
      if (data.captionAndContent && data.captionAndContent !== data.title) {
        combined += `${data.captionAndContent}\n\n`;
      }
      if (data.comments && data.comments.length > 0) {
        combined += '--- Community Feedback Notes ---\n';
        data.comments.forEach((c, idx) => {
          combined += `Note #${idx + 1}: ${c}\n`;
        });
      }

      if (combined.trim()) {
        textArea.value = combined.trim();
      }

      const commentBadge = data.comments && data.comments.length > 0 
        ? `<span style="font-family:'JetBrains Mono',monospace; font-size:10px; color:#15803d; font-weight:500;">${data.comments.length} notes extracted</span>` 
        : '';

      badge.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: baseline;">
          <div>
            <strong style="color: #15803d; font-size: 12px; font-weight: 600;">Read public ${data.platform} details</strong>
            ${data.author ? `<span style="font-size:11px; color:var(--text-muted);">&bull; @${data.author}</span>` : ''}
            <p style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">${data.title || data.captionAndContent || data.resolvedUrl}</p>
          </div>
          ${commentBadge}
        </div>
      `;
      return data;
    } else {
      badge.innerHTML = `<span style="color:var(--semantic-red); font-size:12px;">Notice: ${data.errorMessage || 'Unable to parse URL.'}</span>`;
      return null;
    }
  } catch (err) {
    badge.innerHTML = `<span style="color:var(--semantic-red); font-size:12px;">Connection error: ${err.message}</span>`;
    return null;
  }
}

async function runAiHypeAnalysis() {
  const urlInput = document.getElementById('aiSourceUrl');
  const rawTextInput = document.getElementById('aiRawText');
  let url = urlInput.value.trim();
  let text = rawTextInput.value.trim();

  // If text is empty but URL is provided, automatically scan the link first
  if (!text && url) {
    const scanned = await scanSocialLink(url);
    text = rawTextInput.value.trim();
  }

  if (!text && !url) {
    alert('Please enter a social media link or paste observations to verify.');
    return;
  }

  const resultCard = document.getElementById('aiResultCard');
  resultCard.style.display = 'block';
  resultCard.innerHTML = '<div class="spinner"></div><p style="font-size:12px; margin-top:6px;">Auditing content for marketing inflation and authenticity...</p>';

  try {
    const res = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text, url: url })
    });
    const result = await res.json();

    const tagsHtml = result.detectedKeywords.map(k => `<span class="ai-tag">${k}</span>`).join('');

    resultCard.innerHTML = `
      <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: baseline; font-family: 'JetBrains Mono', monospace;">
        <span style="font-size: 11px; color: var(--text-secondary); font-weight: 500;">Engine: ${result.engineUsed || 'SpotGem AI'}</span>
        <span style="font-size: 11px; color: var(--text-muted);">Sentiment: ${(result.sentimentScore > 0 ? '+' : '') + result.sentimentScore}</span>
      </div>
      <div class="ai-meter-row" style="font-family: 'JetBrains Mono', monospace;">
        <strong style="font-size: 12px; font-weight: 500;">Hype index</strong>
        <span style="font-size: 12px; font-weight: 600; color: ${result.isHypeFlagged ? 'var(--semantic-red)' : 'var(--semantic-green)'};">
          ${result.hypeIndex} / 100 &bull; ${result.riskLevel}
        </span>
      </div>
      <div class="ai-hype-bar-wrapper">
        <div class="ai-hype-bar-fill" style="width: ${result.hypeIndex}%; background-color: ${result.isHypeFlagged ? 'var(--semantic-red)' : 'var(--accent)'};"></div>
      </div>

      <div style="background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-sm); padding: 12px; margin-top: 8px;">
        <h4 style="font-size: 12px; color: ${result.isHypeFlagged ? 'var(--semantic-red)' : 'var(--text-primary)'}; font-weight: 600;">
          ${result.verdictTitle}
        </h4>
        <p style="font-size: 12px; color: var(--text-secondary); margin-top: 4px; line-height: 1.4;">${result.explanation}</p>
        <p style="font-size: 11px; color: var(--text-primary); font-weight: 500; margin-top: 8px; border-top: 1px solid var(--border-hairline); padding-top: 6px;">
          Recommendation: ${result.recommendedAction}
        </p>
      </div>

      <div style="margin-top: 8px;">
        <span style="color: var(--text-muted); font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.05em;">Signals detected:</span><br>
        <div style="margin-top: 4px;">${tagsHtml || '<span style="font-size:11px; color:var(--text-muted);">No aggressive promotional markers found.</span>'}</div>
      </div>
    `;
  } catch (err) {
    resultCard.innerHTML = `❌ Error running AI analysis: ${err.message}`;
  }
}

async function runAiSpotExtraction() {
  const urlInput = document.getElementById('aiSourceUrl');
  const rawTextInput = document.getElementById('aiRawText');
  let url = urlInput.value.trim();
  let text = rawTextInput.value.trim();

  // If text is empty but URL is provided, automatically scan the link first!
  if (!text && url) {
    await scanSocialLink(url);
    text = rawTextInput.value.trim();
  }

  if (!text) {
    alert('Please enter a link or paste content first!');
    return;
  }

  try {
    const res = await fetch('/api/ai/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text })
    });
    const data = await res.json();

    if (data.success) {
      closeModal('aiModal');
      openModal('addModal');
      document.getElementById('newCategory').value = data.categoryCode;
      updateCategorySpecificFields(data.categoryCode);
      document.getElementById('newName').value = data.suggestedName;
      document.getElementById('newAddress').value = data.locationHint;
      document.getElementById('newDesc').value = text;
      alert(`Place details extracted from social record.\nCategory: ${data.categoryName}\nSuggested Name: ${data.suggestedName}\nLocation: ${data.locationHint}\n\nReview the catalog form and save.`);
    }
  } catch (err) {
    alert('Failed to extract: ' + err.message);
  }
}

// -------------------------------------------------------------
// 6b. Provider-grounded link import (official APIs only)
// -------------------------------------------------------------
async function importVerifiedPin() {
  const urlInput = document.getElementById('aiSourceUrl');
  const badge = document.getElementById('scannedLinkBadge');
  const url = urlInput.value.trim();
  if (!url) {
    alert('Paste a public link first (Reddit post, TikTok, Google Maps place, or article).');
    return;
  }

  badge.style.display = 'block';
  badge.innerHTML = '<span style="font-size:12px; color:var(--text-secondary);">Importing public details via official endpoints...</span>';

  try {
    const res = await fetch('/api/import/pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url })
    });
    const data = await res.json();

    let limitsHtml = '';
    if (data.limitations && data.limitations.length > 0) {
      limitsHtml = '<ul style="margin:4px 0 0 16px; padding:0; font-size:11px; color:var(--text-muted);">' +
        data.limitations.map(l => `<li>${l}</li>`).join('') + '</ul>';
    }

    if (data.pinCreated) {
      badge.innerHTML = `
        <div style="font-size:12px; color:#15803d; font-weight:600;">Verified pin created: ${data.pinId}</div>
        <div style="font-size:11px; color:var(--text-secondary); margin-top:2px;">
          Provider: ${data.provider || data.platform} &bull; Coordinates: ${data.coordinateSource}
          (${data.latitude}, ${data.longitude}) &bull; Original URL and attribution saved as a community note.
        </div>${limitsHtml}`;
      await loadPlaces();
      return;
    }

    if (data.success) {
      badge.innerHTML = `
        <div style="font-size:12px; color:#b45309; font-weight:600;">Imported public metadata, but no reliable coordinates were published &mdash; no pin created.</div>
        <div style="font-size:11px; color:var(--text-secondary); margin-top:2px;">Provider: ${data.provider || data.platform}</div>
        ${data.title ? `<div style="font-size:11px; margin-top:2px;">Title: ${data.title}</div>` : ''}
        ${data.attribution ? `<div style="font-size:11px; margin-top:2px;">${data.attribution}</div>` : ''}
        ${limitsHtml}`;
    } else {
      badge.innerHTML = `
        <div style="font-size:12px; color:var(--semantic-red);">${data.errorMessage || 'Nothing public could be imported.'}</div>
        ${data.provider ? `<div style="font-size:11px; color:var(--text-muted); margin-top:2px;">Provider: ${data.provider}</div>` : ''}
        ${limitsHtml}`;
    }
  } catch (err) {
    badge.innerHTML = `<span style="color:var(--semantic-red); font-size:12px;">Import error: ${err.message}</span>`;
  }
}

// -------------------------------------------------------------
// 6c. Grounded AI chat
// -------------------------------------------------------------
async function sendChatQuestion() {
  const input = document.getElementById('chatQuestion');
  const answerBox = document.getElementById('chatAnswer');
  const question = input.value.trim();
  if (!question) {
    alert('Type a question first.');
    return;
  }

  answerBox.style.display = 'block';
  answerBox.innerHTML = '<div style="display:flex; align-items:center; gap:8px;"><div class="spinner" style="width:14px; height:14px;"></div><span style="font-size:12px; color:var(--text-secondary);">Thinking (grounded in saved catalog and notes)...</span></div>';

  const importedContext = document.getElementById('aiRawText') ? document.getElementById('aiRawText').value.trim() : '';

  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question, importedContext: importedContext })
    });
    const data = await res.json();
    if (data.success) {
      answerBox.innerHTML = `
        <div style="font-size:10px; font-family:'JetBrains Mono',monospace; color:var(--text-muted); margin-bottom:4px;">Engine: ${data.engine}</div>
        <div style="font-size:12px; white-space:pre-wrap;">${data.answer}</div>
        ${data.errorMessage ? `<div style="font-size:10px; color:var(--semantic-red); margin-top:6px;">Live AI note: ${data.errorMessage}. Offline guide used instead.</div>` : ''}`;
    } else {
      answerBox.innerHTML = `<span style="font-size:12px; color:var(--semantic-red);">${data.errorMessage || 'Chat failed.'}</span>`;
    }
  } catch (err) {
    answerBox.innerHTML = `<span style="font-size:12px; color:var(--semantic-red);">Connection error: ${err.message}</span>`;
  }
}
async function runExceptionTest(type) {
  const term = document.getElementById('terminalOutput');
  term.textContent = `>>> Sending invalid trigger for: ${type} to Java Backend...\n`;

  try {
    const res = await fetch(`/api/demo-exception?type=${type}`);
    const data = await res.json();
    term.textContent += `[Response Status] ${res.status} OK\n`;
    term.textContent += JSON.stringify(data, null, 2);
  } catch (err) {
    term.textContent += `Error: ${err.message}`;
  }
}

// -------------------------------------------------------------
// 8. Weather-aware route planner
// -------------------------------------------------------------
async function loadPlannerDestinations(preferredPlaceId) {
  const select = document.getElementById('tripDestination');
  if (!select) return;
  const previous = preferredPlaceId || select.value;
  select.innerHTML = '<option value="">Loading places…</option>';

  try {
    const res = await fetch('/api/places?category=ALL&search=&minRating=0');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    plannerPlaces = await res.json();
    select.innerHTML = '';
    if (plannerPlaces.length === 0) {
      select.add(new Option('No places in the catalog yet', ''));
      return;
    }
    plannerPlaces.forEach(place => {
      const option = new Option(`${place.name} — ${place.address}`, place.id);
      select.add(option);
    });
    if (previous && plannerPlaces.some(place => place.id === previous)) select.value = previous;
  } catch (err) {
    select.innerHTML = '<option value="">Could not load places</option>';
    document.getElementById('tripPlannerResult').textContent = `Could not load destinations: ${err.message}`;
  }
}

function useCurrentLocationForTrip() {
  const button = document.getElementById('btnUseCurrentLocation');
  if (!navigator.geolocation) {
    alert('Location lookup is not available in this browser. Enter your start coordinates instead.');
    return;
  }
  button.disabled = true;
  navigator.geolocation.getCurrentPosition(position => {
    document.getElementById('tripOriginLat').value = position.coords.latitude.toFixed(5);
    document.getElementById('tripOriginLng').value = position.coords.longitude.toFixed(5);
    document.getElementById('tripOriginLabel').value = 'Current location';
    button.disabled = false;
  }, error => {
    button.disabled = false;
    alert(error.message || 'Could not read your location. Enter start coordinates instead.');
  }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
}

async function buildTripPlan() {
  const panel = document.getElementById('tripPlannerResult');
  const button = document.getElementById('btnBuildTripPlan');
  const originLat = parseFloat(document.getElementById('tripOriginLat').value);
  const originLng = parseFloat(document.getElementById('tripOriginLng').value);
  const destinationId = document.getElementById('tripDestination').value;
  const destination = plannerPlaces.find(place => place.id === destinationId);
  const preference = document.getElementById('tripPreference').value;
  const preferShade = document.getElementById('tripPreferShade').checked;

  if (!Number.isFinite(originLat) || !Number.isFinite(originLng) || Math.abs(originLat) > 90 || Math.abs(originLng) > 180) {
    panel.textContent = 'Enter valid start latitude and longitude.';
    return;
  }
  if (!destination) {
    panel.textContent = 'Choose a destination from the list first.';
    return;
  }

  button.disabled = true;
  panel.textContent = 'Checking the destination forecast…';
  let forecast = null;
  try {
    const response = await fetch(`/api/weather?lat=${encodeURIComponent(destination.latitude)}&lon=${encodeURIComponent(destination.longitude)}`);
    forecast = await response.json();
  } catch (err) {
    forecast = { available: false, message: 'Weather is unavailable right now.' };
  }
  button.disabled = false;

  const distance = haversineKm(originLat, originLng, destination.latitude, destination.longitude);
  const rainRisk = forecast && forecast.available && (forecast.rainNowMm >= 0.2 || forecast.rainChanceNext6Hours >= 40);
  const heatRisk = forecast && forecast.available && forecast.feelsLikeC >= 33;
  let recommendedMode = preference;
  if (preference === 'fastest' || preference === 'avoid-walking') recommendedMode = 'driving';
  if ((rainRisk || heatRisk) && preference === 'walking') recommendedMode = 'transit';

  panel.textContent = '';
  const heading = document.createElement('h3');
  heading.textContent = `Trip to ${destination.name}`;
  panel.appendChild(heading);
  const distanceLine = document.createElement('p');
  distanceLine.textContent = `Direct distance: about ${distance.toFixed(1)} km. This is a straight-line estimate; Google Maps calculates road and transit routes and live travel times.`;
  panel.appendChild(distanceLine);

  const weatherLine = document.createElement('p');
  if (forecast && forecast.available) {
    weatherLine.textContent = `Destination forecast: ${forecast.condition}, ${forecast.temperatureC.toFixed(1)}°C (feels like ${forecast.feelsLikeC.toFixed(1)}°C); rain chance up to ${forecast.rainChanceNext6Hours}% in the next 6 hours. ${forecast.advice}`;
  } else {
    weatherLine.textContent = (forecast && forecast.message) || 'Weather forecast is unavailable. You can still open route choices.';
  }
  panel.appendChild(weatherLine);

  const recommendation = document.createElement('p');
  let recommendationText = `Recommended route: ${routeModeLabel(recommendedMode)}.`;
  if (rainRisk || heatRisk) recommendationText += ' The forecast suggests limiting exposed walking where possible.';
  recommendation.textContent = recommendationText;
  panel.appendChild(recommendation);

  if (preferShade) {
    const shadeNote = document.createElement('p');
    shadeNote.textContent = 'Shade coverage is not verified in SpotGem. Check the route map for covered walkways and parks before choosing an outdoor segment.';
    panel.appendChild(shadeNote);
  }

  const linkRow = document.createElement('div');
  linkRow.className = 'trip-route-links';
  linkRow.appendChild(createGoogleRouteLink('Open recommended route in Google Maps', originLat, originLng, destination, recommendedMode));
  const alternatives = ['transit', 'walking', 'driving'];
  for (let i = 0; i < alternatives.length; i++) {
    if (alternatives[i] !== recommendedMode) {
      linkRow.appendChild(createGoogleRouteLink(routeModeLabel(alternatives[i]), originLat, originLng, destination, alternatives[i]));
    }
  }
  if (preferShade) {
    const shadeLink = document.createElement('a');
    shadeLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`covered walkway near ${destination.name}`)}`;
    shadeLink.target = '_blank';
    shadeLink.rel = 'noopener noreferrer';
    shadeLink.textContent = 'Search for covered walkways';
    linkRow.appendChild(shadeLink);
  }
  panel.appendChild(linkRow);

  const transitNote = document.createElement('p');
  transitNote.textContent = 'Google Maps supplies live transit availability and travel times. Confirm fares before boarding; SpotGem cannot verify whether a bus route is free.';
  panel.appendChild(transitNote);
}

function routeModeLabel(mode) {
  if (mode === 'transit') return 'Public transport';
  if (mode === 'walking') return 'Walking';
  return 'Driving directions';
}

function createGoogleRouteLink(label, originLat, originLng, destination, mode) {
  const link = document.createElement('a');
  const mapMode = mode === 'transit' ? 'transit' : (mode === 'walking' ? 'walking' : 'driving');
  link.href = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${originLat},${originLng}`)}&destination=${encodeURIComponent(`${destination.latitude},${destination.longitude}`)}&travelmode=${mapMode}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label;
  return link;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const radians = value => value * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2))
    * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// -------------------------------------------------------------
// 9. Event Bindings
// -------------------------------------------------------------
function bindEvents() {
  const mapControls = document.getElementById('mapControls');
  const mapControlsToggle = document.getElementById('mapControlsToggle');
  const mapControlsMenu = document.getElementById('mapControlsMenu');
  const darkModeToggle = document.getElementById('darkModeToggle');

  if (mapControls && mapControlsToggle && mapControlsMenu) {
    mapControlsToggle.addEventListener('click', () => {
      mapControlsMenu.hidden = !mapControlsMenu.hidden;
      mapControlsToggle.setAttribute('aria-expanded', String(!mapControlsMenu.hidden));
    });
    document.addEventListener('click', (event) => {
      if (!mapControls.contains(event.target)) {
        mapControlsMenu.hidden = true;
        mapControlsToggle.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !mapControlsMenu.hidden) {
        mapControlsMenu.hidden = true;
        mapControlsToggle.setAttribute('aria-expanded', 'false');
        mapControlsToggle.focus();
      }
    });
  }

  document.getElementById('mapZoomIn').addEventListener('click', () => map.zoomIn());
  document.getElementById('mapZoomOut').addEventListener('click', () => map.zoomOut());

  if (darkModeToggle) {
    darkModeToggle.checked = document.body.classList.contains('dark-mode');
    darkModeToggle.addEventListener('change', () => {
      document.body.classList.toggle('dark-mode', darkModeToggle.checked);
      localStorage.setItem('spotgem-dark-mode', String(darkModeToggle.checked));
    });
  }

  // Category Pills
  document.querySelectorAll('.pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentCategory = pill.dataset.category;
      loadPlaces();
    });
  });

  // Search Input
  const searchInput = document.getElementById('searchInput');
  searchInput.addEventListener('input', (e) => {
    currentSearch = e.target.value;
    loadPlaces();
  });

  // Rating Filter
  document.getElementById('ratingFilter').addEventListener('change', (e) => {
    currentMinRating = parseFloat(e.target.value);
    loadPlaces();
  });

  // 3D / 2D Map Perspective Toggle
  const btn3D = document.getElementById('btnMode3D');
  const btn2D = document.getElementById('btnMode2D');
  const wrapper = document.getElementById('mapWrapper');
  const hint = document.getElementById('mapOverlayHint');
  if (btn3D && btn2D && wrapper) {
    btn3D.addEventListener('click', () => {
      is3DMode = true;
      btn3D.classList.add('active');
      btn2D.classList.remove('active');
      wrapper.classList.add('mode-3d-diorama');
      if (hint) hint.innerHTML = '<span>Drag to orbit 3D map &bull; Click any floating pin to view spot</span>';
      fitDioramaScale();
    });
    btn2D.addEventListener('click', () => {
      is3DMode = false;
      btn2D.classList.add('active');
      btn3D.classList.remove('active');
      wrapper.classList.remove('mode-3d-diorama');
      if (hint) hint.innerHTML = '<span>Click anywhere on the map to pin a new location</span>';
      setTimeout(() => map && map.invalidateSize(), 60);
    });
  }

  // Modal Triggers
  document.getElementById('btnOpenAddModal').addEventListener('click', () => openModal('addModal'));
  document.getElementById('closeAddModal').addEventListener('click', () => closeModal('addModal'));
  document.getElementById('cancelAddBtn').addEventListener('click', () => closeModal('addModal'));

  document.getElementById('btnOpenAiModal').addEventListener('click', () => openModal('aiModal'));
  document.getElementById('closeAiModal').addEventListener('click', () => closeModal('aiModal'));
  document.getElementById('btnOpenMapGuide').addEventListener('click', () => openModal('mapGuideModal'));
  document.getElementById('closeMapGuideModal').addEventListener('click', () => closeModal('mapGuideModal'));
  document.getElementById('btnAskMapGuide').addEventListener('click', askMapGuide);

  document.getElementById('btnOpenExceptionDemo').addEventListener('click', () => openModal('exceptionModal'));
  document.getElementById('closeExceptionModal').addEventListener('click', () => closeModal('exceptionModal'));

  document.getElementById('closeDetailModal').addEventListener('click', () => closeModal('detailModal'));
  document.getElementById('btnOpenTripPlanner').addEventListener('click', () => {
    openModal('tripPlannerModal');
    loadPlannerDestinations();
  });
  document.getElementById('closeTripPlannerModal').addEventListener('click', () => closeModal('tripPlannerModal'));
  document.getElementById('btnUseCurrentLocation').addEventListener('click', useCurrentLocationForTrip);
  document.getElementById('btnBuildTripPlan').addEventListener('click', buildTripPlan);

  // Category switch in Add Modal
  document.getElementById('newCategory').addEventListener('change', (e) => {
    updateCategorySpecificFields(e.target.value);
  });

  // Add Place Form Submit
  document.getElementById('addPlaceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cat = document.getElementById('newCategory').value;
    const name = document.getElementById('newName').value;
    const address = document.getElementById('newAddress').value;
    const lat = parseFloat(document.getElementById('newLat').value);
    const lng = parseFloat(document.getElementById('newLng').value);
    const desc = document.getElementById('newDesc').value;
    const img = document.getElementById('newImageUrl').value;

    const payload = {
      categoryCode: cat,
      name: name,
      address: address,
      latitude: lat,
      longitude: lng,
      description: desc,
      imageUrl: img
    };

    if (cat === 'GEM') {
      payload.discoveredBy = document.getElementById('gemDiscoverer').value;
      payload.obscurityLevel = parseInt(document.getElementById('gemObscurity').value);
      payload.secretVibe = document.getElementById('gemVibe').value;
    } else if (cat === 'EAT') {
      payload.cuisineType = document.getElementById('eatCuisine').value;
      payload.priceRange = document.getElementById('eatPrice').value;
      payload.isHalal = document.getElementById('eatHalal').value === 'true';
      payload.signatureDish = document.getElementById('eatDish').value;
    } else {
      payload.activityType = document.getElementById('hanActivity').value;
      payload.hasFreeWifi = document.getElementById('hanWifi').value === 'true';
      payload.hasPowerSockets = document.getElementById('hanSockets').value === 'true';
      payload.bestTimeToVisit = document.getElementById('hanBestTime').value;
    }

    try {
      const res = await fetch('/api/places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        alert(`Backend Exception: ${data.error}\n${data.message}`);
        return;
      }

      alert('Place successfully saved to catalog (data/places.txt).');
      closeModal('addModal');
      loadPlaces();
      loadStats();
    } catch (err) {
      alert('Error saving place: ' + err.message);
    }
  });

  // AI Buttons
  document.getElementById('btnRunAiAnalysis').addEventListener('click', runAiHypeAnalysis);
  document.getElementById('btnRunAiExtract').addEventListener('click', runAiSpotExtraction);
  const btnImportPin = document.getElementById('btnImportPin');
  if (btnImportPin) btnImportPin.addEventListener('click', importVerifiedPin);
  const btnSendChat = document.getElementById('btnSendChat');
  if (btnSendChat) btnSendChat.addEventListener('click', sendChatQuestion);
  
  // Link Scan Button & Auto-paste detection
  const btnScanLink = document.getElementById('btnScanLink');
  if (btnScanLink) {
    btnScanLink.addEventListener('click', () => {
      const url = document.getElementById('aiSourceUrl').value;
      if (!url || !url.trim()) {
        alert('Please paste a TikTok or Reddit link first!');
        return;
      }
      scanSocialLink(url);
    });
  }

  const aiSourceUrlInput = document.getElementById('aiSourceUrl');
  if (aiSourceUrlInput) {
    aiSourceUrlInput.addEventListener('paste', () => {
      setTimeout(() => {
        const url = aiSourceUrlInput.value;
        if (url && (url.includes('tiktok.com') || url.includes('reddit.com') || url.startsWith('http'))) {
          scanSocialLink(url);
        }
      }, 200);
    });
  }

  // Exception Test Buttons
  document.querySelectorAll('.test-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      runExceptionTest(btn.dataset.type);
    });
  });
}

function openModal(id) {
  document.getElementById(id).style.display = 'flex';
}

function closeModal(id) {
  document.getElementById(id).style.display = 'none';
}

// -------------------------------------------------------------
// 9. Interactive 3D Architectural Kuala Lumpur Diorama Engine
//    (Matches Figma 3D Design + Live Java Backend Pins)
// -------------------------------------------------------------
function initDiorama3D() {
  const poster = document.getElementById('dioramaPoster');
  const landmarks = document.getElementById('dioramaLandmarks');
  const viewport = document.getElementById('diorama3DView');
  const resetBtn = document.getElementById('btnResetDiorama');
  if (!poster || !landmarks || !viewport) return;

  // 1. Build crisp SVG Cartography Poster + Title Block
  let blocksSvg = '';
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let gx = 20; gx < 840; gx += 46) {
    for (let gy = 40; gy < 1100; gy += 44) {
      if (gx > 450 && gy < 240) continue;
      if (rand() < 0.68) {
        const bx = (gx + rand() * 8).toFixed(1);
        const by = (gy + rand() * 8).toFixed(1);
        const bw = (20 + rand() * 18).toFixed(1);
        const bh = (16 + rand() * 18).toFixed(1);
        const fill = rand() > 0.5 ? '#EAE7DF' : '#E3DFD6';
        blocksSvg += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="2" fill="${fill}" />`;
      }
    }
  }

  const fineStreets = [
    'M -20 120 Q 220 145 450 110 Q 680 80 900 160',
    'M -20 210 Q 250 190 480 235 Q 700 265 900 220',
    'M -20 310 Q 210 340 460 295 Q 690 260 900 340',
    'M -20 420 Q 240 390 490 445 Q 720 480 900 410',
    'M -20 540 Q 220 570 460 520 Q 690 490 900 565',
    'M -20 670 Q 260 635 520 685 Q 730 715 900 660',
    'M -20 790 Q 210 825 490 780 Q 700 745 900 815',
    'M -20 910 Q 260 885 520 935 Q 710 960 900 905',
    'M -20 1030 Q 240 1060 510 1015 Q 720 980 900 1045',
    'M 80 -20 Q 115 280 75 560 Q 45 860 120 1180',
    'M 175 -20 Q 150 290 195 590 Q 230 880 165 1180',
    'M 290 -20 Q 320 310 270 620 Q 235 900 310 1180',
    'M 415 -20 Q 385 280 435 580 Q 470 880 395 1180',
    'M 545 -20 Q 570 300 525 600 Q 490 890 565 1180',
    'M 675 -20 Q 645 310 695 610 Q 730 900 655 1180',
    'M 790 -20 Q 815 300 770 600 Q 740 890 810 1180',
    'M 40 340 L 380 560 L 820 720',
    'M 120 760 L 440 560 L 760 290',
    'M 80 960 L 420 760 L 840 940',
    'M 140 180 L 450 380 L 720 490',
    'M 30 60 Q 210 90 420 55',
    'M 40 165 Q 240 185 455 150',
    'M 25 260 Q 260 285 520 250 Q 720 230 890 275',
    'M 25 480 Q 250 510 510 475 Q 710 450 890 505',
    'M 128 0 Q 150 320 118 680 Q 98 940 142 1156',
    'M 235 0 Q 210 300 250 660 Q 275 930 228 1156',
    'M 612 240 Q 635 540 598 850 L 618 1156',
  ];

  let streetsSvg = '';
  fineStreets.forEach((d, idx) => {
    const sw = idx >= 20 ? 1.4 : (idx % 3 === 0 ? 3.2 : 2);
    const col = idx >= 20 ? '#DCD8CE' : '#D4D0C7';
    streetsSvg += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`;
  });

  poster.innerHTML = `
    <svg width="876" height="1156" viewBox="0 0 876 1156" xmlns="http://www.w3.org/2000/svg" style="display:block;">
      <rect width="876" height="1156" fill="#F5F2EB" />
      <!-- Green Urban Parks -->
      <rect x="60" y="240" width="170" height="150" rx="24" fill="#DFE7DA" />
      <rect x="580" y="400" width="190" height="120" rx="18" fill="#DFE7DA" />
      <rect x="180" y="820" width="140" height="110" rx="16" fill="#DFE7DA" />
      <rect x="600" y="860" width="180" height="130" rx="20" fill="#DFE7DA" />
      <!-- City Footprint Blocks -->
      ${blocksSvg}
      <!-- Klang & Gombak Rivers -->
      <path d="M 210 -20 C 260 140 310 290 365 420 C 405 515 390 650 325 790 C 275 895 245 1010 230 1180" fill="none" stroke="#CFE0E6" stroke-width="18" stroke-linecap="round" />
      <path d="M 465 -20 C 435 120 405 260 365 420" fill="none" stroke="#CFE0E6" stroke-width="12" stroke-linecap="round" />
      <!-- Secondary Street Grid -->
      ${streetsSvg}
      <!-- Primary Arterials & Roundabout -->
      <path d="M 445 555 C 510 515 565 440 645 385" fill="none" stroke="#3D4044" stroke-width="12" stroke-linecap="round" />
      <path d="M 185 695 C 275 685 335 610 400 570" fill="none" stroke="#3D4044" stroke-width="10" stroke-linecap="round" />
      <path d="M 440 595 C 485 710 505 830 465 965" fill="none" stroke="#3D4044" stroke-width="11" stroke-linecap="round" />
      <path d="M 365 375 C 390 435 415 480 425 520" fill="none" stroke="#3D4044" stroke-width="9" stroke-linecap="round" />
      <path d="M 445 555 C 510 515 565 440 645 385" fill="none" stroke="#C9C6BE" stroke-width="1.2" />
      <path d="M 440 595 C 485 710 505 830 465 965" fill="none" stroke="#C9C6BE" stroke-width="1.2" />
      <circle cx="430" cy="560" r="56" fill="#3D4044" stroke="#F5F2EB" stroke-width="2.5" />
      <circle cx="430" cy="560" r="37" fill="#7FB0C2" stroke="#D9D6CE" stroke-width="3" />
      <!-- Title Typography -->
      <text x="836" y="84" text-anchor="end" font-family="Inter, sans-serif" font-weight="800" font-size="42" letter-spacing="2" fill="#2B2E33">KUALA LUMPUR</text>
      <text x="836" y="114" text-anchor="end" font-family="Inter, sans-serif" font-weight="600" font-size="20" letter-spacing="4" fill="#555961">MALAYSIA</text>
    </svg>
  `;

  // 2. Build 3D Extruded Architectural Landmarks
  landmarks.innerHTML = '';

  const addGroundShadow = (x, y, w, d, r = 6, op = 0.16) => {
    const sh = document.createElement('div');
    sh.className = 'ground-shadow';
    sh.style.left = `${x}px`;
    sh.style.top = `${y}px`;
    sh.style.width = `${w}px`;
    sh.style.height = `${d}px`;
    sh.style.borderRadius = `${r}px`;
    sh.style.background = `rgba(31, 35, 40, ${op})`;
    landmarks.appendChild(sh);
  };

  const addBox3D = (x, y, w, d, zBase, h, palette, glass = false) => {
    const box = document.createElement('div');
    box.className = 'box3d';
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
    box.style.width = `${w}px`;
    box.style.height = `${d}px`;

    const makeFace = (fw, fh, fx, fy, tz, rx, ry, bg, isGlass) => {
      const f = document.createElement('div');
      f.className = 'box3d-face' + (isGlass ? ' glass' : '');
      f.style.width = `${Math.max(1, fw)}px`;
      f.style.height = `${Math.max(1, fh)}px`;
      f.style.left = `${fx}px`;
      f.style.top = `${fy}px`;
      f.style.background = isGlass
        ? `linear-gradient(180deg, #${bg} 0%, #${palette.shadow || bg} 100%)`
        : `#${bg}`;
      f.style.transform = `translateZ(${tz}px) rotateX(${rx}deg) rotateY(${ry}deg)`;
      box.appendChild(f);
    };

    makeFace(w, d, 0, 0, zBase + h, 0, 0, palette.top, false);
    makeFace(w, h, 0, d - h / 2, zBase + h / 2, -90, 0, palette.south, glass);
    makeFace(h, d, w - h / 2, 0, zBase + h / 2, 0, 90, palette.east, glass);
    makeFace(h, d, -h / 2, 0, zBase + h / 2, 0, -90, palette.west, glass);
    makeFace(w, h, 0, -h / 2, zBase + h / 2, 90, 0, palette.north || palette.west, glass);

    landmarks.appendChild(box);
  };

  const creamStone = { top: 'F2EFE7', south: 'DAD3C6', east: 'C5BEB0', west: 'EAE5DA', north: 'BDB6A8' };
  const goldSpire = { top: 'F6C851', south: 'DFAC34', east: 'BE8E22', west: 'F1C346', north: 'A97B19' };
  const terracotta = { top: 'B85D43', south: 'E5DCCE', east: 'CEC2B1', west: 'EFE7DA', north: 'BFB2A0' };
  const glassSilver = { top: 'DCE6EC', south: '597B91', east: '3C5A6E', west: '84A3B8', north: '324C5E', shadow: '395264' };
  const glassBlue = { top: 'B8D0DF', south: '3A6687', east: '274B66', west: '5E8AA8', north: '213F57', shadow: '203A4F' };
  const glassTeal = { top: 'BDDAD8', south: '3E7D7B', east: '2A5D5B', west: '609E9B', north: '224D4B', shadow: '234847' };
  const whiteTower = { top: 'F0F2F4', south: 'CFD6DD', east: 'B0BAC4', west: 'E3E8EC', north: '9AA6B2', shadow: '9DA8B4' };

  // National Monument Obelisk (Upper Left)
  addGroundShadow(248, 304, 114, 110, 6, 0.15);
  addBox3D(254, 308, 98, 98, 0, 14, creamStone);
  addBox3D(274, 328, 58, 58, 14, 14, creamStone);
  addBox3D(290, 344, 26, 26, 28, 145, { top: 'EFECE4', south: 'DDD8CC', east: 'C4BEB1', west: 'ECE8DF', north: 'B6B0A4' });
  addBox3D(285, 339, 36, 36, 173, 8, creamStone);
  addBox3D(296, 350, 14, 14, 181, 28, goldSpire);

  // Sultan Abdul Samad / Pasar Seni Heritage Courtyard (Upper Middle)
  addGroundShadow(388, 256, 134, 96, 6, 0.16);
  const lawn = document.createElement('div');
  lawn.className = 'heritage-lawn';
  lawn.style.left = '394px';
  lawn.style.top = '260px';
  lawn.style.width = '124px';
  lawn.style.height = '86px';
  landmarks.appendChild(lawn);
  addBox3D(398, 264, 116, 20, 0, 22, terracotta);
  addBox3D(398, 322, 116, 20, 0, 22, terracotta);
  addBox3D(398, 284, 20, 38, 0, 22, terracotta);
  addBox3D(494, 284, 20, 38, 0, 22, terracotta);
  addBox3D(445, 318, 22, 22, 22, 34, { top: '8E4735', south: 'E7DDD0', east: 'D1C5B4', west: 'EFE8DC', north: 'C2B5A3' });

  // Petronas Twin Towers & KLCC Skyline (Right)
  addGroundShadow(546, 388, 265, 165, 10, 0.18);
  addBox3D(595, 496, 146, 46, 0, 38, glassTeal, true);
  addBox3D(610, 502, 116, 32, 38, 16, whiteTower);
  addBox3D(548, 452, 44, 44, 0, 110, whiteTower, true);
  addBox3D(610, 392, 46, 46, 0, 175, glassSilver, true);
  addBox3D(619, 401, 28, 28, 175, 36, glassSilver, true);
  addBox3D(629, 411, 8, 8, 211, 34, { top: 'FFFFFF', south: 'CBD5E1', east: '94A3B8', west: 'E2E8F0', north: '64748B' });
  addBox3D(684, 402, 46, 46, 0, 175, glassSilver, true);
  addBox3D(693, 411, 28, 28, 175, 36, glassSilver, true);
  addBox3D(703, 421, 8, 8, 211, 34, { top: 'FFFFFF', south: 'CBD5E1', east: '94A3B8', west: 'E2E8F0', north: '64748B' });
  addBox3D(656, 414, 28, 14, 100, 12, { top: 'E2E8F0', south: '94A3B8', east: '64748B', west: 'CBD5E1', north: '475569' });
  addBox3D(742, 440, 44, 44, 0, 148, glassBlue, true);
  addBox3D(750, 448, 28, 28, 148, 22, glassBlue, true);
  addBox3D(796, 488, 38, 38, 0, 104, glassBlue, true);

  // Roundabout Fountain Spire
  addBox3D(418, 548, 24, 24, 0, 10, creamStone);
  addBox3D(424, 554, 12, 12, 10, 48, { top: 'F1F5F9', south: '94A3B8', east: '64748B', west: 'CBD5E1', north: '475569' });

  // Botanical Pavilion & Zhongshan Attic Shophouse
  addGroundShadow(92, 540, 106, 98, 50, 0.14);
  const mound = document.createElement('div');
  mound.className = 'garden-mound';
  mound.style.left = '94px';
  mound.style.top = '542px';
  mound.style.width = '102px';
  mound.style.height = '94px';
  landmarks.appendChild(mound);
  addBox3D(116, 560, 58, 58, 3, 20, creamStone);
  addBox3D(128, 572, 34, 34, 23, 18, terracotta);
  addBox3D(141, 585, 8, 8, 41, 28, goldSpire);

  addGroundShadow(188, 690, 68, 62, 6, 0.16);
  addBox3D(192, 694, 58, 52, 0, 46, creamStone);
  addBox3D(189, 691, 64, 58, 46, 10, terracotta);
  addBox3D(207, 707, 26, 26, 56, 30, creamStone);

  addBox3D(298, 616, 36, 24, 0, 16, creamStone);
  addBox3D(296, 614, 40, 28, 16, 6, terracotta);
  addBox3D(342, 600, 32, 24, 0, 14, creamStone);
  addBox3D(340, 598, 36, 28, 14, 6, terracotta);

  // UM Commons & Southern Cafe Loft
  addGroundShadow(594, 756, 128, 92, 8, 0.16);
  addBox3D(600, 766, 114, 34, 0, 28, { top: 'A6B4BA', south: 'E2DED4', east: 'C5C0B4', west: 'EFECE4', north: 'B5B0A4' });
  addBox3D(640, 744, 36, 78, 0, 32, { top: '8EA4B2', south: 'D8D4CA', east: 'BDB8AC', west: 'EAE7DF', north: 'AFA99D' });
  addBox3D(462, 856, 48, 36, 0, 22, creamStone);
  addBox3D(459, 853, 54, 42, 22, 8, terracotta);
  addBox3D(642, 898, 76, 42, 0, 24, { top: '4A6158', south: 'D6D0C4', east: 'BCB5A8', west: 'E6E1D7', north: 'AAA396' });

  // Miniature 3D Vehicles
  const vehicles = [
    { x: 185, y: 465, c: 'D9534F' },
    { x: 245, y: 462, c: '2E86AB' },
    { x: 530, y: 546, c: 'E07A5F' },
    { x: 546, y: 635, c: '3D8BAE' },
    { x: 538, y: 710, c: '9E3B33' },
    { x: 515, y: 955, c: '2A9D8F' },
  ];
  vehicles.forEach(v => {
    addBox3D(v.x, v.y, 16, 10, 1, 9, { top: v.c, south: v.c, east: '22252A', west: '3A3F47', north: '22252A' });
  });

  // 3. Interactive Orbit & Zoom Handlers
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;

  viewport.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.diorama-pin-badge-wrap') || e.target.closest('.diorama-pin-anchor') || e.target.closest('.diorama-reset-btn')) {
      return;
    }
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    viewport.setPointerCapture(e.pointerId);
  });

  viewport.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    dioramaCam.rz = Math.max(-45, Math.min(25, dioramaCam.rz + dx * 0.25));
    dioramaCam.rx = Math.max(16, Math.min(64, dioramaCam.rx - dy * 0.25));
    applyDioramaCamera();
  });

  viewport.addEventListener('pointerup', () => { isDragging = false; });
  viewport.addEventListener('pointercancel', () => { isDragging = false; });

  viewport.addEventListener('wheel', (e) => {
    if (!is3DMode) return;
    e.preventDefault();
    dioramaCam.zoom = Math.max(0.65, Math.min(1.55, dioramaCam.zoom - e.deltaY * 0.0008));
    fitDioramaScale();
  }, { passive: false });

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      dioramaCam = { ...DEFAULT_CAM };
      applyDioramaCamera();
      fitDioramaScale();
    });
  }

  window.addEventListener('resize', fitDioramaScale);
  applyDioramaCamera();
  fitDioramaScale();
}

function applyDioramaCamera() {
  const pivot = document.getElementById('dioramaPivot');
  if (!pivot) return;
  pivot.style.transform = `rotateX(${dioramaCam.rx}deg) rotateY(${dioramaCam.ry}deg) rotateZ(${dioramaCam.rz}deg)`;

  // Counter-rotate floating SpotGem pills so labels always stay readable upright
  document.querySelectorAll('.diorama-pin-pill-inner').forEach(el => {
    el.style.transform = `translate(-50%, -50%) rotateZ(${-dioramaCam.rz}deg) rotateY(${-dioramaCam.ry}deg) rotateX(${-dioramaCam.rx}deg)`;
  });
}

function fitDioramaScale() {
  const wrapper = document.getElementById('mapWrapper');
  const scene = document.getElementById('dioramaScene');
  if (!wrapper || !scene) return;
  const w = wrapper.clientWidth || 900;
  const h = wrapper.clientHeight || 700;
  const baseScale = Math.min((w * 0.88) / 960, (h * 0.86) / 980);
  scene.style.transform = `scale(${(baseScale * dioramaCam.zoom).toFixed(3)})`;
}

function renderDioramaPins(places) {
  const pinsLayer = document.getElementById('dioramaPins');
  if (!pinsLayer) return;
  pinsLayer.innerHTML = '';

  // Map KL Lat/Lng coordinates into the 876x1156 diorama poster space
  const minLat = 3.114, maxLat = 3.158;
  const minLng = 101.616, maxLng = 101.712;

  const placedCoords = [];

  places.forEach((p, idx) => {
    // Normalize into safe map area avoiding top-right title block
    let nx = ((p.longitude - minLng) / (maxLng - minLng));
    let ny = 1 - ((p.latitude - minLat) / (maxLat - minLat));
    nx = Math.max(0.08, Math.min(0.90, nx));
    ny = Math.max(0.22, Math.min(0.88, ny));

    let px = 80 + nx * 700;
    let py = 180 + ny * 820;

    // Deterministic gentle de-clustering if places share Chinatown/Pasar Seni coordinates
    for (let k = 0; k < placedCoords.length; k++) {
      const prev = placedCoords[k];
      const dx = px - prev.px;
      const dy = py - prev.py;
      if (Math.hypot(dx, dy) < 62) {
        const angle = (idx * 2.1);
        px += Math.cos(angle) * 58;
        py += Math.sin(angle) * 44;
      }
    }
    placedCoords.push({ px, py });

    let colorHex = '#6D5DF6'; // GEM
    if (p.categoryCode === 'EAT') colorHex = '#F97316';
    else if (p.categoryCode === 'HAN') colorHex = '#10B981';

    const zFloat = 68 + ((idx % 3) * 18);

    // 1. Ground anchor dot
    const anchor = document.createElement('div');
    anchor.className = 'diorama-pin-anchor';
    anchor.style.left = `${px - 7}px`;
    anchor.style.top = `${py - 7}px`;
    anchor.style.backgroundColor = colorHex;
    anchor.title = p.name;
    anchor.addEventListener('click', (e) => {
      e.stopPropagation();
      openPlaceDetails(p.id);
    });
    pinsLayer.appendChild(anchor);

    // 2. Vertical 3D stem (two crossed planes so visible from all angles)
    const stem = document.createElement('div');
    stem.className = 'box3d';
    stem.style.left = `${px - 1.5}px`;
    stem.style.top = `${py - 1.5}px`;
    stem.style.width = '3px';
    stem.style.height = '3px';
    const stemFace1 = document.createElement('div');
    stemFace1.className = 'box3d-face';
    stemFace1.style.width = '2.5px';
    stemFace1.style.height = `${zFloat}px`;
    stemFace1.style.left = '0px';
    stemFace1.style.top = `${1.5 - zFloat / 2}px`;
    stemFace1.style.background = colorHex;
    stemFace1.style.backfaceVisibility = 'visible';
    stemFace1.style.transform = `translateZ(${zFloat / 2}px) rotateX(-90deg)`;
    stem.appendChild(stemFace1);

    const stemFace2 = document.createElement('div');
    stemFace2.className = 'box3d-face';
    stemFace2.style.width = `${zFloat}px`;
    stemFace2.style.height = '2.5px';
    stemFace2.style.left = `${1.5 - zFloat / 2}px`;
    stemFace2.style.top = '0px';
    stemFace2.style.background = colorHex;
    stemFace2.style.backfaceVisibility = 'visible';
    stemFace2.style.transform = `translateZ(${zFloat / 2}px) rotateY(90deg)`;
    stem.appendChild(stemFace2);
    pinsLayer.appendChild(stem);

    // 3. Floating billboarded SpotGem Pill Badge
    const wrap = document.createElement('div');
    wrap.className = 'diorama-pin-badge-wrap';
    wrap.dataset.placeId = p.id;
    wrap.style.left = `${px}px`;
    wrap.style.top = `${py}px`;
    wrap.style.transform = `translateZ(${zFloat + 6}px)`;

    const shortName = p.name.length > 22 ? p.name.slice(0, 20) + '…' : p.name;

    const pillInner = document.createElement('div');
    pillInner.className = 'diorama-pin-pill-inner';
    pillInner.style.transform = `translate(-50%, -50%) rotateZ(${-dioramaCam.rz}deg) rotateY(${-dioramaCam.ry}deg) rotateX(${-dioramaCam.rx}deg)`;
    pillInner.innerHTML = `
      <div class="diorama-pin-pill" style="border-color: ${colorHex};" title="${p.name} (${p.address})">
        <span class="diorama-pin-dot" style="background:${colorHex};"></span>
        <span>${shortName}</span>
        <span class="diorama-pin-rating">&starf; ${p.rating.toFixed(1)}</span>
      </div>
    `;
    wrap.appendChild(pillInner);

    wrap.addEventListener('click', (e) => {
      e.stopPropagation();
      openPlaceDetails(p.id);
    });

    pinsLayer.appendChild(wrap);
  });
}

