import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  type ScrollViewInstance,
  TouchableOpacity,
  TextInput,
  Alert,
  AppState,
  Keyboard,
  type KeyboardEvent,
  Platform,
} from 'react-native';
import { ChatConversation, ChatMessage } from '../../../types/chat';
import { Property } from '../../../types';
import { ArrowLeft, ChevronRight, Send } from 'lucide-react-native';
import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import { apiRequest } from '../../../core/api/client';

interface DirectChatScreenProps {
  accessToken: string;
  conversation: ChatConversation;
  properties?: Property[];
  onSelectProperty?: (property: Property) => void;
  onBack: () => void;
}

export const DirectChatScreen: React.FC<DirectChatScreenProps> = ({
  accessToken, conversation,
  properties = [],
  onSelectProperty,
  onBack,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(conversation.messages);
  const [inputText, setInputText] = useState('');

  const scrollViewRef = useRef<ScrollViewInstance>(null);

  const chatFrame = useRef<React.ComponentRef<typeof View>>(null);
  const keyboardTop = useRef<number | undefined>(Keyboard.metrics()?.screenY);
  const [overlap, setOverlap] = useState(0);

  // Measure the outer frame so Android resize and the bottom nav are counted only once.
  const adjustComposer = React.useCallback(() => {
    chatFrame.current?.measureInWindow((_x, y, _width, height) => {
      const top = keyboardTop.current;
      setOverlap(top == null ? 0 : Math.max(0, y + height - top));
    });
  }, []);

  useEffect(() => {
    const show = (event: KeyboardEvent) => {
      keyboardTop.current = event.endCoordinates.screenY;
      if (Platform.OS === 'ios') Keyboard.scheduleLayoutAnimation(event);
      adjustComposer();
    };
    const hide = () => {
      keyboardTop.current = undefined;
      setOverlap(0);
    };
    const opened = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow', show);
    const closed = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', hide);
    return () => { opened.remove(); closed.remove(); };
  }, [adjustComposer]);

  const [sending, setSending] = useState(false);
  const path = `inquiries/${conversation.id}/messages`;
  const revision = useRef(0);
  const cursor = useRef('0');
  const [offline, setOffline] = useState(false);
  const apply = (rows: ChatMessage[], replace = false) => {
    setOffline(false);
    if (!rows.length) return;
    cursor.current = rows[rows.length - 1].id;
    const formatted = rows.map(row => ({
      ...row, time: new Date(row.time).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    }));
    setMessages(previous => [...(replace ? conversation.messages : previous), ...formatted]);
  };

  useEffect(() => {
    let active = true;
    let busy = false;
    const refresh = async () => {
      if (busy || AppState.currentState !== 'active') return;
      busy = true;
      const version = revision.current;
      try {
        const response = await apiRequest<{ messages: ChatMessage[] }>(`${path}?after=${cursor.current}`, { accessToken });
        if (active && version === revision.current) apply(response.data.messages);
      } catch { if (active) setOffline(true); }
      finally { busy = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 4000);
    return () => { active = false; clearInterval(timer); };
  }, [accessToken, path]);

  const handleOpenProperty = () => {
    const matched = properties.find(
      (p) =>
        p.id === conversation.property.id
    );
    if (matched && onSelectProperty) {
      onSelectProperty(matched);
    } else {
      Alert.alert(
        conversation.property.title,
        `Location: ${conversation.property.location}\nPrice: ${conversation.property.price}`
      );
    }
  };

  const handleSendMessage = async () => {
    const text = inputText.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const response = await apiRequest<{ messages: ChatMessage[] }>(path, {
        method: 'POST', accessToken, body: { text },
      });
      revision.current++;
      apply(response.data.messages, true);
      setInputText(current => current.trim() === text ? '' : current);
      requestAnimationFrame(() => scrollViewRef.current?.scrollToEnd({ animated: true }));
    } catch (error) {
      Alert.alert('Message could not be sent', error instanceof Error ? error.message : 'Try again.');
    } finally { setSending(false); }
  };

  return <View ref={chatFrame} collapsable={false} onLayout={adjustComposer} className="flex-1 bg-slate-50">
    <View className="flex-1" style={{ paddingBottom: overlap }}>
    <View className="bg-white flex-row items-center p-5 border-b border-slate-100">
      <TouchableOpacity onPress={onBack} accessibilityLabel="Back" hitSlop={12}><ArrowLeft size={21} color="#0f172a" /></TouchableOpacity>
      <Text className="ml-4 flex-1 font-bold text-lg text-slate-950">{conversation.name}</Text>
    </View>
    <TouchableOpacity onPress={handleOpenProperty} className="mx-5 mt-4 flex-row items-center bg-white rounded-2xl border border-slate-200 p-3">
      {!!conversation.property.image && <PropertyPhoto source={{ uri: conversation.property.image }} className="w-12 h-12 rounded-xl mr-3" />}
      <View className="flex-1"><Text className="font-bold text-slate-950">{conversation.property.title}</Text>
        <Text className="text-xs text-slate-500 mt-1">{conversation.property.location}</Text></View>
      <ChevronRight size={17} color="#64748b" />
    </TouchableOpacity>
    {offline && <Text className="text-center text-amber-800 py-2">Unable to refresh messages. Retrying…</Text>}
    <ScrollView ref={scrollViewRef} className="flex-1 px-5" contentContainerStyle={{ paddingVertical: 16 }}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      onLayout={() => scrollViewRef.current?.scrollToEnd({ animated: false })}
      onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: false })}>
      {messages.map(msg => <View key={msg.id} className={msg.sender === 'me'
        ? 'mb-3 max-w-[85%] self-end rounded-2xl rounded-br-sm bg-slate-950 px-4 py-3'
        : 'mb-3 max-w-[85%] self-start rounded-2xl rounded-bl-sm bg-white border border-slate-200 px-4 py-3'}>
        <Text selectable className={msg.sender === 'me' ? 'text-white leading-5' : 'text-slate-900 leading-5'}>{msg.text}</Text>
        <Text className="mt-1 text-xs text-slate-400">{msg.time}</Text>
      </View>)}
    </ScrollView>
    <View className="flex-row items-center p-4 bg-white border-t border-slate-100">
      <TextInput submitBehavior="submit" value={inputText} onChangeText={setInputText} maxLength={5000}
        placeholder="Write a message" placeholderTextColor="#64748b" onSubmitEditing={handleSendMessage}
        className="flex-1 rounded-xl bg-slate-100 px-4 py-3 text-slate-950" />
      <TouchableOpacity accessibilityLabel="Send message" disabled={sending || !inputText.trim()} onPress={handleSendMessage}
        className="ml-3 w-11 h-11 rounded-full bg-slate-950 items-center justify-center"><Send size={18} color="white" /></TouchableOpacity>
    </View>
    </View>
  </View>;
};
