import React, { useState, useEffect } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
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
  onExitChat?: () => void;
}

function conversation(item: Inquiry, builder: boolean, provider?: string): ChatConversation {
  const time = new Date(item.createdAt).toLocaleString('en-IN');
  return {
    id: item.id, name: builder ? item.customerName : provider || 'Property provider',
    role: builder ? 'Buyer' : 'Broker', avatar: item.propertyImage || '',
    time, lastMessage: item.message,
    property: {
      id: item.propertyId, title: item.propertyTitle, location: item.propertyLocation || '',
      price: item.propertyRent ? '₹' + item.propertyRent.toLocaleString('en-IN') : '',
      image: item.propertyImage || '',
    },
    messages: [{ id: 'initial', sender: builder ? 'other' : 'me', type: 'text', text: item.message, time }],
  };
}

export function MessagesScreen({ accessToken, userRole = 'customer', initialInquiry, properties,
  onSelectProperty, onExitChat }: MessagesScreenProps) {
  const [items, setItems] = useState<ChatConversation[]>();
  const [selected, setSelected] = useState<ChatConversation>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!accessToken || initialInquiry || selected) return;
    let active = true;
    setFailed(false);
    void apiRequest<{ inquiries: ApiInquiry[] }>('me/inquiries', { accessToken }).then(({ data }) => {
      if (active) setItems(data.inquiries.map(row => ({
        ...conversation(mapInquiry(row), false, row.property?.provider?.name),
        lastMessage: row.last_message || row.message || 'Enquiry',
      })));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [accessToken, initialInquiry, selected, retry]);

  const current = initialInquiry ? conversation(initialInquiry, true) : selected;
  if (current && accessToken) return <DirectChatScreen readOnly={userRole === 'builder'} key={current.id} accessToken={accessToken}
    conversation={current} properties={properties} onSelectProperty={onSelectProperty}
    onBack={() => { setSelected(undefined); onExitChat?.(); }} />;
  if (failed) return <TouchableOpacity className="p-6" onPress={() => setRetry(n => n + 1)}>
    <Text>Could not load conversations. Tap to retry.</Text>
  </TouchableOpacity>;
  if (!items) return <ActivityIndicator className="mt-10" />;
  return <View className="flex-1 bg-[#FAFAFA]">
    <InboxScreen conversations={items} onSelectConversation={setSelected} />
  </View>;
}
