import { describe, expect, it } from 'vitest';
import {
    arFilmSokvag, lasVaruBildSokvag, skyltFilmTyp, varuBildSokvag,
    lasSkyltAndring, lasSkyltBildSokvag, skyltAndradeFalt, skyltBildSokvag, skyltBildTyp, skyltHanteraHref,
    skyltPostTillTeckning,
} from './skyltHantering';
import { egenSkyltId, osmSkyltId, skyltNalFlyttHref, skyltNalKopHref, type SkyltTeckning } from './index';

const egen = egenSkyltId(12345) as string;
const mark = osmSkyltId('node', 987654) as string;

const egenSkylt: SkyltTeckning = {
    skyltId: egen, typ: 'verksamhet', namn: 'Gamla namnet', lat: 56.877, lng: 14.806, niva: 'gatan', adress: 'Storgatan 1',
};
const markSkylt: SkyltTeckning = { skyltId: mark, typ: 'restaurang', namn: 'Krogen', lat: 59.33, lng: 18.06, niva: 'stadsdelen' };

describe('ändringen av en skylt (#466)', () => {
    it('byter texten och behåller resten', () => {
        const svar = lasSkyltAndring(egenSkylt, { namn: '  Nya  namnet ', sajt: 'exempel.se' });
        expect(svar).toEqual({
            ok: true, flyttad: false,
            teckning: { ...egenSkylt, namn: 'Nya namnet', sajt: 'https://exempel.se/' },
        });
    });

    it('matsymbolen sätts och tas bort på en egen nål, aldrig på ett märke (#508)', () => {
        const med = lasSkyltAndring(egenSkylt, { symbol: 'kafe' });
        expect(med.ok && med.teckning.symbol).toBe('kafe');
        if (!med.ok) return;
        expect(skyltAndradeFalt(egenSkylt, med.teckning)).toEqual(['symbol']);
        expect(lasSkyltAndring(med.teckning, { namn: 'Nytt' })).toMatchObject({ teckning: { symbol: 'kafe' } });
        const utan = lasSkyltAndring(med.teckning, { symbol: '' });
        expect(utan.ok && utan.teckning.symbol).toBeUndefined();
        const mark = lasSkyltAndring(markSkylt, { symbol: 'kafe' });
        expect(mark.ok && mark.teckning.symbol).toBeUndefined();
    });

    it('en tom adress tas bort', () => {
        const svar = lasSkyltAndring(egenSkylt, { adress: '' });
        expect(svar.ok && svar.teckning.adress).toBeUndefined();
    });

    it('nivån och typen går aldrig att ändra här', () => {
        const svar = lasSkyltAndring(markSkylt, { niva: 'staden', typ: 'kafe', skyltId: egen });
        expect(svar.ok && svar.teckning).toEqual(markSkylt);
    });

    it('ett tomt namn avvisas', () => {
        expect(lasSkyltAndring(egenSkylt, { namn: '   ' }).ok).toBe(false);
    });

    it('en egen nål flyttas', () => {
        const svar = lasSkyltAndring(egenSkylt, { lat: 56.88, lng: 14.81 });
        expect(svar.ok && svar.flyttad).toBe(true);
        expect(svar.ok && [svar.teckning.lat, svar.teckning.lng]).toEqual([56.88, 14.81]);
    });

    it('en restaurangs skylt flyttas inte, men samma punkt går bra', () => {
        expect(lasSkyltAndring(markSkylt, { lat: 59.4, lng: 18.06 }).ok).toBe(false);
        expect(lasSkyltAndring(markSkylt, { lat: 59.33, lng: 18.06, namn: 'Krogen 2' }).ok).toBe(true);
    });

    it('en halv plats eller en plats utanför Sverige avvisas', () => {
        expect(lasSkyltAndring(egenSkylt, { lat: 56.9 }).ok).toBe(false);
        expect(lasSkyltAndring(egenSkylt, { lat: 48.85, lng: 2.35 }).ok).toBe(false);
    });

    it('listar vad som ändrats', () => {
        const svar = lasSkyltAndring(egenSkylt, { namn: 'Nytt', adress: '' });
        expect(svar.ok && skyltAndradeFalt(egenSkylt, svar.teckning)).toEqual(['namn', 'adress']);
        expect(skyltAndradeFalt(egenSkylt, egenSkylt)).toEqual([]);
    });

    it('posten läses tillbaka till en teckning', () => {
        const svar = skyltPostTillTeckning(egen, { typ: 'verksamhet', namn: 'X', lat: 56.9, lng: 14.8, niva: 'staden', adress: null, sajt: null });
        expect(svar).toEqual({ ok: true, teckning: { skyltId: egen, typ: 'verksamhet', namn: 'X', lat: 56.9, lng: 14.8, niva: 'staden' } });
        // En äldre post utan nivå är Gatan.
        const gammal = skyltPostTillTeckning(mark, { typ: 'kafe', namn: 'Y', lat: 59.3, lng: 18.0 });
        expect(gammal.ok && gammal.teckning.niva).toBe('gatan');
    });
});

describe('bildinskicket (#466)', () => {
    it('filtypen ur MIME-typen', () => {
        expect(skyltBildTyp('image/png')).toBe('png');
        expect(skyltBildTyp('image/jpeg')).toBe('jpg');
        expect(skyltBildTyp('image/webp')).toBe('webp');
        expect(skyltBildTyp('image/svg+xml')).toBeNull();
        expect(skyltBildTyp('image/gif')).toBeNull();
    });

    it('sökvägen ligger i ägarens egen mapp', () => {
        expect(skyltBildSokvag('u1', egen, 'webp')).toBe(`users/u1/skyltlogga/${egen}.webp`);
    });

    it('godtar bara ägarens fil för just den skylten', () => {
        expect(lasSkyltBildSokvag('u1', egen, `users/u1/skyltlogga/${egen}.png`)).toBe('png');
        expect(lasSkyltBildSokvag('u1', egen, `users/u2/skyltlogga/${egen}.png`)).toBeNull();
        expect(lasSkyltBildSokvag('u1', egen, `users/u1/skyltlogga/${mark}.png`)).toBeNull();
        expect(lasSkyltBildSokvag('u1', egen, `users/u1/skyltlogga/../${egen}.png`)).toBeNull();
        expect(lasSkyltBildSokvag('u1', egen, `users/u1/skyltlogga/${egen}.gif`)).toBeNull();
        expect(lasSkyltBildSokvag('u1', egen, null)).toBeNull();
    });
});

describe('vägarna till hanteringen (#466)', () => {
    it('profilens länk', () => {
        expect(skyltHanteraHref()).toBe('/skylt');
        expect(skyltHanteraHref(egen)).toBe(`/skylt/min?id=${egen}`);
    });

    it('flytten går via kartan och tillbaka till hanteringen', () => {
        const flytt = skyltNalFlyttHref({ lat: 56.877, lng: 14.806, skyltId: egen, hantera: true });
        expect(new URL(flytt, 'https://vadkul.se').searchParams.get('hantera')).toBe('1');
        const tillbaka = skyltNalKopHref({ lat: 56.88, lng: 14.81, skyltId: egen, slump: 0.5, hantera: true });
        expect(tillbaka).toBe(`/skylt/min?id=${egen}&lat=56.880000&lng=14.810000`);
    });

    it('utan hantera är vägen köpets, som förut', () => {
        expect(skyltNalKopHref({ lat: 56.88, lng: 14.81, skyltId: egen, slump: 0.5 })).toBe(`/skylt/kop?id=${egen}&typ=verksamhet&lat=56.880000&lng=14.810000`);
        expect(skyltNalFlyttHref({ lat: 56.877, lng: 14.806, skyltId: egen })).not.toContain('hantera');
    });
});

describe('filmen i ett erbjudande (#501)', () => {
    it('godtar telefonernas filmer, bara för ägarens egen vara', () => {
        expect(['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'image/png'].map(skyltFilmTyp)).toEqual(['mp4', 'mov', 'webm', null, null]);
        const sokvag = varuBildSokvag('u1', egen, 'abcd', 'mov');
        expect(lasVaruBildSokvag('u1', egen, 'abcd', sokvag)).toBe('mov');
        expect(lasVaruBildSokvag('u2', egen, 'abcd', sokvag)).toBeNull();
        expect(lasVaruBildSokvag('u1', egen, 'efgh', sokvag)).toBeNull();
        expect([arFilmSokvag(sokvag), arFilmSokvag(varuBildSokvag('u1', egen, 'abcd', 'jpg')), arFilmSokvag(null)]).toEqual([true, false, false]);
    });
    it('loggan kan aldrig vara en film', () => {
        expect(lasSkyltBildSokvag('u1', egen, `users/u1/skyltlogga/${egen}.mp4`)).toBeNull();
    });
});
