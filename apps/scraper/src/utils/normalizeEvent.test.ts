import { describe, it, expect } from 'vitest';
import { normalizeTitle, normalizeDescription, normalizeLocation, normalizeRawEvent, sanitizePriceField, isTruncationOf, isCancelledTitle, isOfferTitle, titleNamesEarlierYear, stripLabelSoup } from './normalizeEvent';

describe('isOfferTitle — butikserbjudanden i en eventkalender (Åre 28/11)', () => {
    it('titel som börjar med en procentsats är ett erbjudande', () => {
        expect(isOfferTitle('25% på Houdini')).toBe(true);
        expect(isOfferTitle('30 % på Odlo')).toBe(true);
        expect(isOfferTitle('-20% på alla skidor')).toBe(true);
    });
    it('procent längre in i titeln, och vanliga titlar, är event', () => {
        expect(isOfferTitle('Julkonsert – 50 % av intäkterna till Musikhjälpen')).toBe(false);
        expect(isOfferTitle('100 procent återuppstånden plast')).toBe(false);
        expect(isOfferTitle('5 kamper på Lundhags')).toBe(false);
    });
});

describe('isCancelledTitle — inställt i titeln (Aurora Kiruna 17/11)', () => {
    it('ordet först eller sist med skiljetecken', () => {
        expect(isCancelledTitle('Inställd: Tysta bokklubben')).toBe(true);
        expect(isCancelledTitle('INSTÄLLT - Julkonsert')).toBe(true);
        expect(isCancelledTitle('Drop in vigsel-INSTÄLLT!')).toBe(true);
        expect(isCancelledTitle('Lucinda Williams - inställd')).toBe(true);
        expect(isCancelledTitle('Konsert (inställd)')).toBe(true);
        expect(isCancelledTitle('Cancelled: Open Mic')).toBe(true);
    });
    it('ordet som en del av titeln räknas inte', () => {
        expect(isCancelledTitle('Inställda tåg och andra berättelser')).toBe(false);
        expect(isCancelledTitle('Romantasy på 30 minuter')).toBe(false);
        expect(isCancelledTitle('Den inställda festen')).toBe(false);
    });
});

describe('isTruncationOf — sparad titel avkapad vid ett skiljetecken', () => {
    it('känner igen kapningen', () => {
        expect(isTruncationOf('Föreläsning', 'Föreläsning - Digital säkerhet och risker med AI')).toBe(true);
        expect(isTruncationOf('Filmis', 'Filmis - Uddevalla filmstudio: Kevlarsjal')).toBe(true);
        expect(isTruncationOf('Musik', 'Musik | Jul i Duvemåla hage')).toBe(true);
    });
    it('ett bytt eller förlängt ord är ingen kapning', () => {
        expect(isTruncationOf('Jul', 'Julkonsert')).toBe(false);
        expect(isTruncationOf('Julkonsert', 'Julkonsert')).toBe(false);
        expect(isTruncationOf('Julkonsert i kyrkan', 'Julkonsert')).toBe(false);
        expect(isTruncationOf('', 'Julkonsert')).toBe(false);
    });
});

describe('normalizeTitle', () => {
    it('avkodar entiteter och kollapsar whitespace', () => {
        expect(normalizeTitle('Olof Holmgren &#038; Anna   Lindmark')).toBe('Olof Holmgren & Anna Lindmark');
        expect(normalizeTitle('&quot;Det politiska läget&quot; P-M Nilsson')).toBe('"Det politiska läget" P-M Nilsson');
    });
    it('strippar arrangörens datumprefix (Tickster-vanan)', () => {
        expect(normalizeTitle('11/9 SHREK RAVE')).toBe('SHREK RAVE');
        expect(normalizeTitle('3/10 - Konsert')).toBe('Konsert');
    });
    it('strippar " | VENUE"-suffix bara när suffixet är venue/stad/värd', () => {
        expect(normalizeTitle('SHREK RAVE | DEBASER KLUBBEN', { venueName: 'Debaser' })).toBe('SHREK RAVE');
        expect(normalizeTitle('Atomic Swing x Popsicle | Lund', { city: 'Lund' })).toBe('Atomic Swing x Popsicle');
        // Okänt suffix lämnas — kan vara del av titeln
        expect(normalizeTitle('Babybokprat | 0–10 månader', { city: 'Malmö' })).toBe('Babybokprat | 0–10 månader');
    });
    it('klipper inte bortalaget när lagnamnet bara innehåller staden', () => {
        expect(normalizeTitle('Sunderby SK – Luleå HF (U18)', { venueName: 'Sunderby Ishall', city: 'Luleå' }))
            .toBe('Sunderby SK – Luleå HF (U18)');
        expect(normalizeTitle('IK Huge – Gävle GIK', { city: 'Gävle' })).toBe('IK Huge – Gävle GIK');
        expect(normalizeTitle('Atomic Swing x Popsicle | Lund, Skåne', { city: 'Lund' })).toBe('Atomic Swing x Popsicle');
    });
    it('en venue som bara är orten klipper inte ett suffix som nämner orten (Vuxenskolan 15/11)', () => {
        expect(normalizeTitle('Föreläsning - Digital säkerhet och risker med AI, Kalmar', { venueName: 'Kalmar', city: 'Kalmar' }))
            .toBe('Föreläsning - Digital säkerhet och risker med AI, Kalmar');
        // Suffixet som ÄR orten går fortfarande bort.
        expect(normalizeTitle('Vinprovning - Kalmar', { venueName: 'Kalmar', city: 'Kalmar' })).toBe('Vinprovning');
    });
    it('rör inte vanliga titlar', () => {
        expect(normalizeTitle('Söndagsateljé: Skapa med Mika Liffner')).toBe('Söndagsateljé: Skapa med Mika Liffner');
        expect(normalizeTitle('2:an från Grupp 2 - 2:an från Grupp 1')).toBe('2:an från Grupp 2 - 2:an från Grupp 1');
    });
});

describe('normalizeDescription', () => {
    it('tömmer Facebook-sidfoten', () => {
        expect(normalizeDescription('Integritet\n \n · Användarvillkor\n \n · Annonsering')).toBe('');
        expect(normalizeDescription('Maximera ditt events framgång med Billetto – biljettplattformen som hjälper dig sälja fler biljetter, enkelt marknadsföra dina event och spara tid.')).toBe('');
    });
    it('strippar taggar och avkodar', () => {
        expect(normalizeDescription('<p>Konsert &amp; dans</p><p>Fri entré</p>')).toBe('Konsert & dans\nFri entré');
    });
    it('behåller långa beskrivningar (ingen 500-trunkering)', () => {
        expect(normalizeDescription('x'.repeat(3000)).length).toBe(3000);
    });
});

describe('normalizeLocation', () => {
    it('första raden = venue, resten → address', () => {
        const r = normalizeLocation('Jokkmokks IP (idrottplatsen)\n\t\t\tAvfart från väg 97 vid Kyrkogatan 4\n\t\t\t96231 Jokkmokk', undefined);
        expect(r.venueName).toBe('Jokkmokks IP (idrottplatsen)');
        expect(r.address).toBe('Avfart från väg 97 vid Kyrkogatan 4, 96231 Jokkmokk');
    });
    it('filtrerar telefon/mejl ur adressresten och rör inte befintlig address', () => {
        const r = normalizeLocation('Nybyvägen 2\n070-679 10 80\ninfo@x.se', 'Befintlig 1');
        expect(r.venueName).toBe('Nybyvägen 2');
        expect(r.address).toBe('Befintlig 1');
    });
    it('kapar överlånga namn vid kommatecken', () => {
        const long = 'Lokalen, ' + 'Gatan '.repeat(40);
        expect(normalizeLocation(long, undefined).venueName!.length).toBeLessThanOrEqual(120);
    });
});

describe('sanitizePriceField', () => {
    it('behåller riktiga priser och gratis-ord', () => {
        expect(sanitizePriceField('150 kr')).toBe('150 kr');
        expect(sanitizePriceField('Fri entré')).toBe('Fri entré');
        expect(sanitizePriceField('Det kostar inget att delta')).toBe('Det kostar inget att delta');
        expect(sanitizePriceField('Kollekt')).toBe('Kollekt');
        expect(sanitizePriceField('60:- för vuxna och 30:- för barn.')).toBe('60:- för vuxna och 30:- för barn.');
    });
    it('tömmer skräp utan siffra och utan gratis-ord', () => {
        for (const junk of ['P', 'ordi', 'Avgift', 'kronor', 'Deltagaravgift', 'Halva priset!', 'Var och en betalar för sig']) {
            expect(sanitizePriceField(junk)).toBeUndefined();
        }
        expect(sanitizePriceField('')).toBeUndefined();
        expect(sanitizePriceField(null)).toBeUndefined();
    });
    it('lång pristext → intervall, annars ordgräns-klipp', () => {
        expect(sanitizePriceField('Pris: 100 kr, Ungdom 12-18 år: 80 kr, barn upp till 11 år: 60 kr. Biljetter via bio.se/frolundabion eller biljettkassan: 031-3662725.'))
            .toBe('60–100 kr');
        const long = sanitizePriceField('Fri entré för alla som bor i kommunen och deras vänner och bekanta som vill komma med')!;
        expect(long.length).toBeLessThanOrEqual(60);
    });
});

describe('normalizeRawEvent', () => {
    it('sanerar källans prisfält och faller tillbaka på texten när det var skräp', () => {
        const e: any = { title: 'Dans', startDate: new Date(), url: 'u', description: 'Entré 80 kr.', price: 'P' };
        normalizeRawEvent(e);
        expect(e.price).toBe('80 kr');
    });
    it('plockar pris ur beskrivningen när källan inte gav något — men skriver aldrig över källans', () => {
        const a: any = { title: 'Dans', startDate: new Date(), url: 'u', description: 'Kom och dansa. Pris: 80 kr per person.' };
        normalizeRawEvent(a);
        expect(a.price).toBe('80 kr');
        const b: any = { title: 'Dans', startDate: new Date(), url: 'u', description: 'Pris: 80 kr', price: '100 kr' };
        normalizeRawEvent(b);
        expect(b.price).toBe('100 kr');
        const c: any = { title: 'Dans', startDate: new Date(), url: 'u', description: 'Vi samlade in 500 kr.' };
        normalizeRawEvent(c);
        expect(c.price).toBeUndefined();
    });
    it('kör allt och behåller övriga fält', () => {
        const e: any = { title: 'A &amp; B | Lund', startDate: new Date(), url: 'u', city: 'Lund', description: '<b>x</b>', venueName: 'V\nadr 1' };
        normalizeRawEvent(e, 'Host');
        expect(e.title).toBe('A & B');
        expect(e.description).toBe('x');
        expect(e.venueName).toBe('V');
        expect(e.address).toBe('adr 1');
        expect(e.url).toBe('u');
    });
});

describe('titleNamesEarlierYear (#298: passerade event med framgissat år)', () => {
    const d = (iso: string) => new Date(iso);
    it('titelns år före eventets: spökevent', () => {
        expect(titleNamesEarlierYear('JULSHOW 2025', d('2026-12-03T18:00'))).toBe(true);
        expect(titleNamesEarlierYear('Rytmus Jul 19:00 2024', d('2026-12-18T18:00'))).toBe(true);
        expect(titleNamesEarlierYear('Halloween 2023', d('2026-12-03T20:00'))).toBe(true);
        expect(titleNamesEarlierYear('Rytmus legends 17/12 2024', d('2026-12-17T19:00'))).toBe(true);
    });
    it('samma eller senare år, filmår, spann och årtal i historik räknas inte', () => {
        expect(titleNamesEarlierYear('JULSHOW 2026 - 2 DECEMBER', d('2026-12-02T18:00'))).toBe(false);
        expect(titleNamesEarlierYear('Inför valet 2027', d('2026-12-02T18:00'))).toBe(false);
        expect(titleNamesEarlierYear('Filmklubb - Black Dog (2024)', d('2026-12-09T18:00'))).toBe(false);
        expect(titleNamesEarlierYear('Säsongen 2026/27', d('2027-01-09T18:00'))).toBe(false);
        expect(titleNamesEarlierYear('Meetings in Vietnam - En resa från 1988 till 2025', d('2026-12-05T13:00'))).toBe(false);
        expect(titleNamesEarlierYear('Musik från 2010-talet', d('2026-12-05T13:00'))).toBe(false);
        expect(titleNamesEarlierYear('Julkonsert', d('2026-12-05T13:00'))).toBe(false);
        // Året före i början av året är tvetydigt (Retro- & Antikmässa 2026 går i februari 2027).
        expect(titleNamesEarlierYear('Retro- & Antikmässa 2026', d('2027-02-07T10:00'))).toBe(false);
        expect(titleNamesEarlierYear('Ett ljus i mörkret - ljuständning för alla som gått bort i suicid 2025', d('2026-12-20T18:00'))).toBe(false);
        // Mer än fem år bakåt är ett ämne, inte ett passerat event.
        expect(titleNamesEarlierYear('Föreläsning - Golden Globe 2018', d('2026-12-16T18:00'))).toBe(false);
    });
});

describe('stripLabelSoup (#298: faktarutan i platsfältet)', () => {
    it('lokalen blir kvar, etiketterna går', () => {
        expect(stripLabelSoup(": Nya Allén 11, Trädgår'n Datum: 13 December Ålder: 25+ Dörrar öppnar: 22:00")).toBe("Nya Allén 11, Trädgår'n");
        expect(stripLabelSoup('Datum: 9 november och 7 decemberTid: 16.30–18.30Konstmuseet, Skövde Kulturhus')).toBe('Konstmuseet, Skövde Kulturhus');
        expect(stripLabelSoup('Information Tid 17 och 18 februari kl. 13.00 Inre borggården Biljetter Barn 95 kr Vuxen 95 kr Boka, Kalmar')).toBe('Inre borggården, Kalmar');
        expect(stripLabelSoup('Tid: 2026-12-15 14.30Norrby Tvärgata 34, Borås')).toBe('Norrby Tvärgata 34, Borås');
        expect(stripLabelSoup('Datum: Lördag 19 december kl 11.00 & 14.00 Stadsteatern, Skövde KulturhusKöp biljett >>')).toBe('Stadsteatern, Skövde Kulturhus');
        expect(stripLabelSoup('Tid: Varannan tisdag kl. 17.30–19.00 Prubbasalen, Nya biblioteketStart: september.')).toBe('Prubbasalen, Nya biblioteket');
        expect(stripLabelSoup('Tid: Klockan 18.00 Ishallen, SannerudsvallenEntré: Fri')).toBe('Ishallen, Sannerudsvallen');
    });
    it('vanliga platsnamn rörs inte', () => {
        for (const n of ['Stora Teatern', 'Tidö slott', 'Datumgatan 3, Lund', 'Kulturhuset Tiden, Borås']) expect(stripLabelSoup(n)).toBe(n);
    });
});
