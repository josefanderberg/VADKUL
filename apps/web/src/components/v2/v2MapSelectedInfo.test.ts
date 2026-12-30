import { describe, expect, it } from 'vitest';
import { pinFrameRects, pinPhotoPlan, selectedPinInfo } from './v2MapSelectedInfo';

const at = (h: number, m: number) => new Date(2026, 11, 8, h, m);

describe('selectedPinInfo (#377)', () => {
    it('skriver tid, arrangör och pris i den ordningen', () => {
        const info = selectedPinInfo({ title: 'Jazzkväll', time: at(19, 0), hostName: 'Palladium', price: '420' });
        expect(info.title).toBe('Jazzkväll');
        expect(info.line).toBe('19:00 · Palladium · 420 kr');
    });

    it('säger Gratis när eventet är gratis', () => {
        expect(selectedPinInfo({ title: 'Loppis', time: at(10, 30), hostName: 'PRO', price: 'Fri entré' }).line)
            .toBe('10:30 · PRO · Gratis');
        expect(selectedPinInfo({ title: 'Loppis', time: at(10, 30), price: 0 }).line).toBe('10:30 · Gratis');
    });

    it('låter delar som saknas falla bort utan utfyllnad', () => {
        // Brickklickets objekt: värd och pris har inte landat med kortlagret.
        expect(selectedPinInfo({ title: 'Quiz', time: at(18, 0) }).line).toBe('18:00');
        // Inget klockslag: tiden står inte som 00:00.
        expect(selectedPinInfo({ title: 'Utställning', time: at(0, 0), hasSpecificTime: false, hostName: ' Konsthallen ' }).line)
            .toBe('Konsthallen');
        expect(selectedPinInfo({ title: 'Utställning', time: at(0, 0), hasSpecificTime: false }).line).toBe('');
    });

    it('släpper bara igenom absoluta bildadresser och lagar port 80', () => {
        expect(selectedPinInfo({ title: 'A', time: at(9, 0), coverImage: '/images/x.jpg' }).image).toBeUndefined();
        expect(selectedPinInfo({ title: 'A', time: at(9, 0), coverImage: 'https://ex.se:80/x.jpg' }).image).toBe('https://ex.se/x.jpg');
    });

    it('byter signatur först när något som visas ändras', () => {
        const light = selectedPinInfo({ title: 'Quiz', time: at(18, 0) });
        const same = selectedPinInfo({ title: 'Quiz', time: at(18, 0), hostName: '' });
        const fresh = selectedPinInfo({ title: 'Quiz', time: at(18, 0), hostName: 'Puben', price: '50 kr' });
        expect(same.sig).toBe(light.sig);
        expect(fresh.sig).not.toBe(light.sig);
    });
});

describe('pinPhotoPlan (#402, ingen blinkning till symbolen; #405, bilden så fort den finns)', () => {
    const orig = 'https://x/omslag.jpg';
    const thumb = 'https://x/omslag-t96.jpg';

    it('miniatyren ritad: originalet laddas och tar över', () => {
        expect(pinPhotoPlan(orig, { url: thumb, loaded: true }, false, true)).toEqual({ original: true, race: null });
    });

    it('originalet redan sparat eller redan i GL-brickan: inget laddas', () => {
        expect(pinPhotoPlan(orig, { url: thumb, loaded: true }, true, true)).toEqual({ original: false, race: null });
        expect(pinPhotoPlan(orig, null, true, true)).toEqual({ original: false, race: null });
        expect(pinPhotoPlan(orig, { url: orig, loaded: true }, false, true)).toEqual({ original: false, race: null });
    });

    it('inget i minnet: miniatyren kapplöper med originalet (#405)', () => {
        expect(pinPhotoPlan(orig, { url: thumb, loaded: false }, false, false)).toEqual({ original: true, race: thumb });
    });

    it('ingen egen miniatyr: bara originalet', () => {
        expect(pinPhotoPlan(orig, null, false, false)).toEqual({ original: true, race: null });
        expect(pinPhotoPlan(orig, { url: orig, loaded: false }, false, false)).toEqual({ original: true, race: null });
    });
});

describe('pinFrameRects (bilden ligger still när den blir skarp)', () => {
    it('täcker hela ramen, mittbeskuret', () => {
        expect(pinFrameRects(200, 100, 100)?.base).toEqual({ x: -50, y: 0, w: 200, h: 100 });
        expect(pinFrameRects(100, 200, 100)?.base).toEqual({ x: 0, y: -50, w: 100, h: 200 });
    });

    it('miniatyr och original med samma proportion hamnar på samma plats', () => {
        expect(pinFrameRects(96, 64)?.base.w).toBeCloseTo(pinFrameRects(900, 600)!.base.w);
    });

    it('det skarpa utsnittet ligger mitt i bilden: full höjd liggande, full bredd stående', () => {
        const wide = pinFrameRects(200, 100, 100)!.sharp;
        expect(wide.h).toBeCloseTo(100);
        expect(wide.x + wide.w / 2).toBeCloseTo(50);
        const tall = pinFrameRects(100, 200, 100)!.sharp;
        expect(tall.w).toBeCloseTo(100);
        expect(tall.y + tall.h / 2).toBeCloseTo(50);
    });

    it('en bild utan mått går inte att rita', () => {
        expect(pinFrameRects(0, 0)).toBeNull();
    });
});
