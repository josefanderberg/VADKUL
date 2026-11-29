import { describe, it, expect } from 'vitest';
import { buildLocalityIndex, findLocalityInText } from './localityFromText';

// Ungefärliga punkter, räcker för avståndsvakterna.
const T = [
    { name: 'Uppsala', kommun: 'Uppsala', lat: 59.8586, lng: 17.6389 },
    { name: 'Vattholma', kommun: 'Uppsala', lat: 60.0186, lng: 17.7333 },
    { name: 'Helsingborg', kommun: 'Helsingborg', lat: 56.0465, lng: 12.6945 },
    { name: 'Mörarp', kommun: 'Helsingborg', lat: 56.0547, lng: 12.8547 },
    { name: 'Storå', kommun: 'Lindesberg', lat: 59.7125, lng: 15.1347 },
    { name: 'Falun', kommun: 'Falun', lat: 60.6065, lng: 15.6355 },
    { name: 'Muskö', kommun: 'Haninge', lat: 59.0084, lng: 18.0978 },
    { name: 'Västerhaninge', kommun: 'Haninge', lat: 59.1217, lng: 18.1027 },
    { name: 'Malmö', kommun: 'Malmö', lat: 55.605, lng: 13.0038 },
    { name: 'Lund', kommun: 'Lund', lat: 55.7047, lng: 13.191 },
    { name: 'Timmernabben', kommun: 'Mönsterås', lat: 56.9667, lng: 16.4447 },
    { name: 'Mönsterås', kommun: 'Mönsterås', lat: 57.0408, lng: 16.4433 },
    { name: 'Landvetter', kommun: 'Härryda', lat: 57.6889, lng: 12.2075 },
    { name: 'Härryda', kommun: 'Härryda', lat: 57.6936, lng: 12.2903 },
];
const idx = buildLocalityIndex(T);

describe('findLocalityInText', () => {
    it('ort i lokalnamnet flyttar från stadens mitt till byn', () => {
        const hit = findLocalityInText({ venueName: 'Trekanten, Vattholma, Vattholma pastorat', city: 'Uppsala' }, 59.8586, 17.6389, idx)!;
        expect(hit.name).toBe('Vattholma');
        // Genitiv: "Mörarps församlingshem" ligger i Mörarp.
        expect(findLocalityInText({ venueName: 'Mörarps församlingshem, Kropps församling', city: 'Helsingborg' }, 56.0465, 12.6945, idx)!.name).toBe('Mörarp');
    });

    it('församlings- och föreningsnamn räknas inte', () => {
        expect(findLocalityInText({ venueName: 'Tungelsta församlingshem, Västerhaninge-Muskö församling' }, 59.1217, 18.1027, idx)).toBeNull();
        expect(findLocalityInText({ venueName: 'PRO Vattholma' }, 59.8586, 17.6389, idx)).toBeNull();
        // Studentnationen heter efter en ort men ligger i Uppsala.
        expect(findLocalityInText({ venueName: 'Vattholma nation' }, 59.8586, 17.6389, idx)).toBeNull();
        // Sammansättning med bindestreck: "Uppsala-Vattholma" pekar inte ut någon av dem.
        expect(findLocalityInText({ venueName: 'Uppsala-Vattholma' }, 59.95, 17.0, idx)).toBeNull();
    });

    it('å/ä/ö är egna bokstäver: Stora Kopparbergs är inte Storå', () => {
        expect(findLocalityInText({ venueName: 'Mariagården, Stora Kopparbergs församling' }, 60.6065, 15.6355, idx)).toBeNull();
    });

    it('titeln räknas bara efter i/på/vid', () => {
        expect(findLocalityInText({ title: 'Jul i Timmernabben', city: 'Mönsterås' }, 57.0408, 16.4433, idx)!.name).toBe('Timmernabben');
        expect(findLocalityInText({ title: 'Malmö Symfoniorkester spelar jul', city: 'Lund' }, 55.7047, 13.191, idx)).toBeNull();
    });

    it('adressen som bekräftar orten vinner över titeln', () => {
        expect(findLocalityInText({ address: 'Storgatan 1, 383 30 Mönsterås', title: 'Jul i Timmernabben', city: 'Mönsterås' }, 57.0408, 16.4433, idx)).toBeNull();
    });

    it('ingen flytt inom samma stad, och sista ledet är kommunen', () => {
        // Vår stadsmitt för Uppsala ligger några km från registrets: samma stad.
        expect(findLocalityInText({ venueName: 'Uppsala', title: 'Konsert' }, 59.84, 17.66, idx)).toBeNull();
        expect(findLocalityInText({ venueName: 'Fyrishov, Uppsala' }, 59.88, 17.60, idx)).toBeNull();
        // Texten nämner orten där punkten redan står: ingen flytt till en annan ort i samma text.
        expect(findLocalityInText({ venueName: 'Landvetters Kulturhus, Landvetter, Härryda, Härryda kommun' }, 57.6889, 12.2075, idx)).toBeNull();
    });

    it('för långt bort: ingen träff', () => {
        expect(findLocalityInText({ title: 'Resa till Vattholma' }, 55.605, 13.0038, idx)).toBeNull();
    });
});
