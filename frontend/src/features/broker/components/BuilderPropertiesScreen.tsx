import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import { ReviewFeedback } from './ReviewFeedback';
import React, { useState } from 'react';
import {
  View,
  Text,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import {
  ArrowLeft,
  Plus,
  MapPin,
  Eye,
  Heart,
  MessageSquare,
  MoreHorizontal,
} from 'lucide-react-native';
import { Property, PropertyStatus } from '../../../types';
import type { ProviderListingStatusAction } from '../../../core/api/investormart';

interface BuilderPropertiesScreenProps {
  properties: Property[];
  onRefresh: () => Promise<void>;
  onEditProperty: (property: Property) => void;
  onOpenAddModal: () => void;
  onSelectProperty: (property: Property) => void;
  onDeleteProperty: (id: string) => void;
  onChangeStatus: (id: string, action: ProviderListingStatusAction) => void;
  onBack: () => void;
}

type FilterTab = 'changes_requested' | 'rejected' | 'all' | 'active' | 'pending' | 'paused' | 'archived';

export const BuilderPropertiesScreen: React.FC<BuilderPropertiesScreenProps> = ({
  properties,
  onEditProperty, onRefresh, onOpenAddModal,
  onSelectProperty,
  onDeleteProperty,
  onChangeStatus,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<FilterTab>('all');

  const [refreshing, setRefreshing] = useState(false);
  const tabs: Record<FilterTab, string> = {
    all: 'All', pending: 'Pending', changes_requested: 'Edits requested',
    rejected: 'Rejected', active: 'Active', paused: 'Paused', archived: 'Archived',
  };
  const matching = (tab: FilterTab) => properties.filter(prop => tab === 'all' || prop.status.toLowerCase() === tab);
  const filteredProperties = matching(activeTab);

  const statusAction = (property: Property): { label: string; action: ProviderListingStatusAction; confirmation: string } | null => {
    if (property.status === 'ACTIVE') {
      return { label: 'Deactivate listing', action: 'paused', confirmation: 'This property will be hidden from clients until you restore it.' };
    }
    if (property.status === 'PAUSED' || property.status === 'ARCHIVED') {
      return { label: 'Restore for approval', action: 'restore', confirmation: 'This property will be sent to the admin for approval before it is visible to clients.' };
    }
    return null;
  };

  const handleActionMenu = (prop: Property) => {
    Alert.alert(
      prop.title,
      'Choose an action for this property',
      [
        {
          text: 'View Details',
          onPress: () => onSelectProperty(prop),
        },
        ...(statusAction(prop) ? [{
          text: statusAction(prop)!.label,
          onPress: () => {
            const next = statusAction(prop)!;
            Alert.alert(next.label, next.confirmation, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Continue', onPress: () => onChangeStatus(prop.id, next.action) },
            ]);
          },
        }] : []),
        {
          text: 'Delete Listing',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Delete Property',
              'Are you sure you want to delete this listing?',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => onDeleteProperty(prop.id) },
              ]
            );
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const renderStatusBadge = (status: PropertyStatus) => {
    if (status === 'ACTIVE') {
      return (
        <View className="bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
          <Text className="text-[11px] font-bold text-emerald-600">Active</Text>
        </View>
      );
    }
    const labels: Partial<Record<PropertyStatus, string>> = {
      CHANGES_REQUESTED: 'Edits requested', PENDING: 'Pending approval', REJECTED: 'Rejected', PAUSED: 'Paused', ARCHIVED: 'Archived', PLAN_HOLD: 'Plan hold',
    };
    return (
      <View className="bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
        <Text className="text-[11px] font-bold text-slate-500">{labels[status] ?? 'Inactive'}</Text>
      </View>
    );
  };

  const formatPrice = (prop: Property) => {
    if (prop.priceDisplay) return prop.priceDisplay;
    if (prop.rent >= 10000000) {
      return `₹${(prop.rent / 10000000).toFixed(2)} Cr`;
    }
    if (prop.rent >= 100000) {
      return `₹${(prop.rent / 100000).toFixed(2)} Lakh`;
    }
    return `₹${prop.rent.toLocaleString('en-IN')} /month`;
  };

  return (
    <View className="flex-1 bg-[#f8fafc]">
      {/* Top Header */}
      <View className="px-5 pt-3 pb-3 bg-white flex-row items-center justify-between border-b border-slate-100 shadow-xs">
        {/* Back Button */}
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.7}
          className="w-10 h-10 rounded-full bg-slate-100 items-center justify-center active:bg-slate-200"
        >
          <ArrowLeft size={18} color="#0f172a" />
        </TouchableOpacity>

        {/* Title */}
        <Text className="text-lg font-bold text-slate-900 tracking-tight">
          My Properties
        </Text>

        {/* Spacer to keep title centered */}
        <View className="w-10" />
      </View>

      {/* Filter Tabs */}
      <View className="bg-white px-5 py-3 border-b border-slate-100">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(Object.keys(tabs) as FilterTab[]).map(tab => (
            <TouchableOpacity key={tab} onPress={() => setActiveTab(tab)}
              className={`rounded-full px-4 py-2 ${activeTab === tab ? 'bg-slate-950' : 'bg-slate-100'}`}>
              <Text className={`text-xs font-bold ${activeTab === tab ? 'text-white' : 'text-slate-600'}`}>
                {tabs[tab]} ({matching(tab).length})
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Properties List */}
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
          setRefreshing(true);
          onRefresh().catch(() => Alert.alert('Could not refresh properties')).finally(() => setRefreshing(false));
        }} />}
        className="flex-1 px-4 pt-4"
        contentContainerStyle={{ paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        {filteredProperties.length === 0 ? (
          <View className="items-center justify-center py-16 px-6">
            <View className="w-16 h-16 rounded-full bg-slate-100 items-center justify-center mb-3">
              <Plus size={28} color="#94a3b8" />
            </View>
            <Text className="text-base font-bold text-slate-800">No properties found</Text>
            <Text className="text-xs text-slate-500 text-center mt-1">
              Add your first property listing to start reaching prospective tenants and buyers.
            </Text>
            <TouchableOpacity
              onPress={onOpenAddModal}
              className="mt-4 bg-slate-950 px-5 py-2.5 rounded-full"
            >
              <Text className="text-white text-xs font-bold">+ Add Property</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filteredProperties.map((prop) => (
            <TouchableOpacity
              key={prop.id}
              activeOpacity={0.88}
              onPress={() => onSelectProperty(prop)}
              className="bg-white rounded-2xl p-3 border border-slate-100 mb-3 flex-row shadow-xs"
            >
              {/* Left Image Thumbnail */}
              <View className="w-24 h-24 rounded-xl overflow-hidden bg-slate-100 mr-3 relative">
                <PropertyPhoto
                  source={{ uri: prop.imageUrl }}
                  className="w-full h-full"
                  resizeMode="cover"
                />
              </View>

              {/* Right Content */}
              <View className="flex-1 justify-between py-0.5">
                {/* Title & Status Badge & Menu */}
                <View className="flex-row items-center justify-between">
                  <Text
                    numberOfLines={1}
                    className="text-sm font-bold text-slate-900 flex-1 mr-2"
                  >
                    {prop.title}
                  </Text>
                  <View className="flex-row items-center gap-1.5">
                    {renderStatusBadge(prop.status)}
                    <TouchableOpacity
                      onPress={() => handleActionMenu(prop)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      className="p-0.5"
                    >
                      <MoreHorizontal size={18} color="#64748b" />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Location */}
                <View className="flex-row items-center gap-1 mt-0.5">
                  <MapPin size={12} color="#94a3b8" />
                  <Text numberOfLines={1} className="text-xs text-slate-500 font-medium">
                    {prop.location || prop.city}
                  </Text>
                </View>

                {/* Price */}
                <View className="mt-1">
                  <Text className="text-sm font-extrabold text-slate-900">
                    {formatPrice(prop)}
                  </Text>
                </View>

                <ReviewFeedback property={prop} onEdit={onEditProperty} />
                {/* Metrics: Views, Likes, Inquiries */}
                <View className="flex-row items-center gap-4 mt-1.5 pt-1.5 border-t border-slate-50">
                  <View className="flex-row items-center gap-1">
                    <Eye size={12} color="#64748b" />
                    <Text className="text-[11px] text-slate-500 font-medium">
                      {prop.viewsCount ? (prop.viewsCount >= 1000 ? `${(prop.viewsCount / 1000).toFixed(1)}K` : prop.viewsCount) : '1.2K'}
                    </Text>
                  </View>

                  <View className="flex-row items-center gap-1">
                    <Heart size={12} color="#64748b" />
                    <Text className="text-[11px] text-slate-500 font-medium">
                      {prop.likesCount ?? 230}
                    </Text>
                  </View>

                  <View className="flex-row items-center gap-1">
                    <MessageSquare size={12} color="#64748b" />
                    <Text className="text-[11px] text-slate-500 font-medium">
                      {prop.inquiriesCount ?? 18}
                    </Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );
};
