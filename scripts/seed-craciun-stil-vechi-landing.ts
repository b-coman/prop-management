#!/usr/bin/env npx tsx
/**
 * seed-craciun-stil-vechi-landing - the landing page for the Moldova Google Search campaign
 * (24611875813): Orthodox Christmas on the old calendar, 7-10 January 2027, in Romanian (/ro) and
 * Russian (/ru), both written from one run so a re-run after repricing updates both.
 *
 * WHY A PAGE OF ITS OWN. The campaign's ads sent everyone to the booking page, which on a phone opens
 * on "Finalizează rezervarea" and asks for a name before showing a single photo. These visitors come
 * from generic searches ("odihnă în munți", "cabană la munte") and have never seen the chalet. The
 * home page shows the chalet but not the offer: its date box is empty and its free-dates list offers
 * 6-9 Jan. This page shows the chalet first and keeps the ad's offer in view.
 *
 * EUROS, NOT LEI. The ads quote euros because in Moldova "lei" means the Moldovan leu. The prices
 * live in the copy, and `currency: 'EUR'` makes the booking buttons open the booking page in euros
 * too. Without it they'd land on a total in lei.
 *
 * PRICES ARE QUOTED LIVE AT RUN TIME and written into the copy, converted with the same fixed rates
 * the booking page uses (CurrencyContext DEFAULT_EXCHANGE_RATES: EUR 0.92, RON 4.58). The script
 * refuses to write if 7-10 Jan isn't bookable. After any repricing of these dates, re-run it, or
 * the page will quote an old price.
 *
 * WHATSAPP, NOT A PHONE CALL. For people in Moldova a call to a Romanian number is a foreign call,
 * and every direct booking so far closed in a WhatsApp or phone conversation.
 *
 * Usage:
 *   npx tsx scripts/seed-craciun-stil-vechi-landing.ts           # dry run, prints live quotes
 *   npx tsx scripts/seed-craciun-stil-vechi-landing.ts --apply
 *   (refuses if the page was edited in admin since; add --force to overwrite those edits)
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
import * as admin from 'firebase-admin';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const apply = process.argv.includes('--apply');
const force = process.argv.includes('--force');
const sa = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_PATH;
if (!sa) { console.error('FIREBASE_ADMIN_SERVICE_ACCOUNT_PATH not set'); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(path.resolve(sa)) });

const P = 'prahova-mountain-chalet';
const SLUG = 'craciun-stil-vechi';
const BASE = process.env.LANDING_QUOTE_BASE_URL ?? 'https://prahova-chalet.ro';
const CHECK_IN = '2027-01-07';
const CHECK_OUT = '2027-01-10';
const img = (n: string) => `properties/${P}/images/${n}`;

/** The booking page's own conversion (CurrencyContext DEFAULT_EXCHANGE_RATES), so both pages agree. */
const toEur = (ron: number) => Math.round((ron / 4.58) * 0.92);

/** Quote the real booking total. Returns null when the stay is not bookable. */
async function quote(guests: number): Promise<number | null> {
  const r = await fetch(`${BASE}/api/check-pricing`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ propertyId: P, checkIn: CHECK_IN, checkOut: CHECK_OUT, guests }),
  });
  const d: any = await r.json();
  if (d?.available === false) return null;
  return d?.pricing?.totalPrice ?? d?.pricing?.total ?? null;
}

function buildDoc(eur: Record<number, number>) {
  return {
    propertyId: P,
    defaultLanguage: 'ro',
    status: 'published',
    currency: 'EUR',
    hideAdvertisedRate: true,
    // The Russian page (/ru) links into the Romanian site: the booking page has no Russian, and
    // Moldovan visitors read Romanian far more often than English.
    siteLanguage: 'ro',
    period: {
      kind: 'window',
      start: CHECK_IN,
      end: CHECK_OUT,
      label: { ro: 'Crăciunul pe stil vechi · 7-10 ianuarie', ru: 'Рождество · 7-10 января' },
    },
    hero: {
      // Sunny winter facade, 4:3: fills the phone's 4:3 hero band without cropping.
      imagePath: img('45b0a76b-bdb7-478a-a42d-574e7c034f6f.webp'),
      headline: { ro: 'Crăciunul pe stil vechi, la munte', ru: 'Рождество в горах' },
      subcopy: {
        ro: 'Joi 7 - duminică 10 ianuarie, în Valea Prahovei. Toată cabana e doar a voastră: trei dormitoare, living cu șemineu, iar Sinaia e la 30 de minute.',
        ru: '7-10 января, с четверга по воскресенье, в долине Праховы в Румынии. Весь дом в вашем распоряжении: три спальни и гостиная с камином. До Синаи 30 минут на машине.',
      },
    },
    offer: { text: {
      ro: `7-10 ianuarie · 3 nopți · de la ${eur[3]} € pentru toată cabana, toate taxele incluse`,
      ru: `7-10 января · 3 ночи · от ${eur[3]} € за весь дом, все налоги включены`,
    } },
    staysHeading: {
      title: { ro: 'Datele de Crăciun pe stil vechi', ru: 'Свободные даты на Рождество' },
      // 7 and 8 January are public holidays in Moldova, so Thursday to Sunday is four days off.
      subtitle: { ro: 'Joi și vineri sunt libere: patru zile, trei nopți la munte.', ru: '7 и 8 января в Молдове выходные: четыре дня и три ночи в горах.' },
    },
    exampleStays: [
      {
        start: CHECK_IN, end: CHECK_OUT, nights: 3, guests: 3, priceHint: null,
        label: { ro: 'Toată cabana, de joi până duminică', ru: 'Весь дом, с четверга по воскресенье' },
        note: {
          ro: `${eur[3]} € pentru 2-3 persoane · ${eur[4]} € pentru 4 · ${eur[5]} € pentru 5 · ${eur[6]} € pentru 6 · ${eur[7]} € pentru 7. Toate taxele incluse.`,
          ru: `${eur[3]} € для 2-3 гостей · ${eur[4]} € для 4 · ${eur[5]} € для 5 · ${eur[6]} € для 6 · ${eur[7]} € для 7. Все налоги включены.`,
        },
        occasion: 'Crăciunul pe stil vechi',
      },
    ],
    gallery: [
      img('d597a318-4ac9-43b6-b48e-d9cc1b957f8e.webp'), // the house at the end of the snowy path
      img('cf36070f-6a4c-422c-b72c-72f4983e7607.jpg'),  // living room, stone fireplace
      img('8cbcaffe-8995-49ea-ba9a-5b4304dfe2df.jpg'),  // living room from the mezzanine
      img('867eb77d-a28b-4fc9-807a-438ef4351362.jpg'),  // kitchen
      img('ace62cc1-5722-49a8-af72-758f633e99dd.jpg'),  // dining corner
      img('3706e856-b5b0-4f7a-a77b-06532e0e43a1.jpg'),  // wood-panelled bedroom
      img('273a952f-048e-4f92-823a-7ef33925056b.jpg'),  // bedroom, traditional blanket
      img('f0bea064-6b06-461e-bdbc-f1f974185b73.jpg'),  // board games
    ],
    galleryUrl: '/ro/gallery',
    story: {
      title: { ro: 'Un Crăciun liniștit, doar cu ai voștri', ru: 'Тихое Рождество в кругу семьи' },
      body: { ro: [
        'Cabana e doar a voastră: trei dormitoare, două băi, o bucătărie cu de toate și un living mare cu șemineu, unde se strânge toată lumea seara. Pentru serile lungi sunt jocuri de societate și cărți.',
        'Comarnic e în Valea Prahovei, pe DN1, între Ploiești și Sinaia. Până la Sinaia, cu Castelul Peleș și pârtiile de schi, faceți cam 30 de minute cu mașina.',
        'Check-in joi de la ora 15:00, check-out duminică până la ora 11:00. Puteți plăti online cu cardul sau stabilim pe WhatsApp un avans de 50% prin transfer bancar.',
      ].join('\n\n'),
      // Written for Russian speakers in Moldova from an English draft, not translated line by line
      // from the Romanian. Russian place names: Комарник, Плоешти, Синая, замок Пелеш.
      ru: [
        // No books: they're in Romanian and English, so they promise this audience nothing.
        'Дом только ваш: три спальни, две ванные комнаты, полностью оборудованная кухня и большая гостиная с камином, где по вечерам можно собраться всем вместе. Для долгих вечеров есть настольные игры.',
        'Комарник находится в долине Праховы, на главной дороге между Плоешти и Синаей. До Синаи, где находятся замок Пелеш и горнолыжные трассы, около 30 минут на машине.',
        'Заезд в четверг с 15:00, выезд в воскресенье до 11:00. Можно оплатить онлайн банковской картой или договориться в WhatsApp о предоплате 50% банковским переводом.',
      ].join('\n\n') },
    },
    closing: { subtitle: {
      ro: 'Scrie-ne pe WhatsApp sau rezervă online. Prețurile sunt în euro, cu toate taxele incluse.',
      // The owner answers Russian messages himself (11 Dec), so the page says Russian is welcome.
      ru: 'Напишите нам в WhatsApp, можно по-русски, или забронируйте онлайн (страница бронирования на румынском языке). Цены в евро, все налоги включены.',
    } },
    cta: {
      showBooking: true,
      whatsapp: true,
      whatsappText: {
        ro: 'Bună ziua! Sunt interesat de cabana din Comarnic pentru 7-10 ianuarie.',
        ru: 'Здравствуйте! Меня интересует дом в Комарнике на 7-10 января.',
      },
    },
    createdBy: 'seed-script',
  };
}

(async () => {
  const db = admin.firestore();
  console.log(`Mode: ${apply ? 'APPLY' : 'DRY RUN'}   quoting from ${BASE}\n`);

  const eur: Record<number, number> = {};
  for (const g of [2, 3, 4, 5, 6, 7]) {
    const total = await quote(g);
    if (total === null) {
      console.error(`  ${CHECK_IN}..${CHECK_OUT} ${g}g  NOT BOOKABLE. Nothing written: a page that advertises a sold stay is worse than no page.`);
      process.exit(1);
    }
    eur[g] = toEur(total);
    console.log(`  ${g} guests  ${total} RON  =  ${eur[g]} EUR`);
  }
  if (eur[2] !== eur[3]) console.warn(`\n  WARNING: 2 and 3 guests no longer cost the same (${eur[2]} vs ${eur[3]}); the "2-3 persoane" copy is wrong.`);

  const DOC = buildDoc(eur);
  const ref = db.collection('landingPages').doc(SLUG);
  const existing = await ref.get();
  console.log(`\n  /lp/${SLUG}  ${existing.exists ? '(OVERWRITES existing)' : '(new)'}`);
  console.log(`     hero  : ${DOC.hero.headline.ro}`);
  console.log(`     offer : ${DOC.offer.text.ro}`);
  console.log(`     note  : ${DOC.exampleStays[0].note.ro}`);
  console.log(`     ru hero : ${DOC.hero.headline.ru}`);
  console.log(`     ru offer: ${DOC.offer.text.ru}`);
  console.log(`     ru note : ${DOC.exampleStays[0].note.ru}`);

  // The seed replaces the whole document. The admin landing editor stamps `updatedAt` on every save,
  // so its presence means someone edited the page there, and a re-run would silently undo it.
  const editedInAdmin = existing.exists && existing.data()?.updatedAt != null;
  if (editedInAdmin) {
    console.warn(`\n  WARNING: this page was edited in admin (updatedAt set). Writing replaces those edits.`);
  }
  if (!apply) { console.log('\nDry run. Re-run with --apply to write.'); return; }
  if (editedInAdmin && !force) {
    console.error('  Not written. Copy the admin edits into this script first, or re-run with --apply --force.');
    process.exit(1);
  }
  await ref.set({ ...DOC, slug: SLUG, createdAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: false });
  console.log(`\nWritten. ${BASE}/lp/${SLUG}/ro and ${BASE}/lp/${SLUG}/ru`);
})().catch((e) => { console.error(e); process.exit(1); });
