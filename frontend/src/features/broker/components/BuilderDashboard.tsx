import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import { ReviewFeedback } from './ReviewFeedback';
import React from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert, useWindowDimensions } from 'react-native';
import { Property, Inquiry } from '../../../types';
import type { ProviderListingStatusAction } from '../../../core/api/investormart';
import { PlanArtwork } from './PlanArtwork';
import Svg, { Defs, Ellipse, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ClipboardList, ChartPie, House, UsersRound, ChartNoAxesColumnIncreasing, MessageCircleQuestion, ArrowUp, Gift, ArrowRight, Plus, Eye, CheckCircle2, MessageSquare, Trash2, BedDouble, MapPin, Crown } from 'lucide-react-native';

function DashboardBackdrop() {
  return (
    <View pointerEvents="none" style={{position: 'absolute', top: 0, left: 0, right: 0, height: 390}}>
      <Svg width="100%" height="100%" viewBox="0 0 400 390" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="lavender" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop stopColor="#dfddff" />
            <Stop offset=".3" stopColor="#f6f5ff" />
            <Stop offset=".65" stopColor="#eeedff" />
            <Stop offset="1" stopColor="#f8fafc" />
          </LinearGradient>
        </Defs>
        <Rect width="400" height="390" fill="url(#lavender)" />
        <Ellipse cx="374" cy="-58" rx="139" ry="137" fill="#c9c4ff" opacity=".38" />
        <Ellipse cx="388" cy="-58" rx="107" ry="108" fill="#ada3ff" opacity=".38" />
        <Ellipse cx="394" cy="-48" rx="62" ry="70" fill="#8675ff" opacity=".48" />
      </Svg>
    </View>
  );
}

interface BuilderDashboardProps {
  bell: React.ReactNode;
  properties: Property[];
  inquiries: Inquiry[];
  onEditProperty: (property: Property) => void;
  onOpenAddModal: () => void;
  onSelectProperty: (property: Property) => void;
  onDeleteProperty: (id: string) => void;
  onChangeStatus: (id: string, action: ProviderListingStatusAction) => void;
  builderName: string;
  listingCapacity?: number;
  onManage: () => void;
}

export const BuilderDashboard: React.FC<BuilderDashboardProps> = ({
  bell, properties,
  inquiries,
  onEditProperty,
  onOpenAddModal,
  onSelectProperty,
  onDeleteProperty,
  onChangeStatus,
  builderName,
  listingCapacity = 10, onManage,
}) => {
  const totalListings = properties.length;
  const activeListings = properties.filter((p) => p.status === 'ACTIVE').length;
  const pausedListings = properties.filter((p) => p.status === 'PAUSED' || p.status === 'EXPIRED' || p.status === 'PLAN_HOLD').length;
  const totalInquiries = inquiries.filter(i => i.purpose !== 'message').length;
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 350;
  const wide = width / fontScale >= 520;
  const stacked = width / fontScale < 285;
  const rentals = properties.filter(p => p.listingType === 'Rent');
  const rented = rentals.filter(p => p.status === 'RENTED').length;
  const leads = inquiries.filter(i => i.purpose !== 'message' && i.status === 'NEW').length;
  const metrics = [
    { label: 'Total Listed', value: totalListings, caption: activeListings + ' Active', Icon: ClipboardList, Art: House },
    { label: 'Inquiries', value: totalInquiries, caption: leads + (wide ? ' to follow up' : ' new'), Icon: MessageCircleQuestion, Art: UsersRound },
    { label: 'Occupancy', value: rentals.length ? Math.round(rented * 100 / rentals.length) + '%' : '—', caption: rented + ' rented', Icon: ChartPie, Art: ChartNoAxesColumnIncreasing },
  ];
  const availableSlots = Math.max(0, listingCapacity - activeListings);
  const listingAction = (property: Property): { label: string; action: ProviderListingStatusAction; message: string } | null => {
    if (property.status === 'ACTIVE') {
      return { label: 'Deactivate', action: 'paused', message: 'This property will be hidden from clients until you restore it.' };
    }
    if (property.delisted || property.status === 'EXPIRED' || property.status === 'PLAN_HOLD') {
      return { label: 'List again', action: 'restore', message: 'Use an available slot or view premium plans.' };
    }
    if (property.status === 'PAUSED' || property.status === 'ARCHIVED') {
      return { label: 'Restore', action: 'restore', message: 'This property will be sent for admin approval before it becomes live.' };
    }
    return null;
  };

  return (
    <View className="flex-1 bg-slate-50">
      <DashboardBackdrop />
      <FlatList
      contentContainerStyle={{paddingHorizontal: 14, paddingTop: 18}}
      showsVerticalScrollIndicator={false}
      data={properties}
      keyExtractor={(item) => item.id}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={5}
      ListHeaderComponent={
        <>
          <View className="flex-row items-center mb-5">
            <View className="flex-1 mr-2">
              <Text adjustsFontSizeToFit numberOfLines={1} className="text-[21px] font-black tracking-tight text-[#141139]">Builder Dashboard</Text>
              <Text numberOfLines={1} className="text-sm font-medium text-slate-500 mt-1">{builderName} 👋</Text>
            </View>
            {bell}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add Property"
              onPress={onOpenAddModal} activeOpacity={0.85}
              className="ml-2 bg-black h-11 px-3 rounded-full flex-row items-center">
              <Plus size={18} color="#ffffff" />
              {!compact && <Text className="text-white text-xs font-bold ml-1">Add Property</Text>}
            </TouchableOpacity>
          </View>

          <View style={{flexDirection: stacked ? 'column' : 'row', gap: wide ? 12 : 7, marginBottom: 20}}>
            {metrics.map(({ label, value, caption, Icon, Art }) => (
              <View key={label} style={{
                flex: stacked ? undefined : 1, padding: wide ? 14 : 10,
                backgroundColor: '#fefeff', borderRadius: wide ? 22 : 17,
                borderWidth: 1, borderColor: '#e7e5fa',
                shadowColor: '#4934c8', shadowOffset: {width: 0, height: 6},
                shadowRadius: 10, shadowOpacity: 0.09, elevation: 3,
              }}>
                <View pointerEvents="none" style={{position:'absolute', right: 4, bottom: 10}}>
                  <Art size={wide ? 48 : 35} color="#eeecff" fill={Art === ChartNoAxesColumnIncreasing ? 'none' : '#eeecff'} strokeWidth={3}/>
                </View>
                <View style={{flexDirection: wide || stacked ? 'row' : 'column', gap: 7}}>
                  <View style={{width: wide ? 36 : 30, height: wide ? 36 : 30, borderRadius: 10,
                    backgroundColor: '#e3dfff', alignItems: 'center', justifyContent: 'center'}}>
                    <Icon size={wide ? 22 : 18} color="#421ed0" strokeWidth={2.5}/>
                  </View>
                  <View style={{flexShrink: 1}}>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize: wide ? 14 : 12, fontWeight: '600', color: '#555579'}}>{label}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize: wide ? 32 : 26, fontWeight:'900',
                      color: Icon === ChartPie ? '#087853' : '#131039', marginVertical: 3}}>{value}</Text>
                  </View>
                </View>
                <View style={{alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', borderRadius: 18,
                  backgroundColor: Icon === MessageCircleQuestion ? '#e8e3ff' : '#daf8ef', paddingHorizontal: 7, paddingVertical: 4, marginTop: 3}}>
                  {Icon === ClipboardList && <ArrowUp size={12} color="#087853" strokeWidth={3}/>}
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{flexShrink: 1, fontSize: wide ? 12 : 10,
                    fontWeight: '700', color: Icon === MessageCircleQuestion ? '#4022af' : '#087853'}}>{caption}</Text>
                </View>
              </View>
            ))}
          </View>

          <TouchableOpacity accessibilityRole="button" onPress={onManage} activeOpacity={0.9}
            className="bg-navy-900 rounded-3xl p-4 mb-6 overflow-hidden">
            <View pointerEvents="none" accessible={false} style={{position:'absolute', right:0, bottom:0, width:'37%', height:'100%', maxWidth:210}}>
              <PlanArtwork />
            </View>
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1">
                <View className="bg-amber-300/15 w-8 h-8 rounded-xl items-center justify-center">
                  <Crown size={18} color="#fcd34d" fill="#fcd34d" />
                </View>
                <Text className="ml-2 text-base font-bold text-amber-300">{listingCapacity === 10 ? 'Free tier' : 'Premium ' + listingCapacity}</Text>
              </View>
              <Text className="text-xs font-semibold rounded-full overflow-hidden bg-white/10 text-white px-3 py-1.5">{availableSlots} available</Text>
            </View>
            <View style={{width:'68%'}}>
              <Text className="mt-3 font-black text-white text-xl" adjustsFontSizeToFit numberOfLines={1}>{activeListings} / {listingCapacity} active listings</Text>
              <View className="h-2 mt-2.5 rounded-full bg-slate-700 overflow-hidden">
                <View className="h-full rounded-full bg-amber-300" style={{width: `${Math.min(100, activeListings * 100 / listingCapacity)}%`}} />
              </View>
              <View className="flex-row items-center mt-3">
                <Gift size={15} color="#fcd34d"/>
                <Text className="ml-1.5 flex-1 text-xs leading-4 text-slate-200">10 free slots · 3 months each</Text>
              </View>
              {pausedListings > 0 && <Text className="mt-2 text-xs font-semibold text-amber-200">{pausedListings} inactive</Text>}
              <View className="mt-4 self-start flex-row items-center rounded-full border border-slate-500 px-3 py-2">
                <Text className="text-xs font-bold text-white shrink mr-1">Manage listings &amp; plans</Text>
                <ArrowRight size={14} color="#fff"/>
              </View>
            </View>
          </TouchableOpacity>

          {/* Property Listings Management Header */}
          <View className="flex-row justify-between items-center mb-3">
            <Text className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Your Property Listings ({properties.length})
            </Text>
          </View>
        </>
      }
      renderItem={({ item: prop }) => (
        <View
          key={prop.id}
          className="bg-white rounded-2xl p-4 border border-slate-200/80 mb-3.5 shadow-xs"
        >
          <View className="flex-row">
            <PropertyPhoto
              source={{ uri: prop.imageUrl }}
              className="w-24 h-24 rounded-xl bg-slate-100"
              resizeMode="cover"
            />
            <View className="ml-3 flex-1 justify-between">
              <View>
                <View className="flex-row justify-between items-start">
                  <Text className="text-sm font-bold text-slate-900 flex-1 mr-1 leading-snug" numberOfLines={1}>
                    {prop.title}
                  </Text>
                  <View
                    className={`px-2 py-0.5 rounded-md ${
                      prop.status === 'REJECTED' ? 'bg-red-50 border border-red-200' : prop.status === 'ACTIVE' ? 'bg-emerald-50 border border-emerald-200' : prop.status === 'RENTED' ? 'bg-slate-100' : 'bg-amber-50 border border-amber-200'
                    }`}
                  >
                    <Text
                      className={`text-[9px] font-black uppercase ${
                        prop.status === 'REJECTED' ? 'text-red-700' : prop.status === 'ACTIVE' ? 'text-emerald-700' : prop.status === 'RENTED' ? 'text-slate-600' : 'text-amber-700'
                      }`}
                    >
                      {prop.status === 'CHANGES_REQUESTED' ? 'Edits requested' : prop.status}
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-center mt-1">
                  <MapPin size={11} color="#64748b" />
                  <Text className="text-xs text-slate-500 ml-1" numberOfLines={1}>
                    {prop.location}, {prop.city}
                  </Text>
                </View>

                <View className="flex-row items-center mt-1">
                  <BedDouble size={11} color="#64748b" />
                  <Text className="text-xs text-slate-500 ml-1">
                    {prop.bhk} BHK • {prop.areaSqft} sqft
                  </Text>
                </View>
              </View>

              <Text className="text-sm font-black text-slate-900 mt-1">
                ₹{prop.rent.toLocaleString('en-IN')}<Text className="text-xs font-normal text-slate-500">/mo</Text>
              </Text>
            </View>
          </View>

          <ReviewFeedback property={prop} onEdit={onEditProperty} />
          {/* Action Row */}
          <View className="flex-row justify-between items-center pt-3 mt-3 border-t border-slate-100">
            <TouchableOpacity
              onPress={() => onSelectProperty(prop)}
              className="flex-row items-center bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200"
            >
              <Eye size={13} color="#2563eb" />
              <Text className="text-xs font-semibold text-slate-700 ml-1.5">View details</Text>
            </TouchableOpacity>

            {listingAction(prop) && (
              <TouchableOpacity
                onPress={() => {
                  const next = listingAction(prop)!;
                Alert.alert(
                  `${next.label} property`,
                  next.message,
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: next.label,
                      onPress: () => onChangeStatus(prop.id, next.action),
                    },
                  ]
                );
                }}
                className="flex-row items-center bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200"
              >
                <CheckCircle2 size={13} color="#059669" />
                <Text className="text-xs font-semibold text-slate-700 ml-1.5">{listingAction(prop)!.label}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => {
                Alert.alert('Delete Property', `Remove "${prop.title}" from your listings?`, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => onDeleteProperty(prop.id) },
                ]);
              }}
              className="p-1.5 rounded-xl bg-red-50 border border-red-100"
            >
              <Trash2 size={15} color="#ef4444" />
            </TouchableOpacity>
          </View>
        </View>
      )}
      ListFooterComponent={<View className="h-10" />}
      />
    </View>
  );
};
