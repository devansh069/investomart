import React, { useState } from 'react';
import { FlatList, Image, Modal, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, MessageSquare, Phone, Search } from 'lucide-react-native';
import type { ListingProvider, Property } from '../../../types';
import { BuilderLogoBadge } from '../../../shared/components/BuilderLogoBadge';
import { PropertyCard } from '../../discovery/components/PropertyCard';

type Action = 'message' | 'enquiry' | 'callback';

export function ProviderLogo({ url, size }: { url?: string | null; size: number }) {
  const [failed, setFailed] = useState('');
  if (!url || failed === url) return <BuilderLogoBadge size={size} />;
  return <Image source={{ uri: url }} onError={() => setFailed(url)}
    style={{ width: size, height: size, borderRadius: size / 2 }} resizeMode="contain" />;
}

export function ProviderActions({ onAction }: { onAction: (action: Action) => void }) {
  return (
    <View className="flex-row gap-3 mt-4">
      <TouchableOpacity onPress={() => onAction('message')}
        className="flex-1 flex-row items-center justify-center rounded-full py-3 bg-slate-950">
        <MessageSquare size={16} color="white" />
        <Text className="ml-2 text-sm font-bold text-white">Message</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => onAction('callback')}
        className="flex-1 items-center justify-center rounded-full py-3 bg-white border border-slate-300">
        <Text className="text-sm font-bold text-slate-900">Request a call</Text>
      </TouchableOpacity>
    </View>
  );
}

function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View className="py-3 border-b border-slate-100">
      <Text className="text-xs font-medium text-slate-500 mb-1">{label}</Text>
      <Text className="text-sm leading-5 text-slate-900">{value}</Text>
    </View>
  );
}

const tabs = ['About', 'Projects', 'Contact'] as const;

interface Props {
  provider: ListingProvider;
  projects: Property[];
  favoriteIds: string[];
  onToggleFavorite?: (id: string) => void;
  onClose: () => void;
  onSelectProperty: (property: Property) => void;
  onAction: (action: Action) => void;
  children?: React.ReactNode;
}

export function BuilderProfileModal({ provider, projects, favoriteIds, onToggleFavorite, onClose, onSelectProperty, onAction, children }: Props) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<typeof tabs[number]>('About');
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const results = projects.filter(p => [p.title, p.city, p.location, p.type, p.listingType]
    .some(value => value?.toLowerCase().includes(search)));

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-white" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View className="flex-row items-center gap-3 px-5 py-3 border-b border-slate-100">
          <TouchableOpacity accessibilityLabel="Back to property" onPress={onClose} className="p-2">
            <ArrowLeft size={20} color="#0f172a" />
          </TouchableOpacity>
          <View className="flex-1 flex-row items-center rounded-2xl bg-slate-100 px-3">
            <Search size={16} color="#64748b" />
            <TextInput placeholder="Filter projects by name, city or type" placeholderTextColor="#64748b"
              className="flex-1 ml-2 py-3 text-sm text-slate-900" value={query}
              onFocus={() => setTab('Projects')} onChangeText={text => { setQuery(text); setTab('Projects'); }} />
          </View>
        </View>
        <FlatList
          className="flex-1 px-5"
          keyboardShouldPersistTaps="handled"
          data={tab === 'Projects' ? results : []}
          keyExtractor={p => p.id}
          initialNumToRender={4}
          windowSize={5}
          ListHeaderComponent={
            <View className="py-5">
              <View className="items-center">
                <Image source={provider.cover_url ? {uri:provider.cover_url} : require('../../../../assets/broker-role-building.jpg')}
                  className="w-full h-32 rounded-2xl bg-slate-100" resizeMode="cover"/>
                <View className="-mt-10 bg-white p-1 rounded-full">
                  <ProviderLogo url={provider.logo_url} size={76} />
                </View>
                <Text className="text-xl text-center font-bold text-slate-950 mt-3">{provider.name}</Text>
                <Text className="text-sm text-center text-slate-500 mt-1">{provider.tagline || provider.company || provider.type || 'Property provider'}</Text>
              </View>
              <ProviderActions onAction={onAction} />
              <View className="flex-row mt-5 border-b border-slate-200">
                {tabs.map(t => (
                  <TouchableOpacity key={t} onPress={() => setTab(t)} accessibilityRole="tab"
                    accessibilityState={{ selected: tab === t }}
                    className={tab === t ? 'flex-1 py-3 border-b-2 border-slate-950' : 'flex-1 py-3'}>
                    <Text className={tab === t ? 'text-center text-slate-950 font-bold' : 'text-center text-slate-500'}>
                      {t}{t === 'Projects' ? ' (' + results.length + ')' : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {tab === 'About' && (
                <View className="pt-3">
                  <Field label="About" value={provider.bio || 'No bio available'} />
                  <Field label="Listed by" value={provider.name} />
                  <Field label="Role" value={provider.type} />
                  <Field label="Company" value={provider.company} />
                  <Field label="Phone" value={provider.phone || 'Not provided'} />
                </View>
              )}
              {tab === 'Contact' && (
                <View className="pt-3">
                  <Field label="Phone" value={provider.phone || 'Not provided'} />
                  <Field label="Email" value={provider.email || 'Not provided'} />
                  {Object.entries(provider.contacts ?? {}).map(([label, value]) =>
                    <Field key={label} label={label} value={value} />)}
                  <TouchableOpacity onPress={() => onAction('callback')}
                    className="mt-5 flex-row items-center justify-center rounded-full py-3 bg-slate-950">
                    <Phone size={16} color="white" />
                    <Text className="ml-2 text-sm font-bold text-white">Request a Call</Text>
                  </TouchableOpacity>
                </View>
              )}
              {tab === 'Projects' && !results.length && <Text className="text-center text-slate-500 mt-6">No matching projects</Text>}
            </View>
          }
          renderItem={({ item }) => (
            <PropertyCard
              variant="list"
              property={item}
              onPress={() => onSelectProperty(item)}
              isFavorite={favoriteIds.includes(item.id)}
              onFavoriteToggle={onToggleFavorite ? () => onToggleFavorite(item.id) : undefined}
            />
          )}
        />
        {children}
      </View>
    </Modal>
  );
}
