import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { FieldValue } from 'firebase-admin/firestore';
import { eventShareSlug } from '@vadkul/kontrakt';
import {
    RADERA_DAR, RADERA_I_GRUPP, RADERA_MED_ID, arRaderbarFil, arUid, egenBild, raderaKontodata, raderaSvar, svarSlugar,
} from './kontoRadering';

const JAG = 'jagJagJagJag';
const DU = 'duDuDuDuDuDu';

/** Minimal Firestore i minnet: sökväg → data. Bara det städningen använder. */
function falskDb(start: Record<string, any>) {
    const docs = new Map<string, any>(Object.entries(start));
    const las = (d: any, falt: string) => falt.split('.').reduce((v, k) => v?.[k], d);
    const andra = (p: string, patch: any) => {
        const d = structuredClone(docs.get(p));
        if (!d) throw new Error(`saknas: ${p}`);
        for (const [k, v] of Object.entries<any>(patch)) {
            const delar = k.split('.'); const sist = delar.pop()!;
            const mal = delar.reduce((o, x) => o[x], d);
            if (v instanceof FieldValue) {
                if (v.isEqual(FieldValue.delete())) delete mal[sist];
                else if (v.isEqual(FieldValue.increment(-1))) mal[sist]--;
                else mal[sist] = mal[sist].filter((x: string) => x !== JAG);
            } else mal[sist] = v;
        }
        docs.set(p, d);
    };
    const doc = (p: string): any => ({
        id: p.split('/').pop(), path: p,
        collection: (k: string) => coll(`${p}/${k}`),
        delete: async () => { docs.delete(p); },
        update: async (patch: any) => andra(p, patch),
        get: async () => ({ exists: docs.has(p), data: () => docs.get(p) }),
    });
    const fraga = (med: (p: string) => boolean, max = Infinity): any => ({
        where: (f: string, op: string, v: any) => fraga(p => med(p) && (() => {
            const x = las(docs.get(p), f);
            return op === '==' ? x === v : op === 'in' ? v.includes(x) : Array.isArray(x) && x.includes(v);
        })(), max),
        limit: (n: number) => fraga(med, n),
        get: async () => ({
            docs: [...docs.keys()].filter(med).slice(0, max)
                .map(p => ({ id: p.split('/').pop(), ref: doc(p), data: () => docs.get(p) })),
        }),
    });
    const coll = (k: string): any => ({
        ...fraga(p => p.startsWith(`${k}/`) && !p.slice(k.length + 1).includes('/')),
        doc: (id: string) => doc(`${k}/${id}`),
    });
    const db: any = {
        collection: coll,
        collectionGroup: (k: string) => fraga(p => p.split('/').at(-2) === k),
        recursiveDelete: async (ref: any) => {
            for (const p of [...docs.keys()]) if (p === ref.path || p.startsWith(`${ref.path}/`)) docs.delete(p);
        },
        runTransaction: (fn: any) => fn({
            get: (ref: any) => ref.get(),
            delete: (ref: any) => { docs.delete(ref.path); },
            update: (ref: any, patch: any) => andra(ref.path, patch),
        }),
    };
    return { db, docs };
}

const nasta = (falt: string, uid: string) => falt.split('.').reduceRight<any>((v, k) => ({ [k]: v }), uid);

describe('raderaKontodata', () => {
    it('tar bort mitt och lämnar andras i varje kollektion i listorna', async () => {
        const start: Record<string, any> = {};
        for (const [k, f] of RADERA_DAR) {
            start[`${k}/${f}-jag`] = nasta(f, JAG);
            start[`${k}/${f}-du`] = nasta(f, DU);
        }
        for (const k of RADERA_MED_ID) { start[`${k}/${JAG}`] = {}; start[`${k}/${JAG}/tokens/t`] = {}; start[`${k}/${DU}`] = {}; }
        for (const [k, f] of RADERA_I_GRUPP) {
            start[`x/1/${k}/jag`] = { [f]: JAG }; start[`x/1/${k}/du`] = { [f]: DU };
        }
        const { db, docs } = falskDb(start);
        await raderaKontodata(db, JAG, async () => {});
        const kvar = [...docs.keys()];
        expect(kvar.filter(p => /jag/i.test(p))).toEqual([]);
        expect(kvar).toHaveLength(RADERA_DAR.length + RADERA_MED_ID.length + RADERA_I_GRUPP.length);
    });

    it('profilen försvinner och raden hos vännen, men inte vännens andra vänner', async () => {
        const { db, docs } = falskDb({
            [`users/${JAG}`]: {}, [`users/${JAG}/friends/${DU}`]: {}, [`users/${JAG}/blocked/x`]: {},
            [`users/${DU}`]: {}, [`users/${DU}/friends/${JAG}`]: {}, [`users/${DU}/friends/annan`]: {},
        });
        await raderaKontodata(db, JAG, async () => {});
        expect([...docs.keys()]).toEqual([`users/${DU}`, `users/${DU}/friends/annan`]);
    });

    it('egna event raderas, tips står kvar utan koppling och stämplas för synken', async () => {
        const { db, docs } = falskDb({
            'linkEvents/eget': { hostUid: JAG }, [`linkEvents/eget/attendees/${DU}`]: { uid: DU },
            'linkEvents/tips': { hostUid: JAG, isTip: true, hostName: 'Bygdegården', coverImage: `https://x/o/event-images%2F${JAG}%2Fa.jpg` },
            'linkEvents/annans': { hostUid: DU },
        });
        await raderaKontodata(db, JAG, async () => {});
        expect([...docs.keys()].sort()).toEqual(['linkEvents/annans', 'linkEvents/tips']);
        expect(docs.get('linkEvents/tips')).toEqual({
            hostUid: '', isTip: true, hostName: 'Bygdegården', coverImage: '', updatedAt: expect.any(Date),
        });
    });

    it('delade dokument står kvar, utan mitt uid', async () => {
        const { db, docs } = falskDb({
            'privateEvents/fest': { hostUid: DU, invitedUids: [JAG, 'annan'] },
            [`privateEvents/fest/svar/${JAG}`]: { svar: 'kommer' }, [`privateEvents/fest/intrade/${JAG}`]: {},
            [`eventChats/e/privat/${JAG}`]: { members: { [JAG]: true, [DU]: true }, inviterName: 'Jag' },
            [`eventChats/e/privat/${DU}`]: { members: { [JAG]: true, [DU]: true }, inviterName: 'Du' },
            'eventPhotos/p': { uid: DU, voters: { [JAG]: -1, [DU]: 1 } },
            'feedback/f': { userId: JAG, message: 'fel tid' },
        });
        await raderaKontodata(db, JAG, async () => {});
        expect(Object.fromEntries(docs)).toEqual({
            'privateEvents/fest': { hostUid: DU, invitedUids: ['annan'] },
            [`eventChats/e/privat/${JAG}`]: { members: { [DU]: true } },
            [`eventChats/e/privat/${DU}`]: { members: { [DU]: true }, inviterName: 'Du' },
            'eventPhotos/p': { uid: DU, voters: { [DU]: 1 } },
            'feedback/f': { message: 'fel tid' },
        });
    });

    it('går igenom fler träffar än en sida', async () => {
        const start: Record<string, any> = {};
        for (let i = 0; i < 450; i++) start[`eventChats/e/messages/${i}`] = { senderId: JAG };
        const { db, docs } = falskDb(start);
        await raderaKontodata(db, JAG, async () => {});
        expect(docs.size).toBe(0);
    });

    it('ett fel stoppar inte resten, men kastas så att triggern kör om', async () => {
        const tyst = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { db, docs } = falskDb({ 'eventWishes/w': { uid: JAG } });
        const cg = db.collectionGroup;
        db.collectionGroup = (k: string) => { if (k === 'messages') throw new Error('index saknas'); return cg(k); };
        const filer = vi.fn(async () => {});
        await expect(raderaKontodata(db, JAG, filer)).rejects.toThrow('messages.senderId');
        expect(docs.size).toBe(0);
        expect(filer).toHaveBeenCalledWith(JAG);
        tyst.mockRestore();
    });

    it('ett tomt uid når aldrig databasen', async () => {
        const { db, docs } = falskDb({ 'eventWishes/w': { uid: '' } });
        await expect(raderaKontodata(db, '', async () => {})).rejects.toThrow('Ogiltigt uid');
        expect(docs.size).toBe(1);
        for (const v of ['', 'a/b', 'a.bcdefg', undefined]) expect(arUid(v)).toBe(false);
    });
});

describe('raderaSvar', () => {
    it('tar bort svaret och räknar ner en gång, även när den körs om', async () => {
        const slug = eventShareSlug('abc');
        const { db, docs } = falskDb({
            [`eventRsvps/${slug}/svar/${JAG}`]: { status: 'going' }, [`eventRsvps/${slug}/svar/${DU}`]: { status: 'going' },
            [`eventStats/${slug}`]: { going: 2 },
        });
        const user = { goingEventIds: ['abc__2026-12-24'] };
        await raderaSvar(db, JAG, user);
        await raderaSvar(db, JAG, user);
        expect(Object.fromEntries(docs)).toEqual({
            [`eventRsvps/${slug}/svar/${DU}`]: { status: 'going' }, [`eventStats/${slug}`]: { going: 1 },
        });
    });
    it('tål ett dokument utan listor', () => {
        expect(svarSlugar(undefined)).toEqual([]);
        expect(svarSlugar({ goingEventIds: 'x', interestedEventIds: [1, ''] })).toEqual([]);
    });
});

describe('filerna', () => {
    it('bara kontots egna, och aldrig den betalda skyltens logga', () => {
        expect(arRaderbarFil(JAG, `users/${JAG}/profile_pic`)).toBe(true);
        expect(arRaderbarFil(JAG, `event-images/${JAG}/a.jpg`)).toBe(true);
        expect(arRaderbarFil(JAG, `users/${JAG}/skyltlogga/1.png`)).toBe(false);
        expect(arRaderbarFil(JAG, `users/${DU}/profile_pic`)).toBe(false);
        expect(egenBild(JAG, `https://x/o/event-images%2F${DU}%2Fa.jpg`)).toBe(false);
    });
});

it('varje collection group-fråga har sitt index', () => {
    const idx = JSON.parse(readFileSync(path.resolve(__dirname, '../../../../infra/firebase/firestore.indexes.json'), 'utf8'));
    const har = idx.fieldOverrides
        .filter((o: any) => o.indexes.some((i: any) => i.queryScope === 'COLLECTION_GROUP'))
        .map((o: any) => `${o.collectionGroup}.${o.fieldPath}`);
    for (const [k, f] of [...RADERA_I_GRUPP, ['privat', 'members']]) expect(har).toContain(`${k}.${f}`);
});
