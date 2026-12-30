import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, ScrollView, TextInput, Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Search, MapPin, ChevronRight, X } from 'lucide-react-native';
import type { FilterState, Property } from '../../../types';
import { LocationPickerModal } from '../../../shared/components/LocationPickerModal';
import { areaUnit, bedrooms, defaultFilters, DETAIL_LABELS, filterProperties, options, propertyTypes } from '../filters';

interface FilterModalProps {
  visible: boolean;
  onClose: () => void;
  filters: FilterState;
  onApplyFilters: (filters: FilterState) => void;
  allProperties: Property[];
  cities?: string[];
  savedIds?: string[];
}

function Choices({ title, values, selected, onSelect }: {
  title: string;
  values: string[];
  selected?: string | string[];
  onSelect: (value: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!values.length) return null;
  const active = (value: string) => Array.isArray(selected) ? selected.includes(value) : selected === value;
  const shown = expanded ? values : values.filter((v, i) => i < 6 || active(v));
  return (
    <View className="mb-5">
      <Text className="text-sm font-bold text-slate-900 mb-2">{title}</Text>
      <View className="flex-row flex-wrap gap-2">
        {shown.map(value => (
          <TouchableOpacity
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: active(value) }}
            onPress={() => onSelect(value)}
            className={active(value) ? 'rounded-2xl bg-slate-950 px-4 py-3' : 'rounded-2xl bg-slate-100 px-4 py-3'}
          >
            <Text className={active(value) ? 'text-white font-semibold text-sm' : 'text-slate-800 text-sm'}>{value}</Text>
          </TouchableOpacity>
        ))}
        {(expanded || shown.length < values.length) && (
          <TouchableOpacity onPress={() => setExpanded(!expanded)} className="p-3">
            <Text className="text-blue-700 font-semibold">{expanded ? 'Show less' : '+ ' + (values.length - shown.length) + ' more'}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function Range({ title, low, high, onChange }: {
  title: string;
  low?: number | null;
  high?: number | null;
  onChange: (low: number | null, high: number | null) => void;
}) {
  const [inputs, setInputs] = useState([String(low ?? ''), String(high ?? '')]);
  return (
    <View className="mb-5">
      <Text className="text-sm font-bold text-slate-900 mb-2">{title}</Text>
      <View className="flex-row gap-3">
        {['Minimum', 'Maximum'].map((label, index) => (
          <TextInput
            key={label}
            accessibilityLabel={title + ' ' + label}
            className="flex-1 rounded-xl bg-slate-100 px-4 py-3 text-slate-900"
            keyboardType="decimal-pad"
            placeholder={label}
            placeholderTextColor="#64748b"
            value={inputs[index]}
            onChangeText={raw => {
              const text = raw.replace(/,/g, '');
              if (!/^\d{0,15}(?:\.\d{0,4})?$/.test(text)) return;
              const next = [...inputs];
              next[index] = text === '.' ? '0.' : text;
              setInputs(next);
              const [min, max] = next.map(v => v === '' ? null : Number(v));
              onChange(min, max);
            }}
          />
        ))}
      </View>
      {low != null && high != null && low > high && (
        <Text className="text-red-600 mt-2">Minimum must be at or below maximum.</Text>
      )}
    </View>
  );
}

export function FilterModal({ visible, onClose, filters, onApplyFilters, allProperties, cities, savedIds }: FilterModalProps) {
  const insets = useSafeAreaInsets();
  const [localFilters, setLocalFilters] = useState(filters);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [more, setMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const f = localFilters;
  const update = (change: Partial<FilterState>) => setLocalFilters(prev => ({ ...prev, ...change }));

  const choices = useMemo(() => {
    const rows = allProperties.filter(p => p.status === 'ACTIVE');
    const keys = new Set(rows.flatMap(p => Object.keys(p.extraDetails ?? {})));
    return {
      cities: options([...(cities ?? []), ...rows.map(p => p.city)]),
      types: propertyTypes(rows),
      listing: options(rows.map(p => p.listingType)),
      bhk: options(rows.map(p => bedrooms(p)?.toString())),
      baths: options(rows.map(p => p.bathrooms?.toString())),
      furnishing: options(rows.map(p => p.furnishing)),
      providers: options(rows.map(p => p.builderType)),
      units: options(['sq ft', ...rows.filter(p => p.areaSqft).map(p => areaUnit(p.areaUnit))]),
      amenities: options(rows.flatMap(p => p.amenities ?? [])),
      deposit: rows.some(p => p.deposit),
      verified: rows.some(p => p.builderVerified),
      video: rows.some(p => p.videoUrl),
      details: [...keys].map(key => ({ key, values: options(rows.map(p => p.extraDetails?.[key])) })),
    };
  }, [allProperties, cities]);

  const matchingCount = useMemo(() => filterProperties(allProperties, f, savedIds).length, [allProperties, f, savedIds]);
  const invalid = [[f.minRent, f.maxRent], [f.minArea, f.maxArea], [f.minDeposit, f.maxDeposit]]
    .some(([low, high]) => low != null && high != null && low > high);
  const handleApply = () => {
    onApplyFilters(f);
    onClose();
  };
  const handleReset = () => {
    setLocalFilters(defaultFilters);
    setRevision(n => n + 1);
  };
  const topInset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);
  const bottomInset = Math.max(insets.bottom, 16);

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

          <Text className="text-base font-bold text-slate-900 tracking-tight">Search & Filters</Text>

          <TouchableOpacity onPress={handleReset} activeOpacity={0.7} className="px-2 py-1">
            <Text className="text-sm font-semibold text-slate-500">Reset</Text>
          </TouchableOpacity>
        </View>

        {/* Scrollable Filter Content */}
        <ScrollView
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 }}
        >
          {/* Search Input Bar */}
          <View className="flex-row items-center bg-slate-100/70 border border-slate-200/50 rounded-2xl px-4 py-3 mb-6">
            <Search size={18} color="#64748b" />
            <TextInput
              value={localFilters.searchQuery || ''}
              onChangeText={(text) => setLocalFilters({ ...localFilters, searchQuery: text })}
              placeholder="Search by location, society or keyword..."
              placeholderTextColor="#94a3b8"
              className="flex-1 text-sm font-medium text-slate-900 ml-2.5 p-0"
            />
            {!!localFilters.searchQuery && (
              <TouchableOpacity onPress={() => setLocalFilters({ ...localFilters, searchQuery: '' })}>
                <X size={16} color="#64748b" />
              </TouchableOpacity>
            )}
          </View>

          {/* 1. Location Section */}
          <View className="mb-6">
            <View className="flex-row items-center mb-2.5">
              <MapPin size={18} color="#0f172a" fill="#0f172a" />
              <Text className="text-sm font-bold text-slate-900 ml-2">Location</Text>
            </View>

            <TouchableOpacity
              onPress={() => setShowLocationPicker(true)}
              activeOpacity={0.8}
              className="flex-row items-center justify-between bg-slate-100/70 rounded-2xl px-4 py-3.5 border border-slate-200/40"
            >
              <Text className="text-sm font-semibold text-slate-900">
                {localFilters.city || 'All Cities'}
              </Text>
              <ChevronRight size={18} color="#64748b" />
            </TouchableOpacity>

            <LocationPickerModal
              visible={showLocationPicker}
              onClose={() => setShowLocationPicker(false)}
              selectedCity={localFilters.city || 'All Cities'}
              onSelectCity={(city) => setLocalFilters({ ...localFilters, city })}
              cities={choices.cities}
            />
          </View>

          <View key={revision}>
            <Choices title="Listing Type" values={['All', ...choices.listing]} selected={f.listingType ?? 'All'}
              onSelect={listingType => update({ listingType })} />
            <Choices title="Property Type" values={['All', ...choices.types]} selected={f.propertyType}
              onSelect={propertyType => update({ propertyType })} />
            <Range title={f.listingType === 'Rent' ? 'Monthly Rent (₹)' : f.listingType === 'Sale' ? 'Sale Price (₹)' : 'Sale Price or Monthly Rent (₹)'}
              low={f.minRent} high={f.maxRent} onChange={(minRent, maxRent) => update({ minRent, maxRent })} />
            {choices.deposit && (
              <Range title="Deposit (₹)" low={f.minDeposit} high={f.maxDeposit}
                onChange={(minDeposit, maxDeposit) => update({ minDeposit, maxDeposit })} />
            )}
            <Choices title="Bedrooms (BHK)" values={['Any', ...choices.bhk]} selected={f.bhk?.toString() ?? 'Any'}
              onSelect={v => update({ bhk: v === 'Any' ? null : Number(v) })} />
            <Choices title="Bathrooms" values={['Any', ...choices.baths]} selected={f.bathrooms?.toString() ?? 'Any'}
              onSelect={v => update({ bathrooms: v === 'Any' ? null : Number(v) })} />
            <Choices title="Area Unit" values={choices.units} selected={f.areaUnit ?? 'sq ft'}
              onSelect={areaUnit => update({ areaUnit })} />
            <Range title={'Area (' + (f.areaUnit ?? 'sq ft') + ')'} low={f.minArea} high={f.maxArea}
              onChange={(minArea, maxArea) => update({ minArea, maxArea })} />
            <Choices title="Furnishing" values={['All', ...choices.furnishing]} selected={f.furnishing}
              onSelect={furnishing => update({ furnishing })} />
            <Choices title="Amenities · Must have all selected" values={choices.amenities} selected={f.selectedAmenities}
              onSelect={item => update({ selectedAmenities: f.selectedAmenities.includes(item)
                ? f.selectedAmenities.filter(a => a !== item) : [...f.selectedAmenities, item] })} />
            <Choices title="Listed By" values={['All', ...choices.providers]} selected={f.providerType ?? 'All'}
              onSelect={providerType => update({ providerType })} />
            <Choices title="Listing Features"
              values={[...(choices.verified ? ['Verified provider'] : []), ...(choices.video ? ['Video tour'] : [])]}
              selected={[f.verifiedOnly ? 'Verified provider' : '', f.videoOnly ? 'Video tour' : '']}
              onSelect={item => update(item === 'Video tour' ? { videoOnly: !f.videoOnly } : { verifiedOnly: !f.verifiedOnly })} />
            {choices.details.length > 0 && (
              <TouchableOpacity onPress={() => setMore(!more)} className="py-4 border-t border-slate-200">
                <Text className="font-bold text-slate-900">
                  {more ? 'Hide property details' : 'More property details'} ({Object.keys(f.details ?? {}).length} selected)
                </Text>
              </TouchableOpacity>
            )}
            {more && choices.details.map(({ key, values }) => (
              <Choices key={key} title={DETAIL_LABELS[key] || key.replace(/_/g, ' ')}
                values={values} selected={f.details?.[key]}
                onSelect={value => {
                  const details = { ...f.details };
                  if (details[key] === value) delete details[key];
                  else details[key] = value;
                  update({ details });
                }} />
            ))}
          </View>
        </ScrollView>

        {/* Fixed Bottom Action Footer (Flush to Screen Bottom) */}
        <View
          style={{ paddingBottom: bottomInset }}
          className="pt-3 px-5 bg-white border-t border-slate-100 shadow-2xl"
        >
          <TouchableOpacity
            disabled={invalid}
            onPress={handleApply}
            activeOpacity={0.88}
            className="w-full bg-slate-950 py-4 rounded-full items-center justify-center shadow-md active:opacity-90"
          >
            <Text className="text-white text-base font-bold">
              {invalid ? 'Minimum exceeds maximum' : <>Show {matchingCount.toLocaleString('en-IN')} {matchingCount === 1 ? 'Property' : 'Properties'}</>}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
