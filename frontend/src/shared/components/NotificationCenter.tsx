import React from 'react';
import { FlatList, Modal, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, X } from 'lucide-react-native';

export type AppAlert = {
  id: string; title: string; property: string; event: string;
  date?: string; time: string; unread: boolean;
};

export function NotificationBell({ unread, onPress }: { unread: boolean; onPress: () => void }) {
  return <TouchableOpacity accessibilityLabel={unread ? 'Unread notifications' : 'Notifications'}
    onPress={onPress} className="w-11 h-11 bg-white border border-slate-200 rounded-full items-center justify-center">
    <Bell size={20} color="#0f172a" />
    {unread && <View className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500" />}
  </TouchableOpacity>;
}

export function NotificationCenter({ items, onOpen, onClose }: {
  items: AppAlert[]; onOpen: (item: AppAlert) => void; onClose: () => void;
}) {
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView className="flex-1 bg-slate-50">
      <View className="flex-row items-center justify-between p-5">
        <Text className="text-xl font-bold text-slate-950">Notifications</Text>
        <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close notifications"><X size={22} /></TouchableOpacity>
      </View>
      <FlatList data={items} keyExtractor={item => item.id} className="px-5"
        ListEmptyComponent={<Text className="text-center mt-12 text-slate-500">No notifications yet</Text>}
        renderItem={({ item }) => <TouchableOpacity onPress={() => onOpen(item)}
          className="rounded-2xl border border-slate-200 bg-white p-4 mb-3">
          <View className="flex-row items-center">
            <Text className="text-slate-950 font-bold flex-1">{item.title}</Text>
            {item.unread && <View className="w-2 h-2 rounded-full bg-red-500" />}
          </View>
          <Text className="mt-1 text-slate-700">{item.property}</Text>
          {item.date && <Text className="mt-2 text-emerald-700 font-semibold">Visit · {item.date}</Text>}
          <Text className="mt-2 text-xs text-slate-500">{new Date(item.time).toLocaleString('en-IN')}</Text>
        </TouchableOpacity>} />
    </SafeAreaView>
  </Modal>;
}
