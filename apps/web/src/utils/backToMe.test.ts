import { describe, it, expect } from 'vitest';
import { showBackToMe, backToMeZoom, type BackToMeInput } from './backToMe';

// En stadsvy över Växjö: ~0.1° hög, ~0.2° bred.
const VAXJO = { west: 14.71, south: 56.83, east: 14.91, north: 56.93 };
// Samma storlek över Göteborg.
const GBG = { west: 11.87, south: 57.66, east: 12.07, north: 57.76 };
const HEMMA = { lat: 56.879, lng: 14.806 }; // mitt i Växjövyn

const base: BackToMeInput = {
    pos: HEMMA,
    bounds: VAXJO,
    settledBounds: VAXJO,
    zoom: 10,
    awayBelowZoom: 8,
    jumping: false,
};

describe('showBackToMe', () => {
    it('syns inte utan känd position', () => {
        expect(showBackToMe({ ...base, pos: null, bounds: GBG, settledBounds: GBG })).toBe(false);
    });

    it('syns inte när pricken är i bild', () => {
        expect(showBackToMe(base)).toBe(false);
    });

    it('syns när man vandrat till en annan stad', () => {
        expect(showBackToMe({ ...base, bounds: GBG, settledBounds: GBG })).toBe(true);
    });

    it('syns när kartan är utzoomad till Sverige-nivå, även med pricken i rutan', () => {
        const sverige = { west: 10, south: 55, east: 24, north: 69 };
        expect(showBackToMe({ ...base, bounds: sverige, settledBounds: sverige, zoom: 5 })).toBe(true);
    });

    it('syns inte mitt i ett stadshopp', () => {
        expect(showBackToMe({ ...base, bounds: GBG, settledBounds: GBG, jumping: true })).toBe(false);
    });

    it('väntar in den lugnade rutan innan den dyker upp mitt i en panorering', () => {
        expect(showBackToMe({ ...base, bounds: GBG, settledBounds: VAXJO })).toBe(false);
    });

    it('försvinner direkt när man landat hemma, innan den lugnade rutan hunnit med', () => {
        expect(showBackToMe({ ...base, bounds: VAXJO, settledBounds: GBG })).toBe(false);
    });

    it('räknar pricken bakom ett öppet kort som utanför bild', () => {
        // Pricken långt ner i rutan, i den nedersta tredjedelen.
        const lagt = { lat: 56.84, lng: 14.806 };
        expect(showBackToMe({ ...base, pos: lagt })).toBe(false);
        expect(showBackToMe({ ...base, pos: lagt, coveredFraction: 0.3 })).toBe(true);
    });

    it('syns inte innan kartan rapporterat sin ruta', () => {
        expect(showBackToMe({ ...base, bounds: null, settledBounds: null, zoom: null })).toBe(false);
    });
});

describe('backToMeZoom', () => {
    it('landar på stadsvyn när man står utzoomad', () => {
        expect(backToMeZoom(5, 10)).toBe(10);
        expect(backToMeZoom(null, 10)).toBe(10);
    });

    it('behåller zoomen när man är inzoomad närmare än stadsvyn', () => {
        expect(backToMeZoom(14.2, 10)).toBe(14.2);
    });
});
