import './global.css';
import { useBuilderPush } from './src/core/useBuilderPush';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Image, Keyboard, Text, TouchableOpacity, View } from 'react-native';
import { LockKeyhole } from 'lucide-react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BrandLogo } from './src/shared/components/BrandLogo';

import { NotificationBell, NotificationCenter, type AppAlert } from './src/shared/components/NotificationCenter';
import { apiRequest, onUnauthorized } from './src/core/api/client';
import { readGuestFavorites, saveGuestFavorites } from './src/core/auth/guestFavorites';
import { User, Property, Inquiry, FilterState } from './src/types';
import {
  clearSession,
  readLocationPreference,
  readSession,
  saveLocationPreference,
  saveSession,
  StoredSession,
} from './src/core/auth/session';
import { detectCurrentCity, syncLocationPermission } from './src/core/location/currentCity';
import {
  submitProviderListing,
  fetchListingDraft,
  fetchCities,
  fetchFavorites,
  requestPhoneChangeOtp,
  fetchListings,
  fetchProviderDashboard, changeVisibility, type ListingCapacity,
  fetchProviderInquiries,
  logout,
  mapAccount,
  fetchInquiryCount,
  submitInquiry, mapInquiry, type ApiInquiry,
  toggleFavorite,
  updateInquiryStatus,
  updateMyProfile, uploadProfilePhoto,
  updateProviderListingStatus,
  type ProviderListingStatusAction,
  type ProfileUpdate,
  uploadLegacyPropertyImage,
} from './src/core/api/investormart';

import { BottomNav, CustomerTabKey, BuilderTabKey } from './src/shared/components/BottomNav';
import { CustomerHome } from './src/features/discovery/components/CustomerHome';
import { PropertyDetailModal } from './src/features/discovery/components/PropertyDetailModal';
import { FilterModal } from './src/features/discovery/components/FilterModal';
import { AddPropertyModal, type PropertyListingDraft, type ListingEditDraft } from './src/features/broker/components/AddPropertyModal';
import { ListingManager } from './src/features/broker/components/ListingManager';
import { BuilderDashboard } from './src/features/broker/components/BuilderDashboard';
import { BuilderPropertiesScreen } from './src/features/broker/components/BuilderPropertiesScreen';
import { InquiriesScreen } from './src/features/broker/components/InquiriesScreen';
import { GovtResourcesScreen } from './src/features/resources/components/GovtResourcesScreen';
import { ProfileScreen } from './src/features/profile/components/ProfileScreen';
import { MessagesScreen } from './src/features/messaging/components/MessagesScreen';
import { LandingScreen } from './src/features/onboarding/components/LandingScreen';
import { OtpLoginScreen, type SignupDetails } from './src/features/auth/components/OtpLoginScreen';
import { RoleSelectionScreen } from './src/features/auth/components/RoleSelectionScreen';
import { AdminPanelScreen } from './src/features/admin/components/AdminPanelScreen';

import { defaultFilters } from './src/features/discovery/filters';

const guestUser: User = { id: 'guest', name: 'Guest', email: '', phone: '', role: 'customer' };

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  // Onboarding stages: 'landing' -> 'otp' -> 'role_select' -> 'authenticated'
  const [onboardingStage, setOnboardingStage] = useState<'landing' | 'otp' | 'role_select' | 'authenticated'>('landing');

  // App state
  const [session, setSession] = useState<StoredSession | null>(null);
  const avatar = session?.account.avatar_url;
  const cover = session?.account.cover_url;
  useEffect(() => {
    for (const uri of [avatar, cover]) {
      if (uri?.startsWith('https://')) void Image.prefetch(uri).catch(() => {});
    }
  }, [avatar, cover]);
  useEffect(() => {
    if (!session?.accessToken) return;
    syncLocationPermission();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncLocationPermission();
    });
    return () => subscription.remove();
  }, [session?.accessToken]);

  const [currentUser, setCurrentUser] = useState<User>(guestUser);
  const [properties, setProperties] = useState<Property[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [capacity, setListingCapacity] = useState<ListingCapacity>();
  const [preferred, setPreferred] = useState<string>();
  const [manager, setManager] = useState<'plans' | 'listings' | null>(null);

  // Active navigation tabs
  const [activeCustomerTab, setActiveCustomerTab] = useState<CustomerTabKey>('home');
  const [activeBuilderTab, setActiveBuilderTab] = useState<BuilderTabKey>('home');

  // Modals state
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [editingDraft, setEditingDraft] = useState<ListingEditDraft>();
  const [addPropertyModalVisible, setAddPropertyModalVisible] = useState(false);
  const [detailProperty, setDetailProperty] = useState<Property | null>(null);

  const [favoriteSearch, setFavoriteSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [cities, setCities] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [adminPanelVisible, setAdminPanelVisible] = useState(false);
  const [activeChat, setActiveChat] = useState<Inquiry | null>(null);
  const [chatKeyboardOpen, setChatKeyboardOpen] = useState(false);
  useEffect(() => {
    if (!activeChat) {
      setChatKeyboardOpen(false);
      return;
    }
    setChatKeyboardOpen(Keyboard.isVisible());
    const show = Keyboard.addListener('keyboardDidShow', () => setChatKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setChatKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, [activeChat]);
  const pendingFavorites = useRef(new Set<string>());
  const activeToken = useRef<string | null>(null);
  const guestLogin = useRef(false);
  const [alerts, setAlerts] = useState<AppAlert[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [selectedInquiry, setSelectedInquiry] = useState<string>();

  const hasRequestedInitialLocation = useRef(false);

  useEffect(() => {
    void fetchCities()
      .then(setCities)
      .catch(() => {
        // LocationPickerModal can retry on open if initial fetch fails.
      });
  }, []);

  const persistLocationChoice = useCallback(async (city: string, prompted = true) => {
    await saveLocationPreference({ city, prompted });
    if (!session) return;
    try {
      const account = await updateMyProfile(session.accessToken, {
        preferred_city: city,
        location_prompted: prompted,
      });
      if (activeToken.current !== session.accessToken) return;
      const updatedSession = { ...session, account };
      await saveSession(updatedSession);
      if (activeToken.current === updatedSession.accessToken) setSession(updatedSession);
    } catch {
      // Local preference is already saved; DB will sync on next update.
    }
  }, [session]);

  const handleUpdateFilters = useCallback((nextFilters: FilterState) => {
    setFilters(nextFilters);
    if (nextFilters.city !== filters.city) {
      void persistLocationChoice(nextFilters.city || 'All Cities', true);
    }
  }, [filters.city, persistLocationChoice]);

  useEffect(() => {
    if (
      showSplash ||
      onboardingStage !== 'authenticated' ||
      currentUser.role !== 'customer' ||
      activeCustomerTab !== 'home' ||
      hasRequestedInitialLocation.current
    ) {
      return;
    }
    hasRequestedInitialLocation.current = true;
    void (async () => {
      const localPref = await readLocationPreference();
      const dbPrompted = Boolean(
        session?.account.location_prompted || session?.account.preferred_city,
      );

      if (dbPrompted) {
        const savedCity = session?.account.preferred_city || localPref?.city || 'All Cities';
        setFilters((prev) => ({ ...prev, city: savedCity }));
        await saveLocationPreference({ city: savedCity, prompted: true });
        return;
      }

      if (localPref?.prompted) {
        const savedCity = localPref.city || 'All Cities';
        setFilters((prev) => ({ ...prev, city: savedCity }));
        if (session) {
          void persistLocationChoice(savedCity, true);
        }
        return;
      }

      const detectedCity = await detectCurrentCity(cities);
      const resolvedCity = detectedCity || 'All Cities';
      setFilters((prev) => ({ ...prev, city: resolvedCity }));
      await persistLocationChoice(resolvedCity, true);
    })();
  }, [showSplash, onboardingStage, currentUser.role, activeCustomerTab, cities, session, persistLocationChoice]);

  const loadPublicListings = useCallback(async () => {
    try {
      const catalogue = await fetchListings();
      if (!activeToken.current) setProperties(catalogue);
    } catch {
      Alert.alert('Unable to load properties', 'Please check your internet connection and try again.');
    }
  }, []);

  const resetAccount = useCallback(() => {
    activeToken.current = null;
    pendingFavorites.current = new Set();
    hasRequestedInitialLocation.current = false;
    setSession(null);
    setCurrentUser(guestUser);
    setMade(undefined);
    setActiveChat(null);
    setAlerts([]);
    setAlertsOpen(false);
    setSelectedInquiry(undefined);
    guestLogin.current = false;
    setFavoriteSearch('');
    setFavoriteIds([]);
    setInquiries([]);
    setProperties([]);
    setListingCapacity(undefined);
    setManager(null);
    setPreferred(undefined);
    setFilters(defaultFilters);
    setDetailProperty(null);
    setAdminPanelVisible(false);
    setFilterModalVisible(false);
    setEditingDraft(undefined);
    setAddPropertyModalVisible(false);
    setActiveCustomerTab('home');
    setActiveBuilderTab('home');
    setOnboardingStage('landing');
    void clearSession().catch(() => Alert.alert('Unable to clear the saved session on this device.'));
  }, []);

  const expireSession = useCallback((token: string) => {
    if (token !== activeToken.current) return;
    resetAccount();
    Alert.alert('Session expired', 'Sign in again to access your account.');
  }, [resetAccount]);

  useEffect(() => onUnauthorized(expireSession), [expireSession]);

  useEffect(() => {
    if (!session) return;
    const remaining = Date.parse(session.expiresAt) - Date.now();
    const timer = setTimeout(() => expireSession(session.accessToken), Math.max(0, remaining));
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && Date.now() >= Date.parse(session.expiresAt)) {
        expireSession(session.accessToken);
      }
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [session?.accessToken, session?.expiresAt, expireSession]);

  const beginAccount = useCallback((token: string) => {
    saveGuestFavorites([]);
    activeToken.current = token;
    pendingFavorites.current = new Set();
    setFavoriteIds([]);
    setMade(undefined);
    setActiveChat(null);
    setAlerts([]);
    setAlertsOpen(false);
    setSelectedInquiry(undefined);
    guestLogin.current = false;
    setFavoriteSearch('');
    setDetailProperty(null);
    setInquiries([]);
    setProperties([]);
    setListingCapacity(undefined);
    setManager(null);
    setPreferred(undefined);
    hasRequestedInitialLocation.current = false;
  }, []);

  const loadAuthenticatedData = useCallback(async (activeSession: StoredSession) => {
    if (['builder', 'owner', 'broker'].includes(activeSession.account.role)) {
      const [dashboard, providerInquiries, favorites] = await Promise.all([
        fetchProviderDashboard(activeSession.accessToken),
        fetchProviderInquiries(activeSession.accessToken),
        fetchFavorites(activeSession.accessToken),
      ]);
      if (activeToken.current !== activeSession.accessToken) return;
      setFavoriteIds(favorites.map(property => property.id));
      setProperties(dashboard.listings);
      setInquiries(providerInquiries);
      setListingCapacity(dashboard.capacity);
    } else {
      const [catalogue, favorites] = await Promise.all([fetchListings(), fetchFavorites(activeSession.accessToken)]);
      if (activeToken.current !== activeSession.accessToken) return;
      setProperties(catalogue);
      setFavoriteIds(favorites.map((property) => property.id));
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const existingSession = await readSession();
        if (existingSession) {
          beginAccount(existingSession.accessToken);
          setSession(existingSession);
          setCurrentUser(mapAccount(existingSession.account));
          if (existingSession.account.requires_role_selection) {
            setOnboardingStage('role_select');
          } else {
            setOnboardingStage('authenticated');
            void loadAuthenticatedData(existingSession).catch(() => {
              if (activeToken.current === existingSession.accessToken) {
                Alert.alert('Unable to load account data', 'Please check your connection.');
              }
            });
          }
        } else {
          void loadPublicListings();
        }
      } catch {
        Alert.alert('Unable to restore your session', 'Please sign in again.');
      } finally {
        setShowSplash(false);
      }
    })();
  }, [beginAccount, loadAuthenticatedData, loadPublicListings]);

  // Handlers
  const refreshBuilder = useCallback(async () => {
    if (!session || currentUser.role !== 'builder') return;
    const dashboard = await fetchProviderDashboard(session.accessToken);
    if (activeToken.current === session.accessToken) {
      setProperties(dashboard.listings);
      setListingCapacity(dashboard.capacity);
    }
  }, [session, currentUser.role]);

  useEffect(() => {
    const refresh = () => refreshBuilder().catch(() => {});
    if (activeBuilderTab === 'listings' || activeBuilderTab === 'home' || manager) void refresh();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => listener.remove();
  }, [activeBuilderTab, refreshBuilder, manager]);

  useEffect(() => {
    if (!capacity) return;
    const dates = [capacity.expires_at, ...properties.filter(p => p.status === 'ACTIVE').map(p => p.slotEnd)];
    const next = Math.min(...dates.map(d => d ? Date.parse(d) : Infinity).filter(d => d > Date.now()));
    if (!Number.isFinite(next)) return;
    const timer = setInterval(() => {
      if (Date.now() >= next) refreshBuilder().catch(() => {});
    }, 30000);
    return () => clearInterval(timer);
  }, [capacity, properties, refreshBuilder]);

  const token = session?.accessToken;
  const [made, setMade] = useState<number>();
  useEffect(() => {
    if (!token || currentUser.role !== 'customer' || activeCustomerTab !== 'profile') return;
    let active = true;
    void fetchInquiryCount(token).then(count => {
      if (active && activeToken.current === token) setMade(count);
    }).catch(() => { /* Keep the last count while offline. */ });
    return () => { active = false; };
  }, [token, currentUser.role, activeCustomerTab]);
  const refreshAlerts = useCallback(async () => {
    if (!token) return;
    const result = await apiRequest<{ alerts: AppAlert[] }>('me/alerts', { accessToken: token });
    if (activeToken.current === token) setAlerts(result.data.alerts);
  }, [token]);
  const refreshInquiries = useCallback(async () => {
    if (!token || currentUser.role !== 'builder') return;
    const items = await fetchProviderInquiries(token);
    if (activeToken.current === token) setInquiries(items);
  }, [token, currentUser.role]);

  useEffect(() => {
    if (!token) return;
    const reload = () => {
      if (AppState.currentState !== 'active') return;
      void refreshAlerts().catch(() => {});
      if (activeBuilderTab === 'inquiries') void refreshInquiries().catch(() => {});
    };
    reload();
    const timer = setInterval(reload, 30000);
    const listener = AppState.addEventListener('change', reload);
    return () => { clearInterval(timer); listener.remove(); };
  }, [token, refreshAlerts, refreshInquiries, activeBuilderTab]);

  const markRead = (id: string) => {
    if (!token) return;
    setAlerts(items => items.map(item => item.id === id ? { ...item, unread: false } : item));
    void apiRequest('me/alerts/' + id, { method: 'PATCH', accessToken: token }).catch(() => {});
  };

  const openInquiry = (id?: string) => {
    setActiveChat(null);
    setSelectedInquiry(id);
    setAlertsOpen(false);
    setActiveBuilderTab('inquiries');
    if (id) {
      markRead(id);
      void refreshInquiries().catch(() => {});
    }
  };

  const openChat = async (target: { threadId: string } | { inquiry_id: string } | { listing_source: string; listing_id: string }) => {
    if (!token) return;
    try {
      const result = 'threadId' in target
        ? await apiRequest<{ inquiry: ApiInquiry }>('conversations/' + target.threadId, { accessToken: token })
        : await apiRequest<{ inquiry: ApiInquiry }>('conversations', { method: 'POST', accessToken: token, body: target });
      if (activeToken.current !== token) return;
      const chat = mapInquiry(result.data.inquiry);
      setAlertsOpen(false);
      setDetailProperty(null);
      setActiveChat(chat);
      if (currentUser.role === 'builder') setActiveBuilderTab('inquiries');
      else setActiveCustomerTab('messages');
      markRead(chat.id);
    } catch (error) {
      Alert.alert('Unable to open conversation', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  const exitChat = () => {
    setActiveChat(null);
    void refreshInquiries().catch(() => {});
    void refreshAlerts().catch(() => {});
  };

  useBuilderPush(session, (data, opened) => {
    if (!session) return;
    void refreshAlerts().catch(() => {});
    if (opened) {
      setDetailProperty(null);
      setFilterModalVisible(false);
      setAlertsOpen(false);
    }
    if (opened && data.event === 'message' && data.inquiryId) {
      void openChat({ threadId: data.inquiryId });
      return;
    }
    if (data.tab === 'notifications') {
      if (opened) {
        setAlertsOpen(true);
        if (data.inquiryId) markRead(data.inquiryId);
      }
    } else if (data.tab === 'listings') {
      if (opened) setActiveBuilderTab('listings');
      void refreshBuilder().catch(() => {});
    } else if (opened) openInquiry(data.inquiryId);
    else void refreshInquiries().catch(() => {});
  });

  const openAddProperty = () => {
    setEditingDraft(undefined);
    setAddPropertyModalVisible(true);
  };

  const handleEditProperty = async (property: Property) => {
    if (!session || !property.sourceId) return;
    try {
      const draft = await fetchListingDraft(session.accessToken, property.sourceId);
      if (activeToken.current !== session.accessToken) return;
      setEditingDraft(draft);
      setAddPropertyModalVisible(true);
    } catch {
      Alert.alert('Unable to load edits', 'Refresh My Properties and try again.');
    }
  };

  const handleAddProperty = async (draft: PropertyListingDraft) => {
    if (!session) throw new Error('Please sign in before adding a property.');
    const imageKeys: string[] = [];
    for (const image of draft.images) {
      try {
        imageKeys.push('key' in image ? image.key : await uploadLegacyPropertyImage(session.accessToken, image));
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Upload failed.';
        throw new Error(`Photo ${imageKeys.length + 1} of ${draft.images.length} — ${reason}`);
      }
    }
    const { images, ...propertyPayload } = draft;
    const listing = await submitProviderListing(session.accessToken, {
      ...propertyPayload,
      cover_image: imageKeys[0],
      gallery_images: imageKeys,
    }, editingDraft?.id);
    if (activeToken.current !== session.accessToken) return;
    setProperties((current) => [listing, ...current.filter(item => item.id !== listing.id)]);
  };

  const handleDeleteProperty = async (id: string) => {
    const property = properties.find((item) => item.id === id);
    if (!property || !session || property.readOnly) return;
    try {
      await updateProviderListingStatus(session.accessToken, property, 'delete');
      // Provider deletion is a soft delete in the legacy database. It is no
      // longer returned by the provider API, so remove it from this device too.
      setProperties((current) => current.filter((item) => item.id !== id));
      void refreshBuilder().catch(() => {});
    } catch {
      Alert.alert('Unable to delete property', 'Please try again. Your property has not been removed.');
    }
  };

  const handleChangePropertyStatus = async (id: string, action: ProviderListingStatusAction) => {
    const property = properties.find((item) => item.id === id);
    if (!property || !session || property.readOnly) return;
    try {
      if (action === 'paused' || property.delisted || property.status === 'EXPIRED' || property.status === 'PLAN_HOLD') {
        if (action !== 'paused' && capacity && capacity.active >= capacity.total) {
          setPreferred(id);
          setManager('plans');
          return;
        }
        await changeVisibility(session.accessToken, id, action === 'paused' ? 'delist' : 'list');
        await refreshBuilder();
        return;
      }
      const listing = await updateProviderListingStatus(session.accessToken, property, action);
      setProperties((current) => current.map((item) => item.id === id ? listing : item));
      if (action === 'restore') {
        Alert.alert('Sent for approval', 'The property has been restored and sent to the admin for approval before it becomes live.');
      }
    } catch {
      Alert.alert('Unable to update property', 'Please try again. The property status was not changed.');
    }
  };

  const openGuestLogin = () => {
    guestLogin.current = true;
    setDetailProperty(null);
    setOnboardingStage('otp');
  };

  const promptForLogin = () => {
    Alert.alert('Log in first', 'Log in to message a provider, send an enquiry or book a visit.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log In', onPress: openGuestLogin },
    ]);
  };

  const saveProfile = async (updates: ProfileUpdate) => {
    if (!session) throw new Error('Please log in first.');
    await applyAccount(await updateMyProfile(session.accessToken, updates));
  };

  const applyAccount = async (account: StoredSession['account']) => {
    if (!session) return;
    if (activeToken.current !== session.accessToken) return;
    const updated = { ...session, account };
    await saveSession(updated);
    if (activeToken.current !== session.accessToken) return;
    setSession(updated);
    setCurrentUser(mapAccount(account));
  };

  const handleBookingSubmit = async (newInquiry: Inquiry) => {
    const property = properties.find((item) => item.id === newInquiry.propertyId);
    if (!session) throw new Error('Please log in before sending an enquiry.');
    if (!property) throw new Error('This property is no longer available.');
    await submitInquiry(session.accessToken, property, {
      channel: 'form', name: newInquiry.customerName, phone: newInquiry.customerPhone,
      metadata: { purpose: newInquiry.purpose, visit_date: newInquiry.visitDate },
      email: newInquiry.customerEmail, message: newInquiry.message, move_in_date: newInquiry.moveInDate,
    });
    if (activeToken.current === session.accessToken && newInquiry.purpose !== 'message') {
      setMade(count => (count ?? session.account.inquiries_count ?? 0) + 1);
    }
  };

  const handleInquiryUpdate = async (id: string, status: 'accepted' | 'contacted') => {
    if (!session) return;
    await updateInquiryStatus(session.accessToken, id, status);
    if (activeToken.current !== session.accessToken) return;
    setInquiries(items => items.map(i => i.id === id ? { ...i, status: status === 'accepted' ? 'ACCEPTED' : 'CONTACTED' } : i));
  };

  const handleFavorite = useCallback(async (propertyId: string) => {
    const property = properties.find((item) => item.id === propertyId);
    if (!property) return;
    if (!session) {
      try {
        const ids = new Set(readGuestFavorites());
        if (ids.has(propertyId)) ids.delete(propertyId);
        else ids.add(propertyId);
        const next = [...ids];
        saveGuestFavorites(next);
        setFavoriteIds(next);
      } catch {
        Alert.alert('Could not save favourites on this device', 'Please check available storage.');
      }
      return;
    }
    const pending = pendingFavorites.current;
    if (pending.has(propertyId)) return;
    pending.add(propertyId);
    const wasFavorite = favoriteIds.includes(propertyId);
    const setSaved = (saved: boolean) => {
      if (pending !== pendingFavorites.current) return;
      setFavoriteIds((current) => {
        if (current.includes(propertyId) === saved) return current;
        return saved ? [...current, propertyId] : current.filter((id) => id !== propertyId);
      });
    };

    setSaved(!wasFavorite);
    try {
      setSaved(await toggleFavorite(session.accessToken, property));
    } catch {
      if (pending === pendingFavorites.current) {
        setSaved(wasFavorite);
        Alert.alert('Could not update favourites', 'Please try again.');
      }
    } finally {
      pending.delete(propertyId);
    }
  }, [favoriteIds, properties, session]);

  const handleLogout = async () => {
    resetAccount();
    if (session) {
      try { await logout(session.accessToken); } catch { /* Already signed out locally. */ }
    }
  };

  const openAdminPanel = () => {
    if (!session?.account.is_admin) {
      Alert.alert('Admin access required', 'Sign in with an account configured as an InvestorMart administrator.');
      return;
    }
    setAdminPanelVisible(true);
  };

  // Render main screen content based on user role and active tab
  const renderProfile = () => (
    <ProfileScreen
      token={session?.accessToken}
      account={session?.account}
      onRequestCode={session ? phone => requestPhoneChangeOtp(session.accessToken, phone) : undefined}
      onSave={session ? saveProfile : undefined}
      onPhoto={session ? async (kind, uri) => applyAccount(await uploadProfilePhoto(session.accessToken, kind, uri)) : undefined}
      onLogin={openGuestLogin}
      onOpenAdmin={openAdminPanel}
      onLogout={() => { void handleLogout(); }}
      saved={favoriteIds.length}
      enquiries={currentUser.role === 'builder' ? inquiries.filter(i => i.purpose !== 'message').length : session ? made ?? session.account.inquiries_count ?? 0 : undefined}
      listings={currentUser.role === 'builder' ? properties.length : undefined}
      onOpenListings={() => setActiveBuilderTab('listings')}
    />
  );

  const bell = <NotificationBell unread={alerts.some(item => item.unread)} onPress={() => {
    if (!session) return promptForLogin();
    setAlertsOpen(true);
    void refreshAlerts().catch(() => {});
  }} />;

  const renderScreenContent = () => {
    if (currentUser.role === 'customer') {
      switch (activeCustomerTab) {
        case 'home':
          return (
            <CustomerHome bell={bell}
              properties={properties}
              onSelectProperty={setDetailProperty}
              onOpenFilter={() => setFilterModalVisible(true)}
              filters={filters}
              onUpdateFilters={handleUpdateFilters}
              onClearFilters={() => handleUpdateFilters(defaultFilters)}
              favoriteIds={favoriteIds}
              onToggleFavorite={handleFavorite}
              onSeeAll={() => setActiveCustomerTab('explore')}
              cities={cities}
            />
          );
        case 'explore':
          return (
            <CustomerHome bell={bell}
              properties={properties}
              onSelectProperty={setDetailProperty}
              onOpenFilter={() => setFilterModalVisible(true)}
              filters={filters}
              onUpdateFilters={handleUpdateFilters}
              onClearFilters={() => handleUpdateFilters(defaultFilters)}
              favoriteIds={favoriteIds}
              onToggleFavorite={handleFavorite}
              onGoBack={() => setActiveCustomerTab('home')}
              mode="results"
              cities={cities}
            />
          );
        case 'favorites':
          return (
            <CustomerHome bell={bell}
              properties={properties}
              onSelectProperty={setDetailProperty}
              filters={{ ...defaultFilters, searchQuery: favoriteSearch }}
              onUpdateFilters={next => setFavoriteSearch(next.searchQuery ?? '')}
              onClearFilters={() => setFavoriteSearch('')}
              favoriteIds={favoriteIds}
              onToggleFavorite={handleFavorite}
              onGoBack={() => setActiveCustomerTab('home')}
              mode="saved"
            />
          );
        case 'messages':
          if (!session) {
            return (
              <View className="flex-1 bg-white px-8 items-center justify-center">
                <View className="bg-slate-100 p-5 rounded-full"><LockKeyhole size={32} color="#0f172a" /></View>
                <Text className="mt-5 text-xl font-bold text-slate-950">Inbox locked</Text>
                <Text className="mt-2 text-sm text-center text-slate-500">Log in to access your conversations.</Text>
                <TouchableOpacity onPress={openGuestLogin} className="mt-6 px-10 py-3.5 rounded-full bg-slate-950">
                  <Text className="font-bold text-white">Log In</Text>
                </TouchableOpacity>
              </View>
            );
          }
          return (
            <MessagesScreen accessToken={session?.accessToken}
              userRole="customer"
              initialInquiry={activeChat}
              onExitChat={exitChat}
              onSelectChat={id => void openChat({ threadId: id })}
              properties={properties}
              onSelectProperty={(property) => setDetailProperty(property)}
            />
          );
        case 'profile':
          return renderProfile();
        default:
          return null;
      }
    } else {
      // Builder View
      switch (activeBuilderTab) {
        case 'home':
          return (
            <BuilderDashboard bell={bell}
              onEditProperty={handleEditProperty}
              properties={properties}
              inquiries={inquiries}
              onOpenAddModal={openAddProperty}
              onSelectProperty={setDetailProperty}
              onDeleteProperty={handleDeleteProperty}
              onChangeStatus={handleChangePropertyStatus}
              builderName={currentUser.companyName || currentUser.name}
              listingCapacity={capacity?.total ?? 10}
              onManage={() => { setPreferred(undefined); setManager('listings'); }}
            />
          );
        case 'listings':
          return (
            <BuilderPropertiesScreen
              onRefresh={refreshBuilder}
              onEditProperty={handleEditProperty}
              properties={properties}
              onOpenAddModal={openAddProperty}
              onSelectProperty={setDetailProperty}
              onDeleteProperty={handleDeleteProperty}
              onChangeStatus={handleChangePropertyStatus}
            />
          );
        case 'inquiries':
          if (activeChat) {
            return (
              <MessagesScreen accessToken={session?.accessToken}
                userRole="builder"
                initialInquiry={activeChat}
                properties={properties}
                onSelectProperty={(property) => setDetailProperty(property)}
                onExitChat={exitChat}
              />
            );
          }
          return (
            <InquiriesScreen
              inquiries={inquiries}
              properties={properties}
              onSelectProperty={setDetailProperty}
              selectedId={selectedInquiry} bell={bell} onOpen={openInquiry}
              onUpdate={handleInquiryUpdate} onRefresh={refreshInquiries} onMessages={item => void openChat(item.purpose === 'message' ? { threadId: item.id } : { inquiry_id: item.id })}
            />
          );
        case 'profile':
          return renderProfile();
        default:
          return null;
      }
    }
  };

  if (showSplash) {
    return (
      <SafeAreaProvider>
        <View className="flex-1 bg-white items-center justify-center px-8">
          <StatusBar style="dark" />
          <BrandLogo width={260} />
        </View>
      </SafeAreaProvider>
    );
  }

  if (onboardingStage === 'landing') {
    return (
      <SafeAreaProvider>
        <LandingScreen
          onGetStarted={() => {
            setOnboardingStage('otp');
          }}
        />
      </SafeAreaProvider>
    );
  }

  if (onboardingStage === 'otp') {
    return (
      <SafeAreaProvider>
        <OtpLoginScreen
          onLoginSuccess={async (nextSession, signupDetails?: SignupDetails) => {
            beginAccount(nextSession.accessToken);
            let resolvedSession = nextSession;

            // The server marks a number as new only after successful OTP
            // verification. Apply registration data only in that case, so an
            // existing user cannot accidentally overwrite their saved role.
            if (signupDetails && nextSession.account.requires_role_selection) {
              try {
                const account = await updateMyProfile(nextSession.accessToken, signupDetails);
                resolvedSession = { ...nextSession, account };
              } catch {
                // OTP verification has already succeeded. Preserve the session
                // instead of making the user repeat a successful OTP flow if
                // the non-critical profile update is temporarily unavailable.
                if (activeToken.current !== nextSession.accessToken) return;
                await saveSession(nextSession);
                setSession(nextSession);
                setCurrentUser(mapAccount(nextSession.account));
                setOnboardingStage('role_select');
                Alert.alert('Account verified', 'Your phone number is verified. Please finish selecting your account type; you can add profile details later.');
                return;
              }
            } else if (signupDetails) {
              Alert.alert('Account already exists', 'You have been signed in with your saved InvestorMart account type.');
            }

            if (activeToken.current !== resolvedSession.accessToken) return;
            await saveSession(resolvedSession);
            setSession(resolvedSession);
            setCurrentUser(mapAccount(resolvedSession.account));
            if (resolvedSession.account.requires_role_selection) {
              setOnboardingStage('role_select');
            } else {
              setOnboardingStage('authenticated');
              try {
                await loadAuthenticatedData(resolvedSession);
              } catch {
                if (activeToken.current === resolvedSession.accessToken) {
                  Alert.alert('Unable to load account data', 'Please check your connection.');
                }
              }
            }
            setActiveCustomerTab('home');
          }}
          onBack={() => {
            setOnboardingStage(guestLogin.current ? 'authenticated' : 'landing');
            guestLogin.current = false;
          }}
          onSkip={() => {
            resetAccount();
            try {
              setFavoriteIds(readGuestFavorites());
            } catch {
              Alert.alert('Could not load guest favourites on this device.');
            }
            setOnboardingStage('authenticated');
            void loadPublicListings();
          }}
        />
      </SafeAreaProvider>
    );
  }

  if (onboardingStage === 'role_select') {
    return (
      <SafeAreaProvider>
        <RoleSelectionScreen
          onSelectRole={async (role) => {
            if (!session) return;
            try {
              const account = await updateMyProfile(session.accessToken, { role });
              if (activeToken.current !== session.accessToken) return;
              const nextSession = { ...session, account };
              await saveSession(nextSession);
              setSession(nextSession);
              setCurrentUser(mapAccount(account));
              if (['builder', 'owner', 'broker'].includes(role)) setActiveBuilderTab('home'); else setActiveCustomerTab('home');
              setOnboardingStage('authenticated');
              await loadAuthenticatedData(nextSession);
            } catch {
              Alert.alert('Unable to save account type', 'Please check your connection and try again.');
            }
          }}
          onBack={() => {
            setOnboardingStage('otp');
          }}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView className="flex-1 bg-white" edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />

        {session && currentUser.role === 'builder' && capacity && (
          <ListingManager key={capacity.account_token} token={session.accessToken} properties={properties}
            capacity={capacity} refresh={refreshBuilder} page={manager} navigate={setManager}
            preferred={preferred} setPreferred={setPreferred}
            restore={id => handleChangePropertyStatus(id, 'restore')} />
        )}
        {adminPanelVisible && session ? (
          <AdminPanelScreen accessToken={session.accessToken} onBack={() => setAdminPanelVisible(false)} />
        ) : <>

        {/* Main View Area */}
        <View className="flex-1 bg-slate-50">
          {renderScreenContent()}
        </View>

        {!(activeChat && chatKeyboardOpen) && <BottomNav
          role={currentUser.role}
          isGuest={!session}
          activeCustomerTab={activeCustomerTab}
          activeBuilderTab={activeBuilderTab}
          onSelectCustomerTab={tab => { setActiveChat(null); setActiveCustomerTab(tab); }}
          onSelectBuilderTab={tab => {
            setSelectedInquiry(undefined);
            setActiveChat(null);
            setActiveBuilderTab(tab);
          }}
          onOpenAddModal={openAddProperty}
          inquiriesCount={alerts.filter(item => item.unread).length}
        />}

        {alertsOpen && <NotificationCenter items={alerts} onClose={() => setAlertsOpen(false)}
          onOpen={item => {
            if (item.event === 'message') {
              void openChat({ threadId: item.id });
            } else if (item.event === 'visit_accepted') {
              markRead(item.id);
              Alert.alert('Visit confirmed', [item.property, item.date].filter(Boolean).join(' · '));
            } else openInquiry(item.id);
          }} />}

        {/* Property Detail Modal */}
        <PropertyDetailModal
          account={session?.account}
          property={detailProperty}
          visible={detailProperty !== null}
          onClose={() => setDetailProperty(null)}
          onMessage={property => {
            if (currentUser.role !== 'customer') return Alert.alert('Open Enquiries to message a client.');
            if (property.source && property.sourceId) void openChat({ listing_source: property.source, listing_id: property.sourceId });
          }}
          onSubmitBooking={handleBookingSubmit}
          onLoginRequired={promptForLogin}
          onSelectProperty={setDetailProperty}
          favoriteIds={favoriteIds}
          onToggleFavorite={handleFavorite}
          allProperties={properties}
        />

        {/* Multi-Parameter Filter Modal */}
        {filterModalVisible && (
          <FilterModal
            visible={filterModalVisible}
            onClose={() => setFilterModalVisible(false)}
            filters={filters}
            onApplyFilters={handleUpdateFilters}
            savedIds={activeCustomerTab === 'favorites' ? favoriteIds : undefined}
            allProperties={properties}
            cities={cities}
          />
        )}

        {/* Builder Add Property Modal */}
        {addPropertyModalVisible && (
          <AddPropertyModal
            contactPhone={currentUser.phone}
            visible={addPropertyModalVisible}
            edit={editingDraft}
            onClose={() => { setEditingDraft(undefined); setAddPropertyModalVisible(false); }}
            onAddProperty={handleAddProperty}
          />
        )}
        </>}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
