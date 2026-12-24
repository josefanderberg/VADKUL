// Läser vad som är live i Firestore. Används av .github/workflows/deploy-functions.yml.
//   node infra/firebase/live.mjs regler       skriver ut reglerna som gäller nu
//   node infra/firebase/live.mjs vanta-index  väntar tills alla index är klara
import { createRequire } from 'node:module';
const { GoogleAuth } = createRequire(import.meta.url)('google-auth-library');

const PROJEKT = 'vadkul-f2cb2';
const klient = await new GoogleAuth({ scopes: 'https://www.googleapis.com/auth/cloud-platform' }).getClient();
const hamta = async url => (await klient.request({ url })).data;

if (process.argv[2] === 'regler') {
    const bas = 'https://firebaserules.googleapis.com/v1';
    const { rulesetName } = await hamta(`${bas}/projects/${PROJEKT}/releases/cloud.firestore`);
    const { source } = await hamta(`${bas}/${rulesetName}`);
    process.stdout.write(source.files.map(f => f.content).join('\n'));
} else if (process.argv[2] === 'vanta-index') {
    const bas = `https://firestore.googleapis.com/v1/projects/${PROJEKT}/databases/(default)/collectionGroups/-`;
    const filter = encodeURIComponent('indexConfig.usesAncestorConfig:false');
    for (let forsok = 0; ; forsok++) {
        const { indexes = [] } = await hamta(`${bas}/indexes?pageSize=300`);
        const { fields = [] } = await hamta(`${bas}/fields?pageSize=300&filter=${filter}`);
        const kvar = [...indexes, ...fields.flatMap(f => f.indexConfig?.indexes ?? [])].filter(i => i.state && i.state !== 'READY');
        console.log(`${kvar.length} index byggs`);
        if (!kvar.length) break;
        if (forsok > 60) throw new Error('Indexen blev inte klara på 20 minuter');
        await new Promise(r => setTimeout(r, 20_000));
    }
} else {
    throw new Error('Ange regler eller vanta-index');
}
