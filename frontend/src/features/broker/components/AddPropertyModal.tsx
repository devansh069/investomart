import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ImagePlus, Trash2 } from 'lucide-react-native';
import { loadPropertyOptions, PropertyPicker, type Option } from './PropertyPicker';
import { ApiError } from '../../../core/api/client';
import type { FurnishingType, ListingType, PropertyType } from '../../../types';

type SavedPhoto = { uri: string; key: string };
export type ListingEditDraft = {
  id: string; version: number; note: string; listing_type: ListingType;
  category: Option; city: Option; locality: Option; project: Option | null;
  unit: string; furnishing: FurnishingType; phone: string;
  details: Record<string, string>; flags: Record<string, boolean>;
  amenities: number[]; photos: SavedPhoto[];
} & Record<'projectName' | 'developer' | 'configuration' | 'title' | 'price' | 'bedrooms' |
  'bathrooms' | 'area' | 'deposit' | 'description', string | number | null>;

export type PropertyImageDraft = NewPhoto | SavedPhoto;
type NewPhoto = {
  uri: string;
  filename: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
};

export type PropertyListingDraft = Record<string, string | number | boolean | string[] | number[] | PropertyImageDraft[] | undefined> & {
  title: string;
  listing_type: ListingType;
  property_type: PropertyType;
  city: string;
  location: string;
  price: number;
  images: PropertyImageDraft[];
};

interface AddPropertyModalProps {
  edit?: ListingEditDraft;
  contactPhone: string;
  visible: boolean;
  onClose: () => void;
  onAddProperty: (property: PropertyListingDraft) => Promise<void> | void;
}

type StepKey = 1 | 2 | 3 | 4;
type ExtraField = { key: string; label: string; numeric?: boolean; multiline?: boolean; placeholder?: string };

// Provider-editable legacy website fields. Approval, SEO, boost, subscription and
// analytics fields are system-controlled and therefore intentionally absent.
const detailFields: ExtraField[] = [
  { key: 'balconies', label: 'Balconies', numeric: true },
  { key: 'unit_size', label: 'Unit size (in selected area unit)', numeric: true },
  { key: 'address', label: 'Complete address' },
  { key: 'sub_type', label: 'Property sub-type' },
  { key: 'floor_number', label: 'Floor number' },
  { key: 'total_floors', label: 'Total floors' },
  { key: 'facing', label: 'Facing' },
  { key: 'overlooking', label: 'Overlooking' },
  { key: 'flat_view', label: 'Flat view' },
  { key: 'property_age', label: 'Property age' },
  { key: 'transaction_type', label: 'Transaction type', placeholder: 'New Property / Resale' },
  { key: 'possession_status', label: 'Possession status', placeholder: 'Ready To Move / Under Construction' },
  { key: 'possession_date', label: 'Possession date', placeholder: 'YYYY-MM-DD' },
  { key: 'completion_date', label: 'Completion date', placeholder: 'YYYY-MM-DD' },
  { key: 'available_from_month', label: 'Available from month' },
  { key: 'price_unit', label: 'Price unit', placeholder: 'Total Price / Per month' },
  { key: 'plan', label: 'Purchase / rental plan' },
  { key: 'average_price', label: 'Average price (₹)', numeric: true },
  { key: 'broker_excuse', label: 'Broker instructions' },
  { key: 'price_per_unit', label: 'Price per unit' },
  { key: 'price_breakup', label: 'Price breakup' },
  { key: 'booking_amount', label: 'Booking amount' },
  { key: 'maintenance', label: 'Maintenance charge' },
  { key: 'unit_number', label: 'Unit / flat number' },
  { key: 'super_area', label: 'Super area' },
  { key: 'project_area', label: 'Project area' },
  { key: 'total_units', label: 'Total units' },
  { key: 'total_towers', label: 'Total towers' },
  { key: 'car_parking', label: 'Number of car parks', numeric: true },
  { key: 'parking', label: 'Parking details' },
  { key: 'flooring', label: 'Flooring' },
  { key: 'type_of_ownership', label: 'Type of ownership', placeholder: 'Freehold / Leasehold' },
  { key: 'additional_rooms', label: 'Additional rooms' },
  { key: 'pooja_rooms', label: 'Pooja room' },
  { key: 'study_rooms', label: 'Study room' },
  { key: 'servant_rooms', label: 'Servant room' },
  { key: 'other_rooms', label: 'Other rooms' },
  { key: 'water_availability', label: 'Water availability' },
  { key: 'status_of_electricity', label: 'Electricity status' },
  { key: 'landmarks', label: 'Landmarks' },
  { key: 'nearby_bus', label: 'Nearby bus stop' },
  { key: 'nearby_railway', label: 'Nearby railway / metro' },
  { key: 'nearby_atm', label: 'Nearby ATM' },
  { key: 'nearby_school', label: 'Nearby school' },
  { key: 'nearby_hospital', label: 'Nearby hospital' },
  { key: 'map_location', label: 'Map location / map URL' },
  { key: 'video_link', label: 'Video URL' },
  { key: 'other_features', label: 'Other features', multiline: true },
  { key: 'rent_details', label: 'Rent details', multiline: true },
];

const groups = [
  ['Layout and location', 'balconies'],
  ['Possession and availability', 'property_age'],
  ['Pricing and charges', 'price_unit'],
  ['Building and parking', 'unit_number'],
  ['Rooms and utilities', 'additional_rooms'],
  ['Nearby places and media', 'landmarks'],
].map(([title, start], index, all) => ({
  title,
  fields: detailFields.slice(detailFields.findIndex(field => field.key === start),
    index + 1 < all.length ? detailFields.findIndex(field => field.key === all[index + 1][1]) : undefined),
}));

const booleanFields = [
  ['reserved_parking', 'Reserved parking'], ['visitor_parking', 'Visitor parking'], ['garden', 'Garden'],
  ['swimming', 'Swimming pool'], ['power_backup', 'Power backup'], ['lift', 'Lift'],
  ['club', 'Club house'], ['security', 'Security'], ['gym', 'Gym'],
] as const;

const initialDetails = Object.fromEntries(detailFields.map(({ key }) => [key, ''])) as Record<string, string>;

export const AddPropertyModal: React.FC<AddPropertyModalProps> = ({ edit, contactPhone, visible, onClose, onAddProperty }) => {
  const [currentStep, setCurrentStep] = useState<StepKey>(1);
  const [masters, setMasters] = useState<Awaited<ReturnType<typeof loadPropertyOptions>>>();
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [category, setCategory] = useState<Option | undefined>(edit?.category ?? undefined);
  const [city, setCity] = useState<Option | undefined>(edit?.city ?? undefined);
  const [locality, setLocality] = useState<Option | undefined>(edit?.locality ?? undefined);
  const [project, setProject] = useState<Option | undefined>(edit?.project ?? undefined);
  const [projectName, setProjectName] = useState(String(edit?.projectName ?? ''));
  const [developer, setDeveloper] = useState(String(edit?.developer ?? ''));
  const [phone, setPhone] = useState(edit?.phone || contactPhone);
  const [unit, setUnit] = useState<Option>();
  const [configuration, setConfiguration] = useState(String(edit?.configuration ?? ''));
  const [expanded, setExpanded] = useState<string>(groups[0].title);
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    loadPropertyOptions().then(data => {
      if (cancelled) return;
      setMasters(data);
      setUnit(data.units.find(item => item.name === (edit?.unit || 'Sq.ft.')) ?? data.units[0]);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [retry]);
  const [listingType, setListingType] = useState<ListingType>(edit?.listing_type ?? 'Rent');
  const [title, setTitle] = useState(String(edit?.title ?? ''));
  const [price, setPrice] = useState(String(edit?.price ?? ''));
  const [bedrooms, setBedrooms] = useState(String(edit?.bedrooms ?? ''));
  const [bathrooms, setBathrooms] = useState(String(edit?.bathrooms ?? ''));
  const [area, setArea] = useState(String(edit?.area ?? ''));
  const [furnishing, setFurnishing] = useState<FurnishingType>(edit?.furnishing || '');
  const [deposit, setDeposit] = useState(String(edit?.deposit ?? ''));
  const [description, setDescription] = useState(String(edit?.description ?? ''));
  const [amenities, setAmenities] = useState<number[]>(edit?.amenities ?? []);
  const [flags, setFlags] = useState<Record<string, boolean>>(edit?.flags ?? {});
  const [details, setDetails] = useState<Record<string, string>>({ ...initialDetails, ...edit?.details });
  const [images, setImages] = useState<PropertyImageDraft[]>(edit?.photos ?? []);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const residential = category?.type === '1' && !/plot|land|mixed/i.test(category.name);
  const resetAndClose = () => { if (!isSubmitting) onClose(); };
  const numberValue = (value: string) => {
    const cleaned = value.replace(/,/g, '').trim();
    return /^\d+(?:\.\d+)?$/.test(cleaned) ? Number(cleaned) : NaN;
  };
  const invalidDetail = (key: string, message: string) => {
    setExpanded(groups.find(group => group.fields.some(field => field.key === key))?.title ?? '');
    return message;
  };
  const validate = (step: StepKey): string | undefined => {
    if (step === 1) {
      if (!category || !city || !locality) return 'Select a category, city and locality.';
      if (title.trim().length < 3) return 'Enter a property title of at least 3 characters.';
      if (!/^\+?\d{10,15}$/.test(phone.trim())) return 'Enter a valid contact phone number.';
      if (!(numberValue(price) >= 1 && numberValue(price) <= 999999999999)) return 'Enter a valid price in rupees.';
      if (!unit || !(numberValue(area) > 0 && numberValue(area) <= 9999999999)) return 'Enter the area and select its unit.';
      if (bedrooms && !/^\d{1,2}(?:\.5)?(?:\s*BHK)?$/i.test(bedrooms.trim())) return 'Enter BHK as a number, such as 2 or 2.5. Use Configuration for other layouts.';
      if (residential && !bedrooms.trim() && !configuration.trim()) return 'Enter the BHK or configuration for this home.';
      if (bathrooms && !/^\d{1,2}$/.test(bathrooms)) return 'Bathrooms must be a whole number from 0 to 99.';
    }
    if (step === 2) {
      if (String(numberValue(details.unit_size || area)).length > 10) return invalidDetail('unit_size', 'Unit size must fit in 10 characters.');
      if (details.average_price && !Number.isFinite(numberValue(details.average_price))) return invalidDetail('average_price', 'Enter a valid average price.');
      if (deposit && !(numberValue(deposit) >= 0 && Number.isFinite(numberValue(deposit)))) return 'Enter a valid deposit.';
      for (const key of ['balconies', 'car_parking']) {
        if (details[key] && !/^\d{1,2}$/.test(details[key])) return invalidDetail(key, 'Balconies and car parks must be whole numbers from 0 to 99.');
      }
      for (const key of ['completion_date', 'possession_date']) {
        const date = details[key].trim();
        if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date)) return invalidDetail(key, 'Enter a valid calendar date as YYYY-MM-DD.');
      }
      if (details.unit_size && !(numberValue(details.unit_size) > 0 && numberValue(details.unit_size) <= 9999999999)) return invalidDetail('unit_size', 'Enter a valid unit size.');
      if (details.video_link && !/^https?:\/\/\S+$/i.test(details.video_link.trim())) return invalidDetail('video_link', 'Enter a valid video URL starting with https:// or http://.');
    }
    if (step === 3 && !images.length) return 'Select at least one property photo.';
  };

  const goTo = (target: StepKey) => {
    if (isSubmitting) return;
    for (const step of [1, 2, 3] as const) {
      if (step >= target) break;
      const problem = validate(step);
      if (problem) {
        setCurrentStep(step);
        Alert.alert('Check property details', problem);
        return false;
      }
    }
    setCurrentStep(target);
    return true;
  };

  const updateDetail = (key: string, value: string) => setDetails((current) => ({ ...current, [key]: value }));
  const toggleAmenity = (amenity: number) => setAmenities((current) => current.includes(amenity) ? current.filter((value) => value !== amenity) : [...current, amenity]);
  const toggleFlag = (key: string) => setFlags((current) => ({ ...current, [key]: !current[key] }));

  const normalizeImage = (asset: ImagePicker.ImagePickerAsset): PropertyImageDraft | null => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(asset.mimeType ?? '')) {
      Alert.alert('Unsupported image', 'Use a JPEG, PNG or WebP property image.');
      return null;
    }
    const contentType = asset.mimeType as NewPhoto['contentType'];
    const sizeBytes = asset.fileSize ?? 0;
    if (!asset.uri || sizeBytes > 10 * 1024 * 1024) {
      Alert.alert('Image too large', 'Each property image must be 10 MB or smaller.');
      return null;
    }
    const extension = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
    const filename = `property-${Date.now()}.${extension}`;
    return { uri: asset.uri, filename, contentType, sizeBytes: Math.max(1, sizeBytes) };
  };

  const addFromLibrary = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: Math.max(1, 7 - images.length), quality: 0.8 });
    if (result.canceled) return;
    const selected = result.assets.map(normalizeImage).filter((item): item is PropertyImageDraft => item !== null);
    setImages((current) => [...current, ...selected].slice(0, 7));
  };

  const addFromCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Camera permission required', 'Allow camera access to photograph this property.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled) return;
    const selected = normalizeImage(result.assets[0]);
    if (selected) setImages((current) => [...current, selected].slice(0, 7));
  };

  const chooseImage = () => Alert.alert('Add property photo', 'Select the source for a real property photo.', [
    { text: 'Camera', onPress: () => void addFromCamera() },
    { text: 'Photo library', onPress: () => void addFromLibrary() },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const publish = async () => {
    if (!goTo(4) || !category || !city || !locality || !unit) return;
    setIsSubmitting(true);
    try {
      const extra = Object.fromEntries(Object.entries(details).filter(([, value]) => value.trim())
        .map(([key, value]) => [key, key === 'unit_size' ? numberValue(value) : value.trim()]));
      await onAddProperty({
        ...extra, ...flags, images, review_version: edit?.version, title: title.trim(), listing_type: listingType,
        category_id: category.id, property_type: category.name, city_id: city.id, city: city.name,
        locality_id: locality.id, location: locality.name, contact_phone: phone.trim(),
        parent_project_id: project?.id, project_name: project?.name || projectName.trim() || undefined,
        developer: project ? undefined : developer.trim() || undefined,
        price: numberValue(price), bedrooms: bedrooms.trim() || undefined,
        configuration: configuration.trim() || bedrooms.trim() || undefined,
        bathrooms: bathrooms ? Number(bathrooms) : undefined, area: numberValue(area),
        area_unit: unit.name, furnishing: furnishing || undefined,
        deposit: deposit ? numberValue(deposit) : undefined,
        description: description.trim() || undefined, amenity_ids: amenities,
      });
      Alert.alert('Property submitted', 'Your property has been sent for admin approval.');
      onClose();
    } catch (error) {
      const validationMessage = error instanceof ApiError
        ? Object.values(error.body?.errors ?? {}).flat()[0]
        : undefined;
      Alert.alert('Unable to submit property', validationMessage || (error instanceof Error ? error.message : 'Please try again.'));
      setIsSubmitting(false);
    }
  };

  return <Modal visible={visible} animationType="slide" onRequestClose={resetAndClose}>
    <SafeAreaView className="flex-1 bg-white" edges={['top', 'bottom']}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <View className="px-5 py-3 flex-row items-center border-b border-slate-100"><TouchableOpacity disabled={isSubmitting} onPress={currentStep === 1 ? resetAndClose : () => setCurrentStep((value) => (value - 1) as StepKey)} className="w-10 h-10 rounded-full bg-slate-100 items-center justify-center"><ArrowLeft size={18} color="#0f172a" /></TouchableOpacity><Text className="flex-1 text-center text-lg font-bold text-slate-900">{edit ? 'Edit Property' : 'Add New Property'}</Text><View className="w-10" /></View>
      <View className="px-5 py-3 flex-row justify-between border-b border-slate-100">{(['Basic', 'Details', 'Photos', 'Review'] as const).map((label, index) => <TouchableOpacity key={label} onPress={() => goTo((index + 1) as StepKey)} className="items-center"><View className={`w-6 h-6 rounded-full items-center justify-center ${currentStep === index + 1 ? 'bg-slate-950' : 'bg-slate-200'}`}><Text className={`text-xs font-bold ${currentStep === index + 1 ? 'text-white' : 'text-slate-600'}`}>{index + 1}</Text></View><Text className={`text-[10px] mt-1 ${currentStep === index + 1 ? 'font-bold text-slate-950' : 'text-slate-400'}`}>{label}</Text></TouchableOpacity>)}</View>
      <ScrollView key={currentStep} className="flex-1 px-5 pt-4" contentContainerStyle={{ paddingBottom: 112 }} keyboardShouldPersistTaps="handled">
        {currentStep === 1 && <>
          {edit && <Text className="bg-amber-50 p-4 rounded-xl mb-4 text-amber-900">Requested edits — {edit.note}</Text>}
          <Text className="text-xs text-slate-500 mb-4">Fields marked * are required.</Text>
          {!masters && <TouchableOpacity disabled={!failed} onPress={() => setRetry(n => n + 1)} className="mb-4 p-4 bg-slate-100 rounded-xl">
            <Text>{failed ? 'Could not load property options. Tap to retry.' : 'Loading property options…'}</Text>
          </TouchableOpacity>}
          <Text className="text-xs font-semibold text-slate-700 mb-2">Listing type *</Text>
          <View className="flex-row gap-3 mb-4">
            {(['Rent', 'Sale'] as const).map(type => <Choice key={type} label={type} selected={type === listingType} onPress={() => setListingType(type)} />)}
          </View>
          <PropertyPicker label="Property type *" options={masters?.categories} selected={category} onSelect={setCategory} />
          <Field label="Property title *" value={title} onChangeText={setTitle} maxLength={100} />
          <PropertyPicker label="City *" options={masters?.cities} selected={city} onSelect={value => {
            if (value?.id === city?.id) return;
            setCity(value); setLocality(undefined); setProject(undefined); setProjectName(''); setDeveloper('');
          }} />
          <PropertyPicker label="Locality *" source="localities" cityId={city?.id} selected={locality} onSelect={setLocality} />
          <PropertyPicker label="Project / Society" source="projects" cityId={city?.id} selected={project} onSelect={setProject} />
          {!project && <>
            <Field label="Unlisted project or society" value={projectName} onChangeText={setProjectName} />
            <Field label="Project developer" value={developer} onChangeText={setDeveloper} maxLength={100} />
          </>}
          <Field label="Listing contact number *" value={phone} onChangeText={setPhone} maxLength={20} />
          <Field label={listingType === 'Sale' ? 'Sale price (₹) *' : 'Monthly rent (₹) *'} value={price} onChangeText={setPrice} numeric />
          <View className="flex-row gap-3">
            <View className="flex-1"><Field label="Area *" value={area} onChangeText={setArea} numeric /></View>
            <View className="flex-1"><PropertyPicker label="Area unit *" options={masters?.units} selected={unit} onSelect={setUnit} /></View>
          </View>
          <Field label={residential ? 'BHK or configuration *' : 'BHK'} value={bedrooms} onChangeText={setBedrooms} placeholder="e.g. 2.5" maxLength={10} />
          <Field label="Configuration" value={configuration} onChangeText={setConfiguration} placeholder="e.g. 2 BHK + study" maxLength={30} />
          <Field label="Bathrooms" value={bathrooms} onChangeText={setBathrooms} numeric />
          <Field label="Full description" value={description} onChangeText={setDescription} multiline />
        </>}
        {currentStep === 2 && <>
          <Text className="text-base font-bold text-slate-900 mb-3">Property details</Text>
          <Text className="text-xs font-semibold text-slate-700 mb-2">Furnishing</Text>
          <View className="flex-row flex-wrap gap-2 mb-4">
            {['Fully Furnished', 'Semi-Furnished', 'Unfurnished'].map(value =>
              <Choice key={value} label={value} selected={furnishing === value} onPress={() => setFurnishing(value === furnishing ? '' : value)} />)}
          </View>
          <Field label="Security deposit (₹)" value={deposit} onChangeText={setDeposit} numeric />
          {groups.map(({ title: group, fields }) => (
            <View className="mb-3" key={group}>
              <TouchableOpacity className="flex-row items-center justify-between rounded-xl p-4 bg-slate-100 mb-2"
                onPress={() => setExpanded(expanded === group ? '' : group)}>
                <Text className="font-semibold text-slate-900">{group} ({fields.filter(field => details[field.key]).length})</Text>
                <Text>{expanded === group ? '−' : '+'}</Text>
              </TouchableOpacity>
              {expanded === group && fields.map(field => <Field key={field.key} label={field.label} numeric={field.numeric} multiline={field.multiline} placeholder={field.placeholder} value={details[field.key]}
                maxLength={['property_age', 'maintenance', 'price_unit', 'sub_type', 'facing', 'plan'].includes(field.key) ? 100 : undefined}
                onChangeText={value => updateDetail(field.key, value)} />)}
            </View>
          ))}
          <Text className="text-sm font-bold text-slate-900 mb-2">Facilities</Text>
          <View className="flex-row flex-wrap gap-2 mb-4">
            {booleanFields.map(([key, label]) => <Choice key={key} label={label} selected={!!flags[key]} onPress={() => toggleFlag(key)} />)}
          </View>
          <Text className="text-sm font-bold text-slate-900 mb-2">Amenities</Text>
          <View className="flex-row flex-wrap gap-2">
            {masters?.amenities.map(item => <Choice key={item.id} label={item.name} selected={amenities.includes(item.id)} onPress={() => toggleAmenity(item.id)} />)}
          </View>
        </>}
        {currentStep === 3 && <><Text className="text-base font-bold text-slate-900 mb-1">Real property photos</Text><Text className="text-xs text-slate-500 mb-4">Select up to seven JPEG, PNG or WebP images. The first photo is the cover. Each image must be 10 MB or smaller.</Text><View className="flex-row flex-wrap gap-3">{images.map((image, index) => <View key={`${image.uri}-${index}`} className="w-[30%] aspect-square rounded-xl overflow-hidden border border-slate-200"><PropertyPhoto source={{ uri: image.uri }} className="w-full h-full" /><TouchableOpacity onPress={() => setImages((current) => current.filter((_, imageIndex) => imageIndex !== index))} className="absolute top-1 right-1 bg-white rounded-full p-1"><Trash2 size={14} color="#dc2626" /></TouchableOpacity>{index === 0 && <View className="absolute bottom-0 left-0 right-0 bg-black/60 py-1"><Text className="text-[9px] font-bold text-white text-center">COVER</Text></View>}</View>)}</View>{images.length < 7 && <TouchableOpacity onPress={chooseImage} className="mt-4 h-32 rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-50 items-center justify-center"><ImagePlus size={25} color="#059669" /><Text className="mt-2 text-sm font-bold text-emerald-800">Add real property photos</Text></TouchableOpacity>}</>}
        {currentStep === 4 && <>
          <Text className="text-base font-bold text-slate-900 mb-3">Review property listing</Text>
          {images[0] && <PropertyPhoto source={{ uri: images[0].uri }} className="w-full h-48 rounded-2xl mb-3" resizeMode="cover" />}
          <View className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
            <Text className="text-lg font-bold text-slate-950">{title}</Text>
            <Text className="text-sm text-slate-500 mt-1">{locality?.name}, {city?.name}</Text>
            <Text className="text-base font-black text-emerald-600 mt-3">₹{numberValue(price).toLocaleString('en-IN')} · {listingType}</Text>
            <Text className="text-xs text-slate-600 mt-2">{category?.name} · {area} {unit?.name}</Text>
            <Text className="text-xs text-slate-500 mt-3">{images.length} photos · Pending approval after submission</Text>
          </View>
          {[
            ['Project', project?.name || projectName], ['Developer', project ? '' : developer],
            ['Contact', phone], ['BHK', bedrooms], ['Configuration', configuration], ['Bathrooms', bathrooms],
            ['Furnishing', furnishing], ['Security deposit', deposit], ['Description', description],
            ...detailFields.map(field => [field.label, details[field.key]]),
            ['Facilities', booleanFields.filter(([key]) => flags[key]).map(([, label]) => label).join(', ')],
            ['Amenities', masters?.amenities.filter(item => amenities.includes(item.id)).map(item => item.name).join(', ')],
          ].map(([label, value]) => value ? (
            <View key={label} className="py-3 border-b border-slate-100">
              <Text className="text-xs text-slate-500">{label}</Text>
              <Text className="text-sm text-slate-900 mt-1">{value}</Text>
            </View>
          ) : null)}
        </>}
      </ScrollView>
      <View className="absolute bottom-0 left-0 right-0 bg-white border-t border-slate-100 p-5">{currentStep < 4 ? <TouchableOpacity onPress={() => goTo((currentStep + 1) as StepKey)} className="bg-slate-950 py-4 rounded-full flex-row items-center justify-center"><Text className="text-white font-bold">Next</Text><ArrowRight size={17} color="#fff" className="ml-2" /></TouchableOpacity> : <TouchableOpacity disabled={isSubmitting} onPress={publish} className={`py-4 rounded-full flex-row items-center justify-center ${isSubmitting ? 'bg-slate-400' : 'bg-emerald-600'}`}><CheckCircle2 size={17} color="#fff" /><Text className="ml-2 text-white font-bold">{isSubmitting ? 'Uploading photos…' : edit ? 'Resubmit for approval' : 'Submit for approval'}</Text></TouchableOpacity>}</View>
    </KeyboardAvoidingView></SafeAreaView>
  </Modal>;
};

const Field = ({ label, value, onChangeText, numeric, multiline, placeholder, maxLength }: { maxLength?: number; label: string; value: string; onChangeText: (value: string) => void; numeric?: boolean; multiline?: boolean; placeholder?: string }) => <View className="mb-3"><Text className="text-xs font-semibold text-slate-700 mb-1">{label}</Text><TextInput accessibilityLabel={label} maxLength={maxLength ?? (multiline ? 10000 : 255)} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#94a3b8" keyboardType={numeric ? 'decimal-pad' : 'default'} multiline={multiline} className={`border border-slate-200 bg-slate-50 rounded-xl px-3 py-3 text-sm text-slate-900 ${multiline ? 'min-h-24' : ''}`} /></View>;
const Choice = ({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) => <TouchableOpacity onPress={onPress} className={`px-3 py-2 rounded-xl border flex-row items-center ${selected ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>{selected && <Check size={12} color="#059669" />}<Text className={`text-xs ml-1 ${selected ? 'font-bold text-emerald-800' : 'text-slate-700'}`}>{label}</Text></TouchableOpacity>;
