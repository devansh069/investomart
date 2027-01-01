import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, Linking, Modal, PermissionsAndroid, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, Building2, Camera, ChevronRight, FileText, HelpCircle, Image, LogIn, LogOut, MapPin, MessagesSquare } from 'lucide-react-native';
import * as Location from 'expo-location';
import * as Picker from 'expo-image-picker';
import { apiRequest } from '../../../core/api/client';
import { PageHeader, policies, PolicyPage, type Policy } from '../../../shared/components/PolicyPage';

type Page = 'Settings' | 'My Queries' | Policy;
type Query = { id: string; property: string; purpose: 'enquiry' | 'visit' | 'callback'; visit?: string; message?: string; created: string; status: string };
const support = 'support@investomart.com';
const permissionRows = [
  ['Location', MapPin, async () => Location.getForegroundPermissionsAsync()],
  ['Media library', Image, async () => {
    // The system picker on Android 13+ works without broad photo access.
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const permissions = PermissionsAndroid.PERMISSIONS;
      if (await PermissionsAndroid.check(permissions.READ_MEDIA_IMAGES)) return 'Allowed';
      if (Platform.Version >= 34 && await PermissionsAndroid.check(permissions.READ_MEDIA_VISUAL_USER_SELECTED)) return 'Limited';
      return 'Picker only';
    }
    return Picker.getMediaLibraryPermissionsAsync();
  }],
  ['Camera', Camera, async () => Picker.getCameraPermissionsAsync()],
  ['Notifications', Bell, async () => {
    const notifications = await import('expo-notifications');
    const permission = await notifications.getPermissionsAsync();
    if (permission.ios?.status === notifications.IosAuthorizationStatus.PROVISIONAL) return 'Quiet delivery';
    return permission;
  }],
] as const;

function Permissions() {
  const [values, setValues] = useState<Record<string,string>>({});
  useEffect(() => {
    let version = 0;
    const refresh = () => {
      const current = ++version;
      permissionRows.forEach(async ([name, , read]) => {
        let value = 'Unavailable';
        try {
          const result = await read();
          if (typeof result === 'string') value = result;
          else if ('accessPrivileges' in result && result.accessPrivileges === 'limited') value = 'Limited';
          else value = result.granted ? 'Allowed' : result.status === 'undetermined' ? 'Not requested' : 'Denied';
        } catch { /* Some device runtimes do not expose all permissions. */ }
        if (current === version) setValues(previous => ({...previous, [name]:value}));
      });
    };
    refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { version++; listener.remove(); };
  }, []);
  const open = () => {
    if (Platform.OS === 'web') return Alert.alert('Manage permissions in your browser settings.');
    Linking.openSettings().catch(() => Alert.alert('Open your device settings to change permissions.'));
  };
  return <>
    <Section title="User permissions"/>
    <View className="bg-white rounded-2xl overflow-hidden">
      {permissionRows.map(([name, Icon]) => <Row key={name} label={name} Icon={Icon} value={values[name] ?? 'Checking…'} press={open}/>)}
    </View>
    <Text className="text-xs text-slate-500 mt-2">Tap a permission to manage access in device settings.</Text>
  </>;
}

function Section({title}: {title:string}) {
  return <Text className="text-sm font-bold text-slate-900 mt-5 mb-2">{title}</Text>;
}

function Row({label, Icon, press, value, danger}: {label:string; Icon: typeof MapPin; press:()=>void; value?:string; danger?:boolean}) {
  return <TouchableOpacity accessibilityRole="button" onPress={press} className="flex-row items-center p-4 border-b border-slate-100">
    <Icon size={19} color={danger ? '#dc2626' : '#0f172a'}/>
    <Text className={'flex-1 mx-3 font-semibold ' + (danger ? 'text-red-600' : 'text-slate-900')}>{label}</Text>
    {!!value && <Text className={'text-xs mr-2 ' + (value === 'Allowed' ? 'text-emerald-700' : 'text-slate-500')}>{value}</Text>}
    <ChevronRight size={16} color="#64748b"/>
  </TouchableOpacity>;
}

function Queries({token}: {token:string}) {
  const [items,setItems] = useState<Query[]>();
  const [error,setError] = useState(false);
  const [reload,setReload] = useState(0);
  useEffect(() => {
    let mounted = true;
    setError(false);
    apiRequest<{queries: Query[]}>('me/queries', {accessToken:token})
      .then(result => { if (mounted) setItems(result.data.queries); })
      .catch(() => { if (mounted) setError(true); });
    return () => { mounted = false; };
  }, [token,reload]);
  if (error) return <TouchableOpacity className="p-6" onPress={() => setReload(n=>n+1)}><Text>Couldn’t load your queries. Tap to retry.</Text></TouchableOpacity>;
  if (!items) return <ActivityIndicator className="mt-8"/>;
  return <FlatList data={items} keyExtractor={item=>item.id} contentContainerStyle={{padding:18}}
    ListEmptyComponent={<Text className="text-center text-slate-500 mt-8">Your enquiries, visit requests and callbacks will appear here.</Text>}
    renderItem={({item}) => <View className="p-4 mb-3 bg-white rounded-2xl">
      <Text className="font-semibold text-emerald-700">{{enquiry:'Property enquiry',visit:'Visit request',callback:'Callback request'}[item.purpose]} · {item.status}</Text>
      <Text className="mt-2 font-bold text-slate-950 text-base">{item.property}</Text>
      {!!item.visit && <Text className="mt-2 text-slate-700">Visit date · {item.visit}</Text>}
      {!!item.message && <Text className="mt-2 text-slate-600">{item.message}</Text>}
      <Text className="text-xs text-slate-500 mt-3">{new Date(item.created).toLocaleDateString('en-IN')}</Text>
    </View>}/>;
}

type Props = {
  token?: string; listings?: number; initial: 'Settings' | 'My Queries'; close:()=>void;
  onLogin:()=>void; onLogout:()=>void; onOpenListings:()=>void;
};
export function ProfileSettings({token, listings, initial, close, onLogin, onLogout, onOpenListings}:Props) {
  const [page,setPage] = useState<Page>(initial);
  const back = () => page === initial ? close() : setPage('Settings');
  const exit = (action:()=>void) => { close(); action(); };
  return <Modal animationType="slide" onRequestClose={back}>
    <SafeAreaView className="flex-1 bg-slate-50">
      {page === 'Settings' ? <>
        <PageHeader title={page} back={back}/>
        <ScrollView className="px-5" contentContainerStyle={{paddingBottom:36}}>
          <Permissions/>
          <Section title="Documents"/>
          <View className="bg-white rounded-2xl overflow-hidden">
            {(Object.keys(policies) as Policy[]).map(title => <Row key={title} label={title} Icon={FileText} press={()=>setPage(title)}/>)}
          </View>
          <Section title={token ? 'Account' : 'Guest'}/>
          <View className="bg-white rounded-2xl overflow-hidden">
            {token && (listings != null ? <Row label="My Properties" Icon={Building2} press={()=>exit(onOpenListings)}/> :
              <Row label="My Queries" Icon={MessagesSquare} press={()=>setPage('My Queries')}/>)}
            <Row label="Help & Support" Icon={HelpCircle} press={()=>Linking.openURL('mailto:'+support).catch(()=>Alert.alert('Help & Support',support))}/>
            {token ? <Row label="Sign Out" danger Icon={LogOut} press={()=>Alert.alert('Sign out','Sign out of your account?',[
              {text:'Cancel',style:'cancel'}, {text:'Sign Out',style:'destructive',onPress:()=>exit(onLogout)},
            ])}/> : <Row label="Log In" Icon={LogIn} press={()=>exit(onLogin)}/>}
          </View>
        </ScrollView>
      </> : page === 'My Queries' ? <>
        <PageHeader title={page} back={back}/>
        {token && <Queries token={token}/>}
      </> : <PolicyPage title={page} back={back}/>}
    </SafeAreaView>
  </Modal>;
}
