export class AIServiceException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIServiceException';
  }
}

export class DuplicatePlaceException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicatePlaceException';
  }
}

export class EmptyReviewException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmptyReviewException';
  }
}

export class InvalidDataFormatException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidDataFormatException';
  }
}

export class InvalidInputException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidInputException';
  }
}

export class InvalidRatingException extends Error {
  constructor(rating: number) {
    super(`Invalid rating: ${rating}. Rating must be between 1.0 and 5.0.`);
    this.name = 'InvalidRatingException';
  }
}

export class LoginFailedException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoginFailedException';
  }
}

export class PlaceNotFoundException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlaceNotFoundException';
  }
}

export class StorageCapacityException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageCapacityException';
  }
}

export type CategoryCode = 'GEM' | 'EAT' | 'HAN';

export interface BasePlace {
  id: string;
  type: string;
  categoryCode: CategoryCode;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  rating: number;
  totalReviews: number;
  description: string;
  dateAdded: string;
  imageUrl: string;
  authenticityScore: number;
}

export interface HiddenGemPlace extends BasePlace {
  categoryCode: 'GEM';
  type: 'Hidden Gem';
  discoveredBy: string;
  obscurityLevel: number;
  secretVibe: string;
}

export interface EateryPlace extends BasePlace {
  categoryCode: 'EAT';
  type: 'Food & Cafe';
  cuisineType: string;
  priceRange: string;
  isHalal: boolean;
  signatureDish: string;
}

export interface HangoutSpot extends BasePlace {
  categoryCode: 'HAN';
  type: 'Hangout Spot';
  activityType: string;
  hasFreeWifi: boolean;
  hasPowerSockets: boolean;
  bestTimeToVisit: string;
}

export type PlaceRecord = HiddenGemPlace | EateryPlace | HangoutSpot;

export interface ReviewRecord {
  reviewId: string;
  placeId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  date: string;
  sourcePlatform: string;
  sourceUrl: string;
  isHypeFlagged: boolean;
}

export interface UserRecord {
  role: 'ADMIN' | 'MEMBER';
  roleTitle: string;
  username: string;
  password: string;
  fullName: string;
  email: string;
  joinedDate: string;
  adminBadgeId?: string;
  spotsContributed?: number;
  canVerifyHiddenGems: boolean;
  canModerateReviews: boolean;
}

export type PlaceInput =
  | Omit<HiddenGemPlace, 'authenticityScore'>
  | Omit<EateryPlace, 'authenticityScore'>
  | Omit<HangoutSpot, 'authenticityScore'>;

export function calculateAuthenticityScore(place: PlaceInput): number {
  if (place.categoryCode === 'GEM') {
    const base = (place.rating / 5.0) * 60.0;
    const obscurityBonus = (place.obscurityLevel / 10.0) * 40.0;
    return Math.min(100.0, Math.round((base + obscurityBonus) * 10.0) / 10.0);
  }
  if (place.categoryCode === 'EAT') {
    const ratingFactor = (place.rating / 5.0) * 70.0;
    const valueFactor = place.priceRange === '$' ? 30.0 : place.priceRange === '$$' ? 20.0 : 10.0;
    return Math.min(100.0, Math.round((ratingFactor + valueFactor) * 10.0) / 10.0);
  }
  const ratingFactor = (place.rating / 5.0) * 60.0;
  const amenityFactor = (place.hasFreeWifi ? 20.0 : 0.0) + (place.hasPowerSockets ? 20.0 : 0.0);
  return Math.min(100.0, Math.round((ratingFactor + amenityFactor) * 10.0) / 10.0);
}

export function getSpecificAttributeSummary(place: PlaceRecord): string {
  if (place.categoryCode === 'GEM') {
    return `Discovered by: ${place.discoveredBy} | Obscurity: ${place.obscurityLevel}/10 | Vibe: ${place.secretVibe}`;
  }
  if (place.categoryCode === 'EAT') {
    return `Cuisine: ${place.cuisineType} | Price: ${place.priceRange} | Halal: ${place.isHalal ? 'Yes' : 'No'} | Must-Try: ${place.signatureDish}`;
  }
  return `Activity: ${place.activityType} | Free WiFi: ${place.hasFreeWifi ? 'Yes' : 'No'} | Power Sockets: ${place.hasPowerSockets ? 'Available' : 'None'} | Best Time: ${place.bestTimeToVisit}`;
}

export function sanitizePipe(value: string): string {
  return (value ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '/');
}

export function placeToFileString(p: PlaceRecord): string {
  const base = `${p.categoryCode}|${sanitizePipe(p.id)}|${sanitizePipe(p.name)}|${sanitizePipe(p.address)}|${p.latitude}|${p.longitude}|${p.rating}|${p.totalReviews}|${sanitizePipe(p.description)}|${sanitizePipe(p.dateAdded)}|${sanitizePipe(p.imageUrl)}`;
  if (p.categoryCode === 'GEM') {
    return `${base}|${sanitizePipe(p.discoveredBy)}|${p.obscurityLevel}|${sanitizePipe(p.secretVibe)}`;
  }
  if (p.categoryCode === 'EAT') {
    return `${base}|${sanitizePipe(p.cuisineType)}|${sanitizePipe(p.priceRange)}|${p.isHalal}|${sanitizePipe(p.signatureDish)}`;
  }
  return `${base}|${sanitizePipe(p.activityType)}|${p.hasFreeWifi}|${p.hasPowerSockets}|${sanitizePipe(p.bestTimeToVisit)}`;
}

export function reviewToFileString(r: ReviewRecord): string {
  const url = !r.sourceUrl || r.sourceUrl.trim() === '' ? 'N/A' : sanitizePipe(r.sourceUrl);
  return `${sanitizePipe(r.reviewId)}|${sanitizePipe(r.placeId)}|${sanitizePipe(r.reviewerName)}|${r.rating}|${sanitizePipe(r.comment)}|${sanitizePipe(r.date)}|${sanitizePipe(r.sourcePlatform)}|${url}|${r.isHypeFlagged}`;
}

export function userToFileString(u: UserRecord): string {
  if (u.role === 'ADMIN') {
    return `ADMIN|${u.username}|${u.password}|${u.fullName}|${u.email}|${u.joinedDate}|${u.adminBadgeId ?? 'ADM-001'}`;
  }
  return `MEMBER|${u.username}|${u.password}|${u.fullName}|${u.email}|${u.joinedDate}|${u.spotsContributed ?? 0}`;
}

export function publicUserJson(u: UserRecord) {
  return {
    role: u.role,
    roleTitle: u.roleTitle,
    username: u.username,
    fullName: u.fullName,
    email: u.email,
    joinedDate: u.joinedDate,
    ...(u.role === 'ADMIN' ? { adminBadgeId: u.adminBadgeId } : { spotsContributed: u.spotsContributed ?? 0 }),
    canVerifyHiddenGems: u.canVerifyHiddenGems,
    canModerateReviews: u.canModerateReviews,
  };
}
