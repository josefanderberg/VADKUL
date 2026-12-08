/**
 * GENERERAD FIL — nationell FB-sidbevakning ur snöbollsrundan 2026-07-27.
 *
 * Pipeline (scratchpad-skript, kör om vid behov):
 *   snowball.cjs        — en eventsida per återkommande arrangör (≥2 event
 *                         senaste månaden i DB) → arrangörens sid-slug
 *   probe-national.cjs  — verifierar att sidan finns och att /events-fliken
 *                         visar eventlänkar utloggat
 *   generate-watchlist.cjs — skriver denna fil
 *
 * Stadshint = vanligaste kända stad i arrangörens historiska event-adresser
 * (utelämnad när ingen känd stad hittades — geokodningen skannar då
 * eventadressen själv). Redigera hellre kurerade poster i watchlist.ts;
 * denna fil skrivs över vid regenerering.
 */

import { FacebookPageWatch } from './watchlist';

export const FACEBOOK_PAGE_WATCHLIST_NATIONAL: FacebookPageWatch[] = [
    { slug: 'kavesta.folkhogskola', name: 'Visit Örebro' }, // 180 ev i juli, 6 synliga
    { slug: 'fkpscorpio', name: 'FKP Scorpio' }, // 97 ev i juli, 8 synliga
    { slug: 'eventkalix', name: 'Kalix Kommun' }, // 88 ev i juli, 6 synliga
    { slug: 'studioexpress.se', name: 'Studioexpress.se', city: 'Linköping' }, // 63 ev i juli, 8 synliga
    { slug: 'kulturaktiebolaget', name: 'Kulturaktiebolaget', city: 'Gävle' }, // 60 ev i juli, 8 synliga
    { slug: 'nieuscene', name: 'Nieu Torshov' }, // 46 ev i juli, 8 synliga
    { slug: 'trinitymusicberlin', name: 'Trinity Music' }, // 45 ev i juli, 8 synliga
    { slug: 'guppyentertainmentab', name: 'Guppy Entertainment', city: 'Helsingborg' }, // 42 ev i juli, 8 synliga
    { slug: 'gkmmsplit', name: 'Gradska knjiznica Marka Marulica Split' }, // 39 ev i juli, 6 synliga
    { slug: 'rockefelleroslo', name: 'Rockefeller / John Dee / Sentrum Scene' }, // 35 ev i juli, 8 synliga
    { slug: 'csnoje.se', name: 'CS Nöje', city: 'Uppsala' }, // 34 ev i juli, 8 synliga
    { slug: 'FKPscorpiosweden', name: 'FKP Scorpio Sverige', city: 'Göteborg' }, // 33 ev i juli, 8 synliga
    { slug: 'livenationswe', name: 'Live Nation Sweden', city: 'Stockholm' }, // 33 ev i juli, 8 synliga
    { slug: 'Ostgota', name: 'Östgöta Nation', city: 'Lund' }, // 32 ev i juli, 8 synliga
    { slug: 'allaktivitetshusetsture', name: 'Skinnskattebergs Kommun' }, // 31 ev i juli, 8 synliga
    { slug: 'hundesenteretitrondheim', name: 'Hundesenteret' }, // 31 ev i juli, 8 synliga
    { slug: 'lorenskogbibliotek', name: 'Lørenskog bibliotek' }, // 27 ev i juli, 8 synliga
    { slug: 'jubelAB', name: 'Jubel', city: 'Skövde' }, // 26 ev i juli, 8 synliga
    { slug: 'stormspakhus', name: 'Storms Pakhus' }, // 26 ev i juli, 7 synliga
    { slug: 'stadsbiblioteketgbg', name: 'Göteborgs stadsbibliotek' }, // 26 ev i juli, 7 synliga
    { slug: 'rodakvarnhbg', name: 'Röda Kvarn Helsingborg', city: 'Helsingborg' }, // 24 ev i juli, 8 synliga
    { slug: 'barumbibliotek', name: 'Bærum bibliotek' }, // 24 ev i juli, 6 synliga
    { slug: 'Musikhuset', name: 'Musikhuset Gävle', city: 'Gävle' }, // 23 ev i juli, 8 synliga
    { slug: 'StudieforbundetVuxenskolanVast', name: 'Studieförbundet Vuxenskolan Väst' }, // 23 ev i juli, 7 synliga
    { slug: 'Megascope', name: 'Megascope' }, // 23 ev i juli, 8 synliga
    { slug: 'KulturcentrumSandviken', name: 'Kulturcentrum Sandviken', city: 'Sandviken' }, // 23 ev i juli, 6 synliga
    { slug: 'drammenkulturhus', name: 'Drammen kulturhus' }, // 23 ev i juli, 8 synliga
    { slug: 'Regionteatern', name: 'Regionteatern Blekinge Kronoberg', city: 'Karlshamn' }, // 22 ev i juli, 8 synliga
    { slug: 'vaxjobibliotek', name: 'Växjö bibliotek' }, // 22 ev i juli, 1 synliga
    { slug: 'planbmalmo', name: 'Plan B - malmö' }, // 22 ev i juli, 8 synliga
    { slug: 'kollektivetlivetbar', name: 'Kollektivet Livet' }, // 22 ev i juli, 8 synliga
    { slug: 'Honggymnastikforening', name: 'Høng GF' }, // 22 ev i juli, 8 synliga
    { slug: 'Debasersthlm', name: 'Debaser', city: 'Stockholm' }, // 22 ev i juli, 7 synliga
    { slug: 'Smalands', name: 'Smålands Nation', city: 'Lund' }, // 21 ev i juli, 5 synliga
    { slug: 'KonserthusetStockholm', name: 'Konserthuset Stockholm', city: 'Stockholm' }, // 21 ev i juli, 8 synliga
    { slug: 'grandliveab', name: 'Grand Live', city: 'Motala' }, // 21 ev i juli, 8 synliga
    { slug: 'eksjobibliotek', name: 'Eksjö stadsbibliotek' }, // 21 ev i juli, 5 synliga
    { slug: 'baerumkulturhus', name: 'Bærum Kulturhus' }, // 21 ev i juli, 6 synliga
    { slug: 'hyltebiblioteken', name: 'Hyltebiblioteken' }, // 20 ev i juli, 6 synliga
    { slug: 'vasteraskonserthus', name: 'Västerås Konserthus', city: 'Västerås' }, // 20 ev i juli, 8 synliga
    { slug: 'feverup', name: 'Fever', city: 'Stockholm' }, // 20 ev i juli, 8 synliga
    { slug: 'HarrysStenungsund', name: 'Harrys' }, // 20 ev i juli, 7 synliga
    { slug: 'vrakdykarpensionatet', name: 'Vrakdykarpensionatet' }, // 19 ev i juli, 8 synliga
    { slug: 'askerkulturhus', name: 'Asker kulturhus' }, // 19 ev i juli, 8 synliga
    { slug: 'vasterasbibliotek', name: 'Västerås bibliotek', city: 'Västerås' }, // 18 ev i juli, 6 synliga
    { slug: 'medleymalmo', name: 'medley malmö' }, // 18 ev i juli, 8 synliga
    { slug: 'throwbackeventsldn', name: 'Throwback Events' }, // 18 ev i juli, 8 synliga
    { slug: 'livenationnorway', name: 'Live Nation Norway' }, // 18 ev i juli, 6 synliga
    { slug: 'gemenskapikungsor', name: 'Gemenskap i Kungsör' }, // 18 ev i juli, 8 synliga
    { slug: 'Bibliotekenilulea', name: 'Biblioteken i Luleå' }, // 18 ev i juli, 5 synliga
    { slug: 'Vaxjodyksport', name: 'Växjödyksport', city: 'Växjö' }, // 17 ev i juli, 8 synliga
    { slug: 'thekaliberroom', name: 'The Kaliber Room', city: 'Uppsala' }, // 17 ev i juli, 8 synliga
    { slug: 'vaarjul', name: 'Vår jul' }, // 17 ev i juli, 8 synliga
    { slug: 'rodakvarnkulturhus', name: 'Röda Kvarn Kultur' }, // 17 ev i juli, 8 synliga
    { slug: 'svdalsland', name: 'Studieförbundet Vuxenskolan i Dalsland' }, // 17 ev i juli, 8 synliga
    { slug: 'hotelskansenoland', name: 'Hotel Skansen' }, // 17 ev i juli, 8 synliga
    { slug: 'iggesundsfolkan', name: 'Folkets Hus - Iggesund' }, // 17 ev i juli, 6 synliga
    { slug: 'bergenlive', name: 'Bergen Live' }, // 17 ev i juli, 8 synliga
    { slug: 'junisalvsborgdistrikt', name: 'Movendi Älvsborg', city: 'Alingsås' }, // 17 ev i juli, 8 synliga
    { slug: 'porterpelle', name: 'Porter Pelle', city: 'Göteborg' }, // 16 ev i juli, 8 synliga
    { slug: 'bokmassandalarna', name: 'Bokmässan Dalarna', city: 'Borlänge' }, // 16 ev i juli, 8 synliga
    { slug: 'Kulturenshus', name: 'Kulturens hus Luleå' }, // 16 ev i juli, 8 synliga
    { slug: 'lagerhusetsbibliotek', name: 'Lagerhusets Bibliotek' }, // 16 ev i juli, 5 synliga
    { slug: 'folketsbiomalmo', name: 'Biograf Panora Malmö' }, // 16 ev i juli, 7 synliga
    { slug: 'vaniumeasida', name: 'Vän i Umeå' }, // 15 ev i juli, 8 synliga
    { slug: 'tranemo.bibliotek', name: 'Tranemo bibliotek' }, // 15 ev i juli, 6 synliga
    { slug: 'sodertaljestadsscen', name: 'Södertälje stadsscen' }, // 15 ev i juli, 8 synliga
    { slug: 'skogsvargarna', name: 'OK Skogsvargarna' }, // 15 ev i juli, 3 synliga
    { slug: 'norrlandsoperan', name: 'Norrlandsoperan', city: 'Lycksele' }, // 15 ev i juli, 4 synliga
    { slug: 'kulturkvarteret', name: 'Kulturkvarteret Kristianstad', city: 'Kristianstad' }, // 15 ev i juli, 5 synliga
    { slug: 'kulturhusetstadsteatern', name: 'Kulturhuset Stadsteatern' }, // 15 ev i juli, 7 synliga
    { slug: 'NyaHouseofBlues', name: 'House of blues Borlänge- HOBB', city: 'Borlänge' }, // 15 ev i juli, 8 synliga
    { slug: 'hedvigeleonora', name: 'Hedvig Eleonora kyrka' }, // 15 ev i juli, 7 synliga
    { slug: 'bioroy', name: 'Bio Roy' }, // 15 ev i juli, 8 synliga
    { slug: 'bibliotekenitierp', name: 'Biblioteken i Tierps kommun' }, // 15 ev i juli, 8 synliga
    { slug: 'uppsalakonsertkongress', name: 'Uppsala Konsert & Kongress', city: 'Uppsala' }, // 14 ev i juli, 8 synliga
    { slug: 'situpcomedy', name: 'Sit-up comedy show' }, // 14 ev i juli, 1 synliga
    { slug: 'krsteater', name: 'Teateret' }, // 14 ev i juli, 8 synliga
    { slug: 'kramforsbibliotek', name: 'Kramfors bibliotek' }, // 14 ev i juli, 6 synliga
    { slug: 'RalingenBibliotek', name: 'Rælingen bibliotek' }, // 14 ev i juli, 5 synliga
    { slug: 'kalmarnationlund', name: 'Kalmar Nation', city: 'Lund' }, // 14 ev i juli, 5 synliga
    { slug: 'tradgarn', name: 'Trädgår\'n' }, // 13 ev i juli, 8 synliga
    { slug: 'seniortraffen', name: 'Seniorträffen, Oxelösund' }, // 13 ev i juli, 5 synliga
    { slug: 'northeventAB', name: 'Northevent AB', city: 'Linköping' }, // 13 ev i juli, 8 synliga
    { slug: 'NefertitiGBG', name: 'Nefertiti' }, // 13 ev i juli, 8 synliga
    { slug: 'nationalmuseumswe', name: 'Nationalmuseum', city: 'Stockholm' }, // 13 ev i juli, 5 synliga
    { slug: 'lindblomacademy', name: 'Lindblom Academy Inner Spirit Light', city: 'Västerås' }, // 13 ev i juli, 6 synliga
    { slug: 'katalin.uppsala', name: 'Katalin And All That Jazz Östra Station', city: 'Uppsala' }, // 13 ev i juli, 8 synliga
    { slug: 'Gummifabriken', name: 'Gummifabriken i Värnamo' }, // 13 ev i juli, 8 synliga
    { slug: 'jazzclubfasching', name: 'Fasching' }, // 13 ev i juli, 8 synliga
    { slug: 'hallundafolketshus', name: 'Hallunda Folkets Hus' }, // 13 ev i juli, 8 synliga
    { slug: '61575848977708', name: 'WIESE' }, // 12 ev i juli, 8 synliga
    { slug: 'vilhelmina.folketshus.7', name: 'Vilhelmina Folkets Hus' }, // 12 ev i juli, 6 synliga
    { slug: 'Sormlandsmuseum', name: 'Sörmlands museum', city: 'Nyköping' }, // 12 ev i juli, 4 synliga
    { slug: 'Victoriateatern', name: 'Victoriateatern Malmö' }, // 12 ev i juli, 4 synliga
    { slug: 'puskasmusikk', name: 'Puskas Musikk & Platebar' }, // 12 ev i juli, 2 synliga
    { slug: 'stageway', name: 'Stageway' }, // 12 ev i juli, 7 synliga
    { slug: 'StoraTeatern', name: 'Stora Teatern' }, // 12 ev i juli, 6 synliga
    { slug: 'KappaBarMalmo', name: 'Kappa Bar Malmö' }, // 12 ev i juli, 7 synliga
    { slug: 'katalinsjazzbar', name: 'Katalins Bakficka', city: 'Uppsala' }, // 12 ev i juli, 8 synliga
    { slug: 'ideadrottninghog', name: 'Idé A Drottninghög', city: 'Helsingborg' }, // 12 ev i juli, 8 synliga
    { slug: 'dalarnasmuseum', name: 'Dalarnas museum', city: 'Falun' }, // 12 ev i juli, 5 synliga
    { slug: 'allthingslivesweden', name: 'All Things Live Sweden', city: 'Stockholm' }, // 12 ev i juli, 6 synliga
    { slug: 'Alergotura', name: 'Alergotura', city: 'Nora' }, // 12 ev i juli, 8 synliga
    { slug: 'orebrobibliotek', name: 'Örebro bibliotek' }, // 11 ev i juli, 8 synliga
    { slug: 'UnionScene', name: 'Union Scene' }, // 11 ev i juli, 8 synliga
    { slug: 'Tangokompaniet', name: 'Tangokompaniet' }, // 11 ev i juli, 7 synliga
    { slug: 'taystase', name: 'Taysta', city: 'Stockholm' }, // 11 ev i juli, 8 synliga
    { slug: 'stageumea', name: 'Stage Umeå' }, // 11 ev i juli, 8 synliga
    { slug: 'nygatan6', name: 'Nygatan 6' }, // 11 ev i juli, 4 synliga
    { slug: 'MusikiChristinae', name: 'Musik i Christinae', city: 'Alingsås' }, // 11 ev i juli, 4 synliga
    { slug: 'norrbottensteatern', name: 'Norrbottensteatern' }, // 11 ev i juli, 4 synliga
    { slug: 'Midsommargarden', name: 'Midsommargården' }, // 11 ev i juli, 4 synliga
    { slug: 'lundsstadsbibliotek', name: 'Lunds stadsbibliotek', city: 'Lund' }, // 11 ev i juli, 6 synliga
    { slug: 'kristinehamnsbibliotek', name: 'Kristinehamns bibliotek', city: 'Kristinehamn' }, // 11 ev i juli, 5 synliga
    { slug: 'konstepidemin', name: 'Konstepidemin' }, // 11 ev i juli, 4 synliga
    { slug: 'folkuniversitetetregionsyd', name: 'Folkuniversitetet Syd', city: 'Helsingborg' }, // 11 ev i juli, 8 synliga
    { slug: 'gavlebibliotek', name: 'Gävle bibliotek', city: 'Gävle' }, // 11 ev i juli, 8 synliga
    { slug: 'cnemanorrkoping', name: 'Cnema', city: 'Norrköping' }, // 11 ev i juli, 5 synliga
    { slug: 'christmasnighttour', name: 'Christmas Night', city: 'Skövde' }, // 11 ev i juli, 8 synliga
    { slug: 'musikenshusgbg', name: 'Café Hängmattan' }, // 11 ev i juli, 8 synliga
    { slug: 'varldskulturmuseet', name: 'Världskulturmuseet' }, // 10 ev i juli, 7 synliga
    { slug: 'VintervikensTradgard', name: 'Vintervikens Trädgård', city: 'Stockholm' }, // 10 ev i juli, 8 synliga
    { slug: 'vadstenabibliotek', name: 'Vadstena bibliotek' }, // 10 ev i juli, 5 synliga
    { slug: 'umeafilmfestival', name: 'Umeå Filmfestival' }, // 10 ev i juli, 8 synliga
    { slug: 'stasartistas', name: 'Stas Artist' }, // 10 ev i juli, 6 synliga
    { slug: 'trivselhussverige', name: 'Trivselhus', city: 'Helsingborg' }, // 10 ev i juli, 4 synliga
    { slug: 'parkenkulturhus', name: 'Parken kulturhus' }, // 10 ev i juli, 6 synliga
    { slug: 'musikidalarna', name: 'Musik i Dalarna', city: 'Falun' }, // 10 ev i juli, 8 synliga
    { slug: 'SundsvallsStadsbibliotek', name: 'Sundsvalls Stadsbibliotek', city: 'Sundsvall' }, // 10 ev i juli, 8 synliga
    { slug: 'mejeriet', name: 'Mejeriet', city: 'Lund' }, // 10 ev i juli, 7 synliga
    { slug: 'mtaproduction', name: 'MTA Production', city: 'Eskilstuna' }, // 10 ev i juli, 8 synliga
    { slug: 'gasasteget', name: 'Lunds Dansklubb Gåsasteget', city: 'Lund' }, // 10 ev i juli, 4 synliga
    { slug: 'Landskronabibliotek', name: 'Landskrona bibliotek', city: 'Landskrona' }, // 10 ev i juli, 6 synliga
    { slug: 'globallivingvasteras', name: 'Global Living', city: 'Västerås' }, // 10 ev i juli, 8 synliga
    { slug: 'bolgenkulturhus', name: 'Bølgen Kulturhus' }, // 10 ev i juli, 6 synliga
    { slug: 'BibliotekeniKalmarkommun', name: 'Biblioteken i Kalmar kommun', city: 'Kalmar' }, // 10 ev i juli, 8 synliga
    { slug: 'bibliotekeniboras', name: 'Biblioteken i Borås', city: 'Borås' }, // 10 ev i juli, 7 synliga
    { slug: 'alvestabibliotek', name: 'Biblioteken i Alvesta kommun' }, // 10 ev i juli, 4 synliga
    { slug: 'ABFsorm', name: 'ABF Sörmland', city: 'Eskilstuna' }, // 10 ev i juli, 8 synliga
    { slug: 'vastmanlandslansmuseum', name: 'Västmanlands läns museum', city: 'Västerås' }, // 9 ev i juli, 5 synliga
    { slug: 'almhultsbibliotek', name: 'Älmhults bibliotek' }, // 9 ev i juli, 4 synliga
    { slug: 'odf.malmo', name: 'Öresunds Dansförening' }, // 9 ev i juli, 3 synliga
    { slug: 'varakonserthus', name: 'Vara Konserthus' }, // 9 ev i juli, 8 synliga
    { slug: 'steamhotel', name: 'The Steam Hotel', city: 'Västerås' }, // 9 ev i juli, 3 synliga
    { slug: 'vadhanderistockholm', name: 'Vad händer i Stockholm', city: 'Stockholm' }, // 9 ev i juli, 8 synliga
    { slug: 'stalletvarldensmusik', name: 'Stallet - Världens Musik', city: 'Stockholm' }, // 9 ev i juli, 8 synliga
    { slug: 'Scalateatern', name: 'Scalateatern i Karlstad', city: 'Karlstad' }, // 9 ev i juli, 6 synliga
    { slug: 'malmostadsbibliotek', name: 'Stadsbiblioteket i Malmö' }, // 9 ev i juli, 8 synliga
    { slug: 'rabagastalta', name: 'Rabagast' }, // 9 ev i juli, 8 synliga
    { slug: 'lundsallhelgonakyrka', name: 'Lunds Allhelgonakyrka' }, // 9 ev i juli, 4 synliga
    { slug: 'lorenskoghus', name: 'Lørenskog hus' }, // 9 ev i juli, 6 synliga
    { slug: 'lugersweden', name: 'Luger' }, // 9 ev i juli, 8 synliga
    { slug: 'kulturmagasinetsundsvall', name: 'Kulturmagasinet Sundsvall', city: 'Sundsvall' }, // 9 ev i juli, 8 synliga
    { slug: 'lerumsbibliotek', name: 'Kultur och bibliotek i Lerum' }, // 9 ev i juli, 7 synliga
    { slug: 'inrenatur', name: 'Inre natur' }, // 9 ev i juli, 5 synliga
    { slug: 'krallentertainment', name: 'Krall Entertainment', city: 'Karlstad' }, // 9 ev i juli, 8 synliga
    { slug: 'halmstadsteater', name: 'Halmstads Teater' }, // 9 ev i juli, 8 synliga
    { slug: 'folketsbioumea', name: 'Folkets Bio Umeå' }, // 9 ev i juli, 6 synliga
    { slug: 'Falkopingsbibliotek', name: 'Falköpings bibliotek' }, // 9 ev i juli, 3 synliga
    { slug: 'Eskilstunastadsbibliotek', name: 'Eskilstuna stadsbibliotek', city: 'Eskilstuna' }, // 9 ev i juli, 8 synliga
    { slug: 'bibliotekenihalmstad', name: 'Biblioteken i Halmstad', city: 'Halmstad' }, // 9 ev i juli, 7 synliga
    { slug: 'barnbiblioteken', name: 'Barnbiblioteken', city: 'Strängnäs' }, // 9 ev i juli, 5 synliga
    { slug: 'arvikabibliotek', name: 'Arvika Bibliotek', city: 'Arvika' }, // 9 ev i juli, 7 synliga
    { slug: 'ostergotlandsmuseum', name: 'Östergötlands museum' }, // 8 ev i juli, 6 synliga
    { slug: 'ystadsbibliotek', name: 'Ystads bibliotek', city: 'Ystad' }, // 8 ev i juli, 7 synliga
    { slug: 'vasterascity', name: 'Västerås City', city: 'Västerås' }, // 8 ev i juli, 8 synliga
    { slug: 'litensmula', name: 'Vita Huset - En Liten Smula', city: 'Norrtälje' }, // 8 ev i juli, 8 synliga
    { slug: 'Vindelnskommunbibliotek', name: 'Vindelns kommunbibliotek' }, // 8 ev i juli, 3 synliga
    { slug: 'vallentunadans', name: 'Vallentuna Dans' }, // 8 ev i juli, 6 synliga
    { slug: 'Storlihytta', name: 'Storlihytta' }, // 8 ev i juli, 8 synliga
    { slug: 'TheTivoli', name: 'The Tivoli', city: 'Helsingborg' }, // 8 ev i juli, 8 synliga
    { slug: 'slagelsebib', name: 'Slagelse Bibliotekerne' }, // 8 ev i juli, 6 synliga
    { slug: 'sarakulturhus', name: 'Sara kulturhus' }, // 8 ev i juli, 7 synliga
    { slug: 'SalemsBibliotek', name: 'Salems bibliotek' }, // 8 ev i juli, 6 synliga
    { slug: 'plattformimprovisationsomatik', name: 'Plattform för Improvisation och Somatik' }, // 8 ev i juli, 3 synliga
    { slug: 'NaturumVattenriket', name: 'Naturum Vattenriket' }, // 8 ev i juli, 3 synliga
    { slug: 'NalenStockholm', name: 'Nalen', city: 'Stockholm' }, // 8 ev i juli, 7 synliga
    { slug: 'MahalayaCenter', name: 'Mahalaya - Center for Holistic Growth' }, // 8 ev i juli, 6 synliga
    { slug: 'movehomesverige', name: 'Movehome', city: 'Sundsvall' }, // 8 ev i juli, 4 synliga
    { slug: 'lommafolketshus', name: 'Lomma Folkets Hus' }, // 8 ev i juli, 5 synliga
    { slug: 'MusikcentrumVast', name: 'MCV - Musikcentrum Väst' }, // 8 ev i juli, 8 synliga
    { slug: 'gavlekonserthus', name: 'Gävle Konserthus', city: 'Gävle' }, // 8 ev i juli, 8 synliga
    { slug: 'fhsater', name: 'Folkets Hus Säter' }, // 8 ev i juli, 4 synliga
    { slug: 'Eslovsstadsbibliotek', name: 'Eslövs stadsbibliotek', city: 'Eslöv' }, // 8 ev i juli, 5 synliga
    { slug: 'gretasgothenburg', name: 'Gretas Göteborg', city: 'Göteborg' }, // 8 ev i juli, 7 synliga
    { slug: 'ebba.dansklubb', name: 'EBBA Dansklubb' }, // 8 ev i juli, 6 synliga
    { slug: 'centrumhusbiografen', name: 'Centrumhusbiografen' }, // 8 ev i juli, 8 synliga
    { slug: 'Boras.Stadsteater', name: 'Borås Stadsteater', city: 'Borås' }, // 8 ev i juli, 4 synliga
    { slug: 'bibliotekeniburlov', name: 'Biblioteken i Burlöv' }, // 8 ev i juli, 6 synliga
    { slug: 'hudiksvalls.bibliotek', name: 'Biblioteken i Hudiksvalls kommun', city: 'Hudiksvall' }, // 8 ev i juli, 4 synliga
    { slug: 'babblarnalive', name: 'Babblarna på scen', city: 'Västerås' }, // 8 ev i juli, 4 synliga
    { slug: 'attentionmolndal', name: 'Attention Mölndal' }, // 8 ev i juli, 1 synliga
    { slug: 'fhosd.se', name: 'Banna Sona Band', city: 'Stockholm' }, // 8 ev i juli, 3 synliga
    { slug: 'absaloncph', name: 'Værksteder i Absalon' }, // 7 ev i juli, 8 synliga
    { slug: 'vnmuseum', name: 'Västernorrlands museum', city: 'Härnösand' }, // 7 ev i juli, 3 synliga
    { slug: 'vastergotlandsmuseum', name: 'Västergötlands museum' }, // 7 ev i juli, 5 synliga
    { slug: 'tunapark.se', name: 'Tuna Park', city: 'Eskilstuna' }, // 7 ev i juli, 3 synliga
    { slug: 'tibrobibliotek', name: 'Tibro bibliotek' }, // 7 ev i juli, 4 synliga
    { slug: 'rpsb50', name: 'TRENDERs', city: 'Uddevalla' }, // 7 ev i juli, 8 synliga
    { slug: 'SVGoteborg', name: 'Studieförbundet Vuxenskolan Göteborg', city: 'Göteborg' }, // 7 ev i juli, 1 synliga
    { slug: 'skovdekulturhus', name: 'Skövde Kulturhus', city: 'Skövde' }, // 7 ev i juli, 8 synliga
    { slug: 'Sjoangen', name: 'Sjöängen i Askersund' }, // 7 ev i juli, 4 synliga
    { slug: 'Parkbiografen', name: 'Parkbiografen' }, // 7 ev i juli, 6 synliga
    { slug: 'Kulturhusetibergen', name: 'Kulturhuset i Bergen' }, // 7 ev i juli, 5 synliga
    { slug: 'kulturcentrumebeneser', name: 'Kulturcentrum Ebeneser' }, // 7 ev i juli, 8 synliga
    { slug: 'konstmuseet', name: 'Konstmuseet', city: 'Skövde' }, // 7 ev i juli, 4 synliga
    { slug: 'KildenKrs', name: 'Kilden teater og konserthus' }, // 7 ev i juli, 8 synliga
    { slug: 'jadanskurs', name: 'JAdans' }, // 7 ev i juli, 6 synliga
    { slug: 'kollektivkrogen', name: 'Kollektivkrogen' }, // 7 ev i juli, 8 synliga
    { slug: 'hovmantorps.folketshus', name: 'Folkbiografen Hovmantorp' }, // 7 ev i juli, 8 synliga
    { slug: 'hjartatshus', name: 'Hjärtats hus', city: 'Jönköping' }, // 7 ev i juli, 3 synliga
    { slug: 'DanshusetDkBuggie', name: 'Dansklubben Buggie i Ulricehamn' }, // 7 ev i juli, 2 synliga
    { slug: 'arbisnkpg', name: 'Arbis', city: 'Norrköping' }, // 7 ev i juli, 8 synliga
    { slug: 'karlskronabibliotek', name: 'Biblioteken i Karlskrona', city: 'Karlskrona' }, // 7 ev i juli, 7 synliga
    { slug: 'abf.stockholm', name: 'ABF Stockholm', city: 'Stockholm' }, // 7 ev i juli, 2 synliga
    { slug: 'vaxjokonserthus', name: 'Växjö Konserthus' }, // 6 ev i juli, 8 synliga
    { slug: 'ostersundsbibliotek', name: 'Östersunds Bibliotek' }, // 6 ev i juli, 4 synliga
    { slug: 'orebro.salsafriends.9', name: 'Örebro Salsafriends' }, // 6 ev i juli, 3 synliga
    { slug: 'vewcs', name: 'Victor Evelina West Coast Swing', city: 'Uppsala' }, // 6 ev i juli, 6 synliga
    { slug: 'ulrikabeijeryoga', name: 'UB Yoga, Sång & Ceremoni', city: 'Hudiksvall' }, // 6 ev i juli, 4 synliga
    { slug: 'tingsrydsbibliotekochkultur', name: 'Tingsryds bibliotek och kultur' }, // 6 ev i juli, 3 synliga
    { slug: 'Sundsvallsmuseum', name: 'Sundsvalls museum' }, // 6 ev i juli, 1 synliga
    { slug: 'sundsvallskommun', name: 'Sundsvalls kommun', city: 'Sundsvall' }, // 6 ev i juli, 8 synliga
    { slug: 'regionmuseetskane', name: 'Regionmuseet Skåne', city: 'Kristianstad' }, // 6 ev i juli, 3 synliga
];
