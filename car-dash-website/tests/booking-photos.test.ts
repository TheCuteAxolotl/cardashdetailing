import assert from 'node:assert/strict';
import { isBookingPhoto, embedBookingPhotos, extractBookingPhotos, MAX_BOOKING_PHOTOS } from '../src/lib/booking-photos';

const blob = (n: number) => `https://abc123.public.blob.vercel-storage.com/booking-photos/${n}-car-Xyz.jpg`;
assert.equal(isBookingPhoto(blob(1)), true);
assert.equal(isBookingPhoto('data:image/jpeg;base64,AAAA'), true);
assert.equal(isBookingPhoto('https://abc.public.blob.vercel-storage.com/gallery/x.jpg'), false, 'only booking-photos folder');
assert.equal(isBookingPhoto('https://evil.example.com/booking-photos/x.jpg'), false);
assert.equal(isBookingPhoto('http://abc.public.blob.vercel-storage.com/booking-photos/x.jpg'), false);
assert.equal(isBookingPhoto('data:image/svg+xml;base64,AAAA'), false);

const many = Array.from({ length: 40 }, (_, i) => blob(i));
const notes = embedBookingPhotos('Customer notes: hi', many);
assert.deepEqual(extractBookingPhotos(notes), many, 'more than 3 photos survive');
assert.equal(extractBookingPhotos(embedBookingPhotos('x', Array.from({ length: 150 }, (_, i) => blob(i)))).length, MAX_BOOKING_PHOTOS);
console.log('booking photos: all checks passed');
