// src/lib/cleaning-schedule.ts
// The messages a property's cleaner gets: the Sunday-evening schedule and the morning reminders.
//
// The Sunday message covers next Monday to Sunday as a list of cleanings. A cleaning is the window
// from a checkout to the next check-in, and each one says from when to when and how many guests
// arrive (she prepares beds for them; how many leave doesn't matter to her). She works on a Sunday
// only when guests arrive that Sunday or on Monday, so after any other Sunday checkout the window
// opens on Monday. When checkout and check-in fall on the same day the window is only the gap
// between them (4 hours at Coltei, about a fifth of its changeovers), so it gets an attention note.
// Those days, weekend check-ins right after a checkout, and early arrivals also get a reminder.
//
// Times agreed with a guest move the window: a late arrival gives the cleaner the extra time (the
// owner's rule: she cleans for other owners too), an early one pulls the deadline forward.
//
// Pure: the caller passes the stays (the property's bookings); nothing here reads Firestore.
// The helpers that are exported are shared with cleaning-watch.ts, which checks the cleanings happen.

import { formatBucharestDate, getBucharestHourMinute } from '@/lib/dates/property-times';

export interface CleaningStay {
  checkIn: Date;
  checkOut: Date;
  guests?: number;
  adults?: number;
  children?: number;
  /** HH:MM the guest announced, when it differs from the standard check-in in `checkIn`. */
  arrivalTime?: string | null;
  /** HH:MM agreed for leaving, when it differs from the standard check-out in `checkOut`. */
  departureTime?: string | null;
}

const DAYS = ['Duminica', 'Luni', 'Marti', 'Miercuri', 'Joi', 'Vineri', 'Sambata'];
const MONTHS = [
  'ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie',
  'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie',
];

/** YYYY-MM-DD plus n calendar days. Noon UTC keeps DST from shifting the date. */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function weekday(ymd: string): number {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

/** The Monday-to-Sunday week after `todayYmd`. Run on a Sunday, it starts tomorrow. */
export function nextWeek(todayYmd: string): { start: string; end: string } {
  const start = addDays(todayYmd, ((8 - weekday(todayYmd)) % 7) || 7);
  return { start, end: addDays(start, 6) };
}

export function dayLabel(ymd: string): string {
  return `${DAYS[weekday(ymd)]} ${ymd.slice(8, 10)}.${ymd.slice(5, 7)}`;
}

/** "duminica 06.12": a day inside a sentence, where Romanian writes it in lower case. */
function dayName(ymd: string): string {
  const label = dayLabel(ymd);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function weekLabel(start: string, end: string): string {
  const day = (ymd: string) => String(parseInt(ymd.slice(8, 10), 10));
  const month = (ymd: string) => MONTHS[parseInt(ymd.slice(5, 7), 10) - 1];
  return month(start) === month(end)
    ? `${day(start)}-${day(end)} ${month(end)}`
    : `${day(start)} ${month(start)} - ${day(end)} ${month(end)}`;
}

function clock(d: Date): string {
  const { hour, minute } = getBucharestHourMinute(d);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** "4 persoane", "3 persoane (1 adult, 2 copii)". Children are often not recorded, so the
 *  total guest count leads and the split only shows when children were entered. */
export function people(s: CleaningStay): { text: string; count: number } {
  const children = s.children && s.children > 0 ? s.children : 0;
  const count = s.guests && s.guests > 0 ? s.guests : (s.adults || 0) + children;
  if (!count) return { text: 'oaspeti (numarul de persoane nu este trecut)', count: 0 };
  const total = count === 1 ? '1 persoana' : `${count} persoane`;
  if (!children) return { text: total, count };
  const adults = s.adults && s.adults > 0 ? s.adults : count - children;
  return {
    text: `${total} (${adults} ${adults === 1 ? 'adult' : 'adulti'}, ${children} ${children === 1 ? 'copil' : 'copii'})`,
    count,
  };
}

function arrive(s: CleaningStay): string {
  const p = people(s);
  return `${p.count === 1 ? 'soseste' : 'sosesc'} ${p.text}`;
}

/** When the guests really arrive / leave: the agreed time, else the booking's standard one. */
// An announced arrival before 06:00 is the night after the check-in date (a late flight, "ajunge la
// 1 noaptea"), not a dawn arrival: the guests come later, so the cleaner gets more time, not less.
const NIGHT_ENDS = '06:00';

export function arrivesAfterMidnight(s: CleaningStay): boolean {
  return !!s.arrivalTime && s.arrivalTime < NIGHT_ENDS;
}
/** "15:00", or "01:30 noaptea" for an arrival after midnight. */
export function arrivesAt(s: CleaningStay): string {
  const time = s.arrivalTime || clock(s.checkIn);
  return arrivesAfterMidnight(s) ? `${time} noaptea` : time;
}
export function leavesAt(s: CleaningStay): string {
  return s.departureTime || clock(s.checkOut);
}
function arrivesEarly(s: CleaningStay): boolean {
  return !!s.arrivalTime && !arrivesAfterMidnight(s) && s.arrivalTime < clock(s.checkIn);
}
function arrivesLate(s: CleaningStay): boolean {
  return !!s.arrivalTime && (arrivesAfterMidnight(s) || s.arrivalTime > clock(s.checkIn));
}

/** "vin 4 persoane", "vine 1 persoana". */
function comes(s: CleaningStay): string {
  const p = people(s);
  return `${p.count === 1 ? 'vine' : 'vin'} ${p.text}`;
}

function lateNote(s: CleaningStay): string {
  return `${people(s).count === 1 ? 'a anuntat' : 'au anuntat'} sosirea mai tarziu`;
}

export function minutesOf(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

/** Minutes from midnight of the check-in date, so an arrival after midnight sorts after 23:59. */
function arrivalMinutes(s: CleaningStay): number {
  const time = s.arrivalTime || clock(s.checkIn);
  return minutesOf(time) + (arrivesAfterMidnight(s) ? 24 * 60 : 0);
}

export function hhmm(totalMinutes: number): string {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "sosesc 4 persoane, check-in la 15:00", "..., sosire anuntata pe la 21:00", "... mai devreme decat de obicei, la 13:00". */
function arrivalLine(s: CleaningStay): string {
  if (arrivesEarly(s)) return `${arrive(s)} mai devreme decat de obicei, la ${arrivesAt(s)}`;
  if (arrivesLate(s)) return `${arrive(s)}, sosire anuntata pe la ${arrivesAt(s)}`;
  return `${arrive(s)}, check-in la ${arrivesAt(s)}`;
}

/** The body of a same-day changeover note: when the guests leave, who comes and when, and the
 *  window between. Guests rarely walk out on the minute, so the cleaner is asked to come half an
 *  hour after check-out, not at it. */
function changeoverText(dep: CleaningStay, arr: CleaningStay): string {
  const from = leavesAt(dep);
  const until = arrivesAt(arr);
  const gap = arrivalMinutes(arr) - minutesOf(from);
  if (gap <= 0) {
    return `Oaspetii pleaca la ${from}, dar cei noi (${people(arr).text}) vor sa ajunga la ${until}, inainte de plecare. ` +
      `Va sun ca sa ne organizam.`;
  }
  const next = arrivesLate(arr) ? `pe la ${until} ${comes(arr)} (${lateNote(arr)})`
    : arrivesEarly(arr) ? `la ${until} ${comes(arr)} (mai devreme decat de obicei)`
    : `la ${until} ${comes(arr)}`;
  // Four hours or less (the standard 11:00 to 15:00) is tight enough to ask for a start time.
  const tight = gap <= 240 ? ` Va rog sa veniti pe la ${hhmm(minutesOf(from) + 30)}.` : '';
  return `Oaspetii pleaca la ${from}, iar ${next}.\n` +
    `Curatenia se face dupa plecarea lor si trebuie terminata pana la ${until}.${tight}`;
}

export interface DatedStay {
  stay: CleaningStay;
  in: string;
  out: string;
}

/** Stays as Bucharest calendar dates, sorted by check-in. `out` is the checkout date, not a night. */
export function datedStays(stays: CleaningStay[]): DatedStay[] {
  return stays
    .map(stay => ({ stay, in: formatBucharestDate(stay.checkIn), out: formatBucharestDate(stay.checkOut) }))
    .filter(s => s.in < s.out)
    .sort((a, b) => a.in.localeCompare(b.in));
}

/**
 * The night a lights check at `now` is about. The phone runs the check at sunset where the phone is,
 * so abroad it can arrive after midnight in Romania; before 06:00 it means the night that started
 * the evening before, not the coming one.
 */
export function lightsNight(now: Date): string {
  const today = formatBucharestDate(now);
  return getBucharestHourMinute(now).hour < 6 ? addDays(today, -1) : today;
}

/**
 * Whether guests sleep at the property on the night of `todayYmd`: a booking that checked in on or
 * before today and checks out after today. The checkout day itself is not a guest night. Used by
 * the owner's evening lights shortcut.
 */
export function guestsTonight(stays: CleaningStay[], todayYmd: string): boolean {
  return datedStays(stays).some(s => s.in <= todayYmd && todayYmd < s.out);
}

/**
 * The morning reminder for a day the cleaner must not miss, or null on any other day.
 *
 * Sensitive days: a same-day changeover (any day of the week); a Saturday or Sunday check-in the
 * day after a checkout, when the cleaning can slip into the morning of the arrival; and an early
 * arrival, reminded the day before as well, since a 9:00 arrival leaves no morning to clean in.
 */
export function cleaningReminder(stays: CleaningStay[], todayYmd: string): string | null {
  const dated = datedStays(stays);
  const today = dayName(todayYmd);
  const tomorrowYmd = addDays(todayYmd, 1);
  const departing = dated.find(s => s.out === todayYmd);
  const arriving = dated.find(s => s.in === todayYmd);
  const leftYesterday = dated.find(s => s.out === addDays(todayYmd, -1));
  const weekend = weekday(todayYmd) === 0 || weekday(todayYmd) === 6;
  const earlyTomorrow = dated.find(s => s.in === tomorrowYmd && arrivesEarly(s.stay));

  const notes: string[] = [];
  if (departing && arriving) {
    notes.push(`Azi, ${today}, avem plecare si sosire in aceeasi zi.\n${changeoverText(departing.stay, arriving.stay)}`);
  } else if (arriving && (arrivesEarly(arriving.stay) || (weekend && leftYesterday))) {
    const until = arrivesAt(arriving.stay);
    const lastCleaning = weekend && leftYesterday
      ? `Oaspetii de dinainte au avut check-out ieri la ${leavesAt(leftYesterday.stay)}. Daca nu s-a apucat curatenia ieri, va rog sa fie gata azi pana la ${until}.`
      : `Va rog ca apartamentul sa fie gata pana la ${until}.`;
    notes.push(`Azi, ${today}, ${arrivalLine(arriving.stay)}. ${lastCleaning}`);
  }

  const departingTomorrow = dated.find(s => s.out === tomorrowYmd);
  if (earlyTomorrow && departingTomorrow) {
    notes.push(`Maine, ${dayName(tomorrowYmd)}, avem plecare si sosire in aceeasi zi, iar oaspetii noi vin mai devreme.\n` +
      changeoverText(departingTomorrow.stay, earlyTomorrow.stay));
  } else if (earlyTomorrow) {
    const until = arrivesAt(earlyTomorrow.stay);
    const cleanToday = departing && !arriving
      ? ` Azi e check-out la ${leavesAt(departing.stay)}, deci curatenia trebuie facuta azi dupa plecarea oaspetilor sau maine pana la ${until}.`
      : ` Va rog ca apartamentul sa fie gata pana atunci.`;
    notes.push(`Maine, ${dayName(tomorrowYmd)}, ${arrive(earlyTomorrow.stay)} mai devreme decat de obicei, la ${until}.${cleanToday}`);
  }

  return notes.length ? `Buna dimineata! Va reamintesc:\n\n${notes.join('\n\n')}\n\nMultumesc!` : null;
}

/**
 * When the cleaner can start after a checkout. She works on a Sunday only when guests arrive that
 * Sunday or on Monday (the owner's rule), so after a Sunday checkout with no arrival before Tuesday
 * the window opens on Monday, with no hour.
 */
function cleaningStart(dep: DatedStay, next: DatedStay | undefined): { ymd: string; time: string | null } {
  if (weekday(dep.out) === 0 && (!next || next.in > addDays(dep.out, 1))) return { ymd: addDays(dep.out, 1), time: null };
  return { ymd: dep.out, time: leavesAt(dep.stay) };
}

/** "(pana la 15:00)", plus why when the agreed arrival time moved it. */
function untilNote(arr: CleaningStay): string {
  const why = arrivesLate(arr) ? `, ${lateNote(arr)}` : arrivesEarly(arr) ? ', mai devreme decat de obicei' : '';
  return `(pana la ${arrivesAt(arr)}${why})`;
}

/** One cleaning: from when to when, and how many guests to prepare for. */
function windowText(open: { ymd: string; time: string | null }, next: DatedStay | undefined): string {
  const from = open.time ? `${dayName(open.ymd)} (dupa ${open.time})` : dayName(open.ymd);
  if (!next) return `Oricand de ${from} incolo. Nu urmeaza alta rezervare deocamdata.`;
  if (next.in > addDays(open.ymd, 31)) return `Oricand de ${from} incolo. Urmatorii oaspeti vin abia ${dayName(next.in)}.`;
  return `Oricand intre ${from} si ${dayName(next.in)} ${untilNote(next.stay)}. ${capital(comes(next.stay))}.`;
}

/**
 * The Sunday message for the week after `todayYmd`, or null when that week needs no cleaning.
 * A cleaning is listed in the week its window opens. If it opened in an earlier week and has to be
 * done this week, it comes back as a short reminder. `calendarUrl` is the property's share-calendar
 * link, appended like the Comarnic cleaner's monthly list.
 */
export function weeklyCleaningMessage(stays: CleaningStay[], todayYmd: string, calendarUrl?: string): string | null {
  const { start, end } = nextWeek(todayYmd);
  const inWeek = (ymd: string) => ymd >= start && ymd <= end;
  const dated = datedStays(stays);

  const items: { due: string; text: string }[] = [];
  const checkoutDays = new Set<string>();
  for (const dep of dated) {
    if (checkoutDays.has(dep.out)) continue; // overlapping bookings: one cleaning per checkout day
    checkoutDays.add(dep.out);
    const next = dated.find(s => s !== dep && s.in >= dep.out);
    const due = next ? next.in : '9999-12-31';
    if (next && next.in === dep.out) {
      if (inWeek(dep.out)) {
        items.push({ due, text: `${dayLabel(dep.out)}: ATENTIE, plecare si sosire in aceeasi zi!\n${changeoverText(dep.stay, next.stay)}` });
      }
      continue;
    }
    const open = cleaningStart(dep, next);
    if (inWeek(open.ymd)) {
      items.push({ due, text: windowText(open, next) });
    } else if (next && inWeek(next.in) && open.ymd < start) {
      items.push({
        due,
        text: `Daca nu ati facut-o deja: apartamentul e liber din ${dayName(dep.out)} si trebuie sa fie gata ` +
          `${dayName(next.in)} ${untilNote(next.stay)}. ${capital(comes(next.stay))}.`,
      });
    }
  }
  // A property's very first booking follows no checkout, so no cleaning above names it.
  for (const s of dated) {
    if (inWeek(s.in) && !dated.some(d => d !== s && d.out <= s.in)) {
      items.push({ due: s.in, text: `Apartamentul trebuie sa fie gata ${dayName(s.in)} ${untilNote(s.stay)}. ${capital(comes(s.stay))}.` });
    }
  }
  if (items.length === 0) return null;
  items.sort((a, b) => a.due.localeCompare(b.due));

  const one = items.length === 1;
  const body = one ? items[0].text : items.map((item, i) => `${i + 1}. ${item.text}`).join('\n\n');
  const link = calendarUrl ? `\n\nAveti aici calendarul complet: ${calendarUrl}` : '';
  return `Buna seara! ${one ? 'Curatenia' : 'Curateniile'} pentru saptamana ${weekLabel(start, end)}:\n\n${body}${link}\n\nMultumesc!`;
}
