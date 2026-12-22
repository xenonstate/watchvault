import React, { useState, useEffect, useRef } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Platform, Alert, TouchableOpacity, Linking, useWindowDimensions } from 'react-native';
import { NavigationContainer, DarkTheme as NavigationDarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { colors, layout } from '../theme/colors';
import { registerForPushNotificationsAsync, scheduleLocalNotification } from '../services/notifications';

// Ekranlar
import WelcomeScreen from '../screens/WelcomeScreen';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import ListScreen from '../screens/ListScreen';
import AddScreen from '../screens/AddScreen';
import DetailScreen from '../screens/DetailScreen';
import ProfileScreen from '../screens/ProfileScreen';
import PrivacyPolicyScreen from '../screens/PrivacyPolicyScreen';
import AdminScreen from '../screens/AdminScreen';
import ChatScreen from '../screens/ChatScreen';
import FeedScreen from '../screens/FeedScreen';
import SearchUsersScreen from '../screens/SearchUsersScreen';
import UserProfileScreen from '../screens/UserProfileScreen';
import DiscoverScreen from '../screens/DiscoverScreen';
import SettingsScreen from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// Uygulama Navigasyon Teması (Varsayılan DarkTheme özelliklerini miras alıyoruz)
const MyTheme = {
  ...NavigationDarkTheme,
  colors: {
    ...NavigationDarkTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.secondary,
  },
};

// Kimlik Doğrulama Ekranları Stack'i
const AuthStack = () => (
  <Stack.Navigator
    screenOptions={{
      headerShown: false,
      contentStyle: { backgroundColor: colors.background }
    }}
  >
    <Stack.Screen name="Welcome" component={WelcomeScreen} />
    <Stack.Screen name="Login" component={LoginScreen} />
    <Stack.Screen name="Register" component={RegisterScreen} />
    <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
  </Stack.Navigator>
);

// Ana Uygulama Sekmeleri (List, Add, Profile)
const MainTabNavigator = () => {
  const { width: SCREEN_WIDTH } = useWindowDimensions();
  // Web'de ekranın %70'i, max 560px; mobilde tam genişlik - 32px kenar boşluğu
  const tabBarWidth = Platform.OS === 'web'
    ? Math.min(SCREEN_WIDTH * 0.7, 560)
    : SCREEN_WIDTH - 32;

  return (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      tabBarIcon: ({ focused, color, size }) => {
        let iconName;

        if (route.name === 'List') {
          iconName = focused ? 'list' : 'list-outline';
        } else if (route.name === 'Add') {
          iconName = focused ? 'add-circle' : 'add-circle-outline';
        } else if (route.name === 'Discover') {
          iconName = focused ? 'bulb' : 'bulb-outline';
        } else if (route.name === 'Profile') {
          iconName = focused ? 'person' : 'person-outline';
        }

        // size parametresini kullanarak orijinal büyüklüğe dönüyoruz (yaklaşık 24)
        return <Ionicons name={iconName} size={size} color={color} />;
      },
      tabBarActiveTintColor: colors.primaryLight,
      tabBarInactiveTintColor: colors.textSecondary,
      tabBarStyle: {
        position: 'absolute',
        bottom: Platform.OS === 'web' ? 24 : 16,
        left: Platform.OS === 'web' ? '50%' : 16,
        right: Platform.OS === 'web' ? 'auto' : 16,
        ...Platform.select({
          web: {
            transform: [{ translateX: '-50%' }],
            width: tabBarWidth,
          }
        }),
        height: Platform.OS === 'ios' ? 80 : 64,
        backgroundColor: colors.glassFloating,
        borderRadius: layout.borderRadius.round,
        borderWidth: 1,
        borderColor: colors.borderLight,
        ...layout.shadows.md,
        paddingBottom: Platform.OS === 'ios' ? 18 : 4,
        paddingTop: 4,
        ...Platform.select({
          web: {
            backdropFilter: 'blur(20px)',
          }
        }),
        elevation: 10,
      },
      tabBarItemStyle: {
        padding: 4,
        borderRadius: layout.borderRadius.round,
        minWidth: 60,
      },
      headerStyle: {
        ...Platform.select({
          web: { backgroundColor: colors.glassSurface },
          default: { backgroundColor: colors.surface },
        }),
        shadowColor: 'transparent',
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      },
      headerTintColor: colors.text,
      headerTitleStyle: {
        fontWeight: '900',
        letterSpacing: 0.5,
      },
      headerShown: false,
      tabBarShowLabel: true,
      tabBarLabelStyle: {
        fontSize: 10,
        fontWeight: '700',
        marginTop: 1,
      }
    })}
  >
    <Tab.Screen 
      name="List" 
      component={ListScreen} 
      options={{ title: 'Listem', tabBarLabel: 'Listem' }}
    />
    <Tab.Screen 
      name="Add" 
      component={AddScreen} 
      options={{ title: 'Ekle', tabBarLabel: 'Ekle' }}
    />
    <Tab.Screen 
      name="Discover" 
      component={DiscoverScreen} 
      options={{ title: 'Keşfet', tabBarLabel: 'Keşfet' }}
    />
    <Tab.Screen 
      name="Profile" 
      component={ProfileScreen} 
      options={{ title: 'Profil', tabBarLabel: 'Profil' }}
    />
  </Tab.Navigator>
  );
};

// Ana Stack (Sekmeler + Detay Ekranı)
const AppStack = () => (
  <Stack.Navigator
    screenOptions={{
      headerShown: false, // Web platformunda çökmeyi önlemek için yerel başlıkları kapatıyoruz
      contentStyle: { backgroundColor: colors.background }
    }}
  >
    <Stack.Screen 
      name="MainTabs" 
      component={MainTabNavigator} 
    />
    <Stack.Screen 
      name="Detail" 
      component={DetailScreen} 
    />
    <Stack.Screen 
      name="Admin" 
      component={AdminScreen} 
    />
    <Stack.Screen 
      name="Chat" 
      component={ChatScreen} 
    />
    <Stack.Screen 
      name="SearchUsers" 
      component={SearchUsersScreen} 
    />
    <Stack.Screen 
      name="UserProfile" 
      component={UserProfileScreen} 
    />
    <Stack.Screen 
      name="Settings" 
      component={SettingsScreen} 
    />
  </Stack.Navigator>
);

// Ana Yönlendirici
const AppNavigator = () => {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let unsubscribeSnapshot = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (initializing) setInitializing(false);

      // Eski dinleyiciyi temizle
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }

      if (currentUser && currentUser.email) {
        const q = query(collection(db, 'blacklisted_emails'), where('email', '==', currentUser.email.toLowerCase()));
        unsubscribeSnapshot = onSnapshot(q, (snapshot) => {
          if (!snapshot.empty) {
            signOut(auth);
            if (Platform.OS === 'web') {
              alert('Hesabınız yönetici tarafından engellendi. Oturumunuz kapatıldı.');
            } else {
              // React Native'de Alert importu gerekebilir, ama yukarıda View, vs var, Alert'i de eklemeliyiz
              Alert.alert('Engellendi', 'Hesabınız yönetici tarafından engellendi. Oturumunuz kapatıldı.');
            }
          }
        });
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

  // Admin için global mesaj dinleyici - yeni mesaj geldiğinde bildirim gönder
  const knownMessageIdsRef = useRef(new Set());
  const isFirstLoadRef = useRef(true);

  useEffect(() => {
    if (!user) return;
    const adminEmail = user.email?.toLowerCase();
    if (adminEmail !== 'mtkirbas@gmail.com') return;

    // Bildirim izinlerini iste
    registerForPushNotificationsAsync();

    const messagesQuery = query(
      collection(db, 'messages'),
      where('receiverId', '==', 'admin'),
      where('readByAdmin', '==', false)
    );

    const unsubscribeMessages = onSnapshot(messagesQuery, (snapshot) => {
      const newMessages = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        // Admin'in kendi mesajlarını atla
        if (data.senderId === user.uid) return;
        
        if (!knownMessageIdsRef.current.has(docSnap.id)) {
          knownMessageIdsRef.current.add(docSnap.id);
          if (!isFirstLoadRef.current) {
            newMessages.push({ id: docSnap.id, ...data });
          }
        }
      });

      // İlk yüklemede bildirim gönderme (mevcut mesajları sadece kaydet)
      if (isFirstLoadRef.current) {
        isFirstLoadRef.current = false;
        return;
      }

      // Gerçekten yeni mesajlar için bildirim gönder
      newMessages.forEach((msg) => {
        scheduleLocalNotification(
          '💬 Yeni Mesaj',
          'Bir kullanıcı size mesaj gönderdi.',
          { type: 'admin_message', chatId: msg.chatId }
        );
      });
    }, (error) => {
      console.log('Global admin mesaj dinleme hatası:', error);
    });

    return () => {
      unsubscribeMessages();
      knownMessageIdsRef.current.clear();
      isFirstLoadRef.current = true;
    };
  }, [user]);

  if (initializing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={MyTheme}>
      {user ? <AppStack /> : <AuthStack />}
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 8,
    paddingBottom: Platform.OS === 'web' ? 12 : 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 10,
  },
  footerLink: {
    color: colors.primaryLight,
    fontSize: 10,
    fontWeight: '600',
  },
});

export default AppNavigator;
