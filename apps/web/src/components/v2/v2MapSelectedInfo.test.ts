import { describe, expect, it } from 'vitest';
import { pinPhotoPlan, selectedPinInfo } from './v2MapSelectedInfo';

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

    it('visar GL-brickans laddade miniatyr direkt och lägger originalet ovanpå', () => {
        expect(pinPhotoPlan(orig, { url: thumb, loaded: true }, false)).toEqual({ instant: thumb, instantCors: true, upgrade: true, race: null });
    });

    it('ett original som laddat förut visas direkt, utan uppgradering', () => {
        expect(pinPhotoPlan(orig, { url: thumb, loaded: true }, true)).toEqual({ instant: orig, instantCors: false, upgrade: false, race: null });
        expect(pinPhotoPlan(orig, null, true)).toEqual({ instant: orig, instantCors: false, upgrade: false, race: null });
    });

    it('hotlinkat omslag utan miniatyr: GL-brickans bild ÄR originalet', () => {
        expect(pinPhotoPlan(orig, { url: orig, loaded: true }, false)).toEqual({ instant: orig, instantCors: true, upgrade: false, race: null });
        expect(pinPhotoPlan(orig, { url: orig, loaded: false }, false)).toEqual({ instant: null, instantCors: false, upgrade: false, race: null });
    });

    it('miniatyren inte laddad: den kapplöper med originalet (#405)', () => {
        expect(pinPhotoPlan(orig, { url: thumb, loaded: false }, false)).toEqual({ instant: null, instantCors: false, upgrade: false, race: thumb });
    });

    it('ingen miniatyr alls: bara originalet', () => {
        expect(pinPhotoPlan(orig, null, false)).toEqual({ instant: null, instantCors: false, upgrade: false, race: null });
    });
});
