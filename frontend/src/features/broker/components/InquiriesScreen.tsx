import React, { useState } from 'react';
import { Alert, FlatList, Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { ArrowLeft, ChevronRight, Phone, MessageSquare } from 'lucide-react-native';
import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import type { Inquiry, Property } from '../../../types';

const labels = { enquiry: 'Property enquiry', visit: 'Visit request', callback: 'Contact request', message: 'Message' };
const tabs = { all: 'All', enquiry: 'Property', visit: 'Visits', callback: 'Contact' };
type Props = {
  inquiries: Inquiry[]; properties: Property[]; selectedId?: string; bell: React.ReactNode;
  onOpen: (id?: string) => void; onSelectProperty: (property: Property) => void;
  onUpdate: (id: string, status: 'accepted' | 'contacted') => Promise<void>;
  onRefresh: () => Promise<void>; onMessages: (item: Inquiry) => void;
};

export function InquiriesScreen({ inquiries, properties, selectedId, bell, onOpen, onSelectProperty, onUpdate, onRefresh, onMessages }: Props) {
  const [filter, setFilter] = useState<keyof typeof tabs>('all');
  const [busy, setBusy] = useState(false);
  const leads = inquiries.filter(row => row.purpose !== 'message');
  const chats = inquiries.filter(row => row.purpose === 'message');
  const item = leads.find(i => i.id === selectedId);
  const property = properties.find(p => p.id === item?.propertyId);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await action(); }
    catch (error) { Alert.alert('Unable to update enquiries', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  return <View className="flex-1 bg-slate-50">
    <View className="px-5 py-3 bg-white flex-row items-center border-b border-slate-100">
      {selectedId && <TouchableOpacity hitSlop={10} onPress={() => onOpen()} className="mr-3"><ArrowLeft size={21} /></TouchableOpacity>}
      <Text className="text-xl font-bold text-slate-950 flex-1">{selectedId ? 'Enquiry details' : 'Enquiries'}</Text>
      {bell}
    </View>
    {selectedId ? item ? <ScrollView className="px-5" contentContainerStyle={{ paddingBottom: 32 }}>
      <Text className="text-xs font-bold text-slate-500 uppercase mt-6 mb-3">{labels[item.purpose || 'enquiry']} · {item.status}</Text>
      <TouchableOpacity disabled={!property} onPress={() => property && onSelectProperty(property)}
        className="bg-white rounded-2xl p-3 flex-row border border-slate-200 items-center">
        {!!item.propertyImage && <PropertyPhoto source={{ uri: item.propertyImage }} className="w-16 h-16 rounded-xl mr-3" />}
        <View className="flex-1"><Text className="text-base font-bold text-slate-950">{item.propertyTitle}</Text>
          <Text className="text-slate-500 text-xs mt-1">{item.propertyLocation}</Text></View>
        {property && <ChevronRight size={18} color="#64748b" />}
      </TouchableOpacity>
      <View className="bg-white rounded-2xl p-5 border border-slate-200 mt-4">
        <Text className="font-bold text-lg text-slate-950">{item.customerName}</Text>
        {!!item.customerPhone && <TouchableOpacity className="flex-row items-center py-3" onPress={() => Linking.openURL('tel:' + item.customerPhone.replace(/[^+0-9]/g, '')).catch(() => Alert.alert('Cannot open dialler'))}>
          <Phone size={16} color="#047857" /><Text className="text-emerald-700 font-bold ml-2">{item.customerPhone}</Text>
        </TouchableOpacity>}
        {!!item.customerEmail && <Text selectable className="text-slate-700 mb-2">{item.customerEmail}</Text>}
        {!!item.visitDate && <Text className="font-semibold mt-3 text-slate-950">Visit · {item.visitDate}</Text>}
        {!!item.message && <Text selectable className="mt-3 text-slate-700 leading-6">{item.message}</Text>}
        <Text className="text-slate-500 text-xs mt-4">{new Date(item.createdAt).toLocaleString('en-IN')}</Text>
      </View>
      <TouchableOpacity onPress={() => onMessages(item)} className="rounded-xl bg-white border border-slate-200 mt-4 p-4">
        <Text className="text-slate-950 font-bold text-center">Message {item.customerName}</Text>
      </TouchableOpacity>
      {item.status === 'ACCEPTED' ? <Text className="font-bold text-emerald-700 text-center mt-5">Visit confirmed</Text>
      : item.purpose === 'visit' || item.status === 'NEW' ? <TouchableOpacity disabled={busy}
        onPress={() => void run(() => onUpdate(item.id, item.purpose === 'visit' ? 'accepted' : 'contacted'))}
        className="bg-slate-950 rounded-xl mt-4 p-4"><Text className="text-center text-white font-bold">
          {busy ? 'Saving…' : item.purpose === 'visit' ? 'Accept visit' : 'Mark as contacted'}
        </Text></TouchableOpacity> : null}
    </ScrollView> : <TouchableOpacity className="p-6" onPress={() => void run(onRefresh)}><Text>Enquiry unavailable. Tap to refresh.</Text></TouchableOpacity>
    : <>
      <View className="flex-1">
      <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 8 }}>
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key => <TouchableOpacity key={key}
          className={filter === key ? 'bg-slate-950 rounded-full px-4 py-2' : 'bg-white rounded-full px-4 py-2'}
          onPress={() => setFilter(key)}><Text className={filter === key ? 'text-white font-semibold' : 'text-slate-600'}>{tabs[key]}</Text></TouchableOpacity>)}
      </ScrollView></View>
      <FlatList data={leads.filter(i => filter === 'all' || (i.purpose || 'enquiry') === filter)}
        className="px-5" refreshing={busy} onRefresh={() => void run(onRefresh)} keyExtractor={i => i.id}
        ListEmptyComponent={<Text className="text-center text-slate-500 mt-10">No enquiries here yet</Text>}
        renderItem={({ item: row }) => <TouchableOpacity className="bg-white border border-slate-200 rounded-2xl mb-3 p-4" onPress={() => onOpen(row.id)}>
          <View className="flex-row items-center"><Text className="text-xs font-bold text-emerald-700 flex-1">{labels[row.purpose || 'enquiry']}</Text>
            <Text className="text-xs font-semibold text-slate-500">{row.status}</Text></View>
          <View className="flex-row items-center mt-2">
            <Text className="font-bold flex-1 text-base text-slate-950" numberOfLines={1}>{row.customerName}</Text>
            <TouchableOpacity accessibilityLabel={'Message ' + row.customerName}
              className="ml-2 bg-slate-950 flex-row items-center rounded-full px-3 py-2"
              onPress={event => { event.stopPropagation(); onMessages(row); }}>
              <MessageSquare size={14} color="white" />
              <Text className="ml-1.5 text-xs font-bold text-white">Message</Text>
            </TouchableOpacity>
          </View>
          <Text className="text-sm text-slate-600 mt-1">{row.propertyTitle}{row.visitDate ? ' · ' + row.visitDate : ''}</Text>
          {!!row.message && <Text numberOfLines={1} className="mt-2 text-slate-500">{row.message}</Text>}
        </TouchableOpacity>} />
      </View>
      <View className="flex-1 border-t border-slate-200 bg-white">
        <View className="px-5 py-4 flex-row items-center justify-between">
          <Text className="text-lg font-bold text-slate-950">Messages</Text>
          <Text className="text-sm text-slate-500">{chats.length}</Text>
        </View>
        <FlatList data={chats} className="px-5" keyExtractor={row => row.id} refreshing={busy} onRefresh={() => void run(onRefresh)}
          ListEmptyComponent={<Text className="text-center text-slate-500 mt-6">Your conversations with clients will appear here.</Text>}
          renderItem={({ item: row }) => <TouchableOpacity onPress={() => onMessages(row)}
            className="flex-row items-center border-b border-slate-100 py-3">
            <View className="rounded-full w-11 h-11 bg-slate-100 items-center justify-center mr-3">
              <Text className="font-bold text-slate-800">{row.customerName.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View className="flex-1">
              <Text className="font-bold text-slate-950">{row.customerName}</Text>
              <Text className="text-emerald-700 text-xs mt-1" numberOfLines={1}>{row.propertyTitle}</Text>
              <Text className="text-slate-600 text-sm mt-1" numberOfLines={1}>{row.lastMessage || row.message}</Text>
            </View>
            <ChevronRight size={17} color="#64748b" />
          </TouchableOpacity>} />
      </View>
    </>}
  </View>;
}
