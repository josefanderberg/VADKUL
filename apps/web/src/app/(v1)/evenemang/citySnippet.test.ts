import { describe, it, expect } from 'vitest';
import {
    cityTitle, cityMetaDescription, cityLeadSentence, exampleTitles, weekendEventsOf, weekendSpanLabel,
    META_DESCRIPTION_MAX, type CityEvent,
} from './cityData';

// #463: stadssidornas titel, utdrag och ingress nämner sökfrasen och riktiga
// event, och helgsidan har sina egna hjälpare.

const ev = (title: string, time: string, extra: Partial<CityEvent> = {}): CityEvent => ({
    id: title, title, time, hasSpecificTime: true, lat: 59.27, lng: 15.21,
    locationName: 'Platsen', category: 'music', emoji: '🎵', repeatCount: 1, ...extra,
});

describe('cityTitle', () => {
    it('har sökfrasen idag och i helgen, och antalet när det finns', () => {
        expect(cityTitle('Örebro', 464)).toBe('Vad händer i Örebro idag och i helgen? 464 evenemang');
        expect(cityTitle('Örebro')).toBe('Vad händer i Örebro idag och i helgen?');
    });
});

describe('cityMetaDescription', () => {
    it('nämner dagens och helgens event vid namn', () => {
        const s = cityMetaDescription('Örebro', 464, ['Gingerbells', 'Julsaga'], ['Rockschlaget'], ' 20 idag.');
        expect(s).toBe('464 evenemang i Örebro. Idag: Gingerbells och Julsaga. I helgen: Rockschlaget. Gratis på VADKUL.');
    });

    it('upprepar inte dagens namn i helgdelen', () => {
        const s = cityMetaDescription('Örebro', 10, ['A'], ['A', 'B'], '');
        expect(s).toBe('10 evenemang i Örebro. Idag: A. I helgen: B. Gratis på VADKUL.');
    });

    it('håller sig inom Googles utdragsgräns och tappar namn som inte ryms', () => {
        const long = (c: string) => `${c} `.repeat(15).trim();
        const s = cityMetaDescription('Örebro', 464, [long('a'), long('b'), long('c')], [long('d'), long('e')], '');
        expect(s.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
        expect(s).toContain(long('a'));
    });

    it('faller tillbaka på sifferraden när dagen och helgen saknar namn', () => {
        expect(cityMetaDescription('Örebro', 464, [], [], ' 87 i veckan.'))
            .toBe('464 evenemang i Örebro med omnejd. 87 i veckan. Gratis på VADKUL.');
    });
});

describe('cityLeadSentence', () => {
    it('svarar på idag med namn', () => {
        expect(cityLeadSentence('Örebro', 20, ['A', 'B'], 37, ['C']))
            .toBe('Idag händer 20 saker i Örebro med omnejd, bland annat A och B.');
    });
    it('tar helgen när dagen är tom, och inget alls när båda är tomma', () => {
        expect(cityLeadSentence('Örebro', 0, [], 37, ['C'])).toBe('I helgen händer 37 saker i Örebro med omnejd, bland annat C.');
        expect(cityLeadSentence('Örebro', 0, [], 0, [])).toBe('');
    });
});

describe('exampleTitles', () => {
    it('tar 🔥 först, sedan bildsatta, och behåller tidsordningen inom varje grupp', () => {
        const day = '2026-12-19';
        const events = [
            ev('Utan bild', `${day}T09:00:00Z`),
            ev('Med bild', `${day}T10:00:00Z`, { coverImage: 'x.jpg' }),
            ev('Populär utan bild', `${day}T11:00:00Z`, { pop: true }),
            ev('Populär med bild', `${day}T12:00:00Z`, { pop: true, coverImage: 'y.jpg' }),
        ];
        expect(exampleTitles(events, [day], 4)).toEqual(['Populär med bild', 'Populär utan bild', 'Med bild', 'Utan bild']);
    });
});

describe('helgsidans hjälpare', () => {
    it('weekendEventsOf tar bara helgdagarnas event', () => {
        const events = [ev('Fre', '2026-12-18T18:00:00Z'), ev('Lör', '2026-12-19T18:00:00Z'), ev('Sön', '2026-12-20T18:00:00Z')];
        expect(weekendEventsOf(events, ['2026-12-19', '2026-12-20']).map(e => e.title)).toEqual(['Lör', 'Sön']);
    });

    it('weekendSpanLabel skriver datumen i klartext', () => {
        expect(weekendSpanLabel(['2026-12-19', '2026-12-20'])).toBe('19-20 december');
        expect(weekendSpanLabel(['2027-01-30', '2027-01-31'])).toBe('30-31 januari');
        expect(weekendSpanLabel(['2026-10-31', '2026-11-01'])).toBe('31 oktober-1 november');
        expect(weekendSpanLabel(['2026-12-20'])).toBe('20 december');
        expect(weekendSpanLabel([])).toBe('');
    });
});

describe('utdragens skiljetecken och plats för helgen', () => {
    it('sätter ingen punkt efter en kapad titel', () => {
        expect(cityLeadSentence('Örebro', 3, ['Sprid ljus! Med Equmeniakyrkan &…'], 0, []))
            .toBe('Idag händer 3 saker i Örebro med omnejd, bland annat Sprid ljus! Med Equmeniakyrkan &…');
    });

    it('lämnar plats för helgen genom att ta högst två namn för idag', () => {
        const s = cityMetaDescription('Örebro', 464,
            ['Konsert - Jazz och pop', 'Julsaga med Tant Kerstin', 'Julmarknad i Vretstorp'], ['Megabuggdag'], '');
        expect(s).toBe('464 evenemang i Örebro. Idag: Konsert - Jazz och pop och Julsaga med Tant Kerstin. I helgen: Megabuggdag. Gratis på VADKUL.');
    });
});
