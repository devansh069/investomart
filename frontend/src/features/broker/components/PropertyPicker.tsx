import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ChevronDown, X } from 'lucide-react-native';
import { apiRequest } from '../../../core/api/client';

export type Option = { id: number; name: string; type?: string };

export async function loadPropertyOptions() {
  const [categories, cities, amenities] = await Promise.all([
    apiRequest<{ categories: Option[]; units: Option[] }>('property-masters/categories'),
    apiRequest<{ cities: { id: number; city: string }[] }>('property-masters/cities'),
    apiRequest<{ amenities: Option[] }>('property-masters/amenities'),
  ]);
  return {
    ...categories.data,
    cities: cities.data.cities.filter(row => row.city?.trim()).map(row => ({ id: row.id, name: row.city.trim() })),
    amenities: amenities.data.amenities,
  };
}

type Props = {
  label: string;
  selected?: Option;
  onSelect: (item?: Option) => void;
  options?: Option[];
  cityId?: number;
  source?: 'localities' | 'projects';
};

export function PropertyPicker({ label, selected, onSelect, options, cityId, source }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Option[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const projectSearch = source === 'projects' ? query.trim() : '';

  useEffect(() => {
    if (!source || !cityId || !open) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    const timer = setTimeout(async () => {
      try {
        const path = source === 'projects'
          ? 'projects?city_id=' + cityId + '&search=' + encodeURIComponent(projectSearch)
          : 'cities/' + cityId + '/localities';
        const result = await apiRequest<Record<string, Option[]>>('property-masters/' + path);
        if (!cancelled) setItems(result.data[source]);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, projectSearch ? 250 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [source, cityId, open, projectSearch, attempt]);

  const disabled = source ? !cityId : !options?.length;
  const select = (item?: Option) => { onSelect(item); setOpen(false); };
  return (
    <View className="mb-4">
      <Text className="text-xs font-semibold text-slate-700 mb-1">{label}</Text>
      <TouchableOpacity disabled={disabled} onPress={() => { setQuery(''); setItems([]); setOpen(true); }}
        className="flex-row items-center border border-slate-200 bg-slate-50 rounded-xl p-3">
        <Text className={selected ? 'flex-1 text-slate-900' : 'flex-1 text-slate-500'}>
          {selected?.name || (disabled && source ? 'Choose a city first' : 'Select')}
        </Text>
        <ChevronDown size={18} color="#64748b" />
      </TouchableOpacity>
      {open && (
        <Modal visible animationType="slide" onRequestClose={() => setOpen(false)}>
          <SafeAreaView className="flex-1 bg-white px-5">
            <View className="flex-row items-center justify-between py-4">
              <Text className="text-lg font-bold text-slate-900">{label}</Text>
              <TouchableOpacity accessibilityLabel="Close" hitSlop={10} onPress={() => setOpen(false)}><X size={22} /></TouchableOpacity>
            </View>
            <TextInput value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor="#64748b"
              className="rounded-xl bg-slate-100 text-slate-900 px-4 py-3 mb-3" />
            {source === 'projects' && (
              <TouchableOpacity onPress={() => select()} className="py-3">
                <Text className="font-semibold text-blue-700">Enter a project manually</Text>
              </TouchableOpacity>
            )}
            {loading ? <ActivityIndicator /> : error ? (
              <TouchableOpacity onPress={() => setAttempt(n => n + 1)} className="py-4">
                <Text>Could not load options. Tap to retry.</Text>
              </TouchableOpacity>
            ) : (
              <FlatList
                keyboardShouldPersistTaps="handled"
                data={(options ?? items).filter(item => item.name?.toLowerCase().includes(query.trim().toLowerCase()))}
                keyExtractor={item => String(item.id)}
                ListEmptyComponent={<Text className="text-slate-500 py-3">No matches. Try another search or city.</Text>}
                renderItem={({ item }) => (
                  <TouchableOpacity onPress={() => select(item)} className="flex-row items-center py-4 border-b border-slate-100">
                    <Text className="flex-1 text-slate-900">{item.name}</Text>
                    {selected?.id === item.id && <Check size={18} color="#059669" />}
                  </TouchableOpacity>
                )}
              />
            )}
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}
