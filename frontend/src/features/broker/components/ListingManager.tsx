import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, FlatList, Modal, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { requireOptionalNativeModule } from 'expo';
import { X, Crown } from 'lucide-react-native';
import { PropertyPhoto } from '../../../shared/components/PropertyPhoto';
import { apiRequest } from '../../../core/api/client';
import { changeVisibility, fetchProviderDashboard, type ListingCapacity } from '../../../core/api/investormart';
import type { Property } from '../../../types';

type Page = 'listings' | 'plans' | null;
type Props = {
  preferred?: string;
  setPreferred: (id?: string) => void;
  token: string;
  properties: Property[];
  capacity: ListingCapacity;
  page: Page;
  navigate: (page: Page) => void;
  refresh: () => Promise<void>;
  restore: (id: string) => Promise<void>;
};
interface ListingStore {
  prices(ids: string[]): Promise<Record<string, string>>;
  unfinished(account: string): Promise<string[]>;
  restore?: (account: string) => Promise<string[]>;
  buy(id: string, account: string): Promise<string>;
  finish(transaction: string): Promise<void>;
  addListener(name: string, callback: (e: {account: string}) => void): { remove(): void };
}

const isApple = Platform.OS === 'ios';
const isGoogle = Platform.OS === 'android';
const isMobileStore = isApple || isGoogle;
const store = isMobileStore ? requireOptionalNativeModule<ListingStore>('ListingStore') : null;
const storeName = isGoogle ? 'Google Play' : 'Apple';
const manageUrl = isGoogle ? 'https://play.google.com/store/account/subscriptions' : 'https://apps.apple.com/account/subscriptions';
const plans = [
  [20, '₹499'], [50, '₹999'], [100, '₹1,999'], [200, '₹3,999'],
] as const;
const product = (tier: number) => (isGoogle ? 'com.investormart.premium' : 'com.investormart.app.premium') + tier + '.month';
const date = (value: string) => new Date(value).toLocaleDateString('en-IN', {day:'numeric', month:'short', year:'numeric'});

export function ListingManager({preferred, setPreferred, token, properties, capacity, page, navigate, refresh, restore}: Props) {
  const [prices, setPrices] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(false);
  const lock = useRef(false);
  const account = capacity.account_token;
  const paid = capacity.total > 10;
  const free = 10 - capacity.free_used;
  const ready = Boolean(store && account && (isApple ? capacity.apple_ready : isGoogle ? capacity.google_ready : false));
  const run = useCallback(async (operation: () => Promise<void>, silent = false) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await operation();
    } catch (e) {
      if (!silent) Alert.alert('Unable to complete request', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);

  const verify = useCallback(async (transaction: string, listing?: string) => {
    setRetry(true);
    if (isGoogle) {
      await apiRequest('provider/google-purchases', { method: 'POST', accessToken: token, body: { purchase_token: transaction, listing } });
    } else {
      await apiRequest('provider/apple-purchases', { method: 'POST', accessToken: token, body: { transaction, listing } });
    }
    await store?.finish(transaction);
    setRetry(false);
  }, [token]);

  const recover = useCallback(async (includeAll = false) => {
    if (!store || !ready) return;
    const pending = includeAll && store.restore
      ? await store.restore(account)
      : await store.unfinished(account);
    for (const id of pending) await verify(id);
    setRetry(false);
    if (pending.length) await refresh();
    return pending.length;
  }, [account, ready, verify, refresh]);

  useEffect(() => {
    if (!store || !ready) return;
    const check = () => run(async () => { await recover(); }, true);
    void check();
    const listener = store.addListener('purchaseUpdated', event => {
      if (event.account === account) void check();
    });
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { listener.remove(); foreground.remove(); };
  }, [account, ready, recover, run]);

  useEffect(() => {
    if (page === 'plans' && ready && store) {
      store.prices(plans.map(([tier]) => product(tier))).then(setPrices).catch(() => setPrices({}));
    }
  }, [page, ready]);

  function purchase(id: string) {
    void run(async () => {
      if (!store || !ready || paid || !prices[id]) return;
      if (await recover()) return;
      const latest = await fetchProviderDashboard(token);
      const latestReady = isApple ? latest.capacity.apple_ready : isGoogle ? latest.capacity.google_ready : false;
      if (latest.capacity.total > 10 || !latestReady || latest.capacity.account_token !== account) {
        await refresh();
        Alert.alert('Plans updated', 'Check your current plan before purchasing.');
        return;
      }
      const result = await store.buy(id, account);
      if (result === 'cancelled') return;
      if (result === 'pending') {
        Alert.alert('Awaiting approval', 'Your plan will activate after ' + storeName + ' confirms payment.');
        return;
      }
      await verify(result, preferred);
      setPreferred();
      await refresh();
      navigate('listings');
    });
  }

  function manage(item: Property, action: 'list' | 'free' | 'delist') {
    if (action === 'list' && capacity.active >= capacity.total) {
      setPreferred(item.id);
      navigate('plans');
      return;
    }
    void run(async () => {
      if (action === 'list' && !item.delisted && ['PAUSED','ARCHIVED'].includes(item.status)) {
        await restore(item.id);
      } else {
        await changeVisibility(token, item.id, action);
      }
      await refresh();
    });
  }

  if (!page) return null;
  const planPage = page === 'plans';
  const header = (
    <>
      <View className="rounded-3xl bg-slate-950 p-5 mb-4">
        <View className="flex-row items-center">
          <Crown size={18} color="#fbbf24"/>
          <Text className="ml-2 text-amber-300 font-bold">{paid ? 'Premium ' + capacity.total : 'You’re on the free tier'}</Text>
        </View>
        <Text className="text-white font-black text-2xl mt-3">{capacity.active} / {capacity.total} active</Text>
        <Text className="text-slate-200 text-sm leading-5 mt-2">10 free slots · Each free listing lasts 3 months.</Text>
        <Text className="text-slate-300 text-xs mt-2">{free} free slots available{paid ? '  ·  ' + (capacity.total - capacity.active - free) + ' premium available' : ''}</Text>
        {capacity.expires_at && <Text className="text-amber-200 mt-2">Current period through {date(capacity.expires_at)}</Text>}
      </View>
      <View className="flex-row rounded-2xl bg-slate-200 p-1 mb-4">
        {(['listings','plans'] as const).map(tab => (
          <Pressable key={tab} onPress={() => { setPreferred(); navigate(tab); }} className={'flex-1 items-center rounded-xl py-3 ' + (tab === page ? 'bg-white' : '')}>
            <Text className="font-bold text-slate-900">{tab === 'listings' ? 'My listings' : 'Premium plans'}</Text>
          </Pressable>
        ))}
      </View>
      {capacity.plan_hold > 0 && <Pressable onPress={() => navigate(free ? 'listings' : 'plans')} className="bg-amber-100 rounded-2xl p-4 mb-4">
        <Text className="text-amber-900 font-semibold">{capacity.plan_hold} on hold. {free ? 'Choose a listing to use a free slot.' : 'Choose a plan to bring listings back online.'}</Text>
      </Pressable>}
      {planPage && <>
        {preferred && <Text className="mb-2 text-emerald-800 font-bold">First to list · {properties.find(item => item.id === preferred)?.title}</Text>}
        <Text className="font-black text-xl text-slate-950">Monthly premium plans</Text>
        <Text className="text-slate-600 mt-1 mb-4 leading-5">Each total includes your 10 free slots. {storeName} charges the monthly price automatically until you cancel. Cancel before renewal. Premium listings remain active through the paid period.</Text>
        {paid && <Text className="text-slate-700 mb-3">Manage your plan in {storeName} Subscriptions. Delist a property to reuse a slot now.</Text>}
        {isMobileStore && <Pressable onPress={() => Linking.openURL(manageUrl)} className="mb-4">
          <Text className="text-blue-700 font-bold">Manage or cancel subscription</Text>
        </Pressable>}
        {plans.map(([tier, fallback]) => {
          const id = product(tier);
          const enabled = Boolean(ready && prices[id] && !busy && !paid && !retry);
          return <View key={tier} className="bg-white border border-slate-200 rounded-2xl p-4 mb-3">
            <View className="flex-row items-center justify-between">
              <Text className="font-black text-slate-950 text-lg">Premium {tier}</Text>
              <Text className="font-black text-lg text-slate-950">{prices[id] || fallback} / mo</Text>
            </View>
            <Text className="text-slate-500 mt-1">{tier} total listings · {tier-10} premium</Text>
            {isMobileStore && !paid && <Pressable disabled={!enabled} onPress={() => purchase(id)}
              className={'mt-3 py-3 rounded-xl items-center ' + (enabled ? 'bg-amber-400' : 'bg-slate-100')}>
              <Text className="font-bold text-slate-900">{busy ? 'Please wait…' : enabled ? 'Subscribe with ' + storeName : 'Purchase unavailable'}</Text>
            </Pressable>}
            {tier === capacity.total && <Text className="text-emerald-700 mt-2 font-bold">Current plan</Text>}
          </View>;
        })}
        {!isMobileStore ? <Text className="text-slate-600">Purchases are available on mobile devices. Your active plan works across devices.</Text>
          : <Pressable disabled={busy} className="py-4" onPress={() => run(async () => {
              await recover(true);
              await refresh();
              if (store && ready) setPrices(await store.prices(plans.map(([tier]) => product(tier))));
              Alert.alert('Listings refreshed', 'Your account and available purchases have been checked.');
            })}>
              <Text className="font-bold text-center text-slate-900">{retry ? 'Retry purchase verification' : 'Restore purchases & refresh'}</Text>
            </Pressable>}
      </>}
    </>
  );
  return <Modal animationType="slide" visible onRequestClose={() => navigate(null)}>
    <SafeAreaView className="flex-1 bg-slate-50">
      <View className="flex-row items-center justify-between px-5 py-3">
        <Text className="font-black text-xl text-slate-950">Listings &amp; plans</Text>
        <Pressable accessibilityLabel="Close" hitSlop={10} onPress={() => navigate(null)} className="bg-slate-200 rounded-full p-2"><X size={18}/></Pressable>
      </View>
      <FlatList key={page} data={planPage ? [] : properties} keyExtractor={p => p.id} ListHeaderComponent={header}
        refreshing={busy} onRefresh={() => run(refresh)} contentContainerStyle={{paddingHorizontal:20,paddingBottom:30}}
        ListEmptyComponent={planPage ? undefined : <Text className="text-center text-slate-500 py-8">Your listings will appear here.</Text>}
        renderItem={({item}) => {
          const live = item.status === 'ACTIVE';
          const relist = ['PAUSED','ARCHIVED','EXPIRED','PLAN_HOLD'].includes(item.status);
          const status = item.status === 'PLAN_HOLD' && item.slotType === 'premium' ? 'Premium expired' : item.status.replace(/_/g,' ').toLowerCase();
          return <View className="rounded-2xl bg-white border border-slate-200 p-4 mb-3">
            <View className="flex-row items-center">
              <PropertyPhoto source={{uri:item.imageUrl}} className="w-14 h-14 rounded-xl bg-slate-100"/>
              <View className="flex-1 ml-3">
                <Text className="font-bold text-base text-slate-950">{item.title}</Text>
                <Text className={live ? 'text-emerald-700 font-semibold' : 'text-amber-800 font-semibold'}>{item.slotType ? (item.slotType === 'free' ? 'Free' : 'Premium') + ' · ' : ''}{status}</Text>
              </View>
            </View>
            {item.slotStart && item.slotEnd && <Text className="text-xs text-slate-600 my-3">{date(item.slotStart)}  —  {date(item.slotEnd)}</Text>}
            {live && <View className="flex-row justify-between flex-wrap">
              <Pressable disabled={busy} className="py-2" onPress={() => Alert.alert('Delist property?',item.title + ' will be hidden from customers.', [
                {text:'Cancel'}, {text:'Delist',style:'destructive',onPress:()=>manage(item,'delist')},
              ])}><Text className="text-red-700 font-bold">Delist</Text></Pressable>
              {item.slotType === 'premium' && free > 0 && <Pressable disabled={busy} className="py-2" onPress={()=>manage(item,'free')}><Text className="font-bold">Move to free slot</Text></Pressable>}
            </View>}
            {relist && <Pressable className="bg-slate-950 rounded-xl p-3 mt-2" disabled={busy} onPress={()=>manage(item,'list')}>
              <Text className="text-center font-bold text-white">{item.status === 'EXPIRED' ? 'Renew listing' : 'List again'}{free ? ' · Use free slot' : capacity.active >= capacity.total ? ' · View plans' : ' · Use premium slot'}</Text>
            </Pressable>}
          </View>;
        }}/>
    </SafeAreaView>
  </Modal>;
}
