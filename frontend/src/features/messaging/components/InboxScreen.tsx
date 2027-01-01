import React, { useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ChevronRight, MessageSquare, Search } from 'lucide-react-native';
import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import type { ChatConversation } from '../../../types/chat';

export function InboxScreen({ conversations, onSelectConversation }: {
  conversations: ChatConversation[]; onSelectConversation: (item: ChatConversation) => void;
}) {
  const [search, setSearch] = useState('');
  const rows = conversations.filter(item => [item.name, item.property.title, item.lastMessage]
    .join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <View className="flex-1 bg-slate-50">
    <View className="bg-white px-5 pt-5 pb-4 border-b border-slate-100">
      <Text className="text-2xl font-black text-slate-950">Inbox</Text>
      <Text className="mt-1 text-sm text-slate-500">Your conversations with listing providers</Text>
      <View className="mt-4 rounded-xl bg-slate-100 px-3 flex-row items-center">
        <Search size={17} color="#64748b" />
        <TextInput value={search} onChangeText={setSearch} placeholder="Search providers or properties"
          placeholderTextColor="#64748b" className="flex-1 ml-2 py-3 text-sm text-slate-950" />
      </View>
    </View>
    <FlatList data={rows} className="px-5" keyExtractor={item => item.id}
      contentContainerStyle={{ paddingVertical: 16 }}
      ListEmptyComponent={<View className="items-center mt-16 px-6">
        <View className="rounded-full bg-slate-200 p-4"><MessageSquare size={24} color="#334155" /></View>
        <Text className="mt-4 text-base font-bold text-slate-950">{search ? 'No matching messages' : 'No messages yet'}</Text>
        {!search && <Text className="mt-2 text-slate-500 text-center">Open a property and tap Message under the listing provider.</Text>}
      </View>}
      renderItem={({ item }) => <TouchableOpacity className="flex-row items-center bg-white rounded-2xl mb-3 p-4 border border-slate-200"
        onPress={() => onSelectConversation(item)}>
        {!!item.property.image && <PropertyPhoto source={{ uri: item.property.image }} className="w-16 h-16 rounded-xl mr-3" />}
        <View className="flex-1">
          <Text numberOfLines={1} className="font-bold text-base text-slate-950">{item.name}</Text>
          <Text numberOfLines={1} className="text-xs font-semibold text-emerald-700 mt-1">{item.property.title}</Text>
          <Text numberOfLines={1} className="text-slate-600 mt-2">{item.lastMessage}</Text>
          <Text className="text-xs text-slate-400 mt-1">{item.time}</Text>
        </View>
        <ChevronRight size={16} color="#64748b" />
      </TouchableOpacity>} />
  </View>;
}
