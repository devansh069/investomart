import type { FilterState, Property } from '../../types';

export const defaultFilters: FilterState = {
  searchQuery: '',
  city: 'All Cities',
  propertyType: 'All',
  bhk: null,
  bathrooms: null,
  // No hidden budget or area limit on first load. The catalogue contains
  // sale and large-area properties in addition to ordinary rentals.
  minRent: null,
  maxRent: null,
  minArea: null,
  maxArea: null,
  furnishing: 'All',
  selectedAmenities: [],
};

export const DETAIL_LABELS: Record<string, string> = {
  possession_status: 'Possession',
  property_age: 'Property Age',
  floor: 'Floor',
  balconies: 'Balconies',
  facing: 'Facing',
  overlooking: 'Overlooking',
  ownership: 'Ownership',
  transaction_type: 'Transaction',
  parking: 'Parking',
  booking_amount: 'Booking Amount',
  price_breakup: 'Price Note',
  maintenance: 'Maintenance',
  unit_no: 'Unit No.',
  flooring: 'Flooring',
  water_availability: 'Water Supply',
  electricity_status: 'Electricity',
  additional_rooms: 'Extra Rooms',
};

const normalize = (value?: string) => value?.trim().toLowerCase() ?? '';
const matches = (value?: string, choice?: string) =>
  !choice || choice === 'All' || normalize(value) === normalize(choice);

export function options(values: (string | undefined)[]) {
  const unique = new Map<string, string>();
  for (const value of values) {
    if (value?.trim()) unique.set(normalize(value), value.trim());
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

export function propertyTypes(properties: Property[]) {
  return options(properties.filter(p => p.status === 'ACTIVE').map(p => p.type));
}

// The legacy API returns integer bhk even when the displayed configuration is fractional.
export function bedrooms(p: Property) {
  const label = p.bedroomsLabel?.match(/^\s*(\d+(?:\.\d+)?)\s*(?:bhk)?\s*$/i);
  return label && p.bhk ? Number(label[1]) : p.bhk;
}

export function areaUnit(unit?: string) {
  const key = normalize(unit).replace(/[.\s]/g, '');
  if (!key || ['sqft', 'ft²', 'squarefeet', 'squarefoot'].includes(key)) return 'sq ft';
  if (['sqm', 'm²', 'sqmeter', 'sqmeters', 'squaremeters', 'squaremetres'].includes(key)) return 'sq m';
  if (['sqyd', 'sqyrd', 'sqyds', 'squareyards'].includes(key)) return 'sq yd';
  return unit!.trim();
}

const squareFeet: Record<string, number> = { 'sq ft': 1, 'sq m': 1 / 0.09290304, 'sq yd': 9, Acres: 43560, Hectare: 10000 / 0.09290304 };
function areaIn(p: Property, target = 'sq ft') {
  const unit = areaUnit(p.areaUnit);
  if (!p.areaSqft || unit === target) return p.areaSqft;
  if (!squareFeet[unit] || !squareFeet[target]) return undefined;
  return Number((p.areaSqft * squareFeet[unit] / squareFeet[target]).toFixed(6));
}

function within(value?: number, min?: number | null, max?: number | null) {
  if (min == null && max == null) return true;
  return value != null && value > 0 && (min == null || value >= min) && (max == null || value <= max);
}

export function filterProperties(properties: Property[], f: FilterState, savedIds?: string[]) {
  const saved = savedIds && new Set(savedIds);
  const query = normalize(f.searchQuery);
  const details = Object.entries(f.details ?? {});
  return properties.filter(p => {
    if (p.status !== 'ACTIVE' || (saved && !saved.has(p.id))) return false;
    if (f.city !== 'All Cities' && !matches(p.city, f.city)) return false;
    if (!matches(p.type, f.propertyType) || !matches(p.listingType, f.listingType) ||
        !matches(p.furnishing, f.furnishing) || !matches(p.builderType, f.providerType)) return false;
    if (f.bhk != null && bedrooms(p) !== f.bhk) return false;
    if (f.bathrooms != null && p.bathrooms !== f.bathrooms) return false;
    if (f.verifiedOnly && !p.builderVerified || f.videoOnly && !p.videoUrl) return false;
    if (!within(p.rent, f.minRent, f.maxRent) || !within(p.deposit, f.minDeposit, f.maxDeposit)) return false;
    if ((f.minArea != null || f.maxArea != null) && !within(areaIn(p, f.areaUnit), f.minArea, f.maxArea)) return false;
    if (!details.every(([key, value]) => matches(p.extraDetails?.[key], value))) return false;
    if (!f.selectedAmenities.every(item => p.amenities?.some(a => normalize(a) === normalize(item)))) return false;
    return !query || [p.title, p.city, p.location, p.address, p.builderName, p.developerName,
      p.reference, p.type, p.description, ...(p.amenities ?? []), ...Object.values(p.extraDetails ?? {})]
      .some(value => normalize(value).includes(query));
  });
}
