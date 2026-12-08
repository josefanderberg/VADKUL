import { describe, expect, it } from 'vitest';
import * as original from '@vadkul/kontrakt';
import {
    bildDuger,
    bildSort,
    commonsKredit,
    commonsNyckel,
    deladeVardar,
    extraheraLogga,
    extraheraOgImage,
    fotoTyp,
    gruppFor,
    filnamnetNamner,
    harKalla,
    ikonArLogga,
    kindFor,
    loggaArLjus,
    matchaWikidata,
    parseCommonsSok,
    parseWikidataNara,
    wikidataNaraQuery,
    type WikidataPlats,
    loggaTyp,
    normaliseraSajt,
    osmSkyltId,
    parseCommons,
    parseKandidater,
    parseWikidata,
    sammanstall,
    sidanArStallets,
    skyltbildQuery,
    skyltbildRuta,
    SKYLTBILD_DATA_DIR,
    SKYLTBILD_KONTROLLORTER,
    SKYLTBILD_RUTOR_PATH,
    SKYLTBILD_MAX_GRATIS,
    SKYLTBILD_RUTA_LAT,
    SKYLTBILD_RUTA_LNG,
    SKYLTBILD_SVERIGE,
    delaPaRutor,
    iRutan,
    rutnat,
    rutorFor,
    tunnaOrter,
    type CommonsBild,
    type Kandidat,
    type SidInfo,
} from './skyltbilder';

describe('kopian av kontraktets nyckel', () => {
    // Går det här rött: synka kopian i skyltbilder.ts med packages/kontrakt.
    it('räknar exakt som kontraktet', () => {
        const fall: [string, number][] = [
            ['node', 340073592], ['way', 282852814], ['relation', 1], ['node', 1],
            ['way', 2 ** 44 - 1], ['node', 2 ** 44], ['area', 5], ['node', 0], ['node', 1.5],
        ];
        for (const [typ, id] of fall) expect(osmSkyltId(typ, id)).toBe(original.osmSkyltId(typ, id));
        expect(SKYLTBILD_DATA_DIR).toBe(original.SKYLTBILD_DATA_DIR);
        expect(SKYLTBILD_RUTOR_PATH).toBe(original.SKYLTBILD_RUTOR_PATH);
        expect(SKYLTBILD_MAX_GRATIS).toBe(original.SKYLTBILD_MAX_GRATIS);
        expect(SKYLTBILD_RUTA_LAT).toBe(original.SKYLTBILD_RUTA_LAT);
        expect(SKYLTBILD_RUTA_LNG).toBe(original.SKYLTBILD_RUTA_LNG);
    });

    it('rutorna räknas exakt som kontraktet (annars hämtar webben fel rutfil)', () => {
        const punkter: [number, number][] = [
            [57.7089, 11.9746], [56.8777, 14.8091], [59.3293, 18.0686], [55.6050, 13.0038],
            [67.8558, 20.2253], [57.75, 12.0], [57.7499999, 11.9999999], [0, 0], [-1e-9, -1e-9], [NaN, 12],
        ];
        for (const [lat, lng] of punkter) expect(skyltbildRuta(lat, lng)).toBe(original.skyltbildRuta(lat, lng));
    });

    it('kaklens riktiga id:n (kontrollerade mot OSM-API:t 1/12 2026)', () => {
        expect(osmSkyltId('node', 340073592)).toBe('17592526118008');
        expect(osmSkyltId('way', 282852814)).toBe('35184654941646');
    });
});

describe('gruppFor och skyltbildQuery', () => {
    it('samma platstyper som skyltarna', () => {
        expect(gruppFor({ amenity: 'restaurant' })).toBe('mat');
        expect(gruppFor({ amenity: 'cafe' })).toBe('mat');
        expect(gruppFor({ amenity: 'library' })).toBe('plats');
        expect(gruppFor({ tourism: 'museum' })).toBe('plats');
        expect(gruppFor({ leisure: 'nature_reserve' })).toBe('plats');
        expect(gruppFor({ natural: 'beach' })).toBe('plats');
        expect(gruppFor({ amenity: 'bar' })).toBeNull();
        expect(gruppFor({ shop: 'bakery' })).toBeNull();
    });

    it('en Sverigeruta eller en provruta: platser med sajt, Wikidata eller namn, med utbredning', () => {
        const sverige = skyltbildQuery([57.3, 10.9, 59.3, 13.9], true);
        expect(sverige).toContain('area["ISO3166-1"="SE"]');
        expect(sverige).toContain('restaurant|fast_food|cafe|library');
        expect(sverige).toContain('nature_reserve');
        expect(sverige).toContain('wikidata|brand:wikidata');
        expect(sverige).toContain('["name"](area.se)(57.3,10.9,59.3,13.9);');
        expect(sverige).toMatch(/out tags bb;$/);
        const prov = skyltbildQuery([56.8, 14.65, 56.95, 14.95]);
        expect(prov).toContain('(56.8,14.65,56.95,14.95);');
        expect(prov).not.toContain('area.se');
    });
});

describe('normaliseraSajt', () => {
    it('lägger till schema och tar första av flera', () => {
        expect(normaliseraSajt('www.exempel.se')).toBe('https://www.exempel.se/');
        expect(normaliseraSajt('http://exempel.se/meny')).toBe('http://exempel.se/meny');
        expect(normaliseraSajt('https://a.se;https://b.se')).toBe('https://a.se/');
    });

    it('säger null om skräp', () => {
        expect(normaliseraSajt(undefined)).toBeNull();
        expect(normaliseraSajt('  ')).toBeNull();
        expect(normaliseraSajt('mailto:hej@exempel.se')).toBeNull();
        expect(normaliseraSajt('localhost')).toBeNull();
    });
});

describe('parseKandidater', () => {
    const el = (type: string, id: number, tags: Record<string, string>) => ({ type, id, tags });
    const svar = {
        elements: [
            el('node', 2, { amenity: 'restaurant', name: 'Kungsgrillen', website: 'kungsgrillen.se' }),
            el('way', 1, { amenity: 'cafe', name: ' Kafé Ett ', 'contact:website': 'https://kafe.se' }),
            el('node', 3, { amenity: 'fast_food', name: 'Max', website: 'https://max.se', 'brand:wikidata': 'Q1' }),
            el('node', 4, { amenity: 'restaurant', name: 'FB-krogen', website: 'https://www.facebook.com/krogen' }),
            el('node', 5, { amenity: 'bar', name: 'Baren', website: 'https://baren.se' }),
            el('node', 7, { amenity: 'restaurant', name: 'Spärrad', website: 'https://sparrad.se' }),
            el('node', 8, { amenity: 'restaurant', name: 'Domänspärr', website: 'https://www.nej.se/meny' }),
            el('relation', 9, { leisure: 'nature_reserve', name: 'Teleborg', wikidata: 'Q42', website: 'https://lansstyrelsen.se/teleborg' }),
            el('way', 10, { tourism: 'museum', name: 'Museet', wikidata: 'inte-ett-id' }),
        ],
    };
    const sparr = { nycklar: [osmSkyltId('node', 7)!], domaner: ['www.nej.se'] };
    const lista = parseKandidater(svar, sparr);
    const hitta = (typ: string, id: number) => lista.find(k => k.nyckel === osmSkyltId(typ, id));

    it('tar skyltplatser med sajt, Wikidata eller kedja', () => {
        expect(hitta('node', 2)).toEqual({ nyckel: osmSkyltId('node', 2), namn: 'Kungsgrillen', grupp: 'mat', sajt: 'https://kungsgrillen.se/', wikidata: null, kedja: null, kind: 'restaurant' });
        expect(hitta('way', 1)?.namn).toBe('Kafé Ett');
        expect(hitta('node', 3)).toMatchObject({ grupp: 'mat', kedja: 'Q1', wikidata: null });
        expect(hitta('relation', 9)).toMatchObject({ grupp: 'plats', wikidata: 'Q42', sajt: 'https://lansstyrelsen.se/teleborg' });
    });

    it('hoppar över sociala medier, spärrade och platser utan något att hämta', () => {
        expect(hitta('node', 4)).toBeUndefined(); // bara Facebook
        expect(hitta('node', 5)).toBeUndefined(); // bar har ingen skylt
        expect(hitta('node', 7)).toBeUndefined(); // spärrad nyckel
        expect(hitta('node', 8)).toBeUndefined(); // spärrad domän, inget kvar
        expect(hitta('way', 10)).toBeUndefined(); // trasigt Wikidata-id
    });

    it('sajten ur listan över hittade sajter när OSM saknar en, OSM:s egen går före', () => {
        const svar2 = {
            elements: [
                { type: 'node', id: 11, lat: 56.87, lon: 14.8, tags: { amenity: 'restaurant', name: 'Elvan' } },
                { type: 'node', id: 12, tags: { amenity: 'restaurant', name: 'Egen', website: 'https://egen.se/' } },
                { type: 'node', id: 13, tags: { amenity: 'restaurant', name: 'Fel', website: 'https://www.facebook.com/fel' } },
            ],
        };
        const hittade = {
            [osmSkyltId('node', 11)!]: 'https://elvan.nu/',
            [osmSkyltId('node', 12)!]: 'https://annan.se/',
            [osmSkyltId('node', 13)!]: 'https://fel.se/',
        };
        const l = parseKandidater(svar2, {}, hittade);
        expect(l.find(k => k.namn === 'Elvan')).toMatchObject({ sajt: 'https://elvan.nu/', lat: 56.87, lon: 14.8 });
        expect(l.find(k => k.namn === 'Egen')?.sajt).toBe('https://egen.se/');
        // OSM:s sajt är Facebook: listans går in.
        expect(l.find(k => k.namn === 'Fel')?.sajt).toBe('https://fel.se/');
    });

    it('med allaNamngivna kommer namngivna platser utan något att hämta med, med mittpunkt', () => {
        const svar3 = {
            elements: [
                { type: 'way', id: 20, center: { lat: 56.88, lon: 14.81 }, tags: { leisure: 'park', name: 'Linnéparken' } },
                { type: 'way', id: 21, center: { lat: 56.88, lon: 14.81 }, tags: { leisure: 'park' } },
                { type: 'node', id: 22, tags: { amenity: 'restaurant', name: 'Kafé de luxe', wikidata: 'Q7' } },
            ],
        };
        expect(parseKandidater(svar3).map(k => k.namn)).toEqual(['Kafé de luxe']);
        const alla = parseKandidater(svar3, {}, {}, true);
        expect(alla.find(k => k.namn === 'Linnéparken')).toMatchObject({ kind: 'park', lat: 56.88, lon: 14.81, sajt: null, wikidata: null });
        expect(alla.find(k => k.namn === null)).toBeUndefined();
        // Matställen får också sitt eget Wikidata-id (fotot, P18).
        expect(alla.find(k => k.namn === 'Kafé de luxe')?.wikidata).toBe('Q7');
        expect(alla.filter(harKalla).map(k => k.namn)).toEqual(['Kafé de luxe']);
    });

    it('tom lista för ett trasigt svar', () => {
        expect(parseKandidater(null)).toEqual([]);
        expect(parseKandidater({ elements: 'nej' })).toEqual([]);
    });
});

describe('deladeVardar', () => {
    const k = (id: number, sajt: string | null): Kandidat => ({ nyckel: osmSkyltId('node', id)!, namn: `S${id}`, grupp: 'mat', sajt, wikidata: null, kedja: null });

    it('domäner som flera platser delar, med eller utan www', () => {
        const delade = deladeVardar([
            k(1, 'https://www.hors.se/vaxjo/17/5/restaurang-rasken/'),
            k(2, 'https://hors.se/vaxjo/17/6/prego-astrakan/'),
            k(3, 'https://www.pizzalover.se/'),
            k(4, null),
        ]);
        expect([...delade]).toEqual(['hors.se']);
    });
});

describe('extraheraOgImage', () => {
    const sida = 'https://krogen.se/meny/';

    it('läser og:image i båda attributordningarna', () => {
        expect(extraheraOgImage('<meta property="og:image" content="https://krogen.se/a.jpg">', sida)).toBe('https://krogen.se/a.jpg');
        expect(extraheraOgImage("<meta content='https://krogen.se/b.jpg' property='og:image' />", sida)).toBe('https://krogen.se/b.jpg');
    });

    it('föredrar secure_url, löser relativa adresser, avkodar och lyfter http', () => {
        const html = '<meta property="og:image" content="http://krogen.se/x.jpg"><meta property="og:image:secure_url" content="https://cdn.krogen.se/x.jpg">';
        expect(extraheraOgImage(html, sida)).toBe('https://cdn.krogen.se/x.jpg');
        expect(extraheraOgImage('<meta property="og:image" content="/bilder/rum.jpg">', sida)).toBe('https://krogen.se/bilder/rum.jpg');
        expect(extraheraOgImage('<meta property="og:image" content="https://krogen.se/b.jpg?w=1200&amp;h=630">', sida)).toBe('https://krogen.se/b.jpg?w=1200&h=630');
        expect(extraheraOgImage('<meta property="og:image" content="http://krogen.se/a.jpg">', sida)).toBe('https://krogen.se/a.jpg');
        expect(extraheraOgImage('<meta property="og:title" content="Krogen">', sida)).toBeNull();
    });
});

describe('extraheraLogga', () => {
    const sida = 'https://krogen.se/';

    it('tar schema.org-loggan först, i båda formerna', () => {
        const ld = '<script type="application/ld+json">{"@type":"Restaurant","logo":"https:\\/\\/krogen.se\\/logo.png"}</script>';
        expect(extraheraLogga(ld + '<link rel="apple-touch-icon" href="/ikon.png">', sida)).toEqual({ url: 'https://krogen.se/logo.png', kalla: 'jsonld' });
        const obj = '<script type="application/ld+json">{"logo":{"@type":"ImageObject","url":"/l.svg"}}</script>';
        expect(extraheraLogga(obj, sida)).toEqual({ url: 'https://krogen.se/l.svg', kalla: 'jsonld' });
    });

    it('annars hemskärmsikonen, aldrig favicon', () => {
        expect(extraheraLogga('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">', sida)).toEqual({ url: 'https://krogen.se/apple-touch-icon.png', kalla: 'ikon' });
        expect(extraheraLogga('<link rel="icon" href="/favicon.ico">', sida)).toBeNull();
        expect(extraheraLogga('', sida)).toBeNull();
    });
});

describe('ikonArLogga (provkörningen i Växjö 2/12)', () => {
    it('godkänner ikoner som heter logo eller ställets namn', () => {
        expect(ikonArLogga('https://ryttmastaregarden.se/wp-content/uploads/2020/06/cropped-Ryttma%CC%88starega%CC%8Arden-logo-1-1-180x180.jpg', 'Ryttmästaregården')).toBe(true);
        expect(ikonArLogga('https://krogen.se/bilder/kungsgrillen-180.png', 'Kungsgrillen Norremark')).toBe(true);
    });

    it('stoppar plattformarnas standardikoner', () => {
        expect(ikonArLogga('https://evedalsvardshus.se/wp-content/uploads/sites/5/2022/07/cropped-icon-180x180.png', 'Evedals värdshus')).toBe(false);
        expect(ikonArLogga('https://pizzalover.se/assets/favicon/apple-touch-icon.png', 'Pizza Lovers')).toBe(false);
        expect(ikonArLogga('https://images.v3.snowfirehub.com/x/152x152/smart/258_favicon-152x152.png', 'Signatur')).toBe(false);
        expect(ikonArLogga('inte en adress', 'Krogen')).toBe(false);
    });
});

describe('sidanArStallets', () => {
    const head = (titel: string, extra = '') => `<head><title>${titel}</title>${extra}</head>`;

    it('godkänner sidor vars titel nämner stället', () => {
        expect(sidanArStallets(head('La Piccola Gondola | Italiensk restaurang i Göteborg'), 'La Piccola Gondola')).toBe(true);
        expect(sidanArStallets(head('Hem - Spanska Köket'), 'Spanska köket')).toBe(true);
        expect(sidanArStallets(head('Startsida', '<meta property="og:site_name" content="Café Caillard">'), 'Café Caillard')).toBe(true);
        expect(sidanArStallets(head('DistrictOne &amp; hotpot'), 'District One')).toBe(true);
        expect(sidanArStallets(head('Pizza Lovers Söder'), 'Pizza Lovers')).toBe(true);
    });

    it('genitiv-s och allmänna ord i resmålens namn', () => {
        expect(sidanArStallets(head('Teleborg | Länsstyrelsen Kronoberg'), 'Teleborgs Naturreservat')).toBe(true);
        expect(sidanArStallets(head('Naturreservat i Kronobergs län'), 'Fylleryds naturreservat')).toBe(false);
        expect(sidanArStallets(head('Spiris Arena - Växjö'), 'Spiris Arena')).toBe(true);
    });

    it('stoppar övertagna domäner och sidor som inte nämner stället', () => {
        expect(sidanArStallets(head('Lodur Casino - Välkomstbonus 450 %'), 'Mikado')).toBe(false);
        expect(sidanArStallets(head('Mikado Casino bonus'), 'Mikado')).toBe(false);
        expect(sidanArStallets(head('Welcome to nginx!'), 'In Between')).toBe(false);
        expect(sidanArStallets('<html></html>', 'Toso')).toBe(false);
        expect(sidanArStallets(head('Restaurang i Göteborg'), 'Restaurang Kungen')).toBe(false);
        expect(sidanArStallets(head('Restaurang Kungen'), null)).toBe(false);
        expect(sidanArStallets(head('Casino Cosmopol Restaurang'), 'Casino Cosmopol')).toBe(true);
    });
});

describe('bildSort', () => {
    it('foton', () => {
        expect(bildSort('https://pizzalover.se/stores/757/images/cover/1080p.jpg')).toBe('foto');
        expect(bildSort('https://chopchop.se/api/media/file/restaurant-vaxjo.webp/')).toBe('foto');
        expect(bildSort('https://static1.squarespace.com/static/5f/t/66/1785/Picknick+de+luxe+IMG_8893.jpg?format=1500w')).toBe('foto');
        expect(bildDuger('https://krogen.se/rum.jpg')).toBe(true);
    });

    it('loggor: grafikformaten och filnamn med logo', () => {
        expect(bildSort('https://www.blackstonesteakhouse.se/wp-content/uploads/2023/11/Blackstone_Steakhouse.png')).toBe('logga');
        expect(bildSort('https://krogen.se/uploads/Krogen-Logo-vit.jpg')).toBe('logga');
        expect(bildSort('https://krogen.se/l.svg')).toBe('logga');
        expect(bildSort('https://krogen.se/apple-touch-icon.png')).toBe('logga');
        expect(bildDuger('https://krogen.se/l.png')).toBe(false);
    });

    it('varken eller: Facebook, GIF, ICO, blogg, video, platshållare, http', () => {
        expect(bildSort('https://scontent.fmmx3-1.fna.fbcdn.net/v/t39/bild.jpg?oh=1')).toBeNull();
        expect(bildSort('https://scontent.cdninstagram.com/v/bild.jpg')).toBeNull();
        expect(bildSort('https://krogen.se/animerad.GIF')).toBeNull();
        expect(bildSort('https://krogen.se/favicon.ico')).toBeNull();
        expect(bildSort('https://cdn.anviet.se/plain/blog-assets/thumbnail/x/paj.webp')).toBeNull();
        expect(bildSort('https://img1.wsimg.com/isteam/videos/uA41GmyyG8IMaxXdb')).toBeNull();
        expect(bildSort('https://krogen.se/placeholder.jpg')).toBeNull();
        expect(bildSort('http://krogen.se/rum.jpg')).toBeNull();
        expect(bildSort('inte en adress')).toBeNull();
    });
});

describe('fotoTyp och loggaTyp', () => {
    it('svarets bildtyp', () => {
        expect(fotoTyp('image/jpeg')).toBe(true);
        expect(fotoTyp('image/webp; charset=binary')).toBe(true);
        expect(fotoTyp('image/png')).toBe(false);
        expect(fotoTyp(null)).toBe(false);
        expect(loggaTyp('image/png')).toBe(true);
        expect(loggaTyp('image/svg+xml')).toBe(true);
        expect(loggaTyp('image/jpeg')).toBe(true);
        expect(loggaTyp('text/html')).toBe(false);
    });
});

describe('Wikidata och Commons', () => {
    it('parseWikidata tar bild (P18) och logga (P154), den rangordnade först', () => {
        const svar = {
            entities: {
                Q10718580: { claims: { P18: [{ mainsnak: { datavalue: { value: 'VäxjöStadsbibliotek.JPG' } } }] } },
                Q1: { claims: { P154: [
                    { rank: 'normal', mainsnak: { datavalue: { value: 'Gammal logga.png' } } },
                    { rank: 'preferred', mainsnak: { datavalue: { value: 'Max logo.svg' } } },
                ] } },
                Q2: { claims: {} },
                Q3: { missing: '' },
            },
        };
        const wd = parseWikidata(svar);
        expect(wd.get('Q10718580')).toEqual({ bild: 'VäxjöStadsbibliotek.JPG' });
        expect(wd.get('Q1')).toEqual({ logga: 'Max logo.svg' });
        expect(wd.has('Q2')).toBe(false);
        expect(wd.has('Q3')).toBe(false);
    });

    it('commonsNyckel jämför filnamn oavsett File:, understreck och första bokstaven', () => {
        expect(commonsNyckel('File:Växjö_stadsbibliotek.JPG')).toBe('Växjö stadsbibliotek.JPG');
        expect(commonsNyckel('växjö stadsbibliotek.JPG')).toBe('Växjö stadsbibliotek.JPG');
    });

    it('parseCommons ger liten bild utan utm, filsida, fotograf och licens', () => {
        const svar = { query: { pages: { '1': {
            title: 'File:VäxjöStadsbibliotek.JPG',
            imageinfo: [{
                thumburl: 'https://thumb.wikimedia.org/x/500px-V.JPG?utm_source=commons.wikimedia.org&utm_campaign=imageinfo',
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:V%C3%A4xj%C3%B6Stadsbibliotek.JPG',
                extmetadata: {
                    Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Robertbiblan">Robertbiblan</a>' },
                    LicenseShortName: { value: 'CC BY-SA 4.0' },
                },
            }],
        } } } };
        const b = parseCommons(svar).get('VäxjöStadsbibliotek.JPG')!;
        expect(b.url).toBe('https://thumb.wikimedia.org/x/500px-V.JPG');
        expect(b.fotograf).toBe('Robertbiblan');
        expect(commonsKredit(b, 'foto')).toBe('Foto: Robertbiblan, CC BY-SA 4.0');
        expect(commonsKredit({ ...b, fotograf: null, licens: null }, 'logga')).toBe('Logga: Wikimedia Commons');
    });

    it('okänd fotograf blir Wikimedia Commons, och långa texter kapas vid ett ord', () => {
        const svar = (artist: string) => ({ query: { pages: { '1': { title: 'File:A.jpg', imageinfo: [{
            url: 'https://upload.wikimedia.org/a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg',
            extmetadata: { Artist: { value: artist }, LicenseShortName: { value: 'CC0' } },
        }] } } } });
        expect(parseCommons(svar('Unknown author Unknown author')).get('A.jpg')?.fotograf).toBeNull();
        const lång = parseCommons(svar('The original uploader was Koman90 at English Wikipedia and then some more')).get('A.jpg')!;
        expect(lång.fotograf!.length).toBeLessThanOrEqual(50);
        expect(lång.fotograf).toBe('The original uploader was Koman90 at English');
    });
});

describe('sammanstall', () => {
    const k = (id: number, over: Partial<Kandidat>): Kandidat => ({
        nyckel: osmSkyltId('node', id)!, namn: `S${id}`, grupp: 'mat', sajt: `https://s${id}.se/`, wikidata: null, kedja: null, ...over,
    });
    const commons = new Map<string, CommonsBild>([
        ['Max logo.svg', { url: 'https://thumb.wikimedia.org/max.png', sida: 'https://commons.wikimedia.org/wiki/File:Max_logo.svg', fotograf: null, licens: 'Public domain' }],
        ['Bibblan.jpg', { url: 'https://thumb.wikimedia.org/bibblan.jpg', sida: 'https://commons.wikimedia.org/wiki/File:Bibblan.jpg', fotograf: 'Robert', licens: 'CC BY-SA 4.0' }],
    ]);
    const wikidata = new Map([['Q1', { logga: 'Max logo.svg' }], ['Q9', { bild: 'Bibblan.jpg' }]]);
    const id = (n: number) => osmSkyltId('node', n)!;

    it('matställe: loggan först, sedan fotot, med sajten som källa och länk', () => {
        const sidor = new Map<string, SidInfo>([[id(1), { ar: true, logga: 'https://s1.se/logo.png', foto: 'https://s1.se/rum.jpg' }]]);
        const p = sammanstall([k(1, {})], sidor, wikidata, commons)[id(1)];
        expect(p).toEqual({
            bilder: [
                { url: 'https://s1.se/logo.png', typ: 'logga', kredit: 's1.se', kalla: 'https://s1.se/' },
                { url: 'https://s1.se/rum.jpg', typ: 'foto', kredit: 's1.se', kalla: 'https://s1.se/' },
            ],
            sajt: 'https://s1.se/',
        });
    });

    it('fotot som är samma fil som loggan (på en annan cdn) tas inte med', () => {
        const sidor = new Map<string, SidInfo>([[id(5), { ar: true, logga: 'https://s5.se/up/Marinade.jpg', foto: 'https://cdn.one/s5.se/up/marinade.jpg?w=1' }]]);
        const p = sammanstall([k(5, {})], sidor, wikidata, commons)[id(5)];
        expect(p.bilder.map(b => b.typ)).toEqual(['logga']);
    });

    it('kedja: loggan ur Wikidata och länken, aldrig sajtens bilder', () => {
        const sidor = new Map<string, SidInfo>([[id(2), { ar: true, foto: 'https://max.se/allman.jpg' }]]);
        const p = sammanstall([k(2, { kedja: 'Q1', sajt: 'https://max.se/vaxjo' })], sidor, wikidata, commons)[id(2)];
        // Kedjans logga utan fotografrad, bara filsidan.
        expect(p.bilder).toEqual([{ url: 'https://thumb.wikimedia.org/max.png', typ: 'logga', kalla: 'https://commons.wikimedia.org/wiki/File:Max_logo.svg' }]);
        expect(p.sajt).toBe('https://max.se/vaxjo');
    });

    it('resmål: bilden ur Commons med kredit, länk bara när titeln nämner platsen', () => {
        const sidor = new Map<string, SidInfo>([[id(9), { ar: false }]]);
        const p = sammanstall([k(9, { grupp: 'plats', wikidata: 'Q9' })], sidor, wikidata, commons)[id(9)];
        expect(p).toEqual({ bilder: [{ url: 'https://thumb.wikimedia.org/bibblan.jpg', typ: 'foto', kredit: 'Foto: Robert, CC BY-SA 4.0', kalla: 'https://commons.wikimedia.org/wiki/File:Bibblan.jpg' }] });
    });

    it('en bild som två ställen har tas bort från båda, länkarna står kvar', () => {
        const sidor = new Map<string, SidInfo>([
            [id(3), { ar: true, foto: 'https://campus.se/gemensam.webp' }],
            [id(4), { ar: true, foto: 'https://campus.se/gemensam.webp?w=800' }],
        ]);
        const poster = sammanstall([k(3, {}), k(4, {})], sidor, wikidata, commons);
        expect(poster[id(3)]).toEqual({ bilder: [], sajt: 'https://s3.se/' });
        expect(poster[id(4)]).toEqual({ bilder: [], sajt: 'https://s4.se/' });
    });

    it('ingen post utan bild och utan godkänd länk', () => {
        const sidor = new Map<string, SidInfo>([[id(5), { ar: false, foto: 'https://s5.se/rum.jpg' }]]);
        expect(sammanstall([k(5, {})], sidor, wikidata, commons)).toEqual({});
    });

    it('kontraktets uppslag läser posterna med kaklens id som tal', () => {
        const sidor = new Map<string, SidInfo>([[id(1), { ar: true, foto: 'https://s1.se/rum.jpg' }]]);
        const fil = { byggd: '2026-12-02', poster: sammanstall([k(1, {})], sidor, wikidata, commons) };
        expect(original.skyltPostFor(fil, 1 * 2 ** 44 + 1)?.bilder[0].url).toBe('https://s1.se/rum.jpg');
    });
});

describe('loggaArLjus', () => {
    /** RGBA-pixlar: [antal, r, g, b, a] i följd. */
    const rgba = (...delar: [number, number, number, number, number][]) =>
        Uint8Array.from(delar.flatMap(([n, r, g, b, a]) => Array.from({ length: n }, () => [r, g, b, a]).flat()));

    it('vit text på genomskinlig botten är ljus (Brams, Candela i Göteborg)', () => {
        expect(loggaArLjus(rgba([70, 0, 0, 0, 0], [30, 255, 255, 255, 255]), 4)).toBe(true);
        // Ljusgrått syns inte heller på vitt.
        expect(loggaArLjus(rgba([70, 0, 0, 0, 0], [30, 210, 210, 210, 255]), 4)).toBe(true);
    });

    it('mörk eller färgad logga på genomskinlig botten är inte ljus', () => {
        expect(loggaArLjus(rgba([70, 0, 0, 0, 0], [30, 20, 20, 20, 255]), 4)).toBe(false);
        // Simbas guldgula lejon.
        expect(loggaArLjus(rgba([70, 0, 0, 0, 0], [30, 245, 184, 0, 255]), 4)).toBe(false);
        // Svart bricka med vit text (Dönerbanken): mest mörkt.
        expect(loggaArLjus(rgba([50, 0, 0, 0, 0], [35, 0, 0, 0, 255], [15, 255, 255, 255, 255]), 4)).toBe(false);
    });

    it('en logga med egen botten syns som den är, även om den är mest vit', () => {
        expect(loggaArLjus(rgba([90, 255, 255, 255, 255], [10, 0, 0, 0, 255]), 4)).toBe(false);
        expect(loggaArLjus(rgba([100, 255, 255, 255, 255]), 3)).toBe(false);
    });

    it('helt genomskinlig eller tom bild är inte ljus', () => {
        expect(loggaArLjus(rgba([100, 255, 255, 255, 0]), 4)).toBe(false);
        expect(loggaArLjus(new Uint8Array(0), 4)).toBe(false);
    });
});

describe('kindFor', () => {
    it('platstypen som kaklen skriver den', () => {
        expect(kindFor({ amenity: 'fast_food' })).toBe('fast_food');
        expect(kindFor({ tourism: 'museum' })).toBe('museum');
        expect(kindFor({ leisure: 'ice_rink' })).toBe('ice_rink');
        expect(kindFor({ natural: 'beach' })).toBe('beach');
        expect(kindFor({ amenity: 'bar' })).toBeNull();
    });
});

describe('filnamnetNamner', () => {
    it('Picknick de luxe och Kafé de luxe på samma sajt, med plus för mellanslag', () => {
        expect(filnamnetNamner('https://static1.squarespace.com/t/1/20230802-+Picknick+de+luxe+-+IMG_8893.jpg?format=1500w', 'Picknick de luxe')).toBe(true);
        expect(filnamnetNamner('https://static1.squarespace.com/t/1/Kafe+de+luxe+logo+logga.png', 'Kafe de Luxe')).toBe(true);
    });

    it('Nordrests campussidor visar varandras bilder: Rasken fick Kristinas', () => {
        expect(filnamnetNamner('https://www.nordrest.se/up/Nordrest-Campus-Vaxjo-kristina.webp', 'Restaurang Rasken')).toBe(false);
        expect(filnamnetNamner('https://www.nordrest.se/up/Nordrest-Campus-Vaxjo-1.webp', 'Restaurang Kristina')).toBe(false);
    });

    it('allmänna ord räknas inte, och trasiga adresser säger nej', () => {
        expect(filnamnetNamner('https://x.se/restaurang-meny.jpg', 'Restaurang Rasken')).toBe(false);
        expect(filnamnetNamner('inte en adress', 'Rasken')).toBe(false);
    });
});

describe('Wikidata-poster nära', () => {
    it('frågan tar rutans hörn som lon lat', () => {
        const q = wikidataNaraQuery([56.8, 14.65, 56.95, 14.95]);
        expect(q).toContain('Point(14.65 56.8)');
        expect(q).toContain('Point(14.95 56.95)');
        expect(q).toContain('wdt:P18');
    });

    it('svaret blir platser med läge och typer', () => {
        const json = {
            results: {
                bindings: [
                    { item: { value: 'http://www.wikidata.org/entity/Q10718575' }, namn: { value: 'Linnéparken' }, plats: { value: 'Point(14.8053 56.8786)' }, typer: { value: 'park' } },
                    { item: { value: 'http://www.wikidata.org/entity/Q1' }, namn: { value: 'Utan läge' } },
                ],
            },
        };
        expect(parseWikidataNara(json)).toEqual([{ q: 'Q10718575', namn: 'Linnéparken', lat: 56.8786, lon: 14.8053, typer: ['park'] }]);
        expect(parseWikidataNara(null)).toEqual([]);
    });
});

describe('matchaWikidata', () => {
    const plats = (id: number, namn: string, kind: string, lat: number, lon: number, wikidata: string | null = null): Kandidat => ({
        nyckel: osmSkyltId('way', id)!, namn, grupp: kind === 'restaurant' ? 'mat' : 'plats', sajt: null, wikidata, kedja: null, kind, lat, lon,
    });
    const post = (q: string, namn: string, typer: string[], lat: number, lon: number): WikidataPlats => ({ q, namn, typer, lat, lon });

    it('samma namn, rätt typ och nära: Linnéparken och Växjö Ishall (Växjö 2/12)', () => {
        const träffar = matchaWikidata(
            [plats(1, 'Linnéparken', 'park', 56.8786, 14.8053), plats(2, 'Växjö Ishall', 'ice_rink', 56.88, 14.79), plats(3, 'Kafe de Luxe', 'restaurant', 56.877, 14.807)],
            [post('Q1', 'Linnéparken', ['park'], 56.879, 14.806), post('Q2', 'Växjö ishall', ['ishall'], 56.8801, 14.7902), post('Q3', 'Kafé de luxe', ['restaurang', 'pub'], 56.8771, 14.8071)],
        );
        expect(Object.fromEntries(träffar)).toEqual({ [osmSkyltId('way', 1)!]: 'Q1', [osmSkyltId('way', 2)!]: 'Q2', [osmSkyltId('way', 3)!]: 'Q3' });
    });

    it('fel typ, för långt bort, redan länkad eller tvetydig blir ingen träff', () => {
        // Sjön Trummen är ingen restaurang.
        expect(matchaWikidata([plats(1, 'Trummen', 'restaurant', 56.87, 14.83)], [post('Q1', 'Trummen', ['insjö'], 56.8701, 14.8301)]).size).toBe(0);
        // Samma namn i en annan stad.
        expect(matchaWikidata([plats(1, 'Stadsparken', 'park', 56.87, 14.8)], [post('Q1', 'Stadsparken', ['park'], 57.7, 11.97)]).size).toBe(0);
        // Ett annat OSM-objekt länkar redan posten.
        expect(matchaWikidata([plats(1, 'Linnéparken', 'park', 56.8786, 14.8053)], [post('Q1', 'Linnéparken', ['park'], 56.879, 14.806)], new Set(['Q1'])).size).toBe(0);
        // Två poster med samma namn nära.
        expect(matchaWikidata([plats(1, 'Parken', 'park', 56.87, 14.8)], [post('Q1', 'Parken', ['park'], 56.8701, 14.8), post('Q2', 'Parken', ['park'], 56.8702, 14.8)]).size).toBe(0);
        // Platsen har redan ett eget id.
        expect(matchaWikidata([plats(1, 'Linnéparken', 'park', 56.8786, 14.8053, 'Q9')], [post('Q1', 'Linnéparken', ['park'], 56.879, 14.806)]).size).toBe(0);
    });
});

describe('parseCommonsSok', () => {
    it('första fotot, inte kartor och ritningar', () => {
        const json = { query: { search: [{ title: 'File:Karta Palladium.svg' }, { title: 'File:Palladium Växjö.jpg' }, { title: 'File:Palladium Växjö 02.jpg' }] } };
        expect(parseCommonsSok(json)).toBe('Palladium Växjö.jpg');
        expect(parseCommonsSok({ query: { search: [] } })).toBeNull();
        expect(parseCommonsSok(null)).toBeNull();
    });
});

describe('sammanstall: kedjor, delade sajter och Wikidata-foton (#335)', () => {
    const k = (id: number, over: Partial<Kandidat>): Kandidat => ({
        nyckel: osmSkyltId('node', id)!, namn: `S${id}`, grupp: 'mat', sajt: `https://s${id}.se/`, wikidata: null, kedja: null, ...over,
    });
    const id = (n: number) => osmSkyltId('node', n)!;
    const commons = new Map<string, CommonsBild>([
        ['Kafe.jpg', { url: 'https://thumb.wikimedia.org/kafe.jpg', sida: 'https://commons.wikimedia.org/wiki/File:Kafe.jpg', fotograf: 'Anna', licens: 'CC BY 4.0' }],
    ]);

    it('kedja utan logga i Wikidata får loggan från sajten (Sushi Yama 2/12)', () => {
        const sidor = new Map<string, SidInfo>([[id(1), { ar: true, logga: 'https://sushiyama.se/logo.svg' }]]);
        const p = sammanstall([k(1, { kedja: 'Q31897009', sajt: 'https://sushiyama.se/' })], sidor, new Map(), commons)[id(1)];
        expect(p.bilder).toEqual([{ url: 'https://sushiyama.se/logo.svg', typ: 'logga', kredit: 'sushiyama.se', kalla: 'https://sushiyama.se/' }]);
    });

    it('ställen på samma sajt får dela loggan, ställen på olika sajter inte', () => {
        const sidor = new Map<string, SidInfo>([
            [id(2), { ar: true, logga: 'https://kungsgrillen.com/logo.svg' }],
            [id(3), { ar: true, logga: 'https://kungsgrillen.com/logo.svg' }],
        ]);
        const p = sammanstall([k(2, { sajt: 'https://kungsgrillen.com/' }), k(3, { sajt: 'https://kungsgrillen.com/norremark' })], sidor, new Map(), commons);
        expect(p[id(2)].bilder.length).toBe(1);
        expect(p[id(3)].bilder.length).toBe(1);
    });

    it('matställe utan foto på sajten får Wikidatas foto med kredit (Kafé de luxe)', () => {
        const sidor = new Map<string, SidInfo>([[id(4), { ar: true, logga: 'https://kafedeluxe.se/logo.png' }]]);
        const p = sammanstall([k(4, { wikidata: 'Q7', sajt: 'https://kafedeluxe.se/' })], sidor, new Map([['Q7', { bild: 'Kafe.jpg' }]]), commons)[id(4)];
        expect(p.bilder.map(b => b.typ)).toEqual(['logga', 'foto']);
        expect(p.bilder[1]).toMatchObject({ url: 'https://thumb.wikimedia.org/kafe.jpg', kredit: 'Foto: Anna, CC BY 4.0' });
    });
});

describe('orterna i nattens körning (#335)', () => {
    const VAXJO = [56.80, 14.65, 56.95, 14.95] as const;

    it('kontrollorterna är Växjö och Göteborg, var och en en ort', () => {
        expect(SKYLTBILD_KONTROLLORTER.map(o => o.namn)).toEqual(['Växjö', 'Göteborg']);
        for (const o of SKYLTBILD_KONTROLLORTER) {
            const [s, w, n, e] = o.ruta;
            // En ort, inte ett landskap: högst en halv grad åt varje håll.
            expect(n - s).toBeGreaterThan(0);
            expect(e - w).toBeGreaterThan(0);
            expect(n - s).toBeLessThanOrEqual(0.5);
            expect(e - w).toBeLessThanOrEqual(0.5);
            expect(o.minPoster).toBeGreaterThan(0);
        }
    });

    it('iRutan tar kanterna med och släpper platser utan läge', () => {
        expect(iRutan(VAXJO, 56.8777, 14.8091)).toBe(true);
        expect(iRutan(VAXJO, 56.80, 14.65)).toBe(true);
        expect(iRutan(VAXJO, 57.7089, 11.9746)).toBe(false);
        expect(iRutan(VAXJO, undefined, 14.8)).toBe(false);
    });

    it('Göteborgs ruta tar Liseberg, Slottsskogen och Röhsska, inte Växjö', () => {
        const gbg = SKYLTBILD_KONTROLLORTER.find(o => o.namn === 'Göteborg')!.ruta;
        expect(iRutan(gbg, 57.6953, 11.9920)).toBe(true); // Liseberg
        expect(iRutan(gbg, 57.6847, 11.9437)).toBe(true); // Slottsskogen
        expect(iRutan(gbg, 57.6985, 11.9750)).toBe(true); // Röhsska museet
        expect(iRutan(gbg, 56.8777, 14.8091)).toBe(false);
    });

    it('tunnaOrter räknar posterna per ort och säger vilka som fick för få', () => {
        const orter = [
            { namn: 'Växjö', ruta: VAXJO, minPoster: 2 },
            { namn: 'Göteborg', ruta: [57.65, 11.85, 57.75, 12.05] as const, minPoster: 1 },
        ];
        const kandidater = [
            { nyckel: 'a', lat: 56.87, lon: 14.80 },
            { nyckel: 'b', lat: 56.88, lon: 14.81 },
            { nyckel: 'c', lat: 57.70, lon: 11.97 },
        ];
        expect(tunnaOrter(orter, { a: {}, b: {}, c: {} }, kandidater)).toEqual([]);
        // Göteborgs svar kom aldrig: bara Växjö fick poster.
        expect(tunnaOrter(orter, { a: {}, b: {} }, kandidater)).toEqual([{ namn: 'Göteborg', poster: 0, minPoster: 1 }]);
        // En post utan kandidat eller läge räknas inte.
        expect(tunnaOrter(orter, { a: {}, x: {}, c: {} }, kandidater)).toEqual([{ namn: 'Växjö', poster: 1, minPoster: 2 }]);
    });
});

describe('Sverigekörningen och rutfilerna (#350)', () => {
    it('rutnätet täcker Sverige utan glapp och kapas vid kanten', () => {
        const rutor = rutnat(SKYLTBILD_SVERIGE, 2, 3);
        expect(rutor).toHaveLength(7 * 5);
        expect(rutor[0]).toEqual([55.3, 10.9, 57.3, 13.9]);
        expect(rutor[rutor.length - 1]).toEqual([67.3, 22.9, 69.1, 24.2]);
        // Varje kontrollort ligger i någon ruta.
        for (const o of SKYLTBILD_KONTROLLORTER) {
            const [s, w] = o.ruta;
            expect(rutor.some(r => iRutan(r, s, w))).toBe(true);
        }
        expect(rutnat(SKYLTBILD_SVERIGE, 0.5, 1)).toHaveLength(28 * 14);
    });

    it('rutorFor: en punkt i en ruta, en yta över en gräns i båda, marginalen räknas', () => {
        expect(rutorFor([57.7089, 11.9746, 57.7089, 11.9746], 0)).toEqual(['230_23']);
        // Slottsskogen-liknande yta över longitud 12: två rutor.
        expect(rutorFor([57.68, 11.99, 57.69, 12.01], 0)).toEqual(['230_23', '230_24']);
        // En punkt 500 m från gränsen följer med till grannen när marginalen är 1 km.
        expect(rutorFor([57.745, 11.97, 57.745, 11.97], 0.01)).toEqual(['230_23', '231_23']);
        expect(rutorFor(undefined, 0.01)).toEqual([]);
    });

    it('delaPaRutor lägger varje post i sina rutor och hoppar över poster utan läge', () => {
        const poster = { a: { n: 1 }, b: { n: 2 }, c: { n: 3 } };
        const kandidater = [
            { nyckel: 'a', granser: [57.70, 11.97, 57.70, 11.97] as const },
            { nyckel: 'b', granser: [57.68, 11.99, 57.69, 12.01] as const },
            { nyckel: 'c' },
        ];
        const rutor = delaPaRutor(poster, kandidater, 0);
        expect([...rutor.keys()].sort()).toEqual(['230_23', '230_24']);
        expect(rutor.get('230_23')).toEqual({ a: { n: 1 }, b: { n: 2 } });
        expect(rutor.get('230_24')).toEqual({ b: { n: 2 } });
    });

    it('parseKandidater tar utbredningen ur bounds (out bb) och punkten ur en nod', () => {
        const lista = parseKandidater({
            elements: [
                { type: 'way', id: 30, bounds: { minlat: 57.68, minlon: 11.99, maxlat: 57.69, maxlon: 12.01 }, tags: { leisure: 'park', wikidata: 'Q1' } },
                { type: 'node', id: 31, lat: 57.70, lon: 11.97, tags: { amenity: 'cafe', website: 'https://kafe.se' } },
            ],
        });
        const park = lista.find(k => k.nyckel === osmSkyltId('way', 30))!;
        expect(park.granser).toEqual([57.68, 11.99, 57.69, 12.01]);
        expect(park.lat).toBeCloseTo(57.685);
        expect(park.lon).toBeCloseTo(12.0);
        const kafe = lista.find(k => k.nyckel === osmSkyltId('node', 31))!;
        expect(kafe.granser).toEqual([57.70, 11.97, 57.70, 11.97]);
    });
});
