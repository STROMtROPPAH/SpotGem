import fs from 'node:fs';
import path from 'node:path';
import {
  EmptyReviewException,
  InvalidInputException,
  PlaceNotFoundException,
  sanitizePipe,
  StorageCapacityException,
} from './types.ts';

export type CommunityPostType = 'REVIEW' | 'LIVE' | 'QUESTION' | 'PHOTO';

export interface CommunityReply {
  author: string;
  body: string;
  time: string;
}

export interface CommunityPost {
  id: string;
  type: CommunityPostType;
  authorUsername: string;
  authorFullName: string;
  authorRole: string;
  verified: boolean;
  placeId: string;
  placeName: string;
  title: string;
  body: string;
  mediaUrl: string;
  isLiveUpdate: boolean;
  likes: number;
  createdAt: string;
  replies: CommunityReply[];
  replyCount: number;
}

const MAX_POSTS = 200;
const MAX_REPLIES_PER_POST = 50;

const DEFAULT_COMMUNITY_LINES: string[] = [];

export class CommunityStore {
  private readonly communityFile: string;
  private posts: CommunityPost[] = [];
  private nextPostNum = 1;

  constructor(rootDir = process.cwd()) {
    const dataDir = path.join(rootDir, 'data');
    try {
      fs.mkdirSync(dataDir, { recursive: true });
    } catch {
      // ignore if read-only
    }
    this.communityFile = path.join(dataDir, 'community.txt');
    this.loadFromFile();
  }

  private loadFromFile(): void {
    let lines: string[] = [];
    try {
      if (fs.existsSync(this.communityFile)) {
        lines = fs.readFileSync(this.communityFile, 'utf-8').split(/\r?\n/);
      } else {
        lines = DEFAULT_COMMUNITY_LINES;
        fs.writeFileSync(this.communityFile, lines.join('\n') + '\n', 'utf-8');
      }
    } catch {
      lines = DEFAULT_COMMUNITY_LINES;
    }

    this.posts = [];
    this.nextPostNum = 1;

    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('|');
      if (parts[0] === 'P' && parts.length >= 14) {
        if (this.posts.length >= MAX_POSTS) continue;
        const typeRaw = parts[2].toUpperCase();
        const type: CommunityPostType =
          typeRaw === 'LIVE' || typeRaw === 'QUESTION' || typeRaw === 'PHOTO' ? typeRaw : 'REVIEW';
        const authorRole = parts[5] ?? '';
        const post: CommunityPost = {
          id: parts[1],
          type,
          authorUsername: parts[3],
          authorFullName: parts[4] || parts[3],
          authorRole,
          verified: Boolean(authorRole && authorRole.trim().length > 0),
          placeId: parts[6] ?? '',
          placeName: parts[7] ?? '',
          title: parts[8] ?? '',
          body: (parts[9] ?? '').replace(/\\n/g, '\n'),
          mediaUrl: parts[10] ?? '',
          isLiveUpdate: parts[11].toLowerCase() === 'true' || type === 'LIVE',
          likes: Number.parseInt(parts[12], 10) || 0,
          createdAt: parts[13] ?? '',
          replies: [],
          replyCount: 0,
        };
        this.posts.push(post);
        const numeric = Number.parseInt(post.id.replace(/\D+/g, ''), 10);
        if (!Number.isNaN(numeric) && numeric >= this.nextPostNum) {
          this.nextPostNum = numeric + 1;
        }
      } else if (parts[0] === 'R' && parts.length >= 5 && this.posts.length > 0) {
        const target =
          this.posts.find((p) => p.id === parts[1]) ?? this.posts[this.posts.length - 1];
        if (target.replies.length < MAX_REPLIES_PER_POST) {
          target.replies.push({
            author: parts[2] || 'Guest',
            body: (parts[3] ?? '').replace(/\\n/g, '\n'),
            time: parts[4] ?? '',
          });
          target.replyCount = target.replies.length;
        }
      }
    }
  }

  private saveToFile(): void {
    try {
      const lines: string[] = [
        '# SpotGem community feed. P=post, R=reply (belongs to the P above)',
      ];
      for (const p of this.posts) {
        lines.push(
          [
            'P',
            sanitizePipe(p.id),
            p.type,
            sanitizePipe(p.authorUsername),
            sanitizePipe(p.authorFullName),
            sanitizePipe(p.authorRole),
            sanitizePipe(p.placeId),
            sanitizePipe(p.placeName),
            sanitizePipe(p.title),
            sanitizePipe(p.body).replace(/\n/g, '\\n'),
            sanitizePipe(p.mediaUrl),
            String(p.isLiveUpdate),
            String(p.likes),
            sanitizePipe(p.createdAt),
          ].join('|')
        );
        for (const r of p.replies) {
          lines.push(
            [
              'R',
              sanitizePipe(p.id),
              sanitizePipe(r.author),
              sanitizePipe(r.body).replace(/\n/g, '\\n'),
              sanitizePipe(r.time),
            ].join('|')
          );
        }
      }
      fs.writeFileSync(this.communityFile, lines.join('\n') + '\n', 'utf-8');
    } catch {
      // Ephemeral fallback
    }
  }

  getAllPostsNewestFirst(): CommunityPost[] {
    return [...this.posts].reverse();
  }

  createPost(input: {
    type: string;
    authorUsername: string;
    authorFullName: string;
    authorRole: string;
    placeId?: string;
    placeName?: string;
    title?: string;
    body: string;
    mediaUrl?: string;
    liveUpdate?: boolean;
  }): CommunityPost {
    const username = (input.authorUsername ?? '').trim();
    if (!username) {
      throw new InvalidInputException('You must be logged in to post in the community.');
    }
    const body = (input.body ?? '').trim();
    if (!body) {
      throw new EmptyReviewException('Post content cannot be empty.');
    }
    const typeUpper = (input.type ?? 'REVIEW').trim().toUpperCase();
    if (typeUpper !== 'REVIEW' && typeUpper !== 'LIVE' && typeUpper !== 'QUESTION' && typeUpper !== 'PHOTO') {
      throw new InvalidInputException(`Unknown post type: ${input.type}`);
    }
    if (this.posts.length >= MAX_POSTS) {
      throw new StorageCapacityException('Community feed is full. Oldest content may need archiving.');
    }

    const post: CommunityPost = {
      id: `P${this.nextPostNum++}`,
      type: typeUpper as CommunityPostType,
      authorUsername: username,
      authorFullName: (input.authorFullName ?? '').trim() || username,
      authorRole: (input.authorRole ?? '').trim(),
      verified: Boolean((input.authorRole ?? '').trim()),
      placeId: (input.placeId ?? '').trim(),
      placeName: (input.placeName ?? '').trim(),
      title: (input.title ?? '').trim(),
      body,
      mediaUrl: (input.mediaUrl ?? '').trim(),
      isLiveUpdate: Boolean(input.liveUpdate) || typeUpper === 'LIVE',
      likes: 0,
      createdAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
      replies: [],
      replyCount: 0,
    };

    this.posts.push(post);
    this.saveToFile();
    return post;
  }

  addReply(postId: string, authorFullName: string, body: string): CommunityPost {
    const cleanBody = (body ?? '').trim();
    if (!cleanBody) {
      throw new EmptyReviewException('Reply cannot be empty.');
    }
    const target = this.posts.find((p) => p.id === postId);
    if (!target) {
      throw new PlaceNotFoundException(`Post not found: ${postId}`);
    }
    if (target.replies.length >= MAX_REPLIES_PER_POST) {
      throw new PlaceNotFoundException('Reply limit reached for this post.');
    }
    target.replies.push({
      author: (authorFullName ?? '').trim() || 'Guest',
      body: cleanBody,
      time: new Date().toISOString().replace('T', ' ').slice(0, 16),
    });
    target.replyCount = target.replies.length;
    this.saveToFile();
    return target;
  }

  likePost(postId: string): { liked: boolean; likes: number } {
    const target = this.posts.find((p) => p.id === postId);
    if (!target) {
      return { liked: false, likes: 0 };
    }
    target.likes += 1;
    this.saveToFile();
    return { liked: true, likes: target.likes };
  }
}
