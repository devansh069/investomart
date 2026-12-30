import { VisitDatePicker, visitToday } from './VisitDatePicker';
import type { StoredSession } from '../../../core/auth/session';
import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, Alert } from 'react-native';
import { Property, Inquiry } from '../../../types';
import { X, CheckCircle, ArrowRight } from 'lucide-react-native';

interface RentBookingModalProps {
  account?: Pick<StoredSession['account'], 'name' | 'phone'>;
  property: Property;
  purpose: NonNullable<Inquiry['purpose']>;
  onClose: () => void;
  onSubmitBooking: (inquiry: Inquiry) => Promise<void> | void;
}

export const RentBookingModal: React.FC<RentBookingModalProps> = ({
  account,
  property,
  purpose,
  onClose,
  onSubmitBooking,
}) => {
  const [isSent, setIsSent] = useState(false);
  const [tenantName, setTenantName] = useState(account?.name?.trim() || '');
  const [tenantPhone, setTenantPhone] = useState(account?.phone?.trim() || '');
  const [tenantEmail, setTenantEmail] = useState('');
  const [visitDate, setVisitDate] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isVisit = purpose === 'visit';
  const labels = {
    visit: ['Book a Visit', 'Request Visit', 'Visit Requested!'],
    enquiry: ['Property Enquiry', 'Send Enquiry', 'Enquiry Received!'],
    message: ['Message Provider', 'Send Message', 'Message Saved'],
    callback: ['Request a Call', 'Request Callback', 'Callback Requested'],
  }[purpose];

  const handleSubmit = async () => {
    if (!tenantName.trim() || !tenantPhone.trim()) {
      Alert.alert('Required fields', 'Please provide your name and phone number.');
      return;
    }

    if (purpose === 'message' && !message.trim()) {
      Alert.alert('Message required', 'Please enter a message for the provider.');
      return;
    }
    if (isVisit && (!visitDate || visitDate < visitToday())) {
      Alert.alert('Visit date required', 'Please select today or a later date.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onSubmitBooking({
        id: `inquiry_${Date.now()}`,
        propertyId: property.id,
        propertyTitle: property.title,
        propertyRent: property.rent,
        customerName: tenantName.trim(),
        customerPhone: tenantPhone.trim(),
        customerEmail: tenantEmail.trim(),
        message: message.trim(),
        purpose,
        visitDate: isVisit ? visitDate : undefined,
        createdAt: 'Just now',
        status: 'NEW',
      });
      setIsSent(true);
    } catch (error) {
      Alert.alert('Unable to send enquiry', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!isSubmitting) onClose();
  };

  return (
    <Modal visible onRequestClose={handleClose} animationType="slide" transparent>
      <View className="flex-1 justify-end bg-black/50">
        <View className="bg-white rounded-t-3xl p-6 max-h-[92%] shadow-2xl border-t border-slate-100">
          <View className="flex-row items-center justify-between pb-3 border-b border-slate-100">
            <View>
              <Text className="text-lg font-black text-slate-900">{labels[0]}</Text>
              <Text className="text-xs text-slate-500 mt-0.5">{property.title.slice(0, 36)}...</Text>
            </View>
            {!isSent && (
              <TouchableOpacity onPress={handleClose} className="w-9 h-9 rounded-full bg-slate-100 items-center justify-center">
                <X size={18} color="#64748b" />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} className="pt-4">
            {!isSent ? (
              <View>
                <View className="bg-slate-50 p-4 rounded-2xl border border-slate-200 mb-4">
                  <View className="flex-row justify-between mb-1.5">
                    <Text className="text-xs text-slate-500">{property.listingType === 'Rent' ? 'Monthly Rent:' : 'Price:'}</Text>
                    <Text className="text-sm font-bold text-slate-900">{property.priceDisplay || `₹${property.rent.toLocaleString('en-IN')}`}</Text>
                  </View>
                  {property.listingType === 'Rent' && property.deposit != null && property.deposit > 0 && (
                    <View className="flex-row justify-between">
                      <Text className="text-xs text-slate-500">Security Deposit:</Text>
                      <Text className="text-sm font-semibold text-slate-700">₹{property.deposit.toLocaleString('en-IN')}</Text>
                    </View>
                  )}
                </View>

                <Text className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Your Information</Text>
                <View className="mb-3">
                  <Text className="text-xs font-medium text-slate-600 mb-1">Your Name</Text>
                  <TextInput value={tenantName} onChangeText={setTenantName} autoCapitalize="words" className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 text-sm" />
                </View>
                <View className="mb-3">
                  <Text className="text-xs font-medium text-slate-600 mb-1">Phone Number</Text>
                  <TextInput value={tenantPhone} onChangeText={setTenantPhone} keyboardType="phone-pad" className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 text-sm" />
                </View>
                <View className="mb-3">
                  <Text className="text-xs font-medium text-slate-600 mb-1">Email (optional)</Text>
                  <TextInput value={tenantEmail} onChangeText={setTenantEmail} keyboardType="email-address" autoCapitalize="none" className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 text-sm" />
                </View>
                {isVisit && <VisitDatePicker value={visitDate} onChange={setVisitDate} />}
                <View className="mb-5">
                  <Text className="text-xs font-medium text-slate-600 mb-1">Message for Provider {purpose === 'message' ? '(required)' : '(optional)'}</Text>
                  <TextInput value={message} onChangeText={setMessage} multiline numberOfLines={3} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 text-sm" />
                </View>
                <TouchableOpacity disabled={isSubmitting} onPress={handleSubmit} activeOpacity={0.85} className={`py-3.5 rounded-2xl flex-row items-center justify-center mb-4 ${isSubmitting ? 'bg-slate-400' : 'bg-slate-950'}`}>
                  <Text className="text-white font-bold text-sm mr-2">{isSubmitting ? 'Sending...' : labels[1]}</Text>
                  <ArrowRight size={16} color="#ffffff" />
                </TouchableOpacity>
              </View>
            ) : (
              <View className="items-center py-6">
                <View className="w-16 h-16 rounded-full bg-emerald-100 items-center justify-center mb-4"><CheckCircle size={36} color="#059669" /></View>
                <Text className="text-2xl font-black text-slate-900 text-center mb-1">{labels[2]}</Text>
                <Text className="text-xs text-slate-500 text-center max-w-xs mb-6">{isVisit ? 'Your request has been saved. The visit is pending confirmation.' : 'Your request has been recorded for this property.'}</Text>
                <View className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-200 mb-6">
                  <View className="flex-row justify-between mb-2"><Text className="text-xs text-slate-500">Property:</Text><Text className="text-xs font-semibold text-slate-800 flex-1 text-right ml-2" numberOfLines={1}>{property.title}</Text></View>
                  <View className="flex-row justify-between"><Text className="text-xs text-slate-500">Applicant:</Text><Text className="text-xs font-bold text-slate-800">{tenantName}</Text></View>
                </View>
                <TouchableOpacity onPress={handleClose} activeOpacity={0.85} className="w-full bg-slate-950 py-3.5 rounded-2xl items-center"><Text className="text-white font-bold text-sm">Back to Property</Text></TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
