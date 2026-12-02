import { describe, expect, it } from 'vitest';
import * as original from '@vadkul/kontrakt';
import {
    bildDuger,
    extraheraOgImage,
    fotoTyp,
    normaliseraSajt,
    osmSkyltId,
    parseKandidater,
    sidanArStallets,
    skyltbildQuery,
    SKYLTBILD_DATA_PATH,
    tillSkyltbildFil,
    utanDeladeSajter,
    valjBilder,
    type Kandidat,
    type Traff,
} from './skyltbilder';

describe('kopian av kontraktets nyckel', () => {
    // Går det här rött: synka kopian i skyltbilder.ts med packages/kontrakt.
    it('räknar exakt som kontraktet', () => {
        const fall: [string, number][] = [
            ['node', 340073592], ['way', 282852814], ['relation', 1], ['node', 1],
            ['way', 2 ** 44 - 1], ['node', 2 ** 44], ['area', 5], ['node', 0], ['node', 1.5],
        ];
        for (const [typ, id] of fall) expect(osmSkyltId(typ, id)).toBe(original.osmSkyltId(typ, id));
        expect(SKYLTBILD_DATA_PATH).toBe(original.SKYLTBILD_DATA_PATH);
    });

    it('kaklens riktiga id:n (kontrollerade mot OSM-API:t 1/12 2026)', () => {
        expect(osmSkyltId('node', 340073592)).toBe('17592526118008');
        expect(osmSkyltId('way', 282852814)).toBe('35184654941646');
    });
});

describe('skyltbildQuery', () => {
    it('hela Sverige eller en ruta, bara taggarna', () => {
        expect(skyltbildQuery()).toContain('area["ISO3166-1"="SE"]');
        expect(skyltbildQuery()).toContain('restaurant|fast_food|cafe');
        expect(skyltbildQuery([56.83, 14.7, 56.92, 14.9])).toContain('(56.83,14.7,56.92,14.9)');
        expect(skyltbildQuery()).toMatch(/out tags;$/);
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
            el('node', 5, { amenity: 'restaurant', name: 'Wolt-krogen', website: 'https://wolt.com/sv/swe/x' }),
            el('node', 6, { amenity: 'bar', name: 'Baren', website: 'https://baren.se' }),
            el('node', 7, { amenity: 'restaurant', name: 'Spärrad', website: 'https://sparrad.se' }),
            el('node', 8, { amenity: 'restaurant', name: 'Domänspärr', website: 'https://www.nej.se/meny' }),
            el('node', 9, { amenity: 'restaurant', website: 'https://namnlos.se' }),
            el('area', 10, { amenity: 'restaurant', website: 'https://konstig.se' }),
        ],
    };

    it('tar matställen med egen sajt och hoppar över kedjor, sociala medier och spärrade', () => {
        const sparr = { nycklar: [osmSkyltId('node', 7)!], domaner: ['www.nej.se'] };
        const lista = parseKandidater(svar, sparr);
        // Ordningen följer nyckeln: noderna före vägen.
        expect(lista.map(k => k.namn)).toEqual(['Kungsgrillen', null, 'Kafé Ett']);
        expect(lista[0]).toEqual({ nyckel: osmSkyltId('node', 2), namn: 'Kungsgrillen', sajt: 'https://kungsgrillen.se/' });
        expect(lista[2].sajt).toBe('https://kafe.se/');
    });

    it('tom lista för ett trasigt svar', () => {
        expect(parseKandidater(null)).toEqual([]);
        expect(parseKandidater({ elements: 'nej' })).toEqual([]);
    });
});

describe('extraheraOgImage', () => {
    const sida = 'https://krogen.se/meny/';

    it('läser og:image i båda attributordningarna', () => {
        expect(extraheraOgImage('<meta property="og:image" content="https://krogen.se/a.jpg">', sida)).toBe('https://krogen.se/a.jpg');
        expect(extraheraOgImage("<meta content='https://krogen.se/b.jpg' property='og:image' />", sida)).toBe('https://krogen.se/b.jpg');
        expect(extraheraOgImage('<META NAME="og:image" CONTENT="https://krogen.se/c.jpg">', sida)).toBe('https://krogen.se/c.jpg');
    });

    it('föredrar secure_url, löser relativa adresser och avkodar entiteter', () => {
        const html = '<meta property="og:image" content="http://krogen.se/x.jpg"><meta property="og:image:secure_url" content="https://cdn.krogen.se/x.jpg">';
        expect(extraheraOgImage(html, sida)).toBe('https://cdn.krogen.se/x.jpg');
        expect(extraheraOgImage('<meta property="og:image" content="/bilder/rum.jpg">', sida)).toBe('https://krogen.se/bilder/rum.jpg');
        expect(extraheraOgImage('<meta property="og:image" content="https://krogen.se/b.jpg?w=1200&amp;h=630">', sida)).toBe('https://krogen.se/b.jpg?w=1200&h=630');
    });

    it('lyfter http till https och säger null utan bild', () => {
        expect(extraheraOgImage('<meta property="og:image" content="http://krogen.se/a.jpg">', sida)).toBe('https://krogen.se/a.jpg');
        expect(extraheraOgImage('<meta property="og:title" content="Krogen">', sida)).toBeNull();
        expect(extraheraOgImage('<meta property="og:image" content="data:image/png;base64,AAA">', sida)).toBeNull();
        expect(extraheraOgImage('', sida)).toBeNull();
    });
});

describe('bildDuger', () => {
    it('släpper igenom vanliga fotoadresser', () => {
        expect(bildDuger('https://chopchop.se/api/media/file/restaurant-vaxjo.webp/')).toBe(true);
        expect(bildDuger('https://pizzalover.se/stores/757/images/cover/1080p.jpg')).toBe(true);
    });

    it('stoppar grafikformaten och bloggbilder (provkörningen i Växjö 1/12)', () => {
        expect(bildDuger('https://www.blackstonesteakhouse.se/wp-content/uploads/2023/11/Blackstone_Steakhouse.png')).toBe(false);
        expect(bildDuger('https://krogen.se/animerad.GIF')).toBe(false);
        expect(bildDuger('https://cdn.anviet.se/unsafe/rs:fit:1280/plain/blog-assets/thumbnail/x/paj.webp')).toBe(false);
        expect(bildDuger('https://img1.wsimg.com/isteam/videos/uA41GmyyG8IMaxXdb')).toBe(false);
        expect(bildDuger('https://static1.squarespace.com/static/5f/t/66/1785/Picknick+de+luxe+IMG_8893.jpg?format=1500w')).toBe(true);
    });

    it('stoppar Facebook, Instagram, SVG och loggor', () => {
        expect(bildDuger('https://scontent.fmmx3-1.fna.fbcdn.net/v/t39/bild.jpg?oh=1')).toBe(false);
        expect(bildDuger('https://scontent.cdninstagram.com/v/bild.jpg')).toBe(false);
        expect(bildDuger('https://krogen.se/bild.svg')).toBe(false);
        expect(bildDuger('https://krogen.se/uploads/Krogen-Logo-vit.png')).toBe(false);
        expect(bildDuger('https://krogen.se/favicon-512.png')).toBe(false);
        expect(bildDuger('http://krogen.se/rum.jpg')).toBe(false);
        expect(bildDuger('inte en adress')).toBe(false);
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

    it('stoppar övertagna domäner och sidor som inte nämner stället', () => {
        expect(sidanArStallets(head('Lodur Casino - Välkomstbonus 450 %'), 'Mikado')).toBe(false);
        expect(sidanArStallets(head('Mikado Casino bonus'), 'Mikado')).toBe(false);
        expect(sidanArStallets(head('Welcome to nginx!'), 'In Between')).toBe(false);
        expect(sidanArStallets(head(''), 'Toso')).toBe(false);
        expect(sidanArStallets('<html></html>', 'Toso')).toBe(false);
    });

    it('allmänna ord räcker inte, och namnlösa ställen går inte att kontrollera', () => {
        expect(sidanArStallets(head('Restaurang i Göteborg'), 'Restaurang Kungen')).toBe(false);
        expect(sidanArStallets(head('Restaurang Kungen'), null)).toBe(false);
    });

    it('ett ställe som själv heter casino får ha ordet i titeln', () => {
        expect(sidanArStallets(head('Casino Cosmopol Restaurang'), 'Casino Cosmopol')).toBe(true);
    });
});

describe('fotoTyp', () => {
    it('bara fotoformaten', () => {
        expect(fotoTyp('image/jpeg')).toBe(true);
        expect(fotoTyp('image/webp; charset=binary')).toBe(true);
        expect(fotoTyp('image/avif')).toBe(true);
        expect(fotoTyp('image/png')).toBe(false);
        expect(fotoTyp('image/svg+xml')).toBe(false);
        expect(fotoTyp('text/html')).toBe(false);
        expect(fotoTyp(null)).toBe(false);
    });
});

describe('utanDeladeSajter', () => {
    const k = (id: number, sajt: string): Kandidat => ({ nyckel: osmSkyltId('node', id)!, namn: `S${id}`, sajt });

    it('släpper ställen vars domän flera ställen delar, med eller utan www', () => {
        const kvar = utanDeladeSajter([
            k(1, 'https://www.hors.se/vaxjo/17/5/restaurang-rasken/'),
            k(2, 'https://hors.se/vaxjo/17/6/prego-astrakan/'),
            k(3, 'https://www.pizzalover.se/'),
            k(4, 'https://kafedeluxe.se/'),
        ]);
        expect(kvar.map(x => x.namn)).toEqual(['S3', 'S4']);
    });

    it('samma ställe två gånger i listan räknas en gång', () => {
        expect(utanDeladeSajter([k(1, 'https://a.se/'), k(1, 'https://a.se/meny')])).toHaveLength(2);
    });
});

describe('valjBilder och filen', () => {
    const t = (id: number, bild: string): Traff => ({ nyckel: osmSkyltId('node', id)!, namn: `S${id}`, sajt: `https://s${id}.se/`, bild });

    it('släpper en bild som flera ställen delar, även med olika storleksparametrar', () => {
        const val = valjBilder([
            t(1, 'https://campus.se/gemensam.webp'),
            t(2, 'https://campus.se/gemensam.webp?w=800'),
            t(3, 'https://egen.se/rum.jpg'),
            t(4, 'https://egen.se/logo.png'),
        ]);
        expect(val.map(v => v.namn)).toEqual(['S3']);
    });

    it('filen har stabil ordning och bara bild och sajt', () => {
        const fil = tillSkyltbildFil([t(2, 'https://b.se/2.jpg'), t(1, 'https://a.se/1.jpg')], '2026-12-01');
        expect(fil.byggd).toBe('2026-12-01');
        expect(Object.keys(fil.bilder)).toEqual([osmSkyltId('node', 1), osmSkyltId('node', 2)]);
        expect(fil.bilder[osmSkyltId('node', 1)!]).toEqual({ bild: 'https://a.se/1.jpg', sajt: 'https://s1.se/' });
        // Kontraktets uppslag hittar posten med kaklens id som tal.
        expect(original.skyltbildFor(fil, 1 * 2 ** 44 + 1)).toEqual({ bild: 'https://a.se/1.jpg', sajt: 'https://s1.se/' });
    });
});
