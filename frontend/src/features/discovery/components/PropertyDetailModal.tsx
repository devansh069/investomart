import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import type { StoredSession } from '../../../core/auth/session';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  Linking,
  Share,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RentBookingModal } from '../../booking/components/RentBookingModal';
import { Property, Inquiry } from '../../../types';
import { BuilderProfileModal, ProviderActions, ProviderLogo } from '../../broker/components/BuilderProfileModal';
import {
  ArrowLeft,
  Heart,
  Share2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  BedDouble,
  Bath,
  Maximize,
  Video,
  MessageSquare,
  CheckCircle2,
  Calendar,
  Layers,
  Building,
} from 'lucide-react-native';

import { DETAIL_LABELS } from '../filters';

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1000&q=80';

interface PropertyDetailModalProps {
  account?: Pick<StoredSession['account'], 'name' | 'phone'>;
  property: Property | null;
  visible: boolean;
  onClose: () => void;
  onLoginRequired: () => void;
  onMessage: (property: Property) => void;
  onSubmitBooking: (inquiry: Inquiry) => Promise<void>;
  onSelectProperty: (property: Property) => void;
  favoriteIds: string[];
  onToggleFavorite?: (propertyId: string) => void;
  allProperties?: Property[];
}

export const PropertyDetailModal: React.FC<PropertyDetailModalProps> = ({
  account,
  property,
  visible,
  onClose,
  onLoginRequired,
  onMessage, onSubmitBooking,
  onSelectProperty,
  favoriteIds,
  onToggleFavorite,
  allProperties = [],
}) => {
  const insets = useSafeAreaInsets();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [purpose, setPurpose] = useState<Inquiry['purpose']>();
  const [showBuilderProfile, setShowBuilderProfile] = useState(false);

  useEffect(() => {
    setPurpose(undefined);
    setActiveImageIndex(0);
    setFailedImages({});
  }, [property?.id]);

  if (!property) return null;

  const rawImages = [property.imageUrl, ...(property.additionalImages || [])].filter(Boolean);
  const allImages = rawImages.length > 0 ? Array.from(new Set(rawImages)) : [FALLBACK_IMAGE];

  const handlePrevImage = () => {
    setActiveImageIndex((prev) => (prev > 0 ? prev - 1 : allImages.length - 1));
  };

  const handleNextImage = () => {
    setActiveImageIndex((prev) => (prev < allImages.length - 1 ? prev + 1 : 0));
  };

  const handleVideoTour = async () => {
    if (property.videoUrl) {
      await Linking.openURL(property.videoUrl);
      return;
    }
    Alert.alert('Video Tour', 'No walkthrough video link is attached for this property.');
  };

  const isFavorite = favoriteIds.includes(property.id);
  const provider = property.provider;
  const projects = provider?.id
    ? allProperties.filter(p => p.status === 'ACTIVE' && p.provider?.id === provider.id)
    : [property];
  const openForm = (action: NonNullable<Inquiry['purpose']>) => {
    if (!account) {
      onLoginRequired();
      return;
    }
    if (action === 'message') {
      setShowBuilderProfile(false);
      onMessage(property);
      return;
    }
    setPurpose(action);
  };
  const form = account && purpose && (
    <RentBookingModal
      account={account}
      property={property}
      purpose={purpose}
      onClose={() => setPurpose(undefined)}
      onSubmitBooking={onSubmitBooking}
    />
  );

  const topInset = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 44);
  const bottomInset = Math.max(insets.bottom, 16);

  // Collect available specifications from SQL data
  const hasBhk = property.bhk != null && property.bhk > 0;
  const hasBathrooms = property.bathrooms != null && property.bathrooms > 0;
  const hasArea = property.areaSqft != null && property.areaSqft > 0;
  const hasFurnishing = Boolean(property.furnishing && property.furnishing.trim() !== '');
  const hasDeposit = property.deposit != null && property.deposit > 0;
  const hasType = Boolean(property.type);

  const bhkDisplay = property.bedroomsLabel
    ? property.bedroomsLabel.toLowerCase().includes('bhk')
      ? property.bedroomsLabel
      : `${property.bedroomsLabel} BHK`
    : `${property.bhk} BHK`;

  const areaUnitLabel = property.areaUnit || 'sq.ft';

  const specsList = [
    hasBhk ? { key: 'bhk', label: 'Bedrooms', value: bhkDisplay, Icon: BedDouble } : null,
    hasBathrooms ? { key: 'bath', label: 'Bathrooms', value: `${property.bathrooms} Baths`, Icon: Bath } : null,
    hasArea
      ? { key: 'area', label: 'Area', value: `${property.areaSqft!.toLocaleString('en-IN')} ${areaUnitLabel}`, Icon: Maximize }
      : null,
    hasFurnishing ? { key: 'furn', label: 'Furnishing', value: property.furnishing!, Icon: Layers } : null,
    hasDeposit
      ? { key: 'dep', label: 'Deposit', value: `₹${property.deposit!.toLocaleString('en-IN')}`, Icon: Calendar }
      : null,
    hasType ? { key: 'type', label: 'Property Type', value: property.type, Icon: Building } : null,
  ].filter(Boolean) as {
    key: string;
    label: string;
    value: string;
    Icon: React.ComponentType<{ size: number; color: string }>;
  }[];

  const extraDetailEntries = property.extraDetails
    ? Object.entries(property.extraDetails)
        .filter(([key, val]) => Boolean(DETAIL_LABELS[key] || key) && Boolean(val && val.trim() !== ''))
        .map(([key, val]) => ({
          key,
          label: DETAIL_LABELS[key] || key.replace(/_/g, ' '),
          value: val,
        }))
    : [];

  const hasAmenities = Boolean(property.amenities && property.amenities.length > 0);
  const hasDescription = Boolean(property.description && property.description.trim() !== '');
  const formattedLocation = property.location
    ? property.city && !property.location.toLowerCase().includes(property.city.toLowerCase())
      ? `${property.location}, ${property.city}`
      : property.location
    : property.city || '';

  const priceFormatted = property.priceDisplay
    ? property.priceDisplay
    : property.rent > 0
    ? property.listingType === 'Rent'
      ? `₹${property.rent.toLocaleString('en-IN')} /month`
      : `₹${property.rent.toLocaleString('en-IN')}`
    : '';

  const currentImageUri = failedImages[activeImageIndex]
    ? FALLBACK_IMAGE
    : allImages[activeImageIndex] || FALLBACK_IMAGE;

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View className="flex-1 bg-white" style={{ paddingTop: topInset }}>
        {/* Top Header Navigation Bar */}
        <View className="flex-row items-center justify-between px-5 py-3 border-b border-slate-100 bg-white">
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.7}
            className="w-9 h-9 rounded-full bg-slate-100 items-center justify-center"
            accessibilityLabel="Go back"
          >
            <ArrowLeft size={18} color="#0f172a" />
          </TouchableOpacity>

          <View className="flex-1" />

          {/* Action Icons */}
          <View className="flex-row items-center">
            {onToggleFavorite && (
              <TouchableOpacity
                onPress={() => onToggleFavorite(property.id)}
                activeOpacity={0.7}
                className="w-9 h-9 rounded-full bg-slate-100 items-center justify-center mr-2"
              >
                <Heart
                  size={18}
                  color={isFavorite ? '#ef4444' : '#0f172a'}
                  fill={isFavorite ? '#ef4444' : 'none'}
                />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() =>
                Share.share({
                  message: `Check out ${property.title} in ${property.city}${priceFormatted ? ` for ${priceFormatted}` : ''} on InvestorMart.`,
                })
              }
              activeOpacity={0.7}
              className="w-9 h-9 rounded-full bg-slate-100 items-center justify-center"
            >
              <Share2 size={17} color="#0f172a" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Scrollable Page Body */}
        <ScrollView key={property.id} showsVerticalScrollIndicator={false} className="flex-1">
          {/* Main Photo Gallery Carousel */}
          <View className="relative w-full h-72 bg-slate-900">
            <PropertyPhoto
              source={{ uri: currentImageUri }}
              onError={() =>
                setFailedImages((prev) => ({
                  ...prev,
                  [activeImageIndex]: true,
                }))
              }
              className="w-full h-full"
              resizeMode="cover"
            />

            {/* Carousel Arrows */}
            {allImages.length > 1 && (
              <>
                <TouchableOpacity
                  onPress={handlePrevImage}
                  activeOpacity={0.8}
                  className="absolute left-3 top-1/2 -mt-5 w-10 h-10 rounded-full bg-black/50 items-center justify-center z-10 border border-white/20"
                  accessibilityLabel="Previous photo"
                >
                  <ChevronLeft size={22} color="#ffffff" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleNextImage}
                  activeOpacity={0.8}
                  className="absolute right-3 top-1/2 -mt-5 w-10 h-10 rounded-full bg-black/50 items-center justify-center z-10 border border-white/20"
                  accessibilityLabel="Next photo"
                >
                  <ChevronRight size={22} color="#ffffff" />
                </TouchableOpacity>
              </>
            )}

            {/* Video Tour Button */}
            {property.videoUrl ? (
              <TouchableOpacity
                onPress={handleVideoTour}
                activeOpacity={0.8}
                className="absolute bottom-3 right-3 bg-black/75 px-3 py-1.5 rounded-full flex-row items-center border border-white/20"
              >
                <Video size={14} color="#ffffff" />
                <Text className="text-xs font-bold text-white ml-1.5">Watch Video</Text>
              </TouchableOpacity>
            ) : null}

            {/* Photo Counter Badge */}
            {allImages.length > 1 && (
              <View className="absolute bottom-3 left-3 bg-black/60 px-3 py-1 rounded-full">
                <Text className="text-white text-xs font-semibold">
                  {activeImageIndex + 1} / {allImages.length}
                </Text>
              </View>
            )}
          </View>

          {/* Thumbnail Strip */}
          {allImages.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="px-4 py-2 bg-slate-50 border-b border-slate-100"
            >
              {allImages.map((img, idx) => (
                <TouchableOpacity
                  key={idx}
                  onPress={() => setActiveImageIndex(idx)}
                  className={`mr-2 rounded-xl overflow-hidden border-2 ${
                    activeImageIndex === idx ? 'border-slate-950' : 'border-transparent'
                  }`}
                >
                  <PropertyPhoto
                    source={{ uri: failedImages[idx] ? FALLBACK_IMAGE : img }}
                    onError={() => setFailedImages((prev) => ({ ...prev, [idx]: true }))}
                    className="w-16 h-12"
                    resizeMode="cover"
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Property Details Body */}
          <View className="p-5">
            {/* Badges Row */}
            <View className="flex-row items-center flex-wrap gap-1.5 mb-2.5">
              {property.listingType && (
                <View className="bg-slate-950 px-2.5 py-1 rounded-full">
                  <Text className="text-[10px] font-bold text-white">
                    {property.listingType === 'Rent' ? 'For Rent' : 'For Sale'}
                  </Text>
                </View>
              )}
              {property.type && (
                <View className="bg-slate-100 px-2.5 py-1 rounded-full">
                  <Text className="text-[10px] font-bold text-slate-700">{property.type}</Text>
                </View>
              )}
              {property.reference && (
                <View className="bg-slate-100 px-2.5 py-1 rounded-full">
                  <Text className="text-[10px] font-semibold text-slate-500">Ref: {property.reference}</Text>
                </View>
              )}
            </View>

            {/* Title */}
            <Text className="text-xl font-bold text-slate-900 leading-snug mb-2">
              {property.title}
            </Text>

            {/* Price Row */}
            {priceFormatted ? (
              <View className="mb-4">
                <Text className="text-2xl font-black text-slate-950">{priceFormatted}</Text>
              </View>
            ) : null}

            {/* Location & Address Badge */}
            {formattedLocation || property.address ? (
              <View className="flex-row items-start mb-5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/70">
                <MapPin size={17} color="#0f172a" className="mt-0.5" />
                <View className="ml-2.5 flex-1">
                  {formattedLocation ? (
                    <Text className="text-xs font-bold text-slate-900">{formattedLocation}</Text>
                  ) : null}
                  {property.address && property.address !== formattedLocation ? (
                    <Text className="text-[11px] text-slate-500 mt-0.5 leading-normal">
                      {property.address}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {/* Specifications Grid: ONLY rendered if at least 1 spec is present */}
            {specsList.length > 0 && (
              <View className="mb-5">
                <Text className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                  Property Specifications
                </Text>
                <View className="flex-row flex-wrap justify-between">
                  {specsList.map(({ key, label, value, Icon }) => (
                    <View
                      key={key}
                      className="w-[48%] bg-slate-50 p-3.5 rounded-2xl border border-slate-100 mb-2.5 flex-row items-center"
                    >
                      <Icon size={20} color="#0f172a" />
                      <View className="ml-2.5 flex-1">
                        <Text className="text-[10px] font-medium text-slate-500">{label}</Text>
                        <Text className="text-sm font-bold text-slate-800" numberOfLines={1}>
                          {value}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Extra SQL Details: ONLY rendered if present in SQL */}
            {extraDetailEntries.length > 0 && (
              <View className="mb-6">
                <Text className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                  Additional Details
                </Text>
                <View className="bg-slate-50 rounded-2xl border border-slate-100 px-4 py-1">
                  {extraDetailEntries.map((item, idx) => (
                    <View
                      key={item.key}
                      className={`flex-row justify-between items-center py-2.5 ${
                        idx < extraDetailEntries.length - 1 ? 'border-b border-slate-200/70' : ''
                      }`}
                    >
                      <Text className="text-xs text-slate-500 font-medium capitalize">{item.label}</Text>
                      <Text className="text-xs text-slate-900 font-bold max-w-[60%] text-right">
                        {item.value}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Description: ONLY rendered if present in SQL */}
            {hasDescription && (
              <View className="mb-6">
                <Text className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">
                  About this Property
                </Text>
                <Text className="text-sm text-slate-600 leading-relaxed">{property.description}</Text>
              </View>
            )}

            {/* Amenities Grid: ONLY rendered if present in SQL */}
            {hasAmenities && (
              <View className="mb-6">
                <Text className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                  Amenities ({property.amenities!.length})
                </Text>
                <View className="flex-row flex-wrap">
                  {property.amenities!.map((amenity, idx) => (
                    <View
                      key={idx}
                      className="flex-row items-center bg-slate-50 border border-slate-200/80 px-3.5 py-2 rounded-full mr-2 mb-2"
                    >
                      <CheckCircle2 size={14} color="#10b981" />
                      <Text className="text-xs font-semibold text-slate-700 ml-1.5">{amenity}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {provider && provider.available !== false ? (
              <View className="mb-6">
                <Text className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Listed by</Text>
                <View className="bg-slate-50 p-4 rounded-3xl border border-slate-200">
                  <TouchableOpacity onPress={() => setShowBuilderProfile(true)} className="flex-row items-center">
                    <ProviderLogo url={provider.logo_url} size={48} />
                    <View className="ml-3 flex-1">
                      <Text className="text-base font-bold text-slate-900">{provider.name}</Text>
                      <Text className="text-xs text-slate-500 mt-1">
                        {[provider.type, provider.company].filter(Boolean).join(' · ') || 'View projects'}
                      </Text>
                    </View>
                    <ChevronRight size={18} color="#64748b" />
                  </TouchableOpacity>
                  {provider.bio && <Text numberOfLines={3} className="text-xs text-slate-600 mt-3 leading-5">{provider.bio}</Text>}
                  {property.developerName && property.developerName !== provider.name && (
                    <Text className="text-xs text-slate-500 mt-2">Developer: {property.developerName}</Text>
                  )}
                  <ProviderActions onAction={openForm} />
                </View>
              </View>
            ) : (
              <View className="mb-6 rounded-3xl border border-slate-200 bg-slate-50 p-4">
                <Text className="text-sm font-bold text-slate-900">Builder / Provider</Text>
                <Text className="mt-1 text-sm text-slate-600">
                  No builder or provider information is available for this property.
                </Text>
                {property.developerName && (
                  <Text className="mt-2 text-xs text-slate-500">Developer: {property.developerName}</Text>
                )}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Sticky Bottom Footer Action Bar */}
        <View
          style={{ paddingBottom: bottomInset }}
          className="pt-3 px-5 bg-white border-t border-slate-100 shadow-2xl flex-row items-center justify-between"
        >
          <TouchableOpacity
            onPress={() => openForm('enquiry')}
            activeOpacity={0.8}
            className="flex-1 bg-white border border-slate-300 py-3.5 px-2 rounded-full flex-row items-center justify-center mr-2"
          >
            <MessageSquare size={16} color="#0f172a" />
            <Text className="text-sm font-bold text-slate-950 ml-2">Enquire</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => openForm('visit')}
            activeOpacity={0.88}
            className="flex-1 bg-slate-950 py-3.5 px-2 rounded-full flex-row items-center justify-center ml-1"
          >
            <Calendar size={16} color="#ffffff" />
            <Text className="text-sm font-bold text-white ml-2">Book a Visit</Text>
          </TouchableOpacity>
        </View>

        {showBuilderProfile && provider ? (
          <BuilderProfileModal
            provider={provider}
            projects={projects}
            favoriteIds={favoriteIds}
            onToggleFavorite={onToggleFavorite}
            onAction={openForm}
            onClose={() => setShowBuilderProfile(false)}
            onSelectProperty={item => {
              setShowBuilderProfile(false);
              onSelectProperty(item);
            }}
          >
            {form}
          </BuilderProfileModal>
        ) : form}
      </View>
    </Modal>
  );
};
