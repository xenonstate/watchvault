import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { doc, setDoc } from 'firebase/firestore';
import { db, auth } from '../firebase/config';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function registerForPushNotificationsAsync() {
  let token;

  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });

    // Admin mesajları için özel kanal
    Notifications.setNotificationChannelAsync('admin-messages', {
      name: 'Admin Mesajları',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#8A2BE2',
      sound: 'default',
    });
  }

  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    
    if (finalStatus !== 'granted') {
      console.log('Bildirim izni alınamadı!');
      return;
    }
    
    try {
      token = (await Notifications.getExpoPushTokenAsync({
        projectId: 'fe8eaa3d-8d2a-461b-853a-05efd8815dad',
      })).data;
      
      // Token'ı Firestore'a kaydet
      if (auth.currentUser && token) {
        await setDoc(doc(db, 'users', auth.currentUser.uid), { pushToken: token }, { merge: true });
      }
    } catch (error) {
      console.log("Token alınırken hata:", error);
    }
  } else {
    console.log('Fiziksel bir cihazda çalışmalısınız (Bildirimler için)');
  }

  return token;
}

/**
 * Lokal bildirim gönder (uygulama içi)
 * @param {string} title - Bildirim başlığı
 * @param {string} body - Bildirim içeriği
 * @param {object} data - Ek veri (opsiyonel)
 */
export async function scheduleLocalNotification(title, body, data = {}) {
  try {
    // Web platformunda bildirim desteklenmez, sessizce atla
    if (Platform.OS === 'web') return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data,
        sound: 'default',
        ...(Platform.OS === 'android' && { channelId: 'admin-messages' }),
      },
      trigger: null, // Anında göster
    });
  } catch (error) {
    console.log('Lokal bildirim hatası:', error);
  }
}
