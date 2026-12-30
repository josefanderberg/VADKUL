import { describe, expect, it } from 'vitest';
import {
    egenSkyltId, filmSokvag, loggaSokvag, SKYLT_FILM_MAX_S, SKYLT_FILM_TYPER, nyEgenSkyltId, SKYLT_LEVANDE_STATUSAR, SKYLT_PRENUMERATION_COLLECTION as KONTRAKT_SAMLING, skyltNyckel,
} from '@vadkul/kontrakt';
import {
    arSkyltId, FILM_FILTYPER, FILM_MAX_S, filmArgs, filmFiltyp, LEVANDE_STATUSAR, varubildFilnamn, loggaFilnamn, loggaFiltyp, loggaSokvagFor, SKYLT_PRENUMERATION_COLLECTION,
} from './skyltLogga';

const NODE = '17592526118008'; // node 340073592
const WAY = '35184654941646'; // way 282852814

describe('skyltLogga (#332)', () => {
    it('kopiorna av kontraktets namn är lika', () => {
        expect(SKYLT_PRENUMERATION_COLLECTION).toBe(KONTRAKT_SAMLING);
        expect([...LEVANDE_STATUSAR]).toEqual([...SKYLT_LEVANDE_STATUSAR]);
    });

    it('känner igen kaklens feature-id', () => {
        expect(arSkyltId(NODE)).toBe(true);
        expect(arSkyltId(WAY)).toBe(true);
        for (const v of ['', '42', 'abc', '-1', String(2 ** 44), String(4 * 2 ** 44), String(5 * 2 ** 44 + 1)]) expect(arSkyltId(v)).toBe(false);
        // En egen nål (#462): typkod 4, löpnummer upp till 2^40.
        expect(arSkyltId(String(4 * 2 ** 44 + 1))).toBe(true);
        expect(arSkyltId(String(4 * 2 ** 44 + 2 ** 40))).toBe(true);
        expect(arSkyltId(String(4 * 2 ** 44 + 2 ** 40 + 1))).toBe(false);
        // Samma svar som kontraktet, så köpets nycklar alltid kan få en logga.
        const prov = [NODE, WAY, egenSkyltId(1)!, egenSkyltId(2 ** 40)!, nyEgenSkyltId(0.37), String(4 * 2 ** 44), String(5 * 2 ** 44 + 1), '42'];
        for (const v of prov) expect(arSkyltId(v)).toBe(skyltNyckel(v) !== null);
    });

    it('godtar bara filtyper kartan kan rita', () => {
        expect(loggaFiltyp('Logga.PNG')).toBe('png');
        expect(loggaFiltyp('/tmp/x.jpeg')).toBe('jpeg');
        expect(loggaFiltyp('logga.webp')).toBe('webp');
        for (const fil of ['logga.svg', 'logga.gif', 'logga']) expect(loggaFiltyp(fil)).toBeNull();
    });

    it('sökvägen som skrivs på posten är en som kartan godtar', () => {
        const väg = loggaSokvagFor(loggaFilnamn(NODE, 'png'), Date.UTC(2026, 11, 15));
        expect(väg).toMatch(new RegExp(`^/skyltloggor/${NODE}\\.png\\?v=[0-9a-z]+$`));
        expect(loggaSokvag(väg)).toBe(väg);
        expect(loggaSokvag(loggaSokvagFor(loggaFilnamn(WAY, 'jpeg'), 1))).not.toBeNull();
    });

    it('nekar en logga till något som inte är en skylt', () => {
        expect(() => loggaFilnamn('42', 'png')).toThrow();
    });
});

describe('filmen i ett erbjudande (#501)', () => {
    it('kopiorna av kontraktets gränser är lika, och kartan godtar sökvägen', () => {
        expect([...FILM_FILTYPER]).toEqual([...SKYLT_FILM_TYPER]);
        expect(FILM_MAX_S).toBe(SKYLT_FILM_MAX_S);
        const sokvag = loggaSokvagFor(varubildFilnamn(NODE, 'abcd', 'mp4'), 1);
        expect(filmSokvag(sokvag)).toBe(sokvag);
        expect([filmFiltyp('x.MOV'), filmFiltyp('x.png')]).toEqual(['mov', null]);
    });
    it('tar bort ljudet och metadatan (platsen), och kapar längden', () => {
        const args = filmArgs('in.mov', 'ut.mp4', 28).join(' ');
        for (const del of ['-an', '-map_metadata -1', '-t 15', '+faststart']) expect(args).toContain(del);
    });
});
