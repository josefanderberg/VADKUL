import { describe, expect, it } from 'vitest';
import { osmFranSkyltId, osmSkyltId, SKYLTBILD_MAX_GRATIS, skyltPostFor } from './skyltbilder';

// Kaklens riktiga id:n, kontrollerade mot OSM-API:t 1/12 2026.
const LEKPLATS_VAXJO = 17592526118008; // node 340073592
const BIBLIOTEKET_VAXJO = 35184654941646; // way 282852814

describe('osmSkyltId', () => {
    it('räknar som kaklen', () => {
        expect(osmSkyltId('node', 340073592)).toBe(String(LEKPLATS_VAXJO));
        expect(osmSkyltId('way', 282852814)).toBe(String(BIBLIOTEKET_VAXJO));
        expect(osmSkyltId('relation', 1)).toBe(String(3 * 2 ** 44 + 1));
    });

    it('tar inte emot okänd typ eller trasigt id', () => {
        expect(osmSkyltId('area', 1)).toBeNull();
        expect(osmSkyltId('node', 0)).toBeNull();
        expect(osmSkyltId('node', -5)).toBeNull();
        expect(osmSkyltId('node', 1.5)).toBeNull();
        expect(osmSkyltId('node', 2 ** 44)).toBeNull();
    });
});

describe('osmFranSkyltId', () => {
    it('går tillbaka till OSM-objektet, från tal och sträng', () => {
        expect(osmFranSkyltId(LEKPLATS_VAXJO)).toEqual({ typ: 'node', id: 340073592 });
        expect(osmFranSkyltId(String(BIBLIOTEKET_VAXJO))).toEqual({ typ: 'way', id: 282852814 });
    });

    it('säger null om id som inte är kaklens', () => {
        expect(osmFranSkyltId(undefined)).toBeNull();
        expect(osmFranSkyltId(12345)).toBeNull(); // typkod 0
        expect(osmFranSkyltId(4 * 2 ** 44 + 1)).toBeNull(); // typkod 4
        expect(osmFranSkyltId(2 ** 44)).toBeNull(); // id 0
        expect(osmFranSkyltId('abc')).toBeNull();
        expect(osmFranSkyltId(1.5)).toBeNull();
    });
});

describe('skyltPostFor', () => {
    const LOGGA = { url: 'https://krogen.se/logo.png', typ: 'logga' as const, kredit: 'krogen.se', kalla: 'https://krogen.se/' };
    const FOTO = { url: 'https://krogen.se/rum.jpg', typ: 'foto' as const };
    const fil = {
        byggd: '2026-12-02',
        poster: {
            [String(LEKPLATS_VAXJO)]: { bilder: [LOGGA, FOTO, { url: 'https://krogen.se/tre.jpg', typ: 'foto' }], sajt: 'https://krogen.se/' },
            [String(BIBLIOTEKET_VAXJO)]: { bilder: [{ url: 'http://osaker.se/a.jpg', typ: 'foto' }, { typ: 'foto' }], sajt: 'http://bibliotek.se/' },
        },
    };

    it('ger bilderna i ordning, loggan först, högst två gratis', () => {
        const p = skyltPostFor(fil, LEKPLATS_VAXJO);
        expect(p?.bilder).toEqual([LOGGA, FOTO]);
        expect(p?.bilder.length).toBe(SKYLTBILD_MAX_GRATIS);
        expect(p?.sajt).toBe('https://krogen.se/');
    });

    it('släpper bilder som inte är https men behåller länken (en länk ut får vara http)', () => {
        expect(skyltPostFor(fil, BIBLIOTEKET_VAXJO)).toEqual({ bilder: [], sajt: 'http://bibliotek.se/' });
    });

    it('för med ljus-flaggan för en logga, aldrig för ett foto eller ett annat värde', () => {
        const id = String(LEKPLATS_VAXJO);
        const med = (bilder: unknown[]) => skyltPostFor({ poster: { [id]: { bilder } } }, LEKPLATS_VAXJO)?.bilder;
        expect(med([{ ...LOGGA, ljus: true }])).toEqual([{ ...LOGGA, ljus: true }]);
        expect(med([{ ...LOGGA, ljus: 'ja' }])).toEqual([LOGGA]);
        expect(med([{ ...FOTO, ljus: true }])).toEqual([FOTO]);
    });

    it('läser #328:s första filform', () => {
        const gammal = { byggd: '2026-12-03', bilder: { [String(LEKPLATS_VAXJO)]: { bild: 'https://a.se/1.jpg', sajt: 'https://a.se/' } } };
        expect(skyltPostFor(gammal, LEKPLATS_VAXJO)).toEqual({ bilder: [{ url: 'https://a.se/1.jpg', typ: 'foto' }], sajt: 'https://a.se/' });
        expect(skyltPostFor(gammal, BIBLIOTEKET_VAXJO)).toBeNull();
    });

    it('säger null när filen, posten eller id:t saknas', () => {
        expect(skyltPostFor(null, LEKPLATS_VAXJO)).toBeNull();
        expect(skyltPostFor({}, LEKPLATS_VAXJO)).toBeNull();
        expect(skyltPostFor(fil, 17592186044417)).toBeNull();
        expect(skyltPostFor(fil, undefined)).toBeNull();
        expect(skyltPostFor({ poster: { [String(LEKPLATS_VAXJO)]: { bilder: [] } } }, LEKPLATS_VAXJO)).toBeNull();
    });
});
