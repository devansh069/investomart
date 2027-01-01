import React, { useState } from 'react';
import { Alert, ActivityIndicator, Image, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ChevronRight, Pencil, Settings, UserRound } from 'lucide-react-native';
import type { StoredSession } from '../../../core/auth/session';
import type { ProfileUpdate } from '../../../core/api/investormart';
import { ApiError } from '../../../core/api/client';

import * as ImagePicker from 'expo-image-picker';
import { ProfileSettings } from './ProfileSettings';

interface Props {
  token?: string;
  onPhoto?: (kind: 'avatar' | 'cover', uri: string) => Promise<void>;
  account?: StoredSession['account'];
  saved: number;
  listings?: number;
  onOpenListings: () => void;
  enquiries?: number;
  onLogin: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
  onRequestCode?: (phone: string) => Promise<{ challenge_id: string }>;
  onSave?: (updates: ProfileUpdate) => Promise<void>;
}

function Editor({ account, onSave, onClose, onRequestCode }: {
  account: StoredSession['account'];
  onSave: (updates: ProfileUpdate) => Promise<void>;
  onClose: () => void;
  onRequestCode: NonNullable<Props['onRequestCode']>;
}) {
  const provider = ['builder', 'broker', 'owner'].includes(account.role);
  const [company, setCompany] = useState(account.company_name || '');
  const [bio, setBio] = useState(String(account.profile?.bio ?? account.profile?.about ?? account.profile?.description ?? ''));
  const [tagline, setTagline] = useState(String(account.profile?.tagline ?? ''));
  const [name, setName] = useState(account.name || '');
  const original = account.phone.replace(/^\+91/, '');
  const [phone, setPhone] = useState(original);
  const [email, setEmail] = useState(account.email || '');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = phone !== original;
  const input = 'mt-1 mb-3 px-3 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900';

  const submit = async () => {
    if (busy) return;
    if (!name.trim()) return Alert.alert('Enter your name');
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return Alert.alert('Enter a valid email');
    if (changed && !/^[6-9]\d{9}$/.test(phone)) return Alert.alert('Enter a valid 10-digit mobile number');
    if (changed && challenge && code.length !== 6) return Alert.alert('Enter the 6-digit OTP');
    setBusy(true);
    try {
      if (changed && !challenge) {
        const response = await onRequestCode(phone);
        setChallenge(response.challenge_id);
        return;
      }
      await onSave({
        name: name.trim(), email: email.trim(),
        ...(provider ? { company_name: company.trim(), profile: { ...account.profile, bio: bio.trim(), tagline: tagline.trim() } } : {}),
        ...(changed ? { phone, challenge_id: challenge, otp: code } : {}),
      });
      onClose();
    } catch (error) {
      const detail = error instanceof ApiError ? Object.values(error.body?.errors ?? {}).flat()[0] : undefined;
      Alert.alert('Could not update profile', detail || (error instanceof Error ? error.message : 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="mt-4">
      <Text className="text-xs text-slate-500">Name</Text>
      <TextInput editable={!busy} accessibilityLabel="Name" value={name} onChangeText={setName} maxLength={120} className={input} />
      <Text className="text-xs text-slate-500">Mobile number (+91)</Text>
      <TextInput editable={!busy && !account.is_admin} accessibilityLabel="Mobile number" value={phone} keyboardType="phone-pad" maxLength={10}
        onChangeText={value => { setPhone(value.replace(/\D/g, '')); setChallenge(''); setCode(''); }} className={input} />
      {changed && !!challenge && (
        <View>
          <Text className="text-xs text-slate-500">OTP sent to +91 {phone}</Text>
          <TextInput editable={!busy} accessibilityLabel="Verification code" keyboardType="number-pad" autoComplete="one-time-code"
            value={code} onChangeText={setCode} maxLength={6} className={input} />
          <TouchableOpacity disabled={busy} onPress={() => { setChallenge(''); setCode(''); }} className="mb-3">
            <Text className="text-sm font-semibold text-blue-700">Request another code</Text>
          </TouchableOpacity>
        </View>
      )}
      <Text className="text-xs text-slate-500">Email</Text>
      <TextInput editable={!busy} accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none"
        keyboardType="email-address" maxLength={160} className={input} />
      {provider && <>
        <Text className="text-xs text-slate-500">Company</Text>
        <TextInput editable={!busy} accessibilityLabel="Company" value={company} onChangeText={setCompany} maxLength={160} className={input} />
        <Text className="text-xs text-slate-500">Tagline</Text>
        <TextInput editable={!busy} accessibilityLabel="Tagline" value={tagline} onChangeText={setTagline} maxLength={160} className={input} />
        <Text className="text-xs text-slate-500">About</Text>
        <TextInput editable={!busy} accessibilityLabel="About" multiline value={bio} onChangeText={setBio} maxLength={2000} className={input} />
      </>}
      <View className="flex-row items-center gap-3 mt-1">
        <TouchableOpacity disabled={busy} onPress={onClose} className="px-4 py-3">
          <Text className="text-slate-600 font-semibold">Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={busy} onPress={submit} className="flex-1 rounded-full py-3 bg-slate-950 items-center">
          <Text className="text-white font-bold">{busy ? 'Please wait…' : changed && !challenge ? 'Send OTP' : changed ? 'Verify & Save' : 'Save Changes'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function ProfileScreen({ onPhoto, token, listings, onOpenListings, account, saved, enquiries, onLogin, onLogout, onOpenAdmin, onSave, onRequestCode }: Props) {
  const [page,setPage] = useState<'Settings' | 'My Queries' | null>(null);
  const [editing, setEditing] = useState(false);
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const [failedCover, setFailedCover] = useState<string>();
  const [uploading, setUploading] = useState<'avatar' | 'cover'>();
  const [preview, setPreview] = useState<{kind:'avatar' | 'cover'; uri:string}>();
  const pick = async (kind: 'avatar' | 'cover') => {
    if (!onPhoto || uploading) return;
    try {
      setUploading(kind);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: kind === 'avatar', aspect: [1, 1], quality: 0.85,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled) return;
      const uri = result.assets[0].uri;
      setPreview({kind, uri});
      await onPhoto(kind, uri);
    } catch (error) {
      Alert.alert('Could not update photo', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setUploading(undefined);
      setPreview(undefined);
    }
  };
  const avatar = preview?.kind === 'avatar' ? preview.uri : account?.avatar_url;
  const cover = preview?.kind === 'cover' ? preview.uri : account?.cover_url;
  const editPhoto = (kind: 'avatar' | 'cover') => account && onPhoto && (
    <TouchableOpacity accessibilityRole="button" disabled={!!uploading || editing} hitSlop={5}
      accessibilityLabel={kind === 'avatar' ? 'Change profile photo' : 'Change cover photo'}
      onPress={() => Alert.alert(kind === 'avatar' ? 'Change profile photo' : 'Change cover photo',
        'Anyone with the image link can view this photo. Choose a JPEG, PNG or WebP up to 10 MB.',
        [{text:'Cancel', style:'cancel'}, {text:'Choose photo', onPress:()=>void pick(kind)}])}
      className={kind === 'cover' ? 'absolute top-3 right-4 bg-white rounded-full w-10 h-10 items-center justify-center' :
        'absolute bottom-0 right-0 bg-emerald-700 border-2 border-white rounded-full w-9 h-9 items-center justify-center'}>
      {uploading === kind ? <ActivityIndicator color={kind === 'cover' ? '#0f172a' : '#fff'}/> :
        <Pencil size={16} color={kind === 'cover' ? '#0f172a' : '#fff'}/>}
    </TouchableOpacity>
  );
  const name = account ? account.name || account.company_name || 'InvestorMart User' : 'Guest';
  const details = [['Name', name], ['Mobile number', account?.phone], ['Email', account?.email]];
  if (listings != null) {
    details.push(['Company', account?.company_name], ['Tagline', String(account?.profile?.tagline ?? '')],
      ['About', String(account?.profile?.bio ?? account?.profile?.about ?? account?.profile?.description ?? '')]);
  }
  return (
    <ScrollView className="flex-1 bg-white" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {page && <ProfileSettings token={token} listings={listings} initial={page} close={()=>setPage(null)}
        onLogin={onLogin} onLogout={onLogout} onOpenListings={onOpenListings}/>}
      <View className="items-center justify-center">
        <Text className="text-center py-4 text-lg font-bold text-slate-950">My Profile</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Settings" onPress={()=>setPage('Settings')}
          className="absolute right-4 w-11 h-11 items-center justify-center bg-slate-50 rounded-full">
          <Settings size={21} color="#0f172a"/>
        </TouchableOpacity>
      </View>
      <View className="items-center">
        <View className="w-full h-36 bg-slate-100">
          <Image source={cover && cover !== failedCover ? {uri:cover, cache:'force-cache'} :
            listings != null ? require('../../../../assets/broker-role-building.jpg') : require('../../../../assets/landing-villa.jpg')}
            fadeDuration={0} resizeMethod="resize" onError={() => setFailedCover(cover ?? undefined)} className="w-full h-full" resizeMode="cover" />
          {editPhoto('cover')}
        </View>
        <View className="-mt-12 w-24 h-24">
          <View className="w-full h-full rounded-full border-4 border-white bg-slate-900 overflow-hidden items-center justify-center">
            {avatar && avatar !== failedAvatar
              ? <Image fadeDuration={0} resizeMethod="resize" source={{ uri: avatar, cache: 'force-cache' }} className="w-full h-full" onError={() => setFailedAvatar(avatar ?? undefined)} />
              : <UserRound size={42} color="#a7f3d0" />}
          </View>
          {editPhoto('avatar')}
        </View>
        <Text className="text-xl font-bold text-slate-950 mt-2 text-center">{name}</Text>
        {!account && (
          <TouchableOpacity onPress={onLogin} className="mt-3 px-9 py-3 bg-slate-950 rounded-full">
            <Text className="font-bold text-white">Log In</Text>
          </TouchableOpacity>
        )}
      </View>
      {!account ? <Text className="text-center text-sm text-slate-500 mx-8 mt-4">Log in to sync saved homes, send messages and track your queries.</Text> :
      <View className="mx-5 mt-5 p-4 rounded-2xl border border-slate-200">
        <View className="flex-row justify-between items-center">
          <Text className="text-base font-bold text-slate-950">Basic Details</Text>
          {account && onSave && !uploading && !editing && (
            <TouchableOpacity accessibilityLabel="Edit basic details" hitSlop={10} onPress={() => setEditing(true)} className="rounded-full p-2 bg-slate-100">
              <Pencil size={16} color="#0f172a" />
            </TouchableOpacity>
          )}

        </View>
        {editing && account && onSave && onRequestCode ? <Editor onRequestCode={onRequestCode} account={account} onSave={onSave} onClose={() => setEditing(false)} /> :
          details.map(([label, value]) => (
            <View key={label} className="flex-row items-center mt-4">
              <Text className="text-sm text-slate-500">{label}</Text>
              <Text className="flex-1 ml-3 text-right text-sm font-semibold text-slate-900">{value || (account ? 'Not provided' : '—')}</Text>
            </View>
          ))}
      </View>}
      <View className="mx-5 my-5 flex-row items-center bg-slate-50 rounded-2xl py-4">
        {[[saved, 'Saved Homes'], ...(enquiries === undefined ? [] : [[enquiries, listings == null ? 'Enquiries Made' : 'Enquiries']])].map(([count, label], i) => (
          <View key={label} className={i ? 'flex-1 items-center border-l border-slate-200' : 'flex-1 items-center'}>
            <Text className="text-lg font-bold text-slate-950">{count}</Text>
            <Text className="text-xs text-slate-500">{label}</Text>
          </View>
        ))}
      </View>
      {account && <View className="mx-5 mb-8 rounded-2xl border border-slate-200">
        {listings != null && (
          <TouchableOpacity className="p-4 flex-row items-center border-b border-slate-100" onPress={onOpenListings}>
            <Text className="flex-1 font-semibold text-slate-900">My Properties ({listings})</Text>
            <ChevronRight size={18} color="#64748b" />
          </TouchableOpacity>
        )}
        {account && listings == null && <TouchableOpacity className="p-4 flex-row items-center" onPress={()=>setPage('My Queries')}>
          <Text className="flex-1 font-semibold text-slate-900">My Queries</Text>
          <ChevronRight size={18} color="#64748b"/>
        </TouchableOpacity>}
        {account?.is_admin && <TouchableOpacity className="p-4 border-t border-slate-100" onPress={onOpenAdmin}>
          <Text className="font-semibold">Admin Panel</Text>
        </TouchableOpacity>}
      </View>}
    </ScrollView>
  );
}
