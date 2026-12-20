/**
 * Loggorna på prenumeranternas skyltar (#332, del av #232).
 *
 *   npm run skyltlogga                                         # prenumeranterna och deras loggor
 *   npm run skyltlogga -- <skylt-id> <bildfil> [--ljus] [--fyll] # lägg in en godkänd logga
 *   npm run skyltlogga -- <skylt-id> bort                      # ta bort loggan (namnet står på skylten)
 *
 * Stället mejlar loggan efter köpet. Titta på den först: den syns på kartan
 * som den är. --ljus för en vit logga på genomskinlig botten (ritas då på
 * mörk botten). --fyll för en helbild som täcker hela tavlan (#465). Filen kopieras till apps/web/public/skyltloggor/ och posten
 * får sökvägen. Posten ändras direkt, men FILEN går ut med nästa deploy (push
 * till main): fram till dess står ställets namn på skylten. Läser bara de
 * levande prenumerationerna, aldrig hela kollektionen.
 */
import * as fs from 'fs';
import * as path from 'path';
import { admin, db } from '../config/firebase';
import {
    arSkyltId, LEVANDE_STATUSAR, LOGGA_MAX_BYTES, loggaFilnamn, loggaFiltyp, loggaSokvagFor, SKYLT_PRENUMERATION_COLLECTION,
} from '../utils/skyltLogga';

const MAPP = path.resolve(__dirname, '../../../web/public/skyltloggor');

function poster() {
    if (!db) throw new Error('Firestore är inte uppsatt (service-account.json, DB_TARGET)');
    return db.collection(SKYLT_PRENUMERATION_COLLECTION);
}

async function lista() {
    const snap = await poster().where('status', 'in', [...LEVANDE_STATUSAR]).get();
    if (snap.empty) {
        console.log('Inga levande prenumerationer.');
        return;
    }
    console.log(`${snap.size} levande prenumerationer:\n`);
    for (const d of snap.docs) {
        const p = d.data();
        const logga = typeof p.logga === 'string' ? `${p.logga}${p.loggaLjus ? ' (ljus)' : ''}${p.loggaFyll ? ' (helbild)' : ''}` : 'INGEN LOGGA (namnet står på skylten)';
        console.log(`${d.id}  ${p.namn} (${p.typ}, ${p.niva ?? 'gatan'}, ${p.status})${p.adress ? `, ${p.adress}` : ''}\n  logga: ${logga}\n`);
    }
}

async function läggIn(skyltId: string, bildfil: string, ljus: boolean, fyll: boolean) {
    const typ = loggaFiltyp(bildfil);
    if (!typ) throw new Error('Loggan måste vara png, jpg eller webp (inte svg eller gif)');
    const källa = path.resolve(bildfil);
    const storlek = fs.statSync(källa).size;
    if (storlek > LOGGA_MAX_BYTES) {
        throw new Error(`Loggan är ${Math.round(storlek / 1000)} kB, högst ${LOGGA_MAX_BYTES / 1000} kB. Skala ner den först (t.ex. sips -Z 400).`);
    }
    const ref = poster().doc(skyltId);
    const snap = await ref.get();
    if (!snap.exists) throw new Error(`Skylt ${skyltId} har ingen prenumeration`);
    const filnamn = loggaFilnamn(skyltId, typ);
    fs.mkdirSync(MAPP, { recursive: true });
    // En äldre logga med en annan filtyp tas bort, så mappen bara bär en per skylt.
    for (const gammal of fs.readdirSync(MAPP)) {
        if (gammal.startsWith(`${skyltId}.`) && gammal !== filnamn) fs.unlinkSync(path.join(MAPP, gammal));
    }
    fs.copyFileSync(källa, path.join(MAPP, filnamn));
    const logga = loggaSokvagFor(filnamn, Date.now());
    await ref.update({ logga, loggaLjus: ljus, loggaFyll: fyll, uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
    console.log(`Skylt ${skyltId} (${snap.get('namn')}): logga ${logga}${ljus ? ' på mörk botten' : ''}${fyll ? ' som helbild' : ''}.`);
    console.log(`Filen ligger i ${path.join(MAPP, filnamn)}. Committa den: den syns på kartan efter nästa deploy (push till main).`);
}

async function taBort(skyltId: string) {
    const ref = poster().doc(skyltId);
    if (!(await ref.get()).exists) throw new Error(`Skylt ${skyltId} har ingen prenumeration`);
    await ref.update({
        logga: admin.firestore.FieldValue.delete(),
        loggaLjus: admin.firestore.FieldValue.delete(),
        loggaFyll: admin.firestore.FieldValue.delete(),
        uppdaterad: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log(`Skylt ${skyltId}: loggan borttagen, namnet står på skylten inom tio minuter.`);
    console.log(`Ta bort filen ${skyltId}.* i ${MAPP} med nästa commit.`);
}

async function main() {
    const args = process.argv.slice(2);
    const ljus = args.includes('--ljus');
    const fyll = args.includes('--fyll');
    const [skyltId, vad] = args.filter(a => !a.startsWith('--'));
    if (!skyltId) return lista();
    if (!arSkyltId(skyltId)) throw new Error(`${skyltId} är ingen skylt-id. Kör utan argument för att se prenumeranterna.`);
    if (vad === 'bort') return taBort(skyltId);
    if (!vad) throw new Error('Använd: <skylt-id> <bildfil> [--ljus] [--fyll], eller <skylt-id> bort');
    return läggIn(skyltId, vad, ljus, fyll);
}

main().then(() => process.exit(0), err => {
    console.error('❌ Skyltlogga:', err instanceof Error ? err.message : err);
    process.exit(1);
});
