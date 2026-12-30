import { describe, expect, it } from 'vitest';
import { valjStalle, type Stalle } from './stalleNara';

const PUNKT = { lat: 56.88, lng: 14.8 };
const krogen: Stalle = { featureId: 1, typ: 'restaurang', namn: 'Krogen', lat: 56.8801, lng: 14.8 };
const cafe: Stalle = { featureId: 2, typ: 'kafe', namn: 'Café Ett', lat: 56.8802, lng: 14.8 };
const langt: Stalle = { featureId: 3, typ: 'kafe', namn: 'Långt bort', lat: 56.882, lng: 14.8 };

describe('stället som redan står på kartan (#508)', () => {
    it('ett matställe får det närmaste som förslag', () => {
        expect(valjStalle([cafe, langt, krogen], PUNKT, { namn: 'Nytt', symbol: 'kafe' })).toBe(krogen);
        expect(valjStalle([langt], PUNKT, { namn: 'Nytt', symbol: 'kafe' })).toBeNull();
    });
    it('samma namn vinner över det närmaste, också utan matsymbol', () => {
        expect(valjStalle([krogen, cafe], PUNKT, { namn: 'café ett ab', symbol: 'kafe' })).toBe(cafe);
        expect(valjStalle([krogen, cafe], PUNKT, { namn: 'Krogen', symbol: null })).toBe(krogen);
    });
    it('bion bredvid krogen får inte krogen som förslag (#516)', () => {
        expect(valjStalle([krogen, cafe], PUNKT, { namn: 'Filmstaden', symbol: 'bio' })).toBeNull();
    });
    it('frisören bredvid krogen får inget förslag', () => {
        expect(valjStalle([krogen, cafe], PUNKT, { namn: 'Salong Klipp', symbol: null })).toBeNull();
    });
});
