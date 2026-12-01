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
    { slug: 'kavesta.folkhogskola', name: 'Visit Örebro' }, // 218 ev i juli, 7 synliga
    { slug: 'fkpscorpio', name: 'FKP Scorpio' }, // 103 ev i juli, 8 synliga
    { slug: 'kulturaktiebolaget', name: 'Kulturaktiebolaget', city: 'Hässleholm' }, // 62 ev i juli, 8 synliga
    { slug: 'studioexpress.se', name: 'Studioexpress.se', city: 'Linköping' }, // 57 ev i juli, 8 synliga
    { slug: 'gkmmsplit', name: 'Gradska knjiznica Marka Marulica Split' }, // 54 ev i juli, 8 synliga
    { slug: 'nieuscene', name: 'Nieu Torshov' }, // 46 ev i juli, 8 synliga
    { slug: 'trinitymusicberlin', name: 'Trinity Music' }, // 42 ev i juli, 8 synliga
    { slug: 'eventkalix', name: 'Kalix Kommun' }, // 40 ev i juli, 8 synliga
    { slug: 'livenationswe', name: 'Live Nation Sweden', city: 'Stockholm' }, // 39 ev i juli, 8 synliga
    { slug: 'guppyentertainmentab', name: 'Guppy Entertainment', city: 'Uppsala' }, // 38 ev i juli, 8 synliga
    { slug: 'vaxjobibliotek', name: 'Växjö bibliotek' }, // 36 ev i juli, 1 synliga
    { slug: 'hundesenteretitrondheim', name: 'Hundesenteret' }, // 36 ev i juli, 8 synliga
    { slug: 'Ostgota', name: 'Östgöta Nation', city: 'Lund' }, // 34 ev i juli, 8 synliga
    { slug: 'FKPscorpiosweden', name: 'FKP Scorpio Sverige', city: 'Stockholm' }, // 34 ev i juli, 8 synliga
    { slug: 'jubelAB', name: 'Jubel', city: 'Uppsala' }, // 34 ev i juli, 8 synliga
    { slug: 'rodakvarnhbg', name: 'Röda Kvarn Helsingborg', city: 'Helsingborg' }, // 32 ev i juli, 8 synliga
    { slug: 'Megascope', name: 'Megascope' }, // 31 ev i juli, 8 synliga
    { slug: 'rockefelleroslo', name: 'Rockefeller / John Dee / Sentrum Scene' }, // 31 ev i juli, 6 synliga
    { slug: 'grandliveab', name: 'Grand Live', city: 'Kungsbacka' }, // 31 ev i juli, 8 synliga
    { slug: 'csnoje.se', name: 'CS Nöje', city: 'Uppsala' }, // 29 ev i juli, 8 synliga
    { slug: 'stormspakhus', name: 'Storms Pakhus' }, // 28 ev i juli, 6 synliga
    { slug: 'throwbackeventsldn', name: 'Throwback Events' }, // 27 ev i juli, 8 synliga
    { slug: 'Debasersthlm', name: 'Debaser', city: 'Stockholm' }, // 26 ev i juli, 7 synliga
    { slug: 'livenationnorway', name: 'Live Nation Norway' }, // 25 ev i juli, 8 synliga
    { slug: 'KulturcentrumSandviken', name: 'Kulturcentrum Sandviken', city: 'Sandviken' }, // 25 ev i juli, 6 synliga
    { slug: 'vasteraskonserthus', name: 'Västerås Konserthus', city: 'Västerås' }, // 24 ev i juli, 8 synliga
    { slug: 'StudieforbundetVuxenskolanVast', name: 'Studieförbundet Vuxenskolan Väst' }, // 24 ev i juli, 8 synliga
    { slug: 'Smalands', name: 'Smålands Nation', city: 'Lund' }, // 24 ev i juli, 6 synliga
    { slug: 'kollektivetlivetbar', name: 'Kollektivet Livet' }, // 24 ev i juli, 8 synliga
    { slug: 'planbmalmo', name: 'Plan B - malmö' }, // 23 ev i juli, 8 synliga
    { slug: 'folketsbiomalmo', name: 'Biograf Panora Malmö' }, // 23 ev i juli, 7 synliga
    { slug: 'KonserthusetStockholm', name: 'Konserthuset Stockholm', city: 'Stockholm' }, // 23 ev i juli, 8 synliga
    { slug: 'porterpelle', name: 'Porter Pelle' }, // 22 ev i juli, 8 synliga
    { slug: 'medleymalmo', name: 'medley malmö' }, // 22 ev i juli, 8 synliga
    { slug: 'HarrysStenungsund', name: 'Harrys' }, // 22 ev i juli, 6 synliga
    { slug: 'barumbibliotek', name: 'Bærum bibliotek' }, // 22 ev i juli, 7 synliga
    { slug: 'Musikhuset', name: 'Musikhuset Gävle', city: 'Gävle' }, // 21 ev i juli, 8 synliga
    { slug: 'lorenskogbibliotek', name: 'Lørenskog bibliotek' }, // 21 ev i juli, 8 synliga
    { slug: 'eksjobibliotek', name: 'Eksjö stadsbibliotek' }, // 21 ev i juli, 6 synliga
    { slug: 'baerumkulturhus', name: 'Bærum Kulturhus' }, // 21 ev i juli, 5 synliga
    { slug: 'Honggymnastikforening', name: 'Høng GF' }, // 20 ev i juli, 7 synliga
    { slug: 'svdalsland', name: 'Studieförbundet Vuxenskolan i Dalsland' }, // 19 ev i juli, 8 synliga
    { slug: 'vasterasbibliotek', name: 'Västerås bibliotek', city: 'Västerås' }, // 19 ev i juli, 5 synliga
    { slug: 'kulturhusetstadsteatern', name: 'Kulturhuset Stadsteatern' }, // 19 ev i juli, 6 synliga
    { slug: 'kulturkvarteret', name: 'Kulturkvarteret Kristianstad', city: 'Kristianstad' }, // 19 ev i juli, 7 synliga
    { slug: 'Kulturenshus', name: 'Kulturens hus Luleå' }, // 19 ev i juli, 8 synliga
    { slug: 'iggesundsfolkan', name: 'Folkets Hus - Iggesund' }, // 19 ev i juli, 8 synliga
    { slug: 'vastmanlandslansmuseum', name: 'Västmanlands läns museum', city: 'Västerås' }, // 18 ev i juli, 7 synliga
    { slug: 'Regionteatern', name: 'Regionteatern Blekinge Kronoberg', city: 'Karlshamn' }, // 17 ev i juli, 6 synliga
    { slug: 'skogsvargarna', name: 'OK Skogsvargarna' }, // 17 ev i juli, 3 synliga
    { slug: 'lerumsbibliotek', name: 'Kultur och bibliotek i Lerum' }, // 17 ev i juli, 7 synliga
    { slug: 'katalinsjazzbar', name: 'Katalins Bakficka', city: 'Uppsala' }, // 17 ev i juli, 8 synliga
    { slug: 'hyltebiblioteken', name: 'Hyltebiblioteken' }, // 17 ev i juli, 6 synliga
    { slug: 'stadsbiblioteketgbg', name: 'Göteborgs stadsbibliotek' }, // 17 ev i juli, 8 synliga
    { slug: 'feverup', name: 'Fever', city: 'Stockholm' }, // 17 ev i juli, 8 synliga
    { slug: 'drammenkulturhus', name: 'Drammen kulturhus' }, // 17 ev i juli, 8 synliga
    { slug: 'Victoriateatern', name: 'Victoriateatern Malmö' }, // 16 ev i juli, 4 synliga
    { slug: 'vrakdykarpensionatet', name: 'Vrakdykarpensionatet' }, // 16 ev i juli, 8 synliga
    { slug: 'rodakvarnkulturhus', name: 'Röda Kvarn Kultur' }, // 16 ev i juli, 8 synliga
    { slug: 'RalingenBibliotek', name: 'Rælingen bibliotek' }, // 16 ev i juli, 7 synliga
    { slug: 'northeventAB', name: 'Northevent AB', city: 'Linköping' }, // 16 ev i juli, 8 synliga
    { slug: 'NyaHouseofBlues', name: 'House of blues Borlänge- HOBB', city: 'Borlänge' }, // 16 ev i juli, 6 synliga
    { slug: 'NefertitiGBG', name: 'Nefertiti' }, // 16 ev i juli, 8 synliga
    { slug: 'hotelskansenoland', name: 'Hotel Skansen' }, // 16 ev i juli, 8 synliga
    { slug: 'bokmassandalarna', name: 'Bokmässan Dalarna', city: 'Borlänge' }, // 16 ev i juli, 8 synliga
    { slug: 'Bibliotekenilulea', name: 'Biblioteken i Luleå' }, // 16 ev i juli, 6 synliga
    { slug: 'barnbiblioteken', name: 'Barnbiblioteken', city: 'Strängnäs' }, // 16 ev i juli, 6 synliga
    { slug: 'Vaxjodyksport', name: 'Växjödyksport', city: 'Växjö' }, // 15 ev i juli, 8 synliga
    { slug: 'uppsalakonsertkongress', name: 'Uppsala Konsert & Kongress', city: 'Uppsala' }, // 15 ev i juli, 8 synliga
    { slug: 'tranemo.bibliotek', name: 'Tranemo bibliotek' }, // 15 ev i juli, 5 synliga
    { slug: 'thekaliberroom', name: 'The Kaliber Room', city: 'Uppsala' }, // 15 ev i juli, 8 synliga
    { slug: 'nationalmuseumswe', name: 'Nationalmuseum', city: 'Stockholm' }, // 15 ev i juli, 8 synliga
    { slug: 'junisalvsborgdistrikt', name: 'Movendi Älvsborg', city: 'Alingsås' }, // 15 ev i juli, 8 synliga
    { slug: 'Gummifabriken', name: 'Gummifabriken i Värnamo' }, // 15 ev i juli, 8 synliga
    { slug: 'jazzclubfasching', name: 'Fasching' }, // 15 ev i juli, 8 synliga
    { slug: 'sodertaljestadsscen', name: 'Södertälje stadsscen' }, // 14 ev i juli, 8 synliga
    { slug: 'stalletvarldensmusik', name: 'Stallet - Världens Musik', city: 'Stockholm' }, // 14 ev i juli, 8 synliga
    { slug: 'situpcomedy', name: 'Sit-up comedy show' }, // 14 ev i juli, 3 synliga
    { slug: 'nygatan6', name: 'Nygatan 6' }, // 14 ev i juli, 5 synliga
    { slug: 'norrlandsoperan', name: 'Norrlandsoperan', city: 'Lycksele' }, // 14 ev i juli, 7 synliga
    { slug: 'hallundafolketshus', name: 'Hallunda Folkets Hus' }, // 14 ev i juli, 8 synliga
    { slug: 'gemenskapikungsor', name: 'Gemenskap i Kungsör' }, // 14 ev i juli, 7 synliga
    { slug: 'fhsater', name: 'Folkets Hus Säter' }, // 14 ev i juli, 8 synliga
    { slug: 'cnemanorrkoping', name: 'Cnema', city: 'Norrköping' }, // 14 ev i juli, 5 synliga
    { slug: 'askerkulturhus', name: 'Asker kulturhus' }, // 14 ev i juli, 8 synliga
    { slug: 'vilhelmina.folketshus.7', name: 'Vilhelmina Folkets Hus' }, // 13 ev i juli, 8 synliga
    { slug: 'Tangokompaniet', name: 'Tangokompaniet' }, // 13 ev i juli, 8 synliga
    { slug: 'Sormlandsmuseum', name: 'Sörmlands museum', city: 'Nyköping' }, // 13 ev i juli, 5 synliga
    { slug: 'StoraTeatern', name: 'Stora Teatern' }, // 13 ev i juli, 6 synliga
    { slug: 'MusikiChristinae', name: 'Musik i Christinae', city: 'Alingsås' }, // 13 ev i juli, 5 synliga
    { slug: 'parkenkulturhus', name: 'Parken kulturhus' }, // 13 ev i juli, 2 synliga
    { slug: 'hedvigeleonora', name: 'Hedvig Eleonora kyrka' }, // 13 ev i juli, 6 synliga
    { slug: 'bibliotekenitierp', name: 'Biblioteken i Tierps kommun' }, // 13 ev i juli, 8 synliga
    { slug: 'bergenlive', name: 'Bergen Live' }, // 13 ev i juli, 8 synliga
    { slug: 'odf.malmo', name: 'Öresunds Dansförening' }, // 12 ev i juli, 5 synliga
    { slug: 'trivselhussverige', name: 'Trivselhus', city: 'Helsingborg' }, // 12 ev i juli, 4 synliga
    { slug: 'umeafilmfestival', name: 'Umeå Filmfestival' }, // 12 ev i juli, 8 synliga
    { slug: 'steamhotel', name: 'The Steam Hotel', city: 'Västerås' }, // 12 ev i juli, 4 synliga
    { slug: 'vaniumeasida', name: 'Vän i Umeå' }, // 12 ev i juli, 8 synliga
    { slug: 'Scalateatern', name: 'Scalateatern i Karlstad', city: 'Karlstad' }, // 12 ev i juli, 6 synliga
    { slug: 'malmostadsbibliotek', name: 'Stadsbiblioteket i Malmö' }, // 12 ev i juli, 8 synliga
    { slug: 'norrbottensteatern', name: 'Norrbottensteatern' }, // 12 ev i juli, 5 synliga
    { slug: 'Midsommargarden', name: 'Midsommargården' }, // 12 ev i juli, 8 synliga
    { slug: 'Landskronabibliotek', name: 'Landskrona bibliotek', city: 'Landskrona' }, // 12 ev i juli, 8 synliga
    { slug: 'folkuniversitetetregionsyd', name: 'Folkuniversitetet Syd', city: 'Helsingborg' }, // 12 ev i juli, 8 synliga
    { slug: 'kramforsbibliotek', name: 'Kramfors bibliotek' }, // 12 ev i juli, 6 synliga
    { slug: 'Falkopingsbibliotek', name: 'Falköpings bibliotek' }, // 12 ev i juli, 6 synliga
    { slug: 'BibliotekeniKalmarkommun', name: 'Biblioteken i Kalmar kommun', city: 'Kalmar' }, // 12 ev i juli, 8 synliga
    { slug: 'konstepidemin', name: 'Konstepidemin' }, // 12 ev i juli, 3 synliga
    { slug: 'allthingslivesweden', name: 'All Things Live Sweden', city: 'Stockholm' }, // 12 ev i juli, 5 synliga
    { slug: 'taystase', name: 'Taysta', city: 'Stockholm' }, // 11 ev i juli, 8 synliga
    { slug: 'SundsvallsStadsbibliotek', name: 'Sundsvalls Stadsbibliotek', city: 'Sundsvall' }, // 11 ev i juli, 8 synliga
    { slug: 'stageway', name: 'Stageway' }, // 11 ev i juli, 7 synliga
    { slug: 'stageumea', name: 'Stage Umeå' }, // 11 ev i juli, 8 synliga
    { slug: 'mejeriet', name: 'Mejeriet', city: 'Lund' }, // 11 ev i juli, 7 synliga
    { slug: 'gasasteget', name: 'Lunds Dansklubb Gåsasteget', city: 'Lund' }, // 11 ev i juli, 6 synliga
    { slug: 'lindblomacademy', name: 'Lindblom Academy Inner Spirit Light', city: 'Västerås' }, // 11 ev i juli, 8 synliga
    { slug: 'KappaBarMalmo', name: 'Kappa Bar Malmö' }, // 11 ev i juli, 8 synliga
    { slug: 'lagerhusetsbibliotek', name: 'Lagerhusets Bibliotek' }, // 11 ev i juli, 6 synliga
    { slug: 'kalmarnationlund', name: 'Kalmar Nation', city: 'Lund' }, // 11 ev i juli, 6 synliga
    { slug: 'Hjaltevadshus', name: 'Hjältevadshus', city: 'Uppsala' }, // 11 ev i juli, 8 synliga
    { slug: 'folkuniversitetetvisby', name: 'Folkuniversitetet Visby', city: 'Visby' }, // 11 ev i juli, 2 synliga
    { slug: 'christmasnighttour', name: 'Christmas Night', city: 'Skövde' }, // 11 ev i juli, 8 synliga
    { slug: 'musikenshusgbg', name: 'Café Hängmattan' }, // 11 ev i juli, 8 synliga
    { slug: 'arvikabibliotek', name: 'Arvika Bibliotek', city: 'Arvika' }, // 11 ev i juli, 7 synliga
    { slug: 'Alergotura', name: 'Alergotura', city: 'Nora' }, // 11 ev i juli, 8 synliga
    { slug: '61575848977708', name: 'WIESE' }, // 10 ev i juli, 7 synliga
    { slug: 'absaloncph', name: 'Værksteder i Absalon' }, // 10 ev i juli, 8 synliga
    { slug: 'vadstenabibliotek', name: 'Vadstena bibliotek' }, // 10 ev i juli, 5 synliga
    { slug: 'UnionScene', name: 'Union Scene' }, // 10 ev i juli, 8 synliga
    { slug: 'vnmuseum', name: 'Västernorrlands museum', city: 'Härnösand' }, // 10 ev i juli, 6 synliga
    { slug: 'SVGoteborg', name: 'Studieförbundet Vuxenskolan Göteborg', city: 'Göteborg' }, // 10 ev i juli, 3 synliga
    { slug: 'stasartistas', name: 'Stas Artist' }, // 10 ev i juli, 6 synliga
    { slug: 'tradgarn', name: 'Trädgår\'n' }, // 10 ev i juli, 8 synliga
    { slug: 'musikidalarna', name: 'Musik i Dalarna', city: 'Falun' }, // 10 ev i juli, 8 synliga
    { slug: 'NalenStockholm', name: 'Nalen', city: 'Stockholm' }, // 10 ev i juli, 7 synliga
    { slug: 'lundsstadsbibliotek', name: 'Lunds stadsbibliotek', city: 'Lund' }, // 10 ev i juli, 7 synliga
    { slug: 'lundsallhelgonakyrka', name: 'Lunds Allhelgonakyrka' }, // 10 ev i juli, 5 synliga
    { slug: 'kulturmagasinetsundsvall', name: 'Kulturmagasinet Sundsvall', city: 'Sundsvall' }, // 10 ev i juli, 8 synliga
    { slug: 'inrenatur', name: 'Inre natur' }, // 10 ev i juli, 5 synliga
    { slug: 'harnosandsbibliotek', name: 'Härnösands bibliotek', city: 'Härnösand' }, // 10 ev i juli, 5 synliga
    { slug: 'ideadrottninghog', name: 'Idé A Drottninghög', city: 'Helsingborg' }, // 10 ev i juli, 8 synliga
    { slug: 'gavlebibliotek', name: 'Gävle bibliotek', city: 'Gävle' }, // 10 ev i juli, 8 synliga
    { slug: 'Eskilstunastadsbibliotek', name: 'Eskilstuna stadsbibliotek', city: 'Eskilstuna' }, // 10 ev i juli, 8 synliga
    { slug: 'gavlekonserthus', name: 'Gävle Konserthus', city: 'Gävle' }, // 10 ev i juli, 8 synliga
    { slug: 'hudiksvalls.bibliotek', name: 'Biblioteken i Hudiksvalls kommun', city: 'Hudiksvall' }, // 10 ev i juli, 7 synliga
    { slug: 'babblarnalive', name: 'Babblarna på scen', city: 'Västerås' }, // 10 ev i juli, 4 synliga
    { slug: 'ABFsorm', name: 'ABF Sörmland', city: 'Eskilstuna' }, // 10 ev i juli, 8 synliga
    { slug: 'varldskulturmuseet', name: 'Världskulturmuseet' }, // 9 ev i juli, 8 synliga
    { slug: 'litensmula', name: 'Vita Huset - En Liten Smula', city: 'Norrtälje' }, // 9 ev i juli, 8 synliga
    { slug: 'VintervikensTradgard', name: 'Vintervikens Trädgård', city: 'Stockholm' }, // 9 ev i juli, 8 synliga
    { slug: 'ulrikabeijeryoga', name: 'UB Yoga, Sång & Ceremoni', city: 'Hudiksvall' }, // 9 ev i juli, 5 synliga
    { slug: 'rpsb50', name: 'TRENDERs', city: 'Uddevalla' }, // 9 ev i juli, 8 synliga
    { slug: 'Storlihytta', name: 'Storlihytta' }, // 9 ev i juli, 8 synliga
    { slug: 'seniortraffen', name: 'Seniorträffen, Oxelösund' }, // 9 ev i juli, 5 synliga
    { slug: 'sarakulturhus', name: 'Sara kulturhus' }, // 9 ev i juli, 7 synliga
    { slug: 'movehomesverige', name: 'Movehome', city: 'Sundsvall' }, // 9 ev i juli, 1 synliga
    { slug: 'katalin.uppsala', name: 'Katalin And All That Jazz Östra Station', city: 'Uppsala' }, // 9 ev i juli, 8 synliga
    { slug: 'lorenskoghus', name: 'Lørenskog hus' }, // 9 ev i juli, 6 synliga
    { slug: 'puskasmusikk', name: 'Puskas Musikk & Platebar' }, // 9 ev i juli, 1 synliga
    { slug: 'HotelEggers', name: 'Hôtel Eggers' }, // 9 ev i juli, 5 synliga
    { slug: 'EncoreSundbyberg', name: 'Encore, Sundbyberg' }, // 9 ev i juli, 8 synliga
    { slug: 'ebba.dansklubb', name: 'EBBA Dansklubb' }, // 9 ev i juli, 5 synliga
    { slug: 'DanshusetDkBuggie', name: 'Dansklubben Buggie i Ulricehamn' }, // 9 ev i juli, 4 synliga
    { slug: 'ostergotlandsmuseum', name: 'Östergötlands museum' }, // 8 ev i juli, 8 synliga
    { slug: 'almhultsbibliotek', name: 'Älmhults bibliotek' }, // 8 ev i juli, 5 synliga
    { slug: 'vastmanlandsteater', name: 'Västmanlands Teater', city: 'Västerås' }, // 8 ev i juli, 6 synliga
    { slug: 'vastergotlandsmuseum', name: 'Västergötlands museum' }, // 8 ev i juli, 4 synliga
    { slug: 'Vindelnskommunbibliotek', name: 'Vindelns kommunbibliotek' }, // 8 ev i juli, 3 synliga
    { slug: 'TheTivoli', name: 'The Tivoli', city: 'Helsingborg' }, // 8 ev i juli, 8 synliga
    { slug: 'vadhanderistockholm', name: 'Vad händer i Stockholm', city: 'Stockholm' }, // 8 ev i juli, 8 synliga
    { slug: 'slagelsebib', name: 'Slagelse Bibliotekerne' }, // 8 ev i juli, 7 synliga
    { slug: 'skovdekulturhus', name: 'Skövde Kulturhus', city: 'Skövde' }, // 8 ev i juli, 8 synliga
    { slug: 'oxiebiblioteket', name: 'Oxiebiblioteket' }, // 8 ev i juli, 2 synliga
    { slug: 'molndalsdansskola', name: 'Mölndals Dansskola' }, // 8 ev i juli, 8 synliga
    { slug: 'monovaxjo', name: 'Mono Växjö' }, // 8 ev i juli, 5 synliga
    { slug: 'malmomuseum', name: 'Malmö museum', city: 'Malmö' }, // 8 ev i juli, 6 synliga
    { slug: 'magasinetfalun', name: 'Magasinet Falun', city: 'Falun' }, // 8 ev i juli, 8 synliga
    { slug: 'Kulturhusetibergen', name: 'Kulturhuset i Bergen' }, // 8 ev i juli, 6 synliga
    { slug: 'kulturhusetmollegarden', name: 'Kulturhuset Möllegården' }, // 8 ev i juli, 5 synliga
    { slug: 'krallentertainment', name: 'Krall Entertainment', city: 'Karlstad' }, // 8 ev i juli, 8 synliga
    { slug: 'kristinehamnsbibliotek', name: 'Kristinehamns bibliotek', city: 'Kristinehamn' }, // 8 ev i juli, 7 synliga
    { slug: 'Kafebredsjon', name: 'Kafe Bredsjön' }, // 8 ev i juli, 4 synliga
    { slug: 'kafedeluxe', name: 'Kafé de luxe' }, // 8 ev i juli, 5 synliga
    { slug: 'halmstadsteater', name: 'Halmstads Teater' }, // 8 ev i juli, 4 synliga
    { slug: 'gretasgothenburg', name: 'Gretas Göteborg', city: 'Göteborg' }, // 8 ev i juli, 8 synliga
    { slug: 'fhuddevalla', name: 'Folkets Hus Uddevalla', city: 'Uddevalla' }, // 8 ev i juli, 6 synliga
    { slug: 'Eslovsstadsbibliotek', name: 'Eslövs stadsbibliotek', city: 'Eslöv' }, // 8 ev i juli, 4 synliga
    { slug: 'dalarnasmuseum', name: 'Dalarnas museum', city: 'Falun' }, // 8 ev i juli, 5 synliga
    { slug: 'bibliotekeniboras', name: 'Biblioteken i Borås', city: 'Borås' }, // 8 ev i juli, 8 synliga
    { slug: 'alvestabibliotek', name: 'Biblioteken i Alvesta kommun' }, // 8 ev i juli, 5 synliga
    { slug: 'barnensscen', name: 'Barnens Scen' }, // 8 ev i juli, 2 synliga
    { slug: 'abf.stockholm', name: 'ABF Stockholm', city: 'Stockholm' }, // 8 ev i juli, 5 synliga
    { slug: 'ostersundsbibliotek', name: 'Östersunds Bibliotek' }, // 7 ev i juli, 8 synliga
    { slug: 'ystadsbibliotek', name: 'Ystads bibliotek', city: 'Ystad' }, // 7 ev i juli, 8 synliga
    { slug: 'varnamobibliotekochkultur', name: 'Värnamo bibliotek och kultur' }, // 7 ev i juli, 8 synliga
    { slug: 'tornqvisteventandmusic', name: 'Törnqvist Event & Music', city: 'Linköping' }, // 7 ev i juli, 5 synliga
    { slug: 'vewcs', name: 'Victor Evelina West Coast Swing', city: 'Uppsala' }, // 7 ev i juli, 6 synliga
    { slug: 'tasspalatset.se', name: 'Tasspalatset' }, // 7 ev i juli, 1 synliga
    { slug: 'tingsrydsbibliotekochkultur', name: 'Tingsryds bibliotek och kultur' }, // 7 ev i juli, 5 synliga
    { slug: 'tibrobibliotek', name: 'Tibro bibliotek' }, // 7 ev i juli, 6 synliga
    { slug: 'Sundsvallsmuseum', name: 'Sundsvalls museum' }, // 7 ev i juli, 1 synliga
    { slug: 'Showtic', name: 'Showtic', city: 'Jönköping' }, // 7 ev i juli, 8 synliga
    { slug: 'ostergotlandsbokmassa', name: 'TellUs bok- och berättarmässa i Linköping', city: 'Linköping' }, // 7 ev i juli, 8 synliga
    { slug: 'SalemsBibliotek', name: 'Salems bibliotek' }, // 7 ev i juli, 5 synliga
    { slug: 'reisdegkomikerklubb', name: 'Reis Deg Komikerklubb' }, // 7 ev i juli, 3 synliga
    { slug: 'rabagastalta', name: 'Rabagast' }, // 7 ev i juli, 8 synliga
    { slug: 'plattformimprovisationsomatik', name: 'Plattform för Improvisation och Somatik' }, // 7 ev i juli, 3 synliga
    { slug: 'Parkbiografen', name: 'Parkbiografen' }, // 7 ev i juli, 4 synliga
    { slug: 'NaturumVattenriket', name: 'Naturum Vattenriket' }, // 7 ev i juli, 3 synliga
    { slug: 'medborgarskolanjamtland', name: 'Medborgarskolan' }, // 7 ev i juli, 8 synliga
    { slug: 'nojespartner', name: 'Nöjespartner', city: 'Varberg' }, // 7 ev i juli, 1 synliga
    { slug: 'kulturbolaget', name: 'Kulturbolaget' }, // 7 ev i juli, 8 synliga
    { slug: 'KSHHealing', name: 'KSH Healing', city: 'Kalmar' }, // 7 ev i juli, 4 synliga
    { slug: 'jadanskurs', name: 'JAdans' }, // 7 ev i juli, 7 synliga
    { slug: 'Inkonst3', name: 'Inkonst' }, // 7 ev i juli, 8 synliga
    { slug: 'borgmastarvilla', name: 'Hotell Humbla', city: 'Sölvesborg' }, // 7 ev i juli, 2 synliga
    { slug: 'globallivingvasteras', name: 'Global Living', city: 'Västerås' }, // 7 ev i juli, 7 synliga
    { slug: 'hovmantorps.folketshus', name: 'Folkbiografen Hovmantorp' }, // 7 ev i juli, 8 synliga
    { slug: 'falkenbergsstadsteater', name: 'Falkenbergs Stadsteater', city: 'Falkenberg' }, // 7 ev i juli, 8 synliga
    { slug: 'bolgenkulturhus', name: 'Bølgen Kulturhus' }, // 7 ev i juli, 6 synliga
    { slug: 'karlskronabibliotek', name: 'Biblioteken i Karlskrona', city: 'Karlskrona' }, // 7 ev i juli, 8 synliga
    { slug: 'BestermanAB', name: 'Besterman', city: 'Uppsala' }, // 7 ev i juli, 8 synliga
    { slug: 'attentionmolndal', name: 'Attention Mölndal' }, // 7 ev i juli, 1 synliga
    { slug: 'anebybibliotek', name: 'Aneby bibliotek' }, // 7 ev i juli, 4 synliga
    { slug: 'orebro.salsafriends.9', name: 'Örebro Salsafriends' }, // 6 ev i juli, 4 synliga
    { slug: 'Vardklockanskyrka', name: 'Vårdklockans kyrka', city: 'Visby' }, // 6 ev i juli, 2 synliga
    { slug: 'varlokal', name: 'Vår lokal' }, // 6 ev i juli, 5 synliga
    { slug: 'vaxjokonserthus', name: 'Växjö Konserthus' }, // 6 ev i juli, 8 synliga
    { slug: 'vasterascity', name: 'Västerås City', city: 'Västerås' }, // 6 ev i juli, 8 synliga
    { slug: 'visituddevalla', name: 'Visit Uddevalla', city: 'Uddevalla' }, // 6 ev i juli, 2 synliga
    { slug: 'tunapark.se', name: 'Tuna Park', city: 'Eskilstuna' }, // 6 ev i juli, 4 synliga
    { slug: 'varakonserthus', name: 'Vara Konserthus' }, // 6 ev i juli, 8 synliga
    { slug: 'stockholmsmarknader', name: 'Stockholmsmarknader' }, // 6 ev i juli, 4 synliga
    { slug: 'sundsvallskommun', name: 'Sundsvalls kommun', city: 'Sundsvall' }, // 6 ev i juli, 8 synliga
    { slug: 'royal.roland.5623', name: 'SoundTrack Roland' }, // 6 ev i juli, 2 synliga
    { slug: 'SalemStavanger', name: 'Salem Stavanger' }, // 6 ev i juli, 1 synliga
    { slug: 'sigtunastiftelsen', name: 'Sigtunastiftelsen' }, // 6 ev i juli, 5 synliga
    { slug: 'RadissonBluGothenburg', name: 'Radisson Blu Scandinavia Hotel, Gothenburg (Göteborg)', city: 'Göteborg' }, // 6 ev i juli, 4 synliga
    { slug: 'poffertjes.se', name: 'Poffertjes.se' }, // 6 ev i juli, 8 synliga
    { slug: 'MahalayaCenter', name: 'Mahalaya - Center for Holistic Growth' }, // 6 ev i juli, 6 synliga
    { slug: 'kulturhusetmobeln', name: 'Kulturhuset Möbeln' }, // 6 ev i juli, 8 synliga
    { slug: 'kulturcentrumebeneser', name: 'Kulturcentrum Ebeneser' }, // 6 ev i juli, 8 synliga
    { slug: 'konstmuseet', name: 'Konstmuseet', city: 'Skövde' }, // 6 ev i juli, 4 synliga
    { slug: 'hotelmolndalsbroochroyrestaurant', name: 'Hotel Mölndals Bro - Roy Restaurant Café & Bar' }, // 6 ev i juli, 8 synliga
    { slug: 'hjartatshus', name: 'Hjärtats hus', city: 'Jönköping' }, // 6 ev i juli, 4 synliga
    { slug: 'gotlandsmuseum', name: 'Gotlands Museum', city: 'Visby' }, // 6 ev i juli, 6 synliga
    { slug: 'bjorn.carlsson', name: 'Carlsson På Kajen', city: 'Västerås' }, // 6 ev i juli, 8 synliga
    { slug: 'angebibliotek', name: 'Biblioteken i Ånge' }, // 6 ev i juli, 5 synliga
    { slug: 'bibliotekljusdal', name: 'Biblioteken i Ljusdals kommun' }, // 6 ev i juli, 4 synliga
    { slug: 'bergsakers', name: 'Bergsåker', city: 'Sundsvall' }, // 6 ev i juli, 2 synliga
    { slug: 'fhosd.se', name: 'Banna Sona Band', city: 'Stockholm' }, // 6 ev i juli, 3 synliga
    { slug: 'arbisnkpg', name: 'Arbis', city: 'Norrköping' }, // 6 ev i juli, 8 synliga
    { slug: 'WermlandOpera', name: 'Wermland Opera', city: 'Karlstad' }, // 5 ev i juli, 3 synliga
    { slug: 'vallentunadans', name: 'Vallentuna Dans' }, // 5 ev i juli, 5 synliga
    { slug: 'krsteater', name: 'Teateret' }, // 5 ev i juli, 8 synliga
    { slug: 'sundsbysateri', name: 'Sundsby Säteri' }, // 5 ev i juli, 4 synliga
    { slug: 'sv.vasternorrland', name: 'Studieförbundet Vuxenskolan Västernorrland', city: 'Sundsvall' }, // 5 ev i juli, 8 synliga
    { slug: 'stadshallen', name: 'Stadshallen', city: 'Lund' }, // 5 ev i juli, 7 synliga
    { slug: 'sisselkyrkjebo', name: 'Sissel Kyrkjebø' }, // 5 ev i juli, 6 synliga
    { slug: 'NordiskaAkvarellmuseet', name: 'Nordiska Akvarellmuseet' }, // 5 ev i juli, 5 synliga
    { slug: 'nbvost', name: 'NBV Öst' }, // 5 ev i juli, 1 synliga
    { slug: 'Mordmysterium', name: 'Mordmysterium' }, // 5 ev i juli, 2 synliga
    { slug: 'monument031', name: 'Monument 031' }, // 5 ev i juli, 8 synliga
    { slug: 'lokstallet.skovde', name: 'Lokstallet', city: 'Skövde' }, // 5 ev i juli, 8 synliga
    { slug: 'linkopingsstadsbibliotek', name: 'Linköpings stadsbibliotek', city: 'Linköping' }, // 5 ev i juli, 4 synliga
    { slug: 'linkopingairswing', name: 'Linköping Air Swing', city: 'Linköping' }, // 5 ev i juli, 7 synliga
    { slug: 'kalixkommun', name: 'Kalix kommun' }, // 5 ev i juli, 6 synliga
    { slug: 'JacyzHotel', name: 'Jacy\'z Hotel & Resort' }, // 5 ev i juli, 3 synliga
    { slug: 'huddingeparkrun', name: 'Huddinge Parkrun' }, // 5 ev i juli, 8 synliga
    { slug: 'jiversdancingclub', name: 'Jivers Dancing Club' }, // 5 ev i juli, 8 synliga
    { slug: 'helsingborgcity', name: 'HBG City', city: 'Helsingborg' }, // 5 ev i juli, 4 synliga
    { slug: 'gavlesymfoniorkester', name: 'Gävle Symfoniorkester', city: 'Gävle' }, // 5 ev i juli, 2 synliga
    { slug: 'gallivarekommunsfolkbibliotek', name: 'Gällivare kommuns folkbibliotek', city: 'Gällivare' }, // 5 ev i juli, 3 synliga
    { slug: 'artstheatregeorge', name: 'George Arts Theatre' }, // 5 ev i juli, 1 synliga
    { slug: 'Familjecentralen.Ulricehamn', name: 'Familjecentralen, Öppna förskolan i Ulricehamn' }, // 5 ev i juli, 6 synliga
    { slug: 'eskilstunakompaniet', name: 'Eskilstunakompaniet', city: 'Eskilstuna' }, // 5 ev i juli, 8 synliga
    { slug: 'energiheaxorna', name: 'Energihäxorna' }, // 5 ev i juli, 4 synliga
    { slug: 'drakenlive', name: 'Draken Live' }, // 5 ev i juli, 7 synliga
    { slug: 'ckwano1', name: 'CK Wano', city: 'Varberg' }, // 5 ev i juli, 1 synliga
    { slug: 'brasserietboras', name: 'Brasseriet', city: 'Borås' }, // 5 ev i juli, 3 synliga
    { slug: 'boulognerskogenparkrun', name: 'Boulognerskogen parkrun, Gävle', city: 'Gävle' }, // 5 ev i juli, 4 synliga
    { slug: 'bjuvsbibliotek', name: 'Bjuvs bibliotek' }, // 5 ev i juli, 8 synliga
    { slug: 'bibliotekenihalmstad', name: 'Biblioteken i Halmstad', city: 'Halmstad' }, // 5 ev i juli, 8 synliga
    { slug: 'baravanlig.se', name: 'Bara Vanlig', city: 'Lund' }, // 5 ev i juli, 2 synliga
    { slug: 'mountainfilm', name: 'Banff Mountain Film Festival Scandinavia' }, // 5 ev i juli, 2 synliga
    { slug: 'atalantegbg', name: 'Atalante' }, // 5 ev i juli, 2 synliga
    { slug: 'arbogabio', name: 'Arboga bio' }, // 5 ev i juli, 8 synliga
    { slug: 'amplifiedvast', name: 'Amplified Väst', city: 'Borås' }, // 5 ev i juli, 5 synliga
    { slug: 'allthingslivenorway', name: 'All Things Live Norway' }, // 5 ev i juli, 8 synliga
    { slug: '59anLysekil', name: '59an i Lysekil' }, // 5 ev i juli, 2 synliga
    { slug: 'astarscandinavia', name: 'A STAR Entertainment', city: 'Norrköping' }, // 5 ev i juli, 8 synliga
    { slug: 'WoodyWestGbg', name: 'Woody West' }, // 4 ev i juli, 8 synliga
    { slug: 'orebrobibliotek', name: 'Örebro bibliotek' }, // 4 ev i juli, 8 synliga
    { slug: 'vaxjokommun', name: 'Växjö kommun' }, // 4 ev i juli, 1 synliga
    { slug: 'Upplandsmuseet', name: 'Upplandsmuseet', city: 'Uppsala' }, // 4 ev i juli, 4 synliga
    { slug: 'teatervasternorrland', name: 'Teater Västernorrland' }, // 4 ev i juli, 2 synliga
    { slug: '61576542237491', name: 'United Dance Studios' }, // 4 ev i juli, 4 synliga
    { slug: 'lena.lingensjo', name: 'Söndsvalls damer �', city: 'Sundsvall' }, // 4 ev i juli, 3 synliga
    { slug: 'svartebyalag', name: 'Svarte' }, // 4 ev i juli, 3 synliga
    { slug: 'livsstegen', name: 'Stora Kopparbergs kyrka' }, // 4 ev i juli, 8 synliga
    { slug: 'shrekraveofficial', name: 'Shrek Rave' }, // 4 ev i juli, 8 synliga
    { slug: 'seniorikungsbacka', name: 'Senior i Kungsbacka', city: 'Kungsbacka' }, // 4 ev i juli, 4 synliga
    { slug: 'quiztyreso', name: 'QUIZ - Tyresö' }, // 4 ev i juli, 1 synliga
    { slug: 'northcreativenodes', name: 'North Creative Nodes', city: 'Kiruna' }, // 4 ev i juli, 4 synliga
    { slug: 'planthousehuntersville', name: 'PlantHouse' }, // 4 ev i juli, 6 synliga
    { slug: 'musikvalvetbaggen', name: 'Musikvalvet Baggen' }, // 4 ev i juli, 3 synliga
    { slug: 'monica.karlsson.399', name: 'Motala biologiska förening', city: 'Motala' }, // 4 ev i juli, 2 synliga
    { slug: 'moriskapaviljongen', name: 'Moriska Paviljongen' }, // 4 ev i juli, 7 synliga
    { slug: 'medeltidsmuseet', name: 'Medeltidsmuseet', city: 'Stockholm' }, // 4 ev i juli, 8 synliga
    { slug: 'malmocitysamverkan', name: 'Malmö City' }, // 4 ev i juli, 3 synliga
    { slug: 'mtaproduction', name: 'MTA Production' }, // 4 ev i juli, 8 synliga
    { slug: 'Lakarmissionen', name: 'Läkarmissionen', city: 'Kungsbacka' }, // 4 ev i juli, 4 synliga
    { slug: 'louisdegeernorrkoping', name: 'Louis De Geer', city: 'Norrköping' }, // 4 ev i juli, 8 synliga
    { slug: 'lommafolketshus', name: 'Lomma Folkets Hus' }, // 4 ev i juli, 5 synliga
    { slug: 'lesbisktrumuppsala', name: 'Lesbiskt rum Uppsala', city: 'Uppsala' }, // 4 ev i juli, 4 synliga
    { slug: 'kungligaslotten', name: 'Kungliga Slotten' }, // 4 ev i juli, 3 synliga
    { slug: 'Kulturhjaltarna', name: 'Kulturoasen' }, // 4 ev i juli, 8 synliga
    { slug: 'kristianstadsfilmstudio', name: 'Kristianstads Filmstudio', city: 'Kristianstad' }, // 4 ev i juli, 4 synliga
    { slug: 'Kapellet.telje', name: 'Kapellet', city: 'Norrtälje' }, // 4 ev i juli, 8 synliga
    { slug: 'visitsoderhamn', name: 'Kulturen Söderhamn', city: 'Söderhamn' }, // 4 ev i juli, 1 synliga
    { slug: 'JiAdagarna', name: 'JiA-Dagarna | Juridiska Föreningens arbetsmarknadsdagar | www.jf.se/jia', city: 'Lund' }, // 4 ev i juli, 8 synliga
    { slug: 'joncellproductions', name: 'Joncell Productions' }, // 4 ev i juli, 4 synliga
    { slug: 'SwinginHepTown', name: 'HepTown' }, // 4 ev i juli, 8 synliga
    { slug: 'harkekonstcentrum', name: 'Härke Konstcentrum' }, // 4 ev i juli, 1 synliga
    { slug: 'Glimmingehus', name: 'Glimmingehus' }, // 4 ev i juli, 4 synliga
    { slug: 'goteborgsstad', name: 'Göteborgs Stad', city: 'Göteborg' }, // 4 ev i juli, 5 synliga
    { slug: 'gasklockorna', name: 'Gasklockorna Gävle', city: 'Gävle' }, // 4 ev i juli, 8 synliga
    { slug: 'DDRKgbg', name: 'DDRKgbg' }, // 4 ev i juli, 1 synliga
    { slug: 'clarionostersund', name: 'Clarion Hotel Grand Östersund (Östersund)' }, // 4 ev i juli, 4 synliga
    { slug: 'haningebibliotek', name: 'Biblioteken i Haninge' }, // 4 ev i juli, 3 synliga
    { slug: 'backa.teater', name: 'Backa Teater' }, // 4 ev i juli, 2 synliga
    { slug: 'alingsaskulturhus', name: 'Alingsås kulturhus', city: 'Alingsås' }, // 4 ev i juli, 3 synliga
    { slug: 'AlingsasHK', name: 'Alingsås HK', city: 'Alingsås' }, // 4 ev i juli, 2 synliga
    { slug: 'babetteskafferi', name: 'Babettes Kafferi', city: 'Linköping' }, // 4 ev i juli, 4 synliga
    { slug: 'ostgotateatern', name: 'Östgötateatern', city: 'Norrköping' }, // 3 ev i juli, 3 synliga
    { slug: 'majja.almqvist', name: 'https://www.facebook.com/groups/', city: 'Lund' }, // 3 ev i juli, 1 synliga
    { slug: 'alvsbyn', name: 'Älvsbyn' }, // 3 ev i juli, 8 synliga
    { slug: 'vaarjul', name: 'Vår jul' }, // 3 ev i juli, 8 synliga
    { slug: 'Levochmaval', name: 'ViveVale', city: 'Lund' }, // 3 ev i juli, 2 synliga
    { slug: 'hamarvenues', name: 'Venues' }, // 3 ev i juli, 8 synliga
    { slug: 'vardagibalans', name: 'Vardag i Balans', city: 'Lund' }, // 3 ev i juli, 2 synliga
    { slug: 'UpplevSkovde', name: 'Upplev Skövde', city: 'Skövde' }, // 3 ev i juli, 3 synliga
    { slug: 'TeaterBristolSverige', name: 'Teater Bristol', city: 'Uppsala' }, // 3 ev i juli, 4 synliga
    { slug: 'tangojamt', name: 'TangoJamt' }, // 3 ev i juli, 3 synliga
    { slug: 'svgavleborg', name: 'Studieförbundet Vuxenskolan Gävleborg', city: 'Gävle' }, // 3 ev i juli, 7 synliga
    { slug: 'studieframjandetumea', name: 'Studiefrämjandet Västerbotten' }, // 3 ev i juli, 4 synliga
    { slug: 'stuckonlive', name: 'Stuck On - Live' }, // 3 ev i juli, 7 synliga
    { slug: 'stromstadkommun', name: 'Strömstads kommun' }, // 3 ev i juli, 5 synliga
    { slug: 'SoulRelax.Motala', name: 'SoulRelax', city: 'Motala' }, // 3 ev i juli, 2 synliga
    { slug: 'pitea.se', name: 'Piteå kommun', city: 'Piteå' }, // 3 ev i juli, 8 synliga
    { slug: 'pinkprogramming', name: 'Pink Programming', city: 'Göteborg' }, // 3 ev i juli, 3 synliga
    { slug: 'OdeumLundsUniversitet', name: 'Odeum', city: 'Lund' }, // 3 ev i juli, 7 synliga
    { slug: 'lyckselemusikoteater', name: 'Lycksele Musik & Teaterförening-en del av Riksteatern', city: 'Lycksele' }, // 3 ev i juli, 4 synliga
    { slug: 'lisebergab', name: 'Liseberg' }, // 3 ev i juli, 1 synliga
    { slug: 'kulturparkensmaland', name: 'Kulturparken Småland' }, // 3 ev i juli, 2 synliga
    { slug: 'kulturhuseteden', name: 'Kulturhuset Eden' }, // 3 ev i juli, 2 synliga
    { slug: 'kulturhusetbollnas', name: 'Kulturhuset Bollnäs' }, // 3 ev i juli, 8 synliga
    { slug: 'KildenKrs', name: 'Kilden teater og konserthus' }, // 3 ev i juli, 8 synliga
    { slug: 'fastningsmuseet', name: 'Karlsborgs Fästningsmuseum' }, // 3 ev i juli, 3 synliga
    { slug: 'kalix.bibliotek', name: 'Kalix Bibliotek' }, // 3 ev i juli, 3 synliga
    { slug: 'jonkopingcity', name: 'Jönköping City', city: 'Jönköping' }, // 3 ev i juli, 5 synliga
    { slug: 'bio.juniora', name: 'Juniora' }, // 3 ev i juli, 2 synliga
    { slug: 'michael.haggmark.1', name: 'JLS Jämtlands Lokalhistoriker och Släktforskare' }, // 3 ev i juli, 1 synliga
    { slug: 'icfalkenberg', name: 'IC Falkenberg', city: 'Falkenberg' }, // 3 ev i juli, 7 synliga
    { slug: 'HotellHavanna', name: 'Hotell Havanna', city: 'Varberg' }, // 3 ev i juli, 3 synliga
    { slug: 'gronakallanalvkarleby', name: 'Gröna Källan - Älvkarleby' }, // 3 ev i juli, 8 synliga
    { slug: 'Gardenoffeathers', name: 'Garden of Feathers', city: 'Staffanstorp' }, // 3 ev i juli, 8 synliga
    { slug: 'Folkuniversitetet.Goteborg', name: 'Folkuniversitetet Göteborg', city: 'Göteborg' }, // 3 ev i juli, 4 synliga
    { slug: 'WheelsOfCarlshamn', name: 'Cykelklubben Wheels Of Carlshamn' }, // 3 ev i juli, 1 synliga
    { slug: 'classicumvaxthus', name: 'Classicum Växthus AB' }, // 3 ev i juli, 2 synliga
    { slug: 'CoderDojoLund', name: 'CoderDojo Lund', city: 'Lund' }, // 3 ev i juli, 2 synliga
    { slug: 'centrumhusbiografen', name: 'Centrumhusbiografen' }, // 3 ev i juli, 1 synliga
    { slug: 'BlaKaktus', name: 'Bluesföreningen Blå Kaktus' }, // 3 ev i juli, 5 synliga
    { slug: 'BeijersParksCafe', name: 'Beijers Parks Café' }, // 3 ev i juli, 1 synliga
    { slug: 'arbetetsmuseum', name: 'Arbetets museum', city: 'Norrköping' }, // 3 ev i juli, 1 synliga
    { slug: 'alltidtjorn', name: 'Alltid Tjörn' }, // 3 ev i juli, 4 synliga
    { slug: 'AlingsasDansklubb', name: 'Alingsås Dansklubb', city: 'Alingsås' }, // 3 ev i juli, 2 synliga
    { slug: 'abfnorrkalix', name: 'ABF Norr Kalix' }, // 3 ev i juli, 4 synliga
    { slug: 'folkanteater', name: 'Örnsköldsviks Riksteaterförening' }, // 2 ev i juli, 8 synliga
    { slug: 'yogaskolan.karlstad', name: 'Yogaskolan Karlstad', city: 'Karlstad' }, // 2 ev i juli, 5 synliga
    { slug: 'aterstallvatmarker', name: 'Återställ Våtmarker' }, // 2 ev i juli, 3 synliga
    { slug: 'YogaHusetFalun', name: 'Yogahuset Falun', city: 'Falun' }, // 2 ev i juli, 8 synliga
    { slug: 'VisitOstersund', name: 'VisitÖstersund', city: 'Östersund' }, // 2 ev i juli, 1 synliga
    { slug: 'VXOevent', name: 'VXO event' }, // 2 ev i juli, 3 synliga
    { slug: 'VisitVarberg', name: 'VisitVarberg' }, // 2 ev i juli, 2 synliga
    { slug: 'ulricehamnsbibliotekochkultur', name: 'Ulricehamns bibliotek' }, // 2 ev i juli, 5 synliga
    { slug: 'TillsammansHoor', name: 'Tillsammans Höör' }, // 2 ev i juli, 1 synliga
    { slug: 'tangovarberg', name: 'Tango Varberg', city: 'Varberg' }, // 2 ev i juli, 4 synliga
    { slug: 'swingum400', name: 'Swingum' }, // 2 ev i juli, 4 synliga
    { slug: 'stromstadkosterhavet', name: 'Svenska kyrkan i Strömstad' }, // 2 ev i juli, 8 synliga
    { slug: 'svinorrabohuslan', name: 'Studieförbundet Vuxenskolan i Norra Bohuslän' }, // 2 ev i juli, 1 synliga
    { slug: 'konserthuset', name: 'Stjärnfyllda Duetter' }, // 2 ev i juli, 8 synliga
    { slug: 'stenegardjarvso', name: 'Stenegård i Järvsö' }, // 2 ev i juli, 2 synliga
    { slug: 'Studieforbundetbildanord', name: 'Studieförbundet Bilda Nord' }, // 2 ev i juli, 8 synliga
    { slug: 'rfsisuvn', name: 'Stadshuset Kronan, Örnskökdsvik' }, // 2 ev i juli, 8 synliga
    { slug: 'standupdrammen', name: 'Stand Up Drammen' }, // 2 ev i juli, 1 synliga
    { slug: 'sonderecords', name: 'Sonde Records' }, // 2 ev i juli, 8 synliga
    { slug: 'silvenska', name: 'Silvénska villan' }, // 2 ev i juli, 2 synliga
    { slug: 'statarmuseet', name: 'Statarmuseet i Skåne' }, // 2 ev i juli, 1 synliga
    { slug: 'scenknuten', name: 'Scenknuten', city: 'Eskilstuna' }, // 2 ev i juli, 1 synliga
    { slug: 'klostermuseet', name: 'Sancta Birgitta Klostermuseum' }, // 2 ev i juli, 1 synliga
    { slug: 'signalsignal.org', name: 'SIGNAL' }, // 2 ev i juli, 1 synliga
    { slug: 'selammusic', name: 'SELAM', city: 'Stockholm' }, // 2 ev i juli, 5 synliga
    { slug: 'regiongotland', name: 'Region Gotland' }, // 2 ev i juli, 3 synliga
    { slug: 'rfslradgivningenskane', name: 'RFSL Rådgivningen Skåne' }, // 2 ev i juli, 3 synliga
    { slug: 'PitebygdensMusikforbund', name: 'Pitebygdens Musikförbund' }, // 2 ev i juli, 1 synliga
    { slug: 'tantensgronaskafferi', name: 'Piprot' }, // 2 ev i juli, 3 synliga
    { slug: 'norrkoping.symphony', name: 'Norrköpings Symfoniorkester', city: 'Norrköping' }, // 2 ev i juli, 6 synliga
    { slug: 'nippesvensk', name: 'Nippe Svensk' }, // 2 ev i juli, 1 synliga
    { slug: 'OnTheFloor2014', name: 'On the Floor', city: 'Karlshamn' }, // 2 ev i juli, 6 synliga
    { slug: 'musikenshus', name: 'Musikens Hus' }, // 2 ev i juli, 7 synliga
    { slug: 'mollan.mitt', name: 'Mitt Möllan' }, // 2 ev i juli, 2 synliga
    { slug: 'marinensmusikkar', name: 'Marinens Musikkår', city: 'Karlskrona' }, // 2 ev i juli, 3 synliga
    { slug: 'MusikcentrumVast', name: 'MCV - Musikcentrum Väst' }, // 2 ev i juli, 8 synliga
    { slug: 'lugersweden', name: 'Luger' }, // 2 ev i juli, 8 synliga
    { slug: 'LillestromKultursenter', name: 'Lillestrøm Kultursenter' }, // 2 ev i juli, 4 synliga
    { slug: 'lassewinnerback', name: 'Lars Winnerbäck', city: 'Linköping' }, // 2 ev i juli, 8 synliga
    { slug: 'Kungalvsparken', name: 'Kungälvs Parken', city: 'Borås' }, // 2 ev i juli, 8 synliga
    { slug: 'ScenkonstH', name: 'Kulturhuset Glada Hudik' }, // 2 ev i juli, 8 synliga
    { slug: 'spirajkpg', name: 'Kultur For Folket' }, // 2 ev i juli, 4 synliga
    { slug: 'kristianstadskommun', name: 'Kristianstads kommun', city: 'Kristianstad' }, // 2 ev i juli, 1 synliga
    { slug: 'KDMetalcoholics', name: 'Karlstad Metalcoholics', city: 'Karlstad' }, // 2 ev i juli, 5 synliga
    { slug: 'bairesklubb', name: 'Klubb Baires' }, // 2 ev i juli, 1 synliga
    { slug: 'high5ivefestivals', name: 'High 5ive Festivals' }, // 2 ev i juli, 6 synliga
    { slug: 'HenrikAbergOfficial', name: 'Henrik Åberg', city: 'Kristianstad' }, // 2 ev i juli, 8 synliga
    { slug: 'goteborgskonstmuseum', name: 'Göteborgs konstmuseum' }, // 2 ev i juli, 2 synliga
    { slug: 'hagforskulturochbibliotek', name: 'Hagfors kultur och bibliotek' }, // 2 ev i juli, 1 synliga
    { slug: 'gimmegimmehits', name: 'Gimme Gimme Hits' }, // 2 ev i juli, 8 synliga
    { slug: 'FylgjaHelandeHarmoni', name: 'Fylgja - helande harmoni', city: 'Sundsvall' }, // 2 ev i juli, 4 synliga
    { slug: 'forumbiblioteken', name: 'Forumbiblioteken i Nacka' }, // 2 ev i juli, 8 synliga
    { slug: 'folketsbioumea', name: 'Folkets Bio Umeå' }, // 2 ev i juli, 5 synliga
    { slug: 'estrad.norr', name: 'Estrad Norr' }, // 2 ev i juli, 3 synliga
    { slug: 'enkopingskommunbibliotek', name: 'Enköpings kommunbibliotek' }, // 2 ev i juli, 2 synliga
    { slug: 'FaluGruva', name: 'Falu Gruva', city: 'Falun' }, // 2 ev i juli, 2 synliga
    { slug: 'Dora3Trondheim', name: 'Dora 3' }, // 2 ev i juli, 8 synliga
    { slug: 'dansofolkton', name: 'Dans & Folkton' }, // 2 ev i juli, 6 synliga
    { slug: 'BorasDansforening', name: 'Borås Dansförening', city: 'Borås' }, // 2 ev i juli, 7 synliga
    { slug: 'bibliotekenisvedala', name: 'Biblioteken i Svedala' }, // 2 ev i juli, 2 synliga
    { slug: 'borlangejazzklubb', name: 'Borlänge Jazzklubb', city: 'Borlänge' }, // 2 ev i juli, 1 synliga
    { slug: 'bibliotekenilaholm', name: 'Biblioteken i Laholm', city: 'Laholm' }, // 2 ev i juli, 2 synliga
];
