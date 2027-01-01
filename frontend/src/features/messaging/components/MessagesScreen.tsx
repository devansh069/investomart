import React, { useState, useEffect } from 'react';
import { AppState, ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import type { ChatConversation } from '../../../types/chat';
import type { Property, Inquiry, UserRole } from '../../../types';
import { apiRequest } from '../../../core/api/client';
import { mapInquiry, type ApiInquiry } from '../../../core/api/investormart';
import { InboxScreen } from './InboxScreen';
import { DirectChatScreen } from './DirectChatScreen';

interface MessagesScreenProps {
  accessToken?: string;
  userRole?: UserRole;
  initialInquiry?: Inquiry | null;
  properties?: Property[];
  onSelectProperty?: (property: Property) => void;
  onSelectChat?: (id: string) => void;
  onExitChat?: () => void;
}

function conversation(item: Inquiry, builder: boolean, provider?: string): ChatConversation {
  const time = new Date(item.updatedAt || item.createdAt).toLocaleString('en-IN');
  return {
    id: item.id, name: builder ? item.customerName : provider || item.providerName || 'Property provider',
    role: builder ? 'Buyer' : 'Broker', avatar: item.propertyImage || '',
    time, lastMessage: item.message,
    property: {
      id: item.propertyId, title: item.propertyTitle, location: item.propertyLocation || '',
      price: item.propertyRent ? '₹' + item.propertyRent.toLocaleString('en-IN') : '',
      image: item.propertyImage || '',
    },
    messages: item.message ? [{ id: 'initial', sender: builder ? 'other' : 'me', type: 'text', text: item.message, time: new Date(item.createdAt).toLocaleString('en-IN') }] : [],
  };
}

export function MessagesScreen({ accessToken, userRole = 'customer', initialInquiry, properties,
  onSelectProperty, onSelectChat, onExitChat }: MessagesScreenProps) {
  const [items, setItems] = useState<ChatConversation[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!accessToken || initialInquiry) return;
    let active = true;
    setFailed(false);
    let busy = false;
    const load = async () => {
      if (busy || AppState.currentState === 'background') return;
      busy = true;
      try {
        const { data } = await apiRequest<{ inquiries: ApiInquiry[] }>('me/inquiries', { accessToken });
        if (active) {
          setFailed(false);
          setItems(data.inquiries.map(row => ({
            ...conversation(mapInquiry(row), false, row.property?.provider?.name),
            lastMessage: row.last_message || row.message || '',
          })));
        }
      } catch { if (active) setFailed(true); }
      finally { busy = false; }
    };
    void load();
    const timer = setInterval(load, 12000);
    return () => { active = false; clearInterval(timer); };
  }, [accessToken, initialInquiry, retry]);

  if (initialInquiry && accessToken) return <DirectChatScreen key={initialInquiry.id} accessToken={accessToken}
    conversation={conversation(initialInquiry, userRole === 'builder')} properties={properties} onSelectProperty={onSelectProperty}
    onBack={() => onExitChat?.()} />;
  if (failed) return <TouchableOpacity className="p-6" onPress={() => setRetry(n => n + 1)}>
    <Text>Could not load conversations. Tap to retry.</Text>
  </TouchableOpacity>;
  if (!items) return <ActivityIndicator className="mt-10" />;
  return <View className="flex-1 bg-[#FAFAFA]">
    <InboxScreen conversations={items} onSelectConversation={item => onSelectChat?.(item.id)} />
  </View>;
}
