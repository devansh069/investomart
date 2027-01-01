import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import { ReviewFeedback } from './ReviewFeedback';
import React from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert } from 'react-native';
import { Property, Inquiry } from '../../../types';
import type { ProviderListingStatusAction } from '../../../core/api/investormart';
import { Plus, Eye, CheckCircle2, MessageSquare, Trash2, BedDouble, MapPin, Crown } from 'lucide-react-native';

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
  const remainingFreeSlots = Math.max(0, listingCapacity - activeListings);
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
    <FlatList
      className="flex-1 bg-slate-50 px-5 pt-3"
      showsVerticalScrollIndicator={false}
      data={properties}
      keyExtractor={(item) => item.id}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={5}
      ListHeaderComponent={
        <>
          {/* Top Banner / Greeting */}
          <View className="flex-row justify-between items-center mb-4">
            <View className="flex-1">
              <Text className="text-xl font-black text-slate-900">Builder Dashboard</Text>
              <Text className="text-xs text-slate-500">{builderName}</Text>
            </View>

            {bell}
            <TouchableOpacity
              onPress={onOpenAddModal}
              activeOpacity={0.85}
              className="ml-2 bg-slate-950 px-3 py-2 rounded-xl flex-row items-center"
            >
              <Plus size={15} color="#ffffff" />
              <Text className="text-white text-xs font-bold ml-1">Add Property</Text>
            </TouchableOpacity>
          </View>

          {/* KPI Stats Cards */}
          <View className="flex-row space-x-3 mb-5">
            <View className="flex-1 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs mr-2">
              <Text className="text-[11px] font-medium text-slate-500">Total Listed</Text>
              <Text className="text-2xl font-black text-slate-900 mt-1">{totalListings}</Text>
              <Text className="text-[10px] text-emerald-600 font-semibold mt-0.5">{activeListings} Active</Text>
            </View>

            <View className="flex-1 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs mr-2">
              <Text className="text-[11px] font-medium text-slate-500">Inquiries</Text>
              <Text className="text-2xl font-black text-slate-950 mt-1">{totalInquiries}</Text>
              <Text className="text-[10px] text-slate-600 font-semibold mt-0.5">Leads to follow up</Text>
            </View>

            <View className="flex-1 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
              <Text className="text-[11px] font-medium text-slate-500">Occupancy</Text>
              <Text className="text-2xl font-black text-emerald-600 mt-1">
                {totalListings > 0 ? Math.round(((totalListings - activeListings) / totalListings) * 100) : 0}%
              </Text>
              <Text className="text-[10px] text-slate-500 font-semibold mt-0.5">Rented units</Text>
            </View>
          </View>

          <TouchableOpacity accessibilityRole="button" onPress={onManage} activeOpacity={0.88}
            className="bg-slate-950 rounded-3xl p-5 mb-5 overflow-hidden">
            <View className="absolute -right-8 -top-14 w-40 h-40 rounded-full bg-amber-400/10" />
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center">
                <Crown size={17} color="#fbbf24" />
                <Text className="ml-2 font-bold text-amber-300">{listingCapacity === 10 ? 'Free tier' : 'Premium ' + listingCapacity}</Text>
              </View>
              <Text className="text-xs text-slate-300">{remainingFreeSlots} available</Text>
            </View>
            <Text className="text-white text-2xl font-black mt-3">{activeListings} / {listingCapacity} active listings</Text>
            <View className="h-2 my-3 rounded-full bg-slate-700 overflow-hidden">
              <View className="h-full rounded-full bg-amber-400" style={{width: (Math.min(1, activeListings / listingCapacity) * 100 + '%') as `${number}%`}} />
            </View>
            <Text className="text-slate-300 text-xs">10 free slots · 3 months per free listing</Text>
            {pausedListings > 0 && <Text className="text-amber-200 mt-2 text-xs">{pausedListings} inactive · Review your listings</Text>}
            <Text className="mt-4 font-bold text-white">Manage listings &amp; plans  →</Text>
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
  );
};
