import { describe, expect, it } from 'vitest';
import { arFilm, lasFilmer, lasFilmfil, sparaFilm } from './husFilmer';

describe('filmen i ett erbjudande (#501)', () => {
    it('godtar telefonens film och nekar för stora och okända', () => {
        expect(lasFilmfil({ type: 'video/quicktime', size: 1000 })).toEqual({ ok: true, typ: 'mov' });
        expect(lasFilmfil({ type: 'video/mp4', size: 60 * 1024 * 1024 })).toMatchObject({ ok: false, fel: expect.stringContaining('50 MB') });
        expect(lasFilmfil({ type: 'video/3gpp', size: 1 }).ok).toBe(false);
        expect([arFilm({ type: 'video/3gpp' }), arFilm({ type: 'image/png' })]).toEqual([true, false]);
    });
    it('utan IndexedDB (privat läge) kraschar inget', async () => {
        expect(await sparaFilm('vabc', new Blob(['x']))).toBe(false);
        expect(await lasFilmer(['vabc'])).toEqual({});
    });
});
