/**
 * hotfix-hide-junk.ts — ta bort kända icke-eventsidor (utils/junkUrls.ts) ur
 * det REDAN PUBLICERADE aggregatet, utan att vänta på nattkedjan (#485).
 *
 * Döljer först källdokumenten i linkEvents via stamped(), så minins synk inte
 * lägger tillbaka dem, och patchar sedan destinations-lagret med ny updatedAt.
 * Appens flöde (blobbarna) följer med vid nästa aggregat. Idempotent.
 *
 * Körs från GitHub Actions (data-hotfix.yml, jobb "skrapsidor") eller minin:
 *   npm run hotfix-hide-junk               # dry-run
 *   npm run hotfix-hide-junk -- --apply
 */
import { db } from '../config/firebase';
import { stamped } from '../utils/firestoreStamp';
import { junkUrlRule } from '../utils/junkUrls';
import { uploadShardedLayer } from './aggregate-events';

const APPLY = process.argv.includes('--apply');
/** Fler träffar än så tyder på en för bred regel: skriv inget. */
const MAX_HITS = 25;

type Evt = { id: string; title?: string; time?: string };

async function main() {
    if (!db) throw new Error('Firestore ej initierad (service-account.json saknas).');
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN');
    const col = db.collection('aggregatedEvents');
    const index = (await col.doc('destinations').get()).data();
    if (!index) throw new Error('aggregatedEvents/destinations saknas.');

    const sharded = typeof index.shardCount === 'number' && !Array.isArray(index.events);
    const shards: Evt[][] = [];
    if (sharded) {
        for (let i = 0; i < index.shardCount; i++) {
            const s = (await col.doc(`destinations_${i}`).get()).data();
            if (!s || !Array.isArray(s.events)) throw new Error(`Shard destinations_${i} saknas/trasig.`);
            shards.push(s.events);
        }
    } else {
        shards.push(index.events);
    }

    const isJunk = (e: Evt) => junkUrlRule(e?.id ?? '') !== null;
    const hits = shards.flat().filter(isJunk);
    for (const e of hits) console.log(`   ${e.time?.slice(0, 16)} | ${e.title} | ${e.id}`);
    console.log(`${hits.length} skräpsidor av ${shards.flat().length} event (updatedAt: ${index.updatedAt})`);
    if (hits.length > MAX_HITS) throw new Error(`Fler än ${MAX_HITS} träffar, avbryter.`);
    if (hits.length === 0) return;

    const urls = [...new Set(hits.map((e) => e.id))];
    const snap = await db.collection('linkEvents').where('url', 'in', urls).get();
    console.log(`Källdokument i linkEvents: ${snap.size}`);
    if (!APPLY) return;
    for (const doc of snap.docs) await doc.ref.update(stamped({ hidden: true }));

    const updatedAt = new Date().toISOString();
    const kept = shards.map((s) => s.filter((e) => !isJunk(e)));
    const totalEvents = kept.reduce((n, s) => n + s.length, 0);
    if (sharded) {
        await uploadShardedLayer(db, 'destinations',
            { ...index, updatedAt, shardCount: kept.length, totalEvents },
            kept.map((events, i) => ({ updatedAt, shardIndex: i, events })));
    } else {
        await col.doc('destinations').set({ ...index, updatedAt, events: kept[0] });
    }
    console.log(`✅ ${snap.size} dolda, ${totalEvents} event kvar, updatedAt=${updatedAt}. CDN-cachen släpper inom 1 h.`);
}

main().then(() => process.exit(0)).catch((e) => { console.error('❌', e); process.exit(1); });
