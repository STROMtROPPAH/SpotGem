import fs from 'node:fs';
import path from 'node:path';
import {
  calculateAuthenticityScore,
  CategoryCode,
  DuplicatePlaceException,
  EmptyReviewException,
  InvalidInputException,
  InvalidRatingException,
  LoginFailedException,
  PlaceNotFoundException,
  PlaceRecord,
  placeToFileString,
  ReviewRecord,
  reviewToFileString,
  StorageCapacityException,
  UserRecord,
  userToFileString,
} from './types.ts';

const MAX_PLACES = 1000;
const MAX_REVIEWS = 2000;
const MAX_USERS = 500;

const DEFAULT_PLACES_LINES = [
  'GEM|GEM-001|The Zhongshan Building Vinyl Attic|Jalan Rotan, Kampung Attap, KL|3.1388|101.6962|4.9|18|An artsy indie heritage compound with underground vinyl records, artisanal coffee, and quiet reading corners.|2026-10-12|/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg|SpotGem Community|9|Vintage Retro & Cozy Arts',
  'GEM|GEM-002|Kedai Kopi Kam Lun Tai Secret Loft|125 Jalan Petaling, Chinatown, KL|3.1439|101.6974|4.8|14|Hidden retro tea lounge above a 100-year-old traditional pastry shop. Peaceful sanctuary away from the tourist crowd.|2026-10-28|/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg|SpotGem Community|8|Nostalgic Heritage & Silent Vibes',
  'EAT|EAT-001|Warung Mee Tarik Pasar Seni|34 Jalan Sultan, City Centre, KL|3.1425|101.697|4.7|45|Hand-pulled fresh noodles and juicy beef dumplings at student-friendly prices. Authentic Chinese Muslim recipe.|2026-09-15|/src/assets/images/kl_mee_tarik_noodles_1796874255955.jpg|Handmade Chinese Muslim|$|true|Braised Beef Lamian',
  'EAT|EAT-002|Niko Neko Matcha 1.5|181 Jalan Tun H.S. Lee, Chinatown, KL|3.1451|101.6978|4.3|62|Famous aesthetic artisanal matcha bar. Viral on TikTok; authentic matcha quality though often has a 30-min queue.|2026-08-20|/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg|Specialty Japanese Matcha|$$|true|Yuri Matcha Latte',
  'EAT|EAT-003|Village Park Restaurant|5, Jalan SS 21/37, Damansara Utama, PJ|3.138|101.6234|4.8|88|Legendary crispy spiced fried chicken with fragrant coconut rice and sweet-spicy sambal. Malaysian institution.|2026-08-01|/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg|Malaysian Nasi Lemak|$|true|Nasi Lemak Ayam Goreng',
  'HAN|HAN-001|Taman Tugu Forest Trail & Deck|Pesiaran Sultan Salahuddin, KL|3.1534|101.6841|4.9|43|Beautiful 66-acre urban forest with wooden boardwalks, benches, and shaded nature paths. Perfect group unwind spot.|2026-07-04|/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg|Nature Walk & Unwind|false|false|Weekend Mornings (7:30 AM)',
  'HAN|HAN-002|Co-Working Commons @ UM Central|Universiti Malaya, Lembah Pantai, KL|3.1189|101.6638|4.8|74|Air-conditioned campus study lounge with high-speed WiFi, plenty of sockets, and whiteboard cubicles.|2026-06-10|/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg|Study & Final Exam Prep|true|true|Late Evenings',
  'HAN|HAN-003|Kedai Beli-Belah Bundles & Vinyls|Jalan Telawi, Bangsar, KL|3.1315|101.6738|4.7|29|Community thrift shop with curated Y2K vintage tees, classic film cameras, and Japanese denim jackets.|2026-09-02|/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg|Thrift & Vintage Finds|true|false|Friday Evenings',
  'GEM|GEM-009|Kwai Chai Hong Heritage Alley|Lorong Panggung, Chinatown, KL|3.1419|101.6976|4.7|31|Restored 1960s back-lane courtyard tucked behind Petaling Street with red lanterns, heritage murals, and indie tea houses.|2026-11-26|/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg|SpotGem Community|7|Heritage Alley & Morning Light',
  "EAT|EAT-010|TG's Nasi Kandar Kampung Pandan|Jalan Kampung Pandan, KL|3.1295|101.7250|4.6|32|Legendary late-night nasi kandar with thick curry dhaba-style kuah. Student portion affordable before 8pm.|2026-12-05|/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg|Indian Muslim|$$|true|Nasi Kandar Ayam Ros",
  'HAN|HAN-010|Perdana Botanical Garden Lake Loop|Jalan Cenderawasih, KL|3.1433|101.6935|4.8|27|Shaded lakeside walking loop with Herbarium canopy and free gazebos. Great for sunset walks and group picnics.|2026-12-05|/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg|Study & Relax|true|false|Late afternoon',
  'GEM|GEM-011|REXKL BookXcess Rooftop Corner|80 Jalan Sultan, Chinatown, KL|3.1448|101.6957|4.6|28|Reborn cinema-turned creative hub featuring floor-to-ceiling tiered labyrinth bookshelves, vintage stalls, and quiet reading steps.|2026-12-05|/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg|SpotGem Community|7|Indie Creative & Chill',
  "EAT|EAT-012|Devil's Curry Section 17 PJ|Jalan 17/44, Petaling Jaya|3.1208|101.6235|4.4|18|Famous Devil's Curry with Portuguese-Eurasian kick. Huge portions, shareable among 3 students for under RM30.|2026-12-05|/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg|Eurasian|$$|false|Devil Curry Pork",
  'HAN|HAN-013|Universiti Malaya Rimba Ilmu Trail|Universiti Malaya, Lembah Pantai|3.1190|101.6690|4.7|24|Free campus botanical forest trail with canopy shade, perfect for morning walks between lectures. Bring water.|2026-12-05|/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg|Nature Walk|true|false|Early morning',
  'GEM|GEM-014|The Attic Bar Changkat Bukit Bintang|Changkat Bukit Bintang, KL|3.1505|101.7125|4.3|15|Cozy retro attic lounge with vinyl-only nights. Moody lantern lighting and hidden doorway entrance.|2026-12-05|/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg|SpotGem Community|6|Retro Music & Night Vibes',
  'EAT|EAT-015|Medan Selera Stadium Victory Nasi Lemak|Jalan Stadium, Kuchai Lama|3.1104|101.6848|4.6|38|Humble stall selling crisp fried chicken nasi lemak and pandan rice. Breakfast queue starts early by 7:30am.|2026-12-05|/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg|Malay|$|true|Nasi Lemak Ayam Goreng',
  'HAN|HAN-016|PJ Live Arts Open Mic Corner|Jaya One, Petaling Jaya|3.1268|101.6380|4.4|11|Indie open-mic and improv nights in a converted greenhouse space. Free entry on Wednesdays for students.|2026-12-05|/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg|Performing Arts|true|true|Wednesday nights',
];

const DEFAULT_REVIEWS_LINES: string[] = [];

const DEFAULT_USERS_LINES: string[] = [];

export class SpotGemStore {
  private readonly dataDir: string;
  private readonly reportsDir: string;
  private readonly placesFile: string;
  private readonly reviewsFile: string;
  private readonly usersFile: string;

  private places: PlaceRecord[] = [];
  private reviews: ReviewRecord[] = [];
  private users: UserRecord[] = [];

  constructor(rootDir = process.cwd()) {
    this.dataDir = path.join(rootDir, 'data');
    this.reportsDir = path.join(rootDir, 'reports');
    this.placesFile = path.join(this.dataDir, 'places.txt');
    this.reviewsFile = path.join(this.dataDir, 'reviews.txt');
    this.usersFile = path.join(this.dataDir, 'users.txt');
    this.ensureDirs();
    this.loadAll();
  }

  private ensureDirs(): void {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      fs.mkdirSync(this.reportsDir, { recursive: true });
    } catch {
      // Ignore if read-only
    }
  }

  private loadAll(): void {
    this.loadPlaces();
    this.loadReviews();
    this.loadUsers();
  }

  private parsePlaceLine(line: string): PlaceRecord | null {
    const parts = line.split('|');
    if (parts.length < 12) return null;
    const typeTag = parts[0].toUpperCase();
    const id = parts[1];
    const name = parts[2];
    const address = parts[3];
    const latitude = Number.parseFloat(parts[4]);
    const longitude = Number.parseFloat(parts[5]);
    const rating = Number.parseFloat(parts[6]);
    const totalReviews = Number.parseInt(parts[7], 10);
    const description = parts[8];
    const dateAdded = parts[9];
    const imageUrl = parts[10];

    if (typeTag === 'GEM' && parts.length >= 14) {
      const base = {
        id,
        type: 'Hidden Gem' as const,
        categoryCode: 'GEM' as const,
        name,
        address,
        latitude,
        longitude,
        rating,
        totalReviews,
        description,
        dateAdded,
        imageUrl,
        discoveredBy: parts[11],
        obscurityLevel: Number.parseInt(parts[12], 10) || 8,
        secretVibe: parts[13],
      };
      return { ...base, authenticityScore: calculateAuthenticityScore(base) };
    }

    if (typeTag === 'EAT' && parts.length >= 15) {
      const base = {
        id,
        type: 'Food & Cafe' as const,
        categoryCode: 'EAT' as const,
        name,
        address,
        latitude,
        longitude,
        rating,
        totalReviews,
        description,
        dateAdded,
        imageUrl,
        cuisineType: parts[11],
        priceRange: parts[12],
        isHalal: parts[13].toLowerCase() === 'true',
        signatureDish: parts[14],
      };
      return { ...base, authenticityScore: calculateAuthenticityScore(base) };
    }

    if (typeTag === 'HAN' && parts.length >= 15) {
      const base = {
        id,
        type: 'Hangout Spot' as const,
        categoryCode: 'HAN' as const,
        name,
        address,
        latitude,
        longitude,
        rating,
        totalReviews,
        description,
        dateAdded,
        imageUrl,
        activityType: parts[11],
        hasFreeWifi: parts[12].toLowerCase() === 'true',
        hasPowerSockets: parts[13].toLowerCase() === 'true',
        bestTimeToVisit: parts[14],
      };
      return { ...base, authenticityScore: calculateAuthenticityScore(base) };
    }

    return null;
  }

  private loadPlaces(): void {
    let lines: string[] = [];
    try {
      if (fs.existsSync(this.placesFile)) {
        lines = fs.readFileSync(this.placesFile, 'utf-8').split(/\r?\n/);
      } else {
        lines = DEFAULT_PLACES_LINES;
        fs.writeFileSync(this.placesFile, lines.join('\n') + '\n', 'utf-8');
      }
    } catch {
      lines = DEFAULT_PLACES_LINES;
    }

    this.places = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const parsed = this.parsePlaceLine(line);
      if (parsed) {
        this.places.push(parsed);
      }
    }
  }

  private loadReviews(): void {
    let lines: string[] = [];
    try {
      if (fs.existsSync(this.reviewsFile)) {
        lines = fs.readFileSync(this.reviewsFile, 'utf-8').split(/\r?\n/);
      } else {
        lines = DEFAULT_REVIEWS_LINES;
        fs.writeFileSync(this.reviewsFile, lines.join('\n') + '\n', 'utf-8');
      }
    } catch {
      lines = DEFAULT_REVIEWS_LINES;
    }

    this.reviews = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('|');
      if (parts.length < 9) continue;
      this.reviews.push({
        reviewId: parts[0],
        placeId: parts[1],
        reviewerName: parts[2],
        rating: Number.parseFloat(parts[3]),
        comment: parts[4],
        date: parts[5],
        sourcePlatform: parts[6],
        sourceUrl: parts[7],
        isHypeFlagged: parts[8].toLowerCase() === 'true',
      });
    }
  }

  private loadUsers(): void {
    let lines: string[] = [];
    try {
      if (fs.existsSync(this.usersFile)) {
        lines = fs.readFileSync(this.usersFile, 'utf-8').split(/\r?\n/);
      } else {
        lines = DEFAULT_USERS_LINES;
        fs.writeFileSync(this.usersFile, lines.join('\n') + '\n', 'utf-8');
      }
    } catch {
      lines = DEFAULT_USERS_LINES;
    }

    this.users = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('|');
      if (parts.length < 7) continue;
      const role = parts[0].toUpperCase() === 'ADMIN' ? 'ADMIN' : 'MEMBER';
      if (role === 'ADMIN') {
        this.users.push({
          role: 'ADMIN',
          roleTitle: 'SpotGem Admin / Moderator',
          username: parts[1],
          password: parts[2],
          fullName: parts[3],
          email: parts[4],
          joinedDate: parts[5],
          adminBadgeId: parts[6],
          canVerifyHiddenGems: true,
          canModerateReviews: true,
        });
      } else {
        this.users.push({
          role: 'MEMBER',
          roleTitle: 'Community Member',
          username: parts[1],
          password: parts[2],
          fullName: parts[3],
          email: parts[4],
          joinedDate: parts[5],
          spotsContributed: Number.parseInt(parts[6], 10) || 0,
          canVerifyHiddenGems: false,
          canModerateReviews: false,
        });
      }
    }
  }

  savePlaces(): void {
    try {
      const content = this.places.map(placeToFileString).join('\n') + '\n';
      fs.writeFileSync(this.placesFile, content, 'utf-8');
    } catch {
      // Ephemeral fallback
    }
  }

  saveReviews(): void {
    try {
      const content = this.reviews.map(reviewToFileString).join('\n') + '\n';
      fs.writeFileSync(this.reviewsFile, content, 'utf-8');
    } catch {
      // Ephemeral fallback
    }
  }

  saveUsers(): void {
    try {
      const content = this.users.map(userToFileString).join('\n') + '\n';
      fs.writeFileSync(this.usersFile, content, 'utf-8');
    } catch {
      // Ephemeral fallback
    }
  }

  generateNextPlaceId(categoryCode?: string): string {
    const prefix = !categoryCode || !categoryCode.trim() ? 'GEM' : categoryCode.trim().toUpperCase();
    let maxNum = 0;
    for (const p of this.places) {
      if (p.id.toUpperCase().startsWith(prefix + '-')) {
        const num = Number.parseInt(p.id.slice(prefix.length + 1), 10);
        if (!Number.isNaN(num) && num > maxNum) maxNum = num;
      }
    }
    return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
  }

  addPlace(place: PlaceRecord): void {
    if (!place.name || !place.name.trim()) {
      throw new InvalidInputException('Place name cannot be blank.');
    }
    if (!place.address || !place.address.trim()) {
      throw new InvalidInputException('Place address cannot be blank.');
    }
    for (const existing of this.places) {
      if (existing.id.toLowerCase() === place.id.toLowerCase()) {
        throw new DuplicatePlaceException(`Place ID already exists: ${place.id}`);
      }
      if (
        existing.name.toLowerCase() === place.name.toLowerCase() &&
        existing.address.toLowerCase() === place.address.toLowerCase()
      ) {
        throw new DuplicatePlaceException(`A place named '${place.name}' at this address already exists.`);
      }
    }
    if (this.places.length >= MAX_PLACES) {
      throw new StorageCapacityException(`Maximum storage limit of ${MAX_PLACES} places reached.`);
    }
    this.places.push(place);
    this.savePlaces();
  }

  getPlaceById(id: string): PlaceRecord {
    const found = this.places.find((p) => p.id.toLowerCase() === (id ?? '').toLowerCase());
    if (!found) {
      throw new PlaceNotFoundException(`Place with ID '${id}' was not found in the system.`);
    }
    return found;
  }

  removePlace(id: string): void {
    const idx = this.places.findIndex((p) => p.id.toLowerCase() === (id ?? '').toLowerCase());
    if (idx === -1) {
      throw new PlaceNotFoundException(`Cannot remove: Place ID '${id}' does not exist.`);
    }
    this.places.splice(idx, 1);
    this.savePlaces();
  }

  getAllPlaces(): PlaceRecord[] {
    return [...this.places];
  }

  filterPlaces(categoryCode?: string | null, keyword?: string | null, minRating = 0): PlaceRecord[] {
    const lowerKey = (keyword ?? '').trim().toLowerCase();
    const cat = (categoryCode ?? 'ALL').trim().toUpperCase() as 'ALL' | CategoryCode;
    return this.places.filter((p) => {
      const matchesKey =
        !lowerKey ||
        p.name.toLowerCase().includes(lowerKey) ||
        p.address.toLowerCase().includes(lowerKey) ||
        p.description.toLowerCase().includes(lowerKey);

      const matchesCategory =
        cat === 'ALL' ||
        (cat === 'GEM' && p.type === 'Hidden Gem') ||
        (cat === 'EAT' && p.type === 'Food & Cafe') ||
        (cat === 'HAN' && p.type === 'Hangout Spot');

      const matchesRating = p.rating >= minRating;
      return matchesKey && matchesCategory && matchesRating;
    });
  }

  generateNextReviewId(): string {
    let maxNum = 0;
    for (const r of this.reviews) {
      if (r.reviewId.toUpperCase().startsWith('REV-')) {
        const num = Number.parseInt(r.reviewId.slice(4), 10);
        if (!Number.isNaN(num) && num > maxNum) maxNum = num;
      }
    }
    return `REV-${String(maxNum + 1).padStart(3, '0')}`;
  }

  addReview(review: ReviewRecord): void {
    if (Number.isNaN(review.rating) || review.rating < 1.0 || review.rating > 5.0) {
      throw new InvalidRatingException(review.rating);
    }
    if (!review.reviewerName || !review.reviewerName.trim()) {
      throw new EmptyReviewException('Reviewer name cannot be blank.');
    }
    if (!review.comment || !review.comment.trim()) {
      throw new EmptyReviewException('Review comment cannot be blank.');
    }
    const place = this.getPlaceById(review.placeId);
    if (this.reviews.length >= MAX_REVIEWS) {
      throw new StorageCapacityException(`Maximum storage limit of ${MAX_REVIEWS} reviews reached.`);
    }
    this.reviews.push(review);
    const currentTotal = place.rating * place.totalReviews;
    place.totalReviews += 1;
    place.rating = Math.round(((currentTotal + review.rating) / place.totalReviews) * 10.0) / 10.0;
    place.authenticityScore = calculateAuthenticityScore(place);
    this.saveReviews();
    this.savePlaces();
  }

  addAttributionNote(review: ReviewRecord): void {
    if (this.reviews.length >= MAX_REVIEWS) {
      throw new StorageCapacityException(`Maximum storage limit of ${MAX_REVIEWS} reviews reached.`);
    }
    this.reviews.push(review);
    this.saveReviews();
  }

  removeReview(reviewId: string): void {
    const idx = this.reviews.findIndex((r) => r.reviewId.toLowerCase() === (reviewId ?? '').toLowerCase());
    if (idx === -1) {
      throw new PlaceNotFoundException(`Review ID not found: ${reviewId}`);
    }
    this.reviews.splice(idx, 1);
    this.saveReviews();
  }

  getReviewsForPlace(placeId: string): ReviewRecord[] {
    return this.reviews.filter((r) => r.placeId.toLowerCase() === (placeId ?? '').toLowerCase());
  }

  getAllReviews(): ReviewRecord[] {
    return [...this.reviews];
  }

  findUserByUsername(username?: string | null): UserRecord | undefined {
    if (!username) return undefined;
    return this.users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  }

  authenticate(username: string, password: string): UserRecord {
    if (!username || !username.trim() || !password) {
      throw new LoginFailedException('Username and password are required.');
    }
    const user = this.users.find(
      (u) => u.username.toLowerCase() === username.trim().toLowerCase() && u.password === password
    );
    if (!user) {
      throw new LoginFailedException(`Invalid username or password for user: ${username}`);
    }
    return user;
  }

  addUser(user: UserRecord): void {
    if (!user.username || !user.username.trim()) {
      throw new InvalidInputException('Username cannot be blank.');
    }
    if (!user.password || !user.password.trim()) {
      throw new InvalidInputException('Password cannot be blank.');
    }
    if (this.findUserByUsername(user.username)) {
      throw new InvalidInputException(`Username already exists: ${user.username}`);
    }
    if (this.users.length >= MAX_USERS) {
      throw new StorageCapacityException(`Maximum capacity of ${MAX_USERS} users reached.`);
    }
    this.users.push(user);
    this.saveUsers();
  }

  getAllUsers(): UserRecord[] {
    return [...this.users];
  }

  getStats() {
    let hiddenGems = 0;
    let eateries = 0;
    let hangouts = 0;
    for (const p of this.places) {
      if (p.type === 'Hidden Gem') hiddenGems++;
      else if (p.type === 'Food & Cafe') eateries++;
      else if (p.type === 'Hangout Spot') hangouts++;
    }
    let hypeAlerts = 0;
    for (const r of this.reviews) {
      if (r.isHypeFlagged) hypeAlerts++;
    }
    return {
      totalPlaces: this.places.length,
      hiddenGems,
      eateries,
      hangouts,
      totalReviews: this.reviews.length,
      totalUsers: this.users.length,
      hypeAlerts,
    };
  }

  generateSummaryReport(): string {
    const totalPlaces = this.places.length;
    let hiddenGemCount = 0;
    let eateryCount = 0;
    let hangoutCount = 0;
    let sumRating = 0;
    for (const p of this.places) {
      sumRating += p.rating;
      if (p.type === 'Hidden Gem') hiddenGemCount++;
      else if (p.type === 'Food & Cafe') eateryCount++;
      else if (p.type === 'Hangout Spot') hangoutCount++;
    }
    const avgRating = totalPlaces > 0 ? sumRating / totalPlaces : 0.0;
    const totalReviews = this.reviews.length;
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

    const lines: string[] = [
      '========================================================================',
      '           SPOTGEM / LEPAKLAH - COMMUNITY ANALYTICS REPORT              ',
      '                 Track 7: Community & Social Impact                     ',
      '========================================================================',
      `Generated on: ${timestamp}`,
      '',
      '--- 1. OVERALL METRICS ---',
      `Total Verified Spots Cataloged: ${totalPlaces}`,
      `  - Hidden Gems:                ${hiddenGemCount}`,
      `  - Food & Cafes:               ${eateryCount}`,
      `  - Hangout / Study Spots:      ${hangoutCount}`,
      `Total Community Reviews:        ${totalReviews}`,
      `Average Platform Rating:        ${avgRating.toFixed(2)} / 5.0`,
      '',
      '--- 2. CATALOGED PLACES SUMMARY ---',
      ...this.places.map(
        (p, idx) =>
          `[${idx + 1}] ${p.name.padEnd(35)} | ${p.type.padEnd(12)} | Rating: ${p.rating.toFixed(1)} | ${p.address}`
      ),
      '',
      '========================================================================',
      'End of Automated Report.',
      '========================================================================',
      '',
    ];

    const reportContent = lines.join('\n');
    try {
      fs.mkdirSync(this.reportsDir, { recursive: true });
      fs.writeFileSync(path.join(this.reportsDir, 'summary_report.txt'), reportContent, 'utf-8');
    } catch {
      // Ephemeral fallback
    }
    return reportContent;
  }
}
