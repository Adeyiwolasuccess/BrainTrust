import { z } from 'zod';

export const MusicProviderSchema = z.enum([
  'spotify',
  'apple_music',
  'youtube',
  'soundcloud',
  'direct_stream',
]);
export type MusicProvider = z.infer<typeof MusicProviderSchema>;

export const MUSIC_PROVIDER_LABELS: Record<MusicProvider, string> = {
  spotify: 'Spotify',
  apple_music: 'Apple Music',
  youtube: 'YouTube',
  soundcloud: 'SoundCloud',
  direct_stream: 'Direct Stream',
};

export const MusicPresetSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(80),
  category: z.string().min(1).max(40),
  provider: MusicProviderSchema,
  sourceUrl: z.string().url().max(1000),
  embedUrl: z.string().url().max(1500),
  createdAt: z.string(),
});
export type MusicPreset = z.infer<typeof MusicPresetSchema>;

export const CreateMusicPresetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(40).default('Custom'),
  sourceUrl: z.string().trim().url().max(1000),
});
export type CreateMusicPresetInput = z.infer<typeof CreateMusicPresetSchema>;

export interface LocalMusicTrack {
  relPath: string;
  title: string;
  folder: string;
  ext: string;
  sizeBytes: number;
}

export interface LocalMusicLibraryResponse {
  musicDir: string;
  exists: boolean;
  tracks: LocalMusicTrack[];
}

export interface CuratedStation {
  id: string;
  name: string;
  genre: string;
  description: string;
  streamUrl: string;
  color: string;
}

export const CURATED_STUDY_STATIONS: CuratedStation[] = [
  {
    id: 'boxradio-lofi',
    name: 'Lofi Study Beats',
    genre: 'Lo-Fi & Beats',
    description: '24/7 mellow lo-fi hip-hop beats to study, code, and relax to.',
    streamUrl: 'https://boxradio-edge-00.streamafrica.net/lofi',
    color: '#10b981',
  },
  {
    id: 'nightwave-plaza',
    name: 'Nightwave Plaza',
    genre: 'Lo-Fi & Beats',
    description: 'Dreamy vaporwave and slowed chillwave aesthetics for late-night flow.',
    streamUrl: 'https://radio.plaza.one/mp3',
    color: '#ec4899',
  },
  {
    id: 'nightride-chillsynth',
    name: 'Chillsynth FM',
    genre: 'Synthwave & Chill',
    description: 'Warm, nostalgic chillwave and laid-back analog synth beats.',
    streamUrl: 'https://stream.nightride.fm/chillsynth.mp3',
    color: '#06b6d4',
  },
  {
    id: 'nightride-spacesynth',
    name: 'Spacesynth Ambient',
    genre: 'Deep Ambient',
    description: 'Expansive cosmic ambient and instrumental space textures.',
    streamUrl: 'https://stream.nightride.fm/spacesynth.mp3',
    color: '#6366f1',
  },
  {
    id: 'nightride-datawave',
    name: 'Datawave Coding',
    genre: 'Focus Electronic',
    description: 'Steady, atmospheric electronic beats built for programming marathons.',
    streamUrl: 'https://stream.nightride.fm/datawave.mp3',
    color: '#8b5cf6',
  },
  {
    id: 'fip-electro',
    name: 'FIP Electro',
    genre: 'Focus Electronic',
    description: 'Ad-free curated downtempo, electronica, and modern focus grooves.',
    streamUrl: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3',
    color: '#64748b',
  },
  {
    id: 'fm-easy-classique',
    name: 'Classical Focus',
    genre: 'Classical & Piano',
    description: 'Calm piano and orchestral classical pieces for deep reading and writing.',
    streamUrl: 'https://icecast.radiofrance.fr/francemusiqueeasyclassique-midfi.mp3',
    color: '#f59e0b',
  },
  {
    id: 'fm-baroque',
    name: 'Baroque Study',
    genre: 'Classical & Piano',
    description: 'Structured Bach, Vivaldi, and baroque strings that lock in concentration.',
    streamUrl: 'https://icecast.radiofrance.fr/francemusiquebaroque-midfi.mp3',
    color: '#14b8a6',
  },
  {
    id: 'fip-jazz',
    name: 'FIP Jazz',
    genre: 'Jazz & Groove',
    description: 'Smooth ad-free acoustic and modern jazz for relaxed study sessions.',
    streamUrl: 'https://icecast.radiofrance.fr/fipjazz-midfi.mp3',
    color: '#f97316',
  },
  {
    id: 'radioparadise-main',
    name: 'Radio Paradise Mix',
    genre: 'Indie & Eclectic',
    description: 'Listener-supported eclectic blend of indie, acoustic, and ambient music.',
    streamUrl: 'https://stream.radioparadise.com/mp3-128',
    color: '#84cc16',
  },
];

export interface ParsedMusicSource {
  provider: MusicProvider;
  embedUrl: string;
  suggestedName: string;
}

/**
 * Safely parses a user-pasted Spotify, Apple Music, YouTube, SoundCloud, or direct stream URL
 * into its embeddable player URL. Rejects non-http(s) URLs.
 */
export function parseMusicSourceUrl(rawUrl: string): ParsedMusicSource {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid music URL. Paste a full https:// link.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http:// and https:// music URLs are supported.');
  }

  const host = url.hostname.toLowerCase();

  // Spotify: open.spotify.com/(intl-xx/)?(playlist|album|track|episode|show)/<id>
  if (host === 'open.spotify.com') {
    const match = /^\/(?:intl-[a-z-]+\/)?(playlist|album|track|episode|show)\/([A-Za-z0-9]+)/.exec(url.pathname);
    if (!match) {
      throw new Error('Unsupported Spotify link. Use a playlist, album, track, or show URL.');
    }
    const [, kind, id] = match;
    return {
      provider: 'spotify',
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      suggestedName: `Spotify ${kind!.charAt(0).toUpperCase() + kind!.slice(1)}`,
    };
  }

  // Apple Music: music.apple.com/...
  if (host === 'music.apple.com') {
    return {
      provider: 'apple_music',
      embedUrl: `https://embed.music.apple.com${url.pathname}${url.search}`,
      suggestedName: 'Apple Music Playlist',
    };
  }

  // YouTube / YouTube Music / youtu.be
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be'
  ) {
    const listId = url.searchParams.get('list');
    let videoId = url.searchParams.get('v');
    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      if (seg) videoId = seg;
    } else if (!videoId && url.pathname.startsWith('/embed/')) {
      const seg = url.pathname.split('/')[2];
      if (seg) videoId = seg;
    } else if (!videoId && url.pathname.startsWith('/shorts/')) {
      const seg = url.pathname.split('/')[2];
      if (seg) videoId = seg;
    }

    if (videoId && /^[A-Za-z0-9_-]{6,}$/.test(videoId)) {
      const extra = listId ? `?list=${encodeURIComponent(listId)}` : '';
      return {
        provider: 'youtube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}${extra}`,
        suggestedName: listId ? 'YouTube Playlist' : 'YouTube Mix',
      };
    }

    if (listId && /^[A-Za-z0-9_-]+$/.test(listId)) {
      return {
        provider: 'youtube',
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(listId)}`,
        suggestedName: 'YouTube Playlist',
      };
    }

    throw new Error('Could not find a YouTube video or playlist ID in that URL.');
  }

  // SoundCloud
  if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') {
    const encoded = encodeURIComponent(url.toString());
    return {
      provider: 'soundcloud',
      embedUrl: `https://w.soundcloud.com/player/?url=${encoded}&color=%236366f1&auto_play=false&hide_related=true&show_comments=false&visual=false`,
      suggestedName: 'SoundCloud Track',
    };
  }

  // Direct audio stream (Icecast/Shoutcast/MP3/OGG/etc.)
  return {
    provider: 'direct_stream',
    embedUrl: url.toString(),
    suggestedName: host.replace(/^www\./, ''),
  };
}
