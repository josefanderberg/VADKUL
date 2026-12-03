/**
 * Fel på skylten? (#339): anmälningarna från kartans skyltkort och
 * undantagsfilen apps/web/public/skylt-undantag.json.
 *
 *   npm run skyltanmalningar                                      # nya anmälningar
 *   npm run skyltanmalningar -- undantag <skylt-id> <åtgärd ...> [--anmalan=<id>]
 *   npm run skyltanmalningar -- klar <anmälan-id> [vad som gjordes]
 *
 * Åtgärder: dold, namn="Nytt namn", utan-bilder, utan-sajt, bort (tar bort
 * skyltens undantag). Med --anmalan stängs anmälan samtidigt. klar stänger en
 * anmälan utan undantag (rättat i OpenStreetMap, eller inget fel).
 *
 * Undantagsfilen går ut med nästa deploy (push till main). Läser bara nya
 * anmälningar (status ny, högst 100), aldrig hela kollektionen.
 */
import * as fs from 'fs';
import * as path from 'path';
import { admin, db } from '../config/firebase';
import {
    anmalanRader, atgardText, medUndantag, osmLank, SKYLT_ANMALAN_COLLECTION, tolkaAtgarder,
} from '../utils/skyltUndantagFil';

const FIL = path.resolve(__dirname, '../../../web/public/skylt-undantag.json');

function anmälningar() {
    if (!db) throw new Error('Firestore är inte uppsatt (service-account.json, DB_TARGET)');
    return db.collection(SKYLT_ANMALAN_COLLECTION);
}

function datum(v: unknown): string {
    const t = v as { toDate?: () => Date } | undefined;
    return t?.toDate ? t.toDate().toISOString().slice(0, 16).replace('T', ' ') : '';
}

async function lista() {
    const snap = await anmälningar().where('status', '==', 'ny').limit(100).get();
    if (snap.empty) {
        console.log('Inga nya anmälningar.');
        return;
    }
    const docs = snap.docs
        .map(d => ({ id: d.id, ...d.data(), datum: datum(d.get('createdAt')) }))
        .sort((a, b) => a.datum.localeCompare(b.datum));
    console.log(`${docs.length} nya anmälningar${docs.length === 100 ? ' (de första 100)' : ''}:\n`);
    for (const d of docs) console.log(anmalanRader(d).join('\n') + '\n');
}

async function stäng(anmälan: string, vad: string) {
    await anmälningar().doc(anmälan).update({
        status: 'klar',
        atgard: vad,
        klarAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log(`Anmälan ${anmälan} stängd: ${vad}`);
}

async function undantag(args: string[]) {
    const anmälan = args.find(a => a.startsWith('--anmalan='))?.slice('--anmalan='.length);
    const [skyltId, ...rest] = args.filter(a => !a.startsWith('--'));
    const atgarder = tolkaAtgarder(rest);
    if (!skyltId || !atgarder) {
        throw new Error('Använd: undantag <skylt-id> dold | namn="Nytt namn" | utan-bilder | utan-sajt | bort [--anmalan=<id>]');
    }
    const fil = fs.existsSync(FIL) ? JSON.parse(fs.readFileSync(FIL, 'utf-8')) : {};
    const ny = medUndantag(fil, skyltId, atgarder);
    fs.writeFileSync(FIL, JSON.stringify(ny, null, 2) + '\n', 'utf-8');
    const vad = atgardText(atgarder);
    console.log(`Skylt ${skyltId}: ${vad}  ${osmLank(skyltId) ?? ''}`);
    console.log(`Skrivet till ${FIL} (${Object.keys(ny.undantag).length} undantag). Går ut med nästa deploy.`);
    if (anmälan) await stäng(anmälan, vad);
}

async function main() {
    const [kommando, ...args] = process.argv.slice(2);
    if (!kommando) return lista();
    if (kommando === 'undantag') return undantag(args);
    if (kommando === 'klar') {
        const [anmälan, ...vad] = args;
        if (!anmälan) throw new Error('Använd: klar <anmälan-id> [vad som gjordes]');
        return stäng(anmälan, vad.join(' ') || 'inget undantag');
    }
    throw new Error(`Okänt kommando ${kommando}: utan kommando, undantag eller klar`);
}

main().then(() => process.exit(0), err => {
    console.error('❌ Skyltanmälningar:', err instanceof Error ? err.message : err);
    process.exit(1);
});
