import { cleaningReminder, guestsTonight, lightsNight, nextWeek, weeklyCleaningMessage, type CleaningStay } from '../cleaning-schedule';

// Stays stored the way the booking form writes them for Coltei: check-in 15:00, check-out 11:00
// Bucharest (UTC+3 until 25 Oct 2026, UTC+2 after).
function stay(checkIn: string, checkOut: string, guests: number, extra: Partial<CleaningStay> = {}): CleaningStay {
  const offset = (ymd: string) => (ymd < '2026-10-25' ? 3 : 2);
  const at = (ymd: string, hour: number) => new Date(`${ymd}T${String(hour - offset(ymd)).padStart(2, '0')}:00:00Z`);
  return { checkIn: at(checkIn, 15), checkOut: at(checkOut, 11), guests, ...extra };
}

// The real Coltei calendar for October and November 2026.
const COLTEI = [
  stay('2026-10-15', '2026-10-18', 4),
  stay('2026-10-22', '2026-10-25', 4),
  stay('2026-10-25', '2026-10-30', 3),
  stay('2026-10-30', '2026-11-01', 3),
  stay('2026-11-20', '2026-11-22', 4),
  stay('2026-11-28', '2026-11-30', 3),
];

describe('nextWeek', () => {
  it('starts tomorrow when run on Sunday', () => {
    expect(nextWeek('2026-10-18')).toEqual({ start: '2026-10-19', end: '2026-10-25' });
  });
  it('starts the following Monday on any other day, including a Monday', () => {
    expect(nextWeek('2026-10-21')).toEqual({ start: '2026-10-26', end: '2026-11-01' });
    expect(nextWeek('2026-10-19')).toEqual({ start: '2026-10-26', end: '2026-11-01' });
  });
});

describe('weeklyCleaningMessage', () => {
  it('lists each cleaning with its window, opens a Sunday checkout on Monday, and warns about a same-day changeover', () => {
    expect(weeklyCleaningMessage(COLTEI, '2026-10-18')).toBe(
      'Buna seara! Curateniile pentru saptamana 19-25 octombrie:\n\n' +
      '1. Oricand intre luni 19.10 si joi 22.10 (pana la 15:00). Vin 4 persoane.\n\n' +
      '2. Duminica 25.10: ATENTIE, plecare si sosire in aceeasi zi!\n' +
      'Oaspetii pleaca la 11:00, iar la 15:00 vin 3 persoane.\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 15:00. Va rog sa veniti pe la 11:30.\n\n' +
      'Multumesc!'
    );
  });

  it('never asks for a Sunday when the next guests come after Monday: the cleaning moves to the next week', () => {
    const thisWeek = weeklyCleaningMessage(COLTEI, '2026-10-25')!;
    expect(thisWeek).toBe(
      'Buna seara! Curatenia pentru saptamana 26 octombrie - 1 noiembrie:\n\n' +
      'Vineri 30.10: ATENTIE, plecare si sosire in aceeasi zi!\n' +
      'Oaspetii pleaca la 11:00, iar la 15:00 vin 3 persoane.\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 15:00. Va rog sa veniti pe la 11:30.\n\n' +
      'Multumesc!'
    );
    expect(thisWeek).not.toContain('01.11'); // the Sunday 1 Nov checkout
    expect(weeklyCleaningMessage(COLTEI, '2026-11-01')).toContain('Oricand intre luni 02.11 si vineri 20.11 (pana la 15:00). Vin 4 persoane.');
  });

  it('offers Sunday when the next guests come on Monday, and reminds about it the next week', () => {
    const stays = [stay('2026-11-13', '2026-11-15', 3), stay('2026-11-16', '2026-11-18', 2)];
    expect(weeklyCleaningMessage(stays, '2026-11-08')).toContain(
      'Oricand intre duminica 15.11 (dupa 11:00) si luni 16.11 (pana la 15:00). Vin 2 persoane.'
    );
    expect(weeklyCleaningMessage(stays, '2026-11-15')).toContain(
      '1. Daca nu ati facut-o deja: apartamentul e liber din duminica 15.11 si trebuie sa fie gata luni 16.11 (pana la 15:00). Vin 2 persoane.'
    );
  });

  it('opens a Sunday checkout with no next booking on Monday', () => {
    const stays = [stay('2026-11-13', '2026-11-15', 3)];
    expect(weeklyCleaningMessage(stays, '2026-11-08')).not.toMatch(/15\.11/);
    expect(weeklyCleaningMessage(stays, '2026-11-15')).toContain('Oricand de luni 16.11 incolo. Nu urmeaza alta rezervare deocamdata.');
  });

  it('gives a weekday checkout its window from the checkout hour, numbered when there are several', () => {
    const msg = weeklyCleaningMessage([stay('2026-11-12', '2026-11-16', 3), stay('2026-11-17', '2026-11-19', 4)], '2026-11-15')!;
    expect(msg).toContain('1. Oricand intre luni 16.11 (dupa 11:00) si marti 17.11 (pana la 15:00). Vin 4 persoane.');
    expect(msg).toContain('2. Oricand de joi 19.11 (dupa 11:00) incolo. Nu urmeaza alta rezervare deocamdata.');
  });

  it('sends nothing for a week with no cleaning to do', () => {
    expect(weeklyCleaningMessage(COLTEI, '2026-11-08')).toBeNull();
    expect(weeklyCleaningMessage([stay('2026-11-12', '2026-11-30', 4)], '2026-11-15')).toBeNull(); // mid-stay all week
  });

  it('reminds about a cleaning whose window opened in an earlier week', () => {
    expect(weeklyCleaningMessage([stay('2026-11-10', '2026-11-13', 3), stay('2026-11-19', '2026-11-24', 4)], '2026-11-15')).toBe(
      'Buna seara! Curatenia pentru saptamana 16-22 noiembrie:\n\n' +
      'Daca nu ati facut-o deja: apartamentul e liber din vineri 13.11 si trebuie sa fie gata joi 19.11 (pana la 15:00). ' +
      'Vin 4 persoane.\n\n' +
      'Multumesc!'
    );
  });

  it('counts only the arriving guests, with children when recorded, and copes with a missing count', () => {
    const msg = weeklyCleaningMessage([
      stay('2026-11-09', '2026-11-10', 2),
      stay('2026-11-11', '2026-11-12', 5, { adults: 2, children: 3 }),
      stay('2026-11-13', '2026-11-14', 0),
    ], '2026-11-08')!;
    expect(msg).toContain('si miercuri 11.11 (pana la 15:00). Vin 5 persoane (2 adulti, 3 copii).');
    expect(msg).toContain('si vineri 13.11 (pana la 15:00). Vin oaspeti (numarul de persoane nu este trecut).');
    expect(msg).not.toContain('pleaca');
    expect(weeklyCleaningMessage([stay('2026-11-09', '2026-11-10', 2), stay('2026-11-11', '2026-11-12', 1)], '2026-11-08'))
      .toContain('Vine 1 persoana.');
  });

  it('still announces a first booking that follows no checkout', () => {
    const msg = weeklyCleaningMessage([stay('2026-11-18', '2026-11-20', 2)], '2026-11-15')!;
    expect(msg).toContain('1. Apartamentul trebuie sa fie gata miercuri 18.11 (pana la 15:00). Vin 2 persoane.');
    expect(msg).toContain('2. Oricand de vineri 20.11 (dupa 11:00) incolo. Nu urmeaza alta rezervare deocamdata.');
  });

  it('does not stretch a window to a reservation months away', () => {
    const msg = weeklyCleaningMessage([stay('2026-12-26', '2026-12-30', 3), stay('2027-04-18', '2027-04-25', 5)], '2026-12-27')!;
    expect(msg).toContain('Oricand de miercuri 30.12 (dupa 11:00) incolo. Urmatorii oaspeti vin abia duminica 18.04.');
  });
});

describe('agreed arrival and departure times', () => {
  it('gives the cleaner the extra time of a late arrival on a changeover day', () => {
    const stays = [stay('2026-10-22', '2026-10-25', 4), stay('2026-10-25', '2026-10-30', 3, { arrivalTime: '19:00' })];
    expect(weeklyCleaningMessage(stays, '2026-10-18')).toContain(
      'Oaspetii pleaca la 11:00, iar pe la 19:00 vin 3 persoane (au anuntat sosirea mai tarziu).\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 19:00.\n\n'
    );
  });

  it('extends a normal window to the announced arrival and says so', () => {
    const msg = weeklyCleaningMessage([stay('2026-11-12', '2026-11-16', 3), stay('2026-11-17', '2026-11-19', 4, { arrivalTime: '20:30' })], '2026-11-15')!;
    expect(msg).toContain('Oricand intre luni 16.11 (dupa 11:00) si marti 17.11 (pana la 20:30, au anuntat sosirea mai tarziu). Vin 4 persoane.');
    expect(msg).not.toContain('sosesc'); // no separate arrival lines
  });

  it('pulls the deadline forward for an early arrival and flags it', () => {
    const msg = weeklyCleaningMessage([stay('2026-11-12', '2026-11-16', 3), stay('2026-11-18', '2026-11-20', 2, { arrivalTime: '10:00' })], '2026-11-15')!;
    expect(msg).toContain('Oricand intre luni 16.11 (dupa 11:00) si miercuri 18.11 (pana la 10:00, mai devreme decat de obicei). Vin 2 persoane.');
  });

  it('shortens a changeover window for a late departure', () => {
    const stays = [stay('2026-10-22', '2026-10-25', 4, { departureTime: '13:00' }), stay('2026-10-25', '2026-10-30', 3)];
    expect(weeklyCleaningMessage(stays, '2026-10-18')).toContain(
      'Oaspetii pleaca la 13:00, iar la 15:00 vin 3 persoane.\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 15:00. Va rog sa veniti pe la 13:30.'
    );
  });

  it('hands a clash (new guests before the old ones leave) back to the owner', () => {
    const stays = [stay('2026-10-22', '2026-10-25', 4), stay('2026-10-25', '2026-10-30', 3, { arrivalTime: '10:00' })];
    expect(weeklyCleaningMessage(stays, '2026-10-18')).toContain(
      'Oaspetii pleaca la 11:00, dar cei noi (3 persoane) vor sa ajunga la 10:00, inainte de plecare. Va sun ca sa ne organizam.'
    );
  });
});

describe('cleaningReminder', () => {
  it('reminds on the morning of a same-day changeover, any day of the week', () => {
    expect(cleaningReminder(COLTEI, '2026-10-25')).toBe(
      'Buna dimineata! Va reamintesc:\n\n' +
      'Azi, duminica 25.10, avem plecare si sosire in aceeasi zi.\n' +
      'Oaspetii pleaca la 11:00, iar la 15:00 vin 3 persoane.\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 15:00. Va rog sa veniti pe la 11:30.\n\n' +
      'Multumesc!'
    );
    expect(cleaningReminder(COLTEI, '2026-10-30')).toContain('Azi, vineri 30.10, avem plecare si sosire in aceeasi zi');
  });

  it('reminds on a Saturday or Sunday check-in the day after a checkout', () => {
    const friToSat = [stay('2026-11-04', '2026-11-06', 3), stay('2026-11-07', '2026-11-09', 4)];
    expect(cleaningReminder(friToSat, '2026-11-07')).toBe(
      'Buna dimineata! Va reamintesc:\n\n' +
      'Azi, sambata 07.11, sosesc 4 persoane, check-in la 15:00. ' +
      'Oaspetii de dinainte au avut check-out ieri la 11:00. Daca nu s-a apucat curatenia ieri, va rog sa fie gata azi pana la 15:00.\n\n' +
      'Multumesc!'
    );
    const satToSun = [stay('2026-11-05', '2026-11-07', 3), stay('2026-11-08', '2026-11-10', 2, { arrivalTime: '18:00' })];
    expect(cleaningReminder(satToSun, '2026-11-08')).toContain(
      'Azi, duminica 08.11, sosesc 2 persoane, sosire anuntata pe la 18:00. Oaspetii de dinainte au avut check-out ieri la 11:00.'
    );
  });

  it('reminds the day before and the morning of an early arrival', () => {
    const stays = [stay('2026-11-09', '2026-11-11', 3), stay('2026-11-12', '2026-11-14', 4, { arrivalTime: '09:00' })];
    expect(cleaningReminder(stays, '2026-11-11')).toBe(
      'Buna dimineata! Va reamintesc:\n\n' +
      'Maine, joi 12.11, sosesc 4 persoane mai devreme decat de obicei, la 09:00. ' +
      'Azi e check-out la 11:00, deci curatenia trebuie facuta azi dupa plecarea oaspetilor sau maine pana la 09:00.\n\n' +
      'Multumesc!'
    );
    expect(cleaningReminder(stays, '2026-11-12')).toContain(
      'Azi, joi 12.11, sosesc 4 persoane mai devreme decat de obicei, la 09:00. Va rog ca apartamentul sa fie gata pana la 09:00.'
    );
  });

  it('warns the day before when an early arrival lands on a changeover day', () => {
    const stays = [stay('2026-11-09', '2026-11-12', 3), stay('2026-11-12', '2026-11-14', 4, { arrivalTime: '13:00' })];
    expect(cleaningReminder(stays, '2026-11-11')).toContain(
      'Maine, joi 12.11, avem plecare si sosire in aceeasi zi, iar oaspetii noi vin mai devreme.\n' +
      'Oaspetii pleaca la 11:00, iar la 13:00 vin 4 persoane (mai devreme decat de obicei).\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 13:00. Va rog sa veniti pe la 11:30.'
    );
  });

  it('stays quiet on a weekday next-day check-in, a plain checkout, a plain arrival, and quiet days', () => {
    const wedToThu = [stay('2026-11-09', '2026-11-11', 3), stay('2026-11-12', '2026-11-14', 4)];
    expect(cleaningReminder(wedToThu, '2026-11-12')).toBeNull();
    expect(cleaningReminder(wedToThu, '2026-11-11')).toBeNull();
    expect(cleaningReminder(COLTEI, '2026-11-01')).toBeNull();
    expect(cleaningReminder(COLTEI, '2026-10-22')).toBeNull();
    expect(cleaningReminder(COLTEI, '2026-10-27')).toBeNull();
  });
});

describe('edge cases', () => {
  it('reads an arrival before 06:00 as after midnight: more time, not an early arrival', () => {
    const stays = [stay('2026-10-22', '2026-10-25', 4), stay('2026-10-25', '2026-10-30', 3, { arrivalTime: '01:30' })];
    expect(weeklyCleaningMessage(stays, '2026-10-18')).toContain(
      'Oaspetii pleaca la 11:00, iar pe la 01:30 noaptea vin 3 persoane (au anuntat sosirea mai tarziu).\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 01:30 noaptea.\n\n'
    );
    expect(cleaningReminder(stays, '2026-10-24')).toBeNull(); // no "early arrival tomorrow" alarm
  });

  it('treats an arrival typed as the standard time like an empty field', () => {
    const msg = weeklyCleaningMessage([stay('2026-11-12', '2026-11-16', 3), stay('2026-11-17', '2026-11-19', 4, { arrivalTime: '15:00' })], '2026-11-15')!;
    expect(msg).toContain('si marti 17.11 (pana la 15:00). Vin 4 persoane.');
  });

  it('labels a week that crosses the new year', () => {
    expect(weeklyCleaningMessage([stay('2026-12-29', '2026-12-31', 3)], '2026-12-27')).toContain('saptamana 28 decembrie - 3 ianuarie');
  });

  it('puts both notes in one reminder when a changeover today precedes an early changeover tomorrow', () => {
    const stays = [
      stay('2026-11-09', '2026-11-11', 3),
      stay('2026-11-11', '2026-11-12', 2), // one night
      stay('2026-11-12', '2026-11-14', 4, { arrivalTime: '13:00' }),
    ];
    expect(cleaningReminder(stays, '2026-11-11')).toBe(
      'Buna dimineata! Va reamintesc:\n\n' +
      'Azi, miercuri 11.11, avem plecare si sosire in aceeasi zi.\n' +
      'Oaspetii pleaca la 11:00, iar la 15:00 vin 2 persoane.\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 15:00. Va rog sa veniti pe la 11:30.\n\n' +
      'Maine, joi 12.11, avem plecare si sosire in aceeasi zi, iar oaspetii noi vin mai devreme.\n' +
      'Oaspetii pleaca la 11:00, iar la 13:00 vin 4 persoane (mai devreme decat de obicei).\n' +
      'Curatenia se face dupa plecarea lor si trebuie terminata pana la 13:00. Va rog sa veniti pe la 11:30.\n\n' +
      'Multumesc!'
    );
  });

  it('appends the calendar link to the weekly message when given', () => {
    const msg = weeklyCleaningMessage(COLTEI, '2026-10-18', 'https://prahova-chalet.ro/calendar/abc')!;
    expect(msg.endsWith('Aveti aici calendarul complet: https://prahova-chalet.ro/calendar/abc\n\nMultumesc!')).toBe(true);
    expect(weeklyCleaningMessage(COLTEI, '2026-10-18')).not.toContain('calendarul');
  });
});

describe('guestsTonight', () => {
  it('is yes from the check-in day up to the night before checkout', () => {
    expect(guestsTonight(COLTEI, '2026-11-20')).toBe(true);
    expect(guestsTonight(COLTEI, '2026-11-21')).toBe(true);
  });
  it('is no on a checkout day with no new arrival, and on empty nights', () => {
    expect(guestsTonight(COLTEI, '2026-11-22')).toBe(false);
    expect(guestsTonight(COLTEI, '2026-11-24')).toBe(false);
  });
  it('is yes on a same-day changeover', () => {
    expect(guestsTonight(COLTEI, '2026-10-25')).toBe(true);
  });
  it('follows the booking alone: the chalet stay of 28 Nov - 1 Dec 2026', () => {
    const chalet = [stay('2026-11-28', '2026-12-01', 3), stay('2026-12-04', '2026-12-06', 7)];
    expect(guestsTonight(chalet, '2026-11-27')).toBe(false);
    expect(guestsTonight(chalet, '2026-11-28')).toBe(true); // check-in day
    expect(guestsTonight(chalet, '2026-11-30')).toBe(true);
    expect(guestsTonight(chalet, '2026-12-01')).toBe(false); // checkout day
    expect(guestsTonight(chalet, '2026-12-02')).toBe(false);
  });
});

describe('lightsNight', () => {
  it('is today in the evening, Bucharest time', () => {
    expect(lightsNight(new Date('2026-11-24T14:45:00Z'))).toBe('2026-11-24'); // 16:45 Bucharest
    expect(lightsNight(new Date('2026-11-24T21:59:00Z'))).toBe('2026-11-24'); // 23:59
  });
  it('is the night before when the check arrives after midnight from abroad', () => {
    expect(lightsNight(new Date('2026-11-24T23:30:00Z'))).toBe('2026-11-24'); // 01:30 on the 25th
    expect(lightsNight(new Date('2026-11-25T04:00:00Z'))).toBe('2026-11-25'); // 06:00
  });
  it('uses Bucharest summer time', () => {
    expect(lightsNight(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-01'); // 01:30 on 2 Jul (UTC+3)
  });
});
