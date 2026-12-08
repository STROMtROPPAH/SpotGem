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

// On DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  document.body.classList.toggle('dark-mode', localStorage.getItem('spotgem-dark-mode') === 'true');
  initMap();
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
    className: 'custom-map-pin pin-map-style',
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

}

function highlightAndCenterMap(place) {
  map.setView([place.latitude, place.longitude], 15, { animate: true });
  document.querySelectorAll('.place-card').forEach(c => c.classList.remove('active-card'));
  const targetCard = document.getElementById(`card-${place.id}`);
  if (targetCard) {
    targetCard.classList.add('active-card');
    targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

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
// -------------------------------------------------------------
// 6c-2. Ask AI Maps — floating chat drawer
// -------------------------------------------------------------
function toggleAiChatDrawer() {
  const drawer = document.getElementById('aiChatDrawer');
  const fab = document.getElementById('aiChatFab');
  if (!drawer || !fab) return;
  const isOpen = drawer.classList.toggle('is-open');
  fab.setAttribute('aria-expanded', String(isOpen));
  drawer.setAttribute('aria-hidden', String(!isOpen));
  if (isOpen) {
    const input = document.getElementById('aiChatInput');
    if (input) input.focus();
  }
}

function cleanChatFormatting(text) {
  return String(text || '')
    .replace(/(^|\n)[ \t]*\*{3,}[ \t]*(?=\n|$)/g, '$1')
    .replace(/(^|\n)[ \t]*\*+[ \t]+/g, '$1• ')
    .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
    .replace(/(^|\n)[ \t]*#{1,6}[ \t]+/g, '$1');
}

function needsExternalPlaceSearch(question, answer) {
  const q = String(question || '').toLowerCase();
  const a = String(answer || '').toLowerCase();
  const placeIntent = ['where', 'find', 'search', 'recommend', 'suggest', 'near', 'food', 'cafe', 'café', 'restaurant', 'makan', 'eat', 'place', 'spot', 'nasi ']
    .some(term => q.includes(term));
  const missingFromCatalog = ['not listed', 'not in the saved', 'could not find', "couldn't find", 'cannot find', 'no matching place', 'does not contain']
    .some(term => a.includes(term));
  return placeIntent || missingFromCatalog;
}

function appendChatMessage(role, text, engine, errorMessage, searchQuestion) {
  const container = document.getElementById('aiChatMessages');
  if (!container) return;
  const wrap = document.createElement('div');
  wrap.className = `chat-msg chat-msg-${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';
  bubble.textContent = cleanChatFormatting(text);
  if (role === 'bot' && searchQuestion && needsExternalPlaceSearch(searchQuestion, text)) {
    const searchLink = document.createElement('a');
    searchLink.className = 'chat-external-search';
    searchLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchQuestion)}`;
    searchLink.target = '_blank';
    searchLink.rel = 'noopener noreferrer';
    searchLink.textContent = 'Search Google Maps for live listings ↗';
    bubble.appendChild(searchLink);
  }
  if (engine) {
    const engineLine = document.createElement('span');
    engineLine.className = 'chat-engine';
    engineLine.textContent = engine;
    bubble.appendChild(engineLine);
  }
  if (errorMessage) {
    const errLine = document.createElement('span');
    errLine.className = 'chat-error';
    errLine.textContent = `Live AI note: ${errorMessage} — offline guide used instead.`;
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
  bubble.innerHTML = '<span class="chat-typing"><span></span><span></span><span></span></span>';
  wrap.appendChild(bubble);
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
  return wrap;
}

async function sendAiChatMessage() {
  const input = document.getElementById('aiChatInput');
  const drawer = document.getElementById('aiChatDrawer');
  if (!input || !drawer) return;
  const question = input.value.trim();
  if (!question) return;

  // Ensure the drawer is open when a suggestion chip is used
  if (!drawer.classList.contains('is-open')) toggleAiChatDrawer();

  appendChatMessage('user', question);
  input.value = '';
  const typingBubble = appendChatTyping();

  const importedContext = document.getElementById('aiRawText') ? document.getElementById('aiRawText').value.trim() : '';

  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question, importedContext: importedContext })
    });
    const data = await res.json();
    if (typingBubble) typingBubble.remove();
    if (data.success) {
      appendChatMessage('bot', data.answer, `Engine: ${data.engine}`, data.errorMessage, question);
      const engineLabel = document.getElementById('aiChatEngine');
      if (engineLabel) engineLabel.textContent = data.engine;
    } else {
      appendChatMessage('bot', data.errorMessage || 'Chat failed. Please try again.');
    }
  } catch (err) {
    if (typingBubble) typingBubble.remove();
    appendChatMessage('bot', `Connection error: ${err.message}. Is the SpotGem server running?`);
  }
}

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
  const sidebar = document.querySelector('.sidebar');
  const sidebarContent = document.getElementById('sidebarContent');
  const sidebarToggle = document.getElementById('sidebarToggle');
  if (sidebar && sidebarContent && sidebarToggle) {
    let sidebarPointerId = null;
    let sidebarDragStartX = 0;
    let sidebarDragDeltaX = 0;
    let sidebarWasDragged = false;
    let suppressSidebarClick = false;

    const setSidebarCollapsed = (collapsed) => {
      sidebar.classList.toggle('is-collapsed', collapsed);
      document.body.classList.toggle('sidebar-collapsed', collapsed);
      sidebarContent.setAttribute('aria-hidden', String(collapsed));
      sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
      sidebarToggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Minimize sidebar');
      sidebarToggle.title = collapsed ? 'Expand sidebar' : 'Minimize sidebar';
      sidebarToggle.querySelector('span').textContent = collapsed ? '<' : '>';
    };

    sidebarToggle.addEventListener('click', (event) => {
      if (suppressSidebarClick) {
        suppressSidebarClick = false;
        event.preventDefault();
        return;
      }
      setSidebarCollapsed(!sidebar.classList.contains('is-collapsed'));
    });

    sidebarToggle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      sidebarPointerId = event.pointerId;
      sidebarDragStartX = event.clientX;
      sidebarDragDeltaX = 0;
      sidebarWasDragged = false;
      sidebarToggle.setPointerCapture(event.pointerId);
    });

    sidebarToggle.addEventListener('pointermove', (event) => {
      if (event.pointerId !== sidebarPointerId) return;
      sidebarDragDeltaX = event.clientX - sidebarDragStartX;
      if (Math.abs(sidebarDragDeltaX) < 6) return;
      sidebarWasDragged = true;
      sidebar.classList.add('is-dragging');
      sidebar.style.setProperty('--sidebar-drag-offset', `${sidebarDragDeltaX}px`);
    });

    const finishSidebarDrag = (event) => {
      if (event.pointerId !== sidebarPointerId) return;
      const wasCollapsed = sidebar.classList.contains('is-collapsed');
      if (sidebarWasDragged) {
        setSidebarCollapsed(wasCollapsed ? sidebarDragDeltaX < 50 : sidebarDragDeltaX <= -50);
        suppressSidebarClick = true;
        window.setTimeout(() => { suppressSidebarClick = false; }, 250);
      }
      sidebar.classList.remove('is-dragging');
      sidebar.style.removeProperty('--sidebar-drag-offset');
      sidebarPointerId = null;
      sidebarWasDragged = false;
    };

    sidebarToggle.addEventListener('pointerup', finishSidebarDrag);
    sidebarToggle.addEventListener('pointercancel', finishSidebarDrag);
  }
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
      document.querySelectorAll('.pill').forEach(p => {
        p.classList.remove('active');
        p.setAttribute('aria-pressed', 'false');
      });
      pill.classList.add('active');
      pill.setAttribute('aria-pressed', 'true');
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

  // Ask AI Maps drawer
  const aiChatFab = document.getElementById('aiChatFab');
  if (aiChatFab) aiChatFab.addEventListener('click', toggleAiChatDrawer);
  const aiChatClose = document.getElementById('aiChatClose');
  if (aiChatClose) aiChatClose.addEventListener('click', toggleAiChatDrawer);

  // Settings (API keys)
  const btnOpenSettings = document.getElementById('btnOpenSettings');
  if (btnOpenSettings) btnOpenSettings.addEventListener('click', () => openModal('settingsModal'));
  const closeSettingsModal = document.getElementById('closeSettingsModal');
  if (closeSettingsModal) closeSettingsModal.addEventListener('click', () => closeModal('settingsModal'));
  const aiChatForm = document.getElementById('aiChatForm');
  if (aiChatForm) {
    aiChatForm.addEventListener('submit', (event) => {
      event.preventDefault();
      sendAiChatMessage();
    });
  }
  document.querySelectorAll('.chat-suggestion').forEach(chip => {
    chip.addEventListener('click', () => {
      const input = document.getElementById('aiChatInput');
      if (input) {
        input.value = chip.dataset.question || chip.textContent;
        sendAiChatMessage();
      }
    });
  });
  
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
