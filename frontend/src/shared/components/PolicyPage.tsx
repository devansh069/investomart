import React from 'react';
import { Alert, Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';

export const policies = {
  'Terms & Conditions': [
    ['Using InvestorMart', 'Use accurate account details and keep verification codes private. Use enquiries and chat for genuine property discussions.'],
    ['Property listings', 'Only submit properties you have permission to advertise. Listings are subject to review. Check availability, ownership, documents and prices independently before making commitments.'],
    ['Visits and enquiries', 'Sending a request shares your submitted details with the listing provider. A request does not reserve a property or confirm a visit.'],
    ['Premium listings', 'Each free listing lasts three months. Monthly premium plans increase the total active listing limit. See Payment Policy for billing and renewal details.'],
  ],
  'Privacy Policy': [
    ['Account and activity', 'InvestorMart stores account details, saved homes, listings, enquiries and chat messages to provide these services. Guest favourites stay on this device until login.'],
    ['Sharing', 'Your submitted contact details and requests are shared with the listing provider. Administrators can review listings and enquiries. Published listing details and photos are visible to other users.'],
    ['Phone permissions', 'Location helps find your city. The app records your location permission choice. Selected photos can be uploaded with listings. Push notifications use a device token to deliver alerts. Manage access in device settings.'],
    ['Purchases and support', 'Apple processes iPhone subscription payments. InvestorMart stores transaction identifiers and subscription status to manage listing limits. Use Help & Support for privacy questions or account requests.'],
  ],
  'Refund Policy': [
    ['Apple subscriptions', 'Apple reviews refund requests for purchases made through the App Store. Eligibility varies. Sign in to Apple’s Report a Problem page, choose Request a refund and select the purchase.'],
    ['Cancellation', 'Cancelling future renewals does not automatically request a refund. If Apple revokes access, premium listings may become inactive.'],
  ],
  'Payment Policy': [
    ['Monthly plans', 'Premium 20, 50, 100 and 200 are total active listing limits, including 10 free slots. The price shown by Apple at checkout applies.'],
    ['Renewal and cancellation', 'Apple charges your Apple Account when you confirm a subscription. It renews monthly unless cancelled at least 24 hours before the current period ends. Manage or cancel in Apple Subscriptions.'],
    ['When access ends', 'Premium listings become inactive when paid access expires. Free listings keep their own expiry dates. You can use a vacant free slot or renew to reactivate eligible listings.'],
  ],
};
export type Policy = keyof typeof policies;

export function PageHeader({ title, back }: { title: string; back: () => void }) {
  return <View className="bg-white flex-row items-center py-2 px-4 border-b border-slate-100">
    <TouchableOpacity accessibilityLabel="Back" onPress={back} className="w-11 h-11 items-center justify-center rounded-full bg-slate-50">
      <ArrowLeft size={20} color="#0f172a"/>
    </TouchableOpacity>
    <Text className="flex-1 text-center mr-11 text-lg font-bold text-slate-950">{title}</Text>
  </View>;
}

export function PolicyPage({ title, back }: { title: Policy; back: () => void }) {
  return <View className="flex-1 bg-white">
    <PageHeader title={title} back={back}/>
    <ScrollView contentContainerStyle={{padding:22, paddingBottom:48}}>
      {policies[title].map(([heading, body]) => <View key={heading} className="mb-5">
        <Text className="text-base font-bold text-slate-950 mb-2">{heading}</Text>
        <Text className="text-slate-600 leading-6">{body}</Text>
      </View>)}
      {title === 'Refund Policy' && <Text accessibilityRole="link" className="text-emerald-700 underline font-semibold"
        onPress={() => Linking.openURL('https://reportaproblem.apple.com/').catch(() => Alert.alert('Visit reportaproblem.apple.com'))}>Request a refund from Apple</Text>}
    </ScrollView>
  </View>;
}
