import React, { useState } from 'react';
import { Keyboard, Text, TouchableOpacity, View } from 'react-native';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react-native';

const pad = (n: number) => String(n).padStart(2, '0');
const months = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

export function visitToday() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(new Date());
  return ['year', 'month', 'day'].map(key => parts.find(p => p.type === key)?.value).join('-');
}

export function VisitDatePicker({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const today = visitToday();
  const [year, month, day] = (value || today).split('-').map(Number);
  const [cursor, setCursor] = useState(() => new Date(year, month - 1, 1));
  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const prefix = y + '-' + pad(m + 1);
  const canGoBack = prefix > today.slice(0, 7);
  const offset = cursor.getDay();
  const days = new Date(y, m + 1, 0).getDate();

  return (
    <View className="mb-3">
      <Text className="text-xs font-medium text-slate-600 mb-1">Visit Date (required)</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          Keyboard.dismiss();
          setCursor(new Date(year, month - 1, 1));
          setOpen(!open);
        }}
        className="flex-row items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-3"
      >
        <Text className="text-sm text-slate-900">{value ? day + ' ' + months[month - 1] + ' ' + year : 'Select a visit date'}</Text>
        <Calendar size={18} color="#475569" />
      </TouchableOpacity>
      {open && (
        <View className="mt-2 border border-slate-200 rounded-xl p-2">
          <View className="flex-row items-center justify-between">
            <TouchableOpacity accessibilityLabel="Previous month" disabled={!canGoBack} className="p-3"
              onPress={() => setCursor(new Date(y, m - 1, 1))}>
              <ChevronLeft size={18} color={canGoBack ? '#0f172a' : '#cbd5e1'} />
            </TouchableOpacity>
            <Text className="font-bold text-slate-900">{months[m]} {y}</Text>
            <TouchableOpacity accessibilityLabel="Next month" className="p-3"
              onPress={() => setCursor(new Date(y, m + 1, 1))}>
              <ChevronRight size={18} color="#0f172a" />
            </TouchableOpacity>
          </View>
          <View className="flex-row flex-wrap">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(label => (
              <Text key={label} style={{ width: '14.285%' }} className="text-center text-xs text-slate-500 py-2">{label}</Text>
            ))}
            {Array.from({ length: offset + days }, (_, index) => {
              const n = index - offset + 1;
              if (n < 1) return <View key={index} style={{ width: '14.285%' }} />;
              const date = prefix + '-' + pad(n);
              const disabled = date < today;
              const selected = value === date;
              return (
                <TouchableOpacity key={index} disabled={disabled} accessibilityRole="button"
                  accessibilityLabel={date} accessibilityState={{ disabled, selected }}
                  style={{ width: '14.285%' }}
                  className={selected ? 'py-3 rounded-xl bg-slate-950' : 'py-3'}
                  onPress={() => { onChange(date); setOpen(false); }}>
                  <Text className={disabled ? 'text-center text-slate-300' : selected ? 'text-center text-white' : 'text-center text-slate-900'}>{n}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}
