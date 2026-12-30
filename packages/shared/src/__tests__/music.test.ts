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
    expect(ytList.suggestedName).toBe('YouTube Music Playlist');

    const ytRdclak = parseMusicSourceUrl('https://music.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs&si=abc123');
    expect(ytRdclak.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');

    const ytOlak = parseMusicSourceUrl('https://music.youtube.com/playlist?list=OLAK5uy_k0d1234567890&si=abc');
    expect(ytOlak.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=OLAK5uy_k0d1234567890');

    const ytBrowsePl = parseMusicSourceUrl('https://music.youtube.com/browse/VLPLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
    expect(ytBrowsePl.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');

    const ytBrowseRd = parseMusicSourceUrl('https://music.youtube.com/browse/VLRDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');
    expect(ytBrowseRd.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');

    const ytVlQuery = parseMusicSourceUrl('https://music.youtube.com/playlist?list=VLPLxyz12345');
    expect(ytVlQuery.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=PLxyz12345');

    const ytNoProto = parseMusicSourceUrl('music.youtube.com/playlist?list=PLxyz12345');
    expect(ytNoProto.sourceUrl).toBe('https://music.youtube.com/playlist?list=PLxyz12345');
    expect(ytNoProto.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=PLxyz12345');

    const ytShareText = parseMusicSourceUrl('Study Mix https://music.youtube.com/playlist?list=PLxyz12345.');
    expect(ytShareText.sourceUrl).toBe('https://music.youtube.com/playlist?list=PLxyz12345');

    const ytLive = parseMusicSourceUrl('https://www.youtube.com/live/jfKfPfyJRdk?feature=share');
    expect(ytLive.embedUrl).toBe('https://www.youtube-nocookie.com/embed/jfKfPfyJRdk');

    const ytNocookie = parseMusicSourceUrl('https://www.youtube-nocookie.com/embed/videoseries?list=PLxyz12345');
    expect(ytNocookie.embedUrl).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=PLxyz12345');

    expect(() => parseMusicSourceUrl('https://music.youtube.com/playlist?list=LM')).toThrow(/private/i);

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
