import { Image } from 'react-native';
import { File } from 'expo-file-system';
import { apiRequest } from './client';
import type { ApiEnvelope } from './types';
import type { StoredSession } from '../auth/session';
import type { Inquiry, Property, User, ListingProvider } from '../../types';

export interface ApiListing {
  id: string;
  source: 'native' | 'legacy_property';
  source_id: string;
  read_only: boolean;
  slot_type?: Property['slotType'];
  slot_start?: string;
  slot_end?: string;
  capacity_status?: string;
  review_note?: string | null;
  reference?: string | null;
  title: string;
  provider: ListingProvider;
  type: string;
  listing_type?: string | null;
  bhk?: number | null;
  bedrooms_label?: string | null;
  bathrooms?: number | null;
  price: number;
  price_display?: string | null;
  deposit?: number | null;
  area_sqft?: number | null;
  area_unit?: string | null;
  furnishing?: string | null;
  city: string;
  location: string;
  address?: string | null;
  description?: string | null;
  amenities: string[];
  image_url?: string | null;
  images: string[];
  status: string;
  posted_at?: string | null;
  views_count?: number;
  inquiries_count?: number;
  details?: Record<string, unknown>;
}

export interface ApiInquiry {
  property_title?: string;
  listing_source?: string;
  listing_id?: string;
  updated_at?: string;
  last_message?: string | null;
  purpose?: Inquiry['purpose'];
  visit_date?: string | null;
  id: string;
  status: string;
  channel: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  message?: string | null;
  move_in_date?: string | null;
  created_at?: string | null;
  property?: ApiListing | null;
}

type ApiAccount = StoredSession['account'] & {
  country_code: string;
  profile: Record<string, unknown>;
  avatar_url?: string | null;
  cover_url?: string | null;
};

export interface ProfileUpdate {
  phone?: string;
  challenge_id?: string;
  otp?: string;
  name?: string;
  email?: string;
  company_name?: string;
  avatar_url?: string;
  preferred_city?: string | null;
  location_prompted?: boolean;
  role?: 'client' | 'builder' | 'owner' | 'broker';
  profile?: Record<string, unknown>;
}

const fallbackImage = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1000&q=80';

export function mapAccount(account: StoredSession['account']): User {
  return {
    id: account.id,
    name: account.name || account.company_name || 'InvestorMart User',
    email: account.email || '',
    phone: account.phone,
    role: ['builder', 'owner', 'broker'].includes(account.role) ? 'builder' : 'customer',
    providerType: account.provider_type || (
      account.role === 'builder' || account.role === 'owner' || account.role === 'broker' ? account.role : undefined
    ),
    companyName: account.company_name || undefined,
  };
}

export function mapListing(listing: ApiListing): Property {
  const type = listing.type as Property['type'];
  const furnishing = listing.furnishing ? (listing.furnishing as Property['furnishing']) : undefined;
  const rawDetails = listing.details && typeof listing.details === 'object' ? listing.details : {};
  const detailKeysToHide = new Set(['has_video', 'video_url', 'builder_name', 'builder_overview', 'legacy_project_id']);
  const extraDetails: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawDetails)) {
    if (!detailKeysToHide.has(key) && val !== null && val !== undefined && String(val).trim() !== '') {
      extraDetails[key] = String(val).trim();
    }
  }
  const videoUrl = typeof rawDetails['video_url'] === 'string' && rawDetails['video_url'].trim() !== ''
    ? rawDetails['video_url'].trim()
    : undefined;
  const developerName = typeof rawDetails['builder_name'] === 'string' && rawDetails['builder_name'].trim() !== ''
    ? rawDetails['builder_name'].trim()
    : undefined;
  return {
    id: listing.id,
    source: listing.source,
    sourceId: listing.source_id,
    readOnly: listing.read_only,
    slotType: listing.slot_type, slotStart: listing.slot_start, slotEnd: listing.slot_end,
    delisted: listing.capacity_status === 'delisted',
    reviewNote: listing.review_note ?? undefined,
    reference: listing.reference || undefined,
    title: listing.title,
    builderId: listing.provider?.id || '',
    builderName: listing.provider?.name || '',
    builderPhone: listing.provider?.phone || '',
    builderVerified: Boolean(listing.provider?.verified),
    builderType: listing.provider?.type || undefined,
    developerName,
    provider: listing.provider,
    builderOverview: listing.provider?.bio || undefined,
    type,
    listingType: listing.listing_type?.toLowerCase().includes('rent') ? 'Rent' : 'Sale',
    bhk: (listing.bhk != null && listing.bhk > 0) ? listing.bhk : undefined,
    bedroomsLabel: listing.bedrooms_label || undefined,
    bathrooms: (listing.bathrooms != null && listing.bathrooms > 0) ? listing.bathrooms : undefined,
    rent: listing.price || 0,
    priceDisplay: listing.price_display || undefined,
    deposit: (listing.deposit != null && listing.deposit > 0) ? listing.deposit : undefined,
    areaSqft: (listing.area_sqft != null && listing.area_sqft > 0) ? listing.area_sqft : undefined,
    areaUnit: listing.area_unit || undefined,
    furnishing,
    city: listing.city || '',
    location: listing.location || '',
    address: listing.address || undefined,
    description: listing.description || undefined,
    amenities: Array.isArray(listing.amenities) ? listing.amenities : [],
    imageUrl: listing.image_url || fallbackImage,
    additionalImages: (listing.images || []).filter((image) => image !== listing.image_url),
    hasVideo: Boolean(rawDetails['has_video'] || videoUrl),
    videoUrl,
    status: listing.status as Property['status'],
    postedDate: listing.posted_at || '',
    viewsCount: listing.views_count || 0,
    inquiriesCount: listing.inquiries_count || 0,
    extraDetails: Object.keys(extraDetails).length > 0 ? extraDetails : undefined,
  };
}

export function mapInquiry(inquiry: ApiInquiry): Inquiry {
  const property = inquiry.property ? mapListing(inquiry.property) : undefined;
  return {
    id: inquiry.id,
    lastMessage: inquiry.last_message || inquiry.message || '',
    updatedAt: inquiry.updated_at,
    providerName: property?.builderName,
    channel: inquiry.channel.toUpperCase() as Inquiry['channel'],
    propertyId: property?.id || (inquiry.listing_id ? `${inquiry.listing_source}:${inquiry.listing_id}` : ''),
    propertyTitle: property?.title || inquiry.property_title || 'Property',
    propertyRent: property?.rent || 0,
    propertyLocation: property?.location,
    propertyImage: property?.imageUrl,
    customerName: inquiry.customer_name || 'InvestorMart client',
    customerPhone: inquiry.customer_phone || '',
    customerEmail: inquiry.customer_email || '',
    message: inquiry.message || '',
    purpose: inquiry.purpose,
    visitDate: inquiry.visit_date || undefined,
    moveInDate: inquiry.move_in_date || undefined,
    createdAt: inquiry.created_at || '',
    status: inquiry.status as Inquiry['status'],
  };
}

export interface OtpChallenge {
  challenge_id: string;
  expires_at: string;
  resend_after_seconds: number;
}

export async function requestOtp(phone: string, countryCode = '+91'): Promise<OtpChallenge> {
  const response = await apiRequest<OtpChallenge>('auth/otp/request', {
    method: 'POST',
    body: { phone, country_code: countryCode },
  });
  return response.data;
}

export async function requestPhoneChangeOtp(accessToken: string, phone: string): Promise<OtpChallenge> {
  const response = await apiRequest<OtpChallenge>('me/phone/otp', { method: 'POST', accessToken, body: { phone } });
  return response.data;
}

export async function fetchInquiryCount(accessToken: string): Promise<number> {
  const response = await apiRequest<{ account: ApiAccount }>('me', { accessToken });
  return response.data.account.inquiries_count ?? 0;
}

export async function verifyOtp(challengeId: string, phone: string, otp: string): Promise<StoredSession> {
  const response = await apiRequest<{ access_token: string; expires_at: string; account: ApiAccount }>('auth/otp/verify', {
    method: 'POST', body: { challenge_id: challengeId, phone, otp },
  });
  return { accessToken: response.data.access_token, expiresAt: response.data.expires_at, account: response.data.account };
}

export async function updateMyProfile(token: string, updates: ProfileUpdate): Promise<StoredSession['account']> {
  const response = await apiRequest<{ account: ApiAccount }>('me', { method: 'PATCH', body: updates, accessToken: token });
  return response.data.account;
}

export async function fetchListings(query = ''): Promise<Property[]> {
  const all: ApiListing[] = [];
  let page = 1;
  let lastPage = 1;

  do {
    const params = new URLSearchParams(query);
    if (!params.has('per_page')) params.set('per_page', '200');
    params.set('page', String(page));

    const response = await apiRequest<ApiListing[]>(`listings?${params.toString()}`);
    // Warm only the first few cards while the remaining pages load.
    if (page === 1) {
      for (const uri of new Set(response.data.slice(0, 4).map(item => item.image_url))) {
        if (uri?.startsWith('https://')) void Image.prefetch(uri).catch(() => {});
      }
    }
    all.push(...response.data);

    const pagination = response.meta?.pagination as
      | { last_page?: number; lastPage?: number }
      | undefined;
    lastPage = pagination?.last_page ?? pagination?.lastPage ?? 1;
    page += 1;
  } while (page <= lastPage);

  return all.map(mapListing);
}

export async function fetchFavorites(token: string): Promise<Property[]> {
  const response = await apiRequest<{ listings: ApiListing[] }>('favorites', { accessToken: token });
  return response.data.listings.map(mapListing);
}

export async function toggleFavorite(token: string, property: Property): Promise<boolean> {
  if (!property.source || !property.sourceId) throw new Error('This property cannot be saved.');
  const response = await apiRequest<{ is_favorite: boolean }>(`favorites/${property.source}/${property.sourceId}`, { method: 'PUT', accessToken: token });
  return response.data.is_favorite;
}

export async function submitInquiry(token: string, property: Property, payload: { channel: 'form' | 'call' | 'whatsapp'; name?: string; phone?: string; email?: string; message?: string; move_in_date?: string; metadata?: { purpose?: Inquiry['purpose']; visit_date?: string } }): Promise<Inquiry> {
  if (!property.source || !property.sourceId) throw new Error('This property cannot receive enquiries.');
  const response = await apiRequest<{ inquiry: ApiInquiry }>('inquiries', {
    method: 'POST', accessToken: token,
    body: { listing_source: property.source, listing_id: property.sourceId, ...payload },
  });
  return mapInquiry(response.data.inquiry);
}

export interface ListingCapacity {
  total: number;
  active: number;
  free_used: number;
  plan_hold: number;
  expires_at?: string;
  account_token: string;
  apple_ready: boolean;
  google_ready: boolean;
}

export function changeVisibility(accessToken: string, listing: string, action: 'list' | 'free' | 'delist') {
  return apiRequest('provider/visibility', { method: 'POST', accessToken, body: { listing, action } });
}

export async function fetchProviderDashboard(token: string): Promise<{ listings: Property[]; capacity: ListingCapacity }> {
  const response = await apiRequest<{ listings: ApiListing[]; listing_capacity: ListingCapacity }>('provider/dashboard', { accessToken: token });
  return { listings: response.data.listings.map(mapListing), capacity: response.data.listing_capacity };
}

export async function fetchProviderInquiries(token: string): Promise<Inquiry[]> {
  const response = await apiRequest<{ inquiries: ApiInquiry[] }>('provider/inquiries', { accessToken: token });
  return response.data.inquiries.map(mapInquiry);
}

export async function updateInquiryStatus(token: string, id: string, status: string): Promise<void> {
  await apiRequest(`provider/inquiries/${id}/status`, { method: 'PATCH', accessToken: token, body: { status: status.toLowerCase() } });
}

export async function fetchListingDraft(token: string, id: string) {
  const response = await apiRequest<{ draft: import('../../features/broker/components/AddPropertyModal').ListingEditDraft }>(
    `provider/listings/${id}/edit`, { accessToken: token }
  );
  return response.data.draft;
}

export async function submitProviderListing(token: string, payload: Record<string, unknown>, id?: string): Promise<Property> {
  const response = await apiRequest<{ listing: ApiListing }>(id ? `provider/listings/${id}` : 'provider/listings', { method: id ? 'PATCH' : 'POST', accessToken: token, body: payload });
  return mapListing(response.data.listing);
}

export type PropertyUploadInput = {
  uri: string;
  filename: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
};

function photoForm(uri: string) {
  const body = new FormData();
  const file = new File(uri);
  if (!file.exists || !file.size) throw new Error('This photo is unavailable. Please select it again.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose a photo of 10 MB or less.');
  body.append('image', file);
  return body;
}

export async function uploadProfilePhoto(accessToken: string, kind: 'avatar' | 'cover', uri: string) {
  const body = photoForm(uri);
  body.append('kind', kind);
  const response = await apiRequest<{ account: ApiAccount }>('me/photo', { method: 'POST', accessToken, body });
  return response.data.account;
}

export async function uploadLegacyPropertyImage(token: string, image: PropertyUploadInput): Promise<string> {
  const body = photoForm(image.uri);
  const response = await apiRequest<{ filename: string }>('provider/property-media', {
    method: 'POST', accessToken: token, body,
  });
  return response.data.filename;
}

export type ProviderListingStatusAction = 'paused' | 'archived' | 'restore' | 'delete';

export async function updateProviderListingStatus(token: string, property: Property, status: ProviderListingStatusAction): Promise<Property> {
  const response = await apiRequest<{ listing: ApiListing }>(`provider/listings/${property.sourceId}/status`, { method: 'PATCH', accessToken: token, body: { status } });
  return mapListing(response.data.listing);
}

export async function logout(token: string): Promise<void> {
  await apiRequest('auth/logout', { method: 'POST', accessToken: token });
}

export async function fetchAdminOverview(token: string): Promise<{ pending: Property[]; inquiries: Inquiry[] }> {
  const [listings, inquiries] = await Promise.all([
    apiRequest<{ listings: ApiListing[] }>('admin/listings?approval_status=pending', { accessToken: token }),
    apiRequest<{ inquiries: ApiInquiry[] }>('admin/inquiries?per_page=20', { accessToken: token }),
  ]);
  return { pending: listings.data.listings.map(mapListing), inquiries: inquiries.data.inquiries.map(mapInquiry) };
}

export async function reviewListing(token: string, property: Property, decision: 'approved' | 'rejected', review_note?: string): Promise<void> {
  if (!property.sourceId) throw new Error('This property cannot be reviewed.');
  await apiRequest(`admin/listings/${property.sourceId}/review`, { method: 'PATCH', accessToken: token, body: { decision, review_note } });
}

export type { ApiEnvelope };

export async function fetchCities(): Promise<string[]> {
  const response = await apiRequest<{ cities: Array<{ id: number; city: string | null }> }>('property-masters/cities');
  const seen = new Set<string>();
  const result: string[] = [];

  for (const row of response.data.cities || []) {
    const name = (row.city || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(name);
    }
  }

  return result;
}
