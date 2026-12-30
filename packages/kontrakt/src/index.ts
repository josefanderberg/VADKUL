/**
 * @vadkul/kontrakt — det delade kontraktet mellan VADKUL:s klienter
 * (web, functions och appen). Här bor:
 *
 *  - typerna för Firestore-dokument och API-ytor (types.ts)
 *  - kategori-nycklarna, som aggregat och filter refererar med sträng (categories.ts)
 *  - ren, miljöfri logik som MÅSTE räkna lika överallt (eventShareSlug.ts,
 *    organizer.ts = arrangörssidornas /arrangor/-adresser, trophies.ts =
 *    troféerna och deras utdelning, search.ts + cityPoints.ts = eventsöket
 *    och dess 291 orter, 21/10 2026, textLinks.ts = klickbara länkar i
 *    beskrivningar, featured.ts = boost-regeln och boostCredit.ts =
 *    kreditdagarna för outnyttjad boost, 4/11 2026, eventClouds.ts =
 *    kartans molnlager: var molnen står, zoomkurvan, knuffen och skuggan,
 *    14/11 2026, poiSigns.ts = kartans platsskyltar: vilka som finns, när de
 *    tänds, lagren i stilen och vilken skylt ett tryck träffar, 14/11 2026,
 *    smhiWeather.ts = vädret i stadsplattans dagchip: tolkningen av SMHI:s
 *    prognos, vad plattan visar medan en ny ort laddas och minnet kring
 *    hämtningen, 15/11 2026, revealSpread.ts = vilka brickor som tänds
 *    utspritt över vyn när kartan är utzoomad och kantmarginalen där inga
 *    tänds, mapTitles.ts = titlarnas lägen runt brickan och att de växer mot
 *    bildens mitt, 19/11 2026, julevent.ts = vad som räknas som ett
 *    julevent för det tillfälliga 🎄 Jul-chippet, 22/11 2026, cameraTilt.ts =
 *    kartans lutning nära inpå och 3D-husen: kurvan lutning-per-zoom och
 *    fill-extrusion-lagret, 24/11 2026, directions.ts = vägbeskrivningen till
 *    eventets plats: länken och när positionen är för ungefärlig, 30/11 2026,
 *    weatherPrecip.ts = snö och regn över kartan efter dagchipets väder,
 *    30/11 2026, cloudCover.ts = molnigheten per trakt ur SMHI:s rutnät, som
 *    gör molnen tätare där det är mulet och tunnare där det är klart, 1/12 2026,
 *    snowCover.ts = snö på backen: snöfall lägger snön och plusgrader tar den,
 *    ur SMHI:s analys för senaste dygnet plus prognosen, 8/12 2026,
 *    coverThumb.ts = var omslagens 96 px-miniatyrer ligger i bucketen, 1/12 2026,
 *    placeCheck.ts = skapa-flödets varning när nålen står långt från orten i
 *    platstexten, 1/12 2026, skyltbilder.ts = bilderna i matställenas
 *    skyltkort och kaklens OSM-nyckel, 1/12 2026, skyltUndantag.ts =
 *    anmälan av en skylt som är fel och undantagen kartan läser: dölj, byt
 *    namn, utan bilder eller länk, 3/12 2026, starTier.ts =
 *    silverstjärnan: event där någon har klickat på Anmäl, 8/12 2026,
 *    skyltPrenumeration.ts = prenumerationen på matskylten: vad en teckning
 *    får innehålla, Stripe-metadatan och när skylten är aktiv, 9/12 2026,
 *    loggskyltar.ts = prenumeranternas loggskyltar på kartan: listan, lagret
 *    och den vanliga skylten som döljs, 15/12 2026, kartVal.ts = kartvalet i
 *    profilen: vilka skyltar som syns och om vädret och molnen ritas, 16/12 2026,
 *    skyltHantering.ts = Min skylt: ägarens ändringar och bildinskicket, 21/12 2026)
 *
 * REGLER: paketet får aldrig bero på firebase, react eller node-API:er —
 * det ska gå att importera oförändrat i Next, Cloud Functions och React
 * Native. Firestores Timestamp speglas strukturellt (se types.ts).
 */
export * from './types';
export * from './cities';
export * from './categories';
export * from './eventShareSlug';
export * from './organizer';
export * from './konto';
export * from './chattfilter';
export * from './trophies';
export * from './cityPoints';
export * from './search';
export * from './textLinks';
export * from './featured';
export * from './boostCredit';
export * from './eventClouds';
export * from './poiSigns';
export * from './smhiWeather';
export * from './revealSpread';
export * from './mapTitles';
export * from './julevent';
export * from './cameraTilt';
export * from './directions';
export * from './weatherPrecip';
export * from './cloudCover';
export * from './snowCover';
export * from './coverThumb';
export * from './skyltbilder';
export * from './skyltUndantag';
export * from './placeCheck';
export * from './starTier';
export * from './skyltPrenumeration';
export * from './husKop';
export * from './loggskyltar';
export * from './husskyltar';
export * from './skyltHantering';
export * from './kartVal';
export * from './profilspegel';
export * from './prickar';
export * from './hyrdaHus';
export * from './provhus';
