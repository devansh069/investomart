import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFilters, filterProperties, propertyTypes } from '../src/features/discovery/filters.ts';

const apartment = {
  id: 'a', status: 'ACTIVE', city: 'Greater Noida', type: 'Residential Apartment',
  listingType: 'Sale', rent: 12000000, bhk: 2, bedroomsLabel: '2.5', bathrooms: 2,
  furnishing: 'Semi-Furnished', areaSqft: 100, areaUnit: 'Sq.m.',
  amenities: ['Reserved Parking', 'Gym'], extraDetails: { facing: 'East' },
  builderType: 'broker', builderVerified: true, videoUrl: 'tour', developerName: 'Example Homes',
};
const plot = {
  id: 'b', status: 'ACTIVE', city: 'Noida', type: 'Commercial SCO Plots',
  listingType: 'Rent', rent: 20000, areaSqft: 100, areaUnit: 'Sq.ft.',
};
const rows = [apartment, plot, { ...plot, id: 'c', status: 'PAUSED', type: 'Villa' }];
const find = (filters, saved) => filterProperties(rows, { ...defaultFilters, ...filters }, saved).map(p => p.id);

test('only active rows supply results and categories', () => {
  assert.deepEqual(propertyTypes(rows), ['Commercial SCO Plots', 'Residential Apartment']);
  assert.deepEqual(find({}), ['a', 'b']);
  assert.deepEqual(find({ city: 'noida' }), ['b']);
  assert.deepEqual(find({ propertyType: 'Commercial' }), []);
  assert.deepEqual(find({}, ['a']), ['a']);
  assert.deepEqual(find({}, []), []);
});

test('configuration, bathrooms and uncapped price ranges', () => {
  assert.deepEqual(find({ bhk: 2 }), []);
  assert.deepEqual(find({ bhk: 2.5, bathrooms: 2, minRent: 12000000, listingType: 'Sale' }), ['a']);
  assert.deepEqual(find({ bathrooms: 3 }), []);
  assert.deepEqual(find({ maxRent: 20000 }), ['b']);
});

test('area compares equivalent measurements', () => {
  assert.deepEqual(find({ minArea: 1076, maxArea: 1077 }), ['a']);
  assert.deepEqual(find({ areaUnit: 'sq m', minArea: 9, maxArea: 10 }), ['b']);
});

test('detail, provider, search and amenity selections combine', () => {
  assert.deepEqual(find({ selectedAmenities: ['Parking'] }), []);
  assert.deepEqual(find({ selectedAmenities: ['Gym', 'Lift'] }), []);
  assert.deepEqual(find({ details: { facing: 'West' } }), []);
  assert.deepEqual(find({ searchQuery: 'example', verifiedOnly: true, videoOnly: true,
    providerType: 'broker', selectedAmenities: ['Gym', 'Reserved Parking'],
    furnishing: 'Semi-Furnished', details: { facing: 'East' } }), ['a']);
});
