// src/services/cleaningData.ts
// Reads a property's stays for everything that needs to know who sleeps there: the cleaner's
// messages, the cleaning watch and the evening lights check. Shared, so all of them see the same.
//
// A stay is a booking. Every stay is entered as a booking with its check-in and checkout, OTA and
// phone ones included, so a night blocked on a calendar without a booking is not a stay. This holds
// for every property.

import 'server-only';
import { getAdminDb } from '@/lib/firebaseAdminSafe';
import type { CleaningStay } from '@/lib/cleaning-schedule';

function toDate(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    const v = value as { toDate?: () => Date; _seconds?: number };
    if (typeof v.toDate === 'function') return v.toDate();
    if (typeof v._seconds === 'number') return new Date(v._seconds * 1000);
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** Every active booking of the property, as stays with the agreed arrival/departure times. */
export async function loadStays(propertyId: string): Promise<CleaningStay[]> {
  const db = await getAdminDb();
  const snap = await db.collection('bookings')
    .where('propertyId', '==', propertyId)
    .where('status', 'in', ['confirmed', 'completed', 'on-hold'])
    .get();
  const stays: CleaningStay[] = [];
  snap.forEach(doc => {
    const b = doc.data();
    const checkIn = toDate(b.checkInDate);
    const checkOut = toDate(b.checkOutDate);
    if (!checkIn || !checkOut) return;
    stays.push({
      checkIn,
      checkOut,
      guests: b.numberOfGuests,
      adults: b.numberOfAdults,
      children: b.numberOfChildren,
      arrivalTime: b.arrivalTime,
      departureTime: b.departureTime,
    });
  });
  return stays;
}
