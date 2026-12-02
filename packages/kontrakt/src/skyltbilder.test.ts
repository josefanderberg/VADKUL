import { describe, expect, it } from 'vitest';
import { osmFranSkyltId, osmSkyltId, skyltbildFor } from './skyltbilder';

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

describe('skyltbildFor', () => {
    const fil = {
        byggd: '2026-12-01',
        bilder: {
            [String(LEKPLATS_VAXJO)]: { bild: 'https://exempel.se/bild.jpg', sajt: 'https://exempel.se/' },
            [String(BIBLIOTEKET_VAXJO)]: { bild: 'http://osaker.se/bild.jpg', sajt: 'http://osaker.se/' },
        },
    };

    it('hittar bilden för kaklens id', () => {
        expect(skyltbildFor(fil, LEKPLATS_VAXJO)).toEqual({ bild: 'https://exempel.se/bild.jpg', sajt: 'https://exempel.se/' });
    });

    it('visar aldrig en bild som inte är https', () => {
        expect(skyltbildFor(fil, BIBLIOTEKET_VAXJO)).toBeNull();
    });

    it('säger null när filen eller posten saknas', () => {
        expect(skyltbildFor(null, LEKPLATS_VAXJO)).toBeNull();
        expect(skyltbildFor({}, LEKPLATS_VAXJO)).toBeNull();
        expect(skyltbildFor(fil, 17592186044417)).toBeNull();
        expect(skyltbildFor(fil, undefined)).toBeNull();
    });
});
