import { describe, expect, it } from 'vitest';
import { CURATED_STUDY_STATIONS, parseMusicSourceUrl } from '../music.js';

describe('music utilities', () => {
  it('provides 10 curated HTTPS study stations across genres', () => {
    expect(CURATED_STUDY_STATIONS.length).toBe(10);
    const ids = new Set<string>();
    for (const st of CURATED_STUDY_STATIONS) {
      expect(st.streamUrl.startsWith('https://')).toBe(true);
      expect(st.streamUrl).not.toContain('somafm.com');
      expect(ids.has(st.id)).toBe(false);
      ids.add(st.id);
    }
  });

  it('parses Spotify playlist and album URLs into embed URLs', () => {
    const pl = parseMusicSourceUrl('https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS?si=abc');
    expect(pl.provider).toBe('spotify');
    expect(pl.embedUrl).toBe('https://open.spotify.com/embed/playlist/37i9dQZF1DX8Uebhn9wzrS?utm_source=generator&theme=0');

    const album = parseMusicSourceUrl('https://open.spotify.com/intl-en/album/12345ABC');
    expect(album.provider).toBe('spotify');
    expect(album.embedUrl).toContain('/embed/album/12345ABC');
  });

  it('parses Apple Music, YouTube, YouTube Music, and SoundCloud URLs', () => {
    const apple = parseMusicSourceUrl('https://music.apple.com/us/playlist/lofi-focus/pl.u-123');
    expect(apple.provider).toBe('apple_music');
    expect(apple.embedUrl).toBe('https://embed.music.apple.com/us/playlist/lofi-focus/pl.u-123');

    const ytVid = parseMusicSourceUrl('https://www.youtube.com/watch?v=jfKfPfyJRdk');
    expect(ytVid.provider).toBe('youtube');
    expect(ytVid.embedUrl).toBe('https://www.youtube-nocookie.com/embed/jfKfPfyJRdk');

    const ytShort = parseMusicSourceUrl('https://youtu.be/jfKfPfyJRdk?t=10');
    expect(ytShort.provider).toBe('youtube');
    expect(ytShort.embedUrl).toBe('https://www.youtube-nocookie.com/embed/jfKfPfyJRdk');

    const ytList = parseMusicSourceUrl('https://music.youtube.com/playlist?list=PLxyz12345');
    expect(ytList.provider).toBe('youtube');
    expect(ytList.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=PLxyz12345');

    const sc = parseMusicSourceUrl('https://soundcloud.com/lofi-girl/beats');
    expect(sc.provider).toBe('soundcloud');
    expect(sc.embedUrl).toContain('w.soundcloud.com/player/');
  });

  it('supports direct streams and rejects unsafe/invalid URLs', () => {
    const direct = parseMusicSourceUrl('https://example.com/study.mp3');
    expect(direct.provider).toBe('direct_stream');
    expect(direct.embedUrl).toBe('https://example.com/study.mp3');

    expect(() => parseMusicSourceUrl('javascript:alert(1)')).toThrow();
    expect(() => parseMusicSourceUrl('not-a-url')).toThrow();
  });
});
