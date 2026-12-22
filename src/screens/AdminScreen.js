import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  FlatList,
  ActivityIndicator,
  TextInput,
  TouchableOpacity,
  Platform,
  Alert,
  RefreshControl,
  Modal,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, getDocs, doc, setDoc, deleteDoc, query, where, onSnapshot } from 'firebase/firestore';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { db, auth } from '../firebase/config';
import { colors, layout } from '../theme/colors';
import RecordCard from '../components/RecordCard';

const isCurrentUserAdmin = () => auth.currentUser?.email?.toLowerCase() === 'mtkirbas@gmail.com';

const AdminScreen = ({ navigation }) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [users, setUsers] = useState([]);
  const [records, setRecords] = useState([]);
  const [userCounts, setUserCounts] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [sortBy, setSortBy] = useState('activity');
  const [genderFilter, setGenderFilter] = useState('Hepsi');
  const [activeTab, setActiveTab] = useState('users'); // 'users', 'blacklist' veya 'messages'
  const [chatConversations, setChatConversations] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [blacklistedEmails, setBlacklistedEmails] = useState([]);
  
  // Ban Password Modal State
  const [banModalVisible, setBanModalVisible] = useState(false);
  const [userToBan, setUserToBan] = useState(null);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalRecords: 0,
    averageRecords: 0,
    categoryBreakdown: {
      Film: 0,
      Dizi: 0,
      Anime: 0,
      'Kore Dizisi': 0,
    },
  });

  const fetchData = async () => {
    if (!isCurrentUserAdmin()) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      // Fetch users
      let usersList = [];
      try {
        const usersSnap = await getDocs(collection(db, 'users'));
        usersSnap.forEach((doc) => {
          usersList.push({ id: doc.id, ...doc.data() });
        });
      } catch (err) {
        console.warn("Kullanıcılar çekilirken hata (İzin hatası olabilir):", err.message);
      }

      // Fetch records
      let recordsList = [];
      try {
        const recordsSnap = await getDocs(collection(db, 'records'));
        recordsSnap.forEach((doc) => {
          recordsList.push({ id: doc.id, ...doc.data() });
        });
      } catch (err) {
        console.warn("Kayıtlar çekilirken hata (İzin hatası olabilir):", err.message);
      }

      // Fetch blacklist
      let blacklistList = [];
      try {
        const blacklistSnap = await getDocs(collection(db, 'blacklisted_emails'));
        blacklistSnap.forEach((doc) => {
          blacklistList.push({ id: doc.id, ...doc.data() });
        });
      } catch (err) {
        console.warn("Kara liste çekilirken hata (Veritabanı kurallarından dolayı engellendi):", err.message);
      }

      // Calculate counts per user
      const counts = {};
      const breakdown = { Film: 0, Dizi: 0, Anime: 0, 'Kore Dizisi': 0 };

      recordsList.forEach((rec) => {
        if (rec.userId) {
          counts[rec.userId] = (counts[rec.userId] || 0) + 1;
        }
        if (rec.category && breakdown[rec.category] !== undefined) {
          breakdown[rec.category] += 1;
        }
      });

      setUsers(usersList);
      setRecords(recordsList);
      setBlacklistedEmails(blacklistList);
      setUserCounts(counts);

      const totalU = usersList.length;
      const totalR = recordsList.length;

      setStats({
        totalUsers: totalU,
        totalRecords: totalR,
        averageRecords: totalU > 0 ? (totalR / totalU).toFixed(1) : 0,
        categoryBreakdown: breakdown,
      });
    } catch (error) {
      console.error('Veri çekme hatası:', error);
      const errorMsg = error.message || String(error);
      if (Platform.OS === 'web') {
        alert(`❌ Hata\n\nYönetici verileri yüklenirken hata oluştu.\n\nDetay: ${errorMsg}`);
      } else {
        Alert.alert('Hata', `Yönetici verileri yüklenirken hata oluştu.\n\nDetay: ${errorMsg}`);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Admin'e gelen mesajları gerçek zamanlı dinle
  useEffect(() => {
    const adminEmail = auth.currentUser?.email?.toLowerCase();
    if (adminEmail !== 'mtkirbas@gmail.com') return;

    const adminUid = auth.currentUser.uid;

    // Admin'e gönderilen tüm mesajları dinle
    const messagesQuery = query(
      collection(db, 'messages'),
      where('receiverId', '==', 'admin')
    );

    const unsubscribe = onSnapshot(messagesQuery, (snapshot) => {
      const allMessages = [];
      snapshot.forEach((docSnap) => {
        allMessages.push({ id: docSnap.id, ...docSnap.data() });
      });

      // Kullanıcılara göre grupla
      const convMap = {};
      allMessages.forEach((msg) => {
        const senderUid = msg.senderId;
        if (senderUid === adminUid) return; // Admin'in kendi mesajlarını atla
        if (!convMap[senderUid]) {
          convMap[senderUid] = { userId: senderUid, messages: [], unreadCount: 0, lastMessage: null };
        }
        convMap[senderUid].messages.push(msg);
        if (!msg.readByAdmin) {
          convMap[senderUid].unreadCount += 1;
        }
      });

      // Her konuşma için son mesajı bul
      const convList = Object.values(convMap).map((conv) => {
        conv.messages.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        conv.lastMessage = conv.messages[0];
        conv.lastMessageTime = conv.messages[0]?.createdAt;
        return conv;
      });

      // En son mesajı olan konuşma üstte
      convList.sort((a, b) => new Date(b.lastMessageTime) - new Date(a.lastMessageTime));

      setChatConversations(convList);

      // Toplam okunmamış mesaj sayısı
      const totalUnread = convList.reduce((sum, c) => sum + c.unreadCount, 0);
      setUnreadCount(totalUnread);
    }, (error) => {
      console.log('Admin mesaj dinleme hatası:', error);
    });

    return unsubscribe;
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const getSelectedUserRecords = () => {
    if (!selectedUser) return [];
    return records.filter((r) => r.userId === selectedUser.id);
  };

  const handleBanUser = (user) => {
    setUserToBan(user);
    setAdminPasswordInput('');
    setBanModalVisible(true);
  };

  const confirmBan = async () => {
    if (!isCurrentUserAdmin()) {
      if (Platform.OS === 'web') alert('Bu işlem için yönetici yetkisi gerekir.');
      else Alert.alert('Yetkisiz İşlem', 'Bu işlem için yönetici yetkisi gerekir.');
      return;
    }

    if (!adminPasswordInput.trim()) {
      if (Platform.OS === 'web') alert('Lütfen yönetici hesap şifrenizi girin.');
      else Alert.alert('Uyarı', 'Lütfen yönetici hesap şifrenizi girin.');
      return;
    }

    try {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, adminPasswordInput);
      await reauthenticateWithCredential(auth.currentUser, credential);
    } catch (authError) {
      let message = 'Kimlik doğrulama başarısız oldu.';
      if (authError.code === 'auth/wrong-password' || authError.code === 'auth/invalid-credential') {
        message = 'Yönetici hesap şifresi yanlış.';
      } else if (authError.code === 'auth/too-many-requests') {
        message = 'Çok fazla hatalı deneme yapıldı. Lütfen daha sonra tekrar deneyin.';
      }
      if (Platform.OS === 'web') alert(message);
      else Alert.alert('Doğrulama Hatası', message);
      return;
    }

    setBanModalVisible(false);
    setAdminPasswordInput('');
    setLoading(true);
    try {
      if (userToBan.email) {
        await setDoc(doc(db, 'blacklisted_emails', userToBan.email.toLowerCase()), {
          email: userToBan.email.toLowerCase(),
          bannedAt: new Date().toISOString()
        });
      }
      
      // Sadece isBanned bayrağını işaretle, silme
      try {
        await setDoc(doc(db, 'users', userToBan.id), { isBanned: true }, { merge: true });
      } catch (userErr) {
        console.warn("Kullanıcı dökümanı güncellenemedi (İzin hatası olabilir), ama kara listeye eklendi:", userErr);
      }

      if (Platform.OS === 'web') alert('Kullanıcı engellendi.');
      else Alert.alert('Başarılı', 'Kullanıcı engellendi.');
      fetchData();
    } catch (error) {
      console.error('Ban hatası:', error);
      if (Platform.OS === 'web') alert(`Ban hatası: ${error.message}`);
      else Alert.alert('Hata', `Kullanıcı engellenirken hata oluştu:\n${error.message}`);
      setLoading(false);
    }
  };

  const handleUnban = async (emailToUnban) => {
    if (!isCurrentUserAdmin()) {
      if (Platform.OS === 'web') alert('Bu işlem için yönetici yetkisi gerekir.');
      else Alert.alert('Yetkisiz İşlem', 'Bu işlem için yönetici yetkisi gerekir.');
      return;
    }

    try {
      await deleteDoc(doc(db, 'blacklisted_emails', emailToUnban));
      
      // İlgili kullanıcının isBanned bayrağını false yap
      const userToUnban = users.find(u => u.email && u.email.toLowerCase() === emailToUnban.toLowerCase());
      if (userToUnban) {
        try {
          await setDoc(doc(db, 'users', userToUnban.id), { isBanned: false }, { merge: true });
        } catch (uErr) {
          console.warn('Kullanıcı dökümanı güncellenemedi:', uErr);
        }
      }

      if (Platform.OS === 'web') alert('Kullanıcının engeli kaldırıldı.');
      else Alert.alert('Başarılı', 'Kullanıcının engeli kaldırıldı.');
      fetchData();
    } catch (error) {
      console.error('Engel kaldırma hatası:', error);
      if (Platform.OS === 'web') alert(`Hata: ${error.message}`);
      else Alert.alert('Hata', `Engel kaldırılırken hata oluştu:\n${error.message}`);
    }
  };

  const renderStars = (rating) => {
    const stars = [];
    for (let i = 1; i <= 5; i++) {
      stars.push(
        <Ionicons
          key={i}
          name={i <= rating ? 'star' : 'star-outline'}
          size={12}
          color={colors.accent}
          style={{ marginRight: 2 }}
        />
      );
    }
    return stars;
  };

  const getFilteredUsers = () => {
    let result = users.filter(u => {
      if (u.isBanned) return false;
      // Eğer isBanned güncellenememişse, email kontrolü yap
      if (u.email && blacklistedEmails.some(b => b.email === u.email.toLowerCase())) {
        return false;
      }
      return true;
    });

    // 1. Filter by Search Query
    if (searchQuery.trim()) {
      const queryLower = searchQuery.toLowerCase();
      result = result.filter(
        (u) =>
          (u.name && u.name.toLowerCase().includes(queryLower)) ||
          (u.email && u.email.toLowerCase().includes(queryLower))
      );
    }

    // 2. Filter by Gender
    if (genderFilter !== 'Hepsi') {
      result = result.filter((u) => u.gender === genderFilter);
    }

    // 3. Sort by sortBy Option
    result.sort((a, b) => {
      if (sortBy === 'activity') {
        const countA = userCounts[a.id] || 0;
        const countB = userCounts[b.id] || 0;
        return countB - countA;
      } else if (sortBy === 'date') {
        const dateA = a.createdAt ? new Date(a.createdAt) : 0;
        const dateB = b.createdAt ? new Date(b.createdAt) : 0;
        return dateB - dateA;
      } else if (sortBy === 'name') {
        const nameA = a.name ? a.name.toLowerCase() : '';
        const nameB = b.name ? b.name.toLowerCase() : '';
        return nameA.localeCompare(nameB, 'tr');
      }
      return 0;
    });

    return result;
  };

  const formatDate = (isoString) => {
    if (!isoString) return 'Bilinmiyor';
    try {
      const date = new Date(isoString);
      return date.toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return 'Geçersiz Tarih';
    }
  };

  const filteredUsers = getFilteredUsers();

  const renderHeader = () => {
    return (
      <View style={styles.headerContainer}>
        {/* Ambient Glows */}
        <View style={styles.glowTop} />

        {/* Dashboard Grid */}
        <View style={styles.statsGrid}>
          {/* Toplam Kullanıcı */}
          <View style={styles.statBox}>
            <View style={styles.statIconCircle}>
              <Ionicons name="people-outline" size={24} color={colors.primaryLight} />
            </View>
            <Text style={styles.statValue}>{stats.totalUsers}</Text>
            <Text style={styles.statLabel}>Kayıtlı Üye</Text>
          </View>

          {/* Toplam Kayıt */}
          <View style={styles.statBox}>
            <View style={[styles.statIconCircle, { backgroundColor: colors.secondary + '15', borderColor: colors.secondary + '30' }]}>
              <Ionicons name="film-outline" size={24} color={colors.secondary} />
            </View>
            <Text style={styles.statValue}>{stats.totalRecords}</Text>
            <Text style={styles.statLabel}>Toplam Yapım</Text>
          </View>

          {/* Ortalama Kayıt */}
          <View style={styles.statBox}>
            <View style={[styles.statIconCircle, { backgroundColor: colors.accent + '15', borderColor: colors.accent + '30' }]}>
              <Ionicons name="stats-chart-outline" size={24} color={colors.accent} />
            </View>
            <Text style={styles.statValue}>{stats.averageRecords}</Text>
            <Text style={styles.statLabel}>Üye Ortalaması</Text>
          </View>
        </View>

        {/* Kategori Dağılımı */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Kategorilere Göre Dağılım</Text>
          <View style={styles.categoryRow}>
            {[
              { label: 'Film', key: 'Film', icon: 'film', color: colors.categories.Film },
              { label: 'Dizi', key: 'Dizi', icon: 'tv', color: colors.categories.Dizi },
              { label: 'Anime', key: 'Anime', icon: 'sparkles', color: colors.categories.Anime },
              { label: 'Kore Dizisi', key: 'Kore Dizisi', icon: 'videocam', color: colors.categories['Kore Dizisi'] },
            ].map((item) => {
              const val = stats.categoryBreakdown[item.key] || 0;
              const percentage =
                stats.totalRecords > 0
                  ? Math.round((val / stats.totalRecords) * 100)
                  : 0;

              return (
                <View key={item.key} style={styles.categoryItem}>
                  <View style={styles.categoryHeader}>
                    <Ionicons name={item.icon} size={16} color={item.color} style={{ marginRight: 6 }} />
                    <Text style={styles.categoryLabel}>{item.label}</Text>
                  </View>
                  <Text style={[styles.categoryValue, { color: item.color }]}>
                    {val} <Text style={styles.categoryPercent}>({percentage}%)</Text>
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Tab Selector */}
        <View style={{ flexDirection: 'row', paddingHorizontal: layout.spacing.md, marginTop: 20 }}>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'users' && styles.tabBtnActive]}
            onPress={() => setActiveTab('users')}
          >
            <Text style={[styles.tabBtnText, activeTab === 'users' && styles.tabBtnTextActive]}>Kullanıcılar ({filteredUsers.length})</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'messages' && styles.tabBtnActive]}
            onPress={() => setActiveTab('messages')}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.tabBtnText, activeTab === 'messages' && styles.tabBtnTextActive]}>Mesajlar</Text>
              {unreadCount > 0 && (
                <View style={styles.unreadBadge}>
                  <Text style={styles.unreadBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'blacklist' && styles.tabBtnActive]}
            onPress={() => setActiveTab('blacklist')}
          >
            <Text style={[styles.tabBtnText, activeTab === 'blacklist' && styles.tabBtnTextActive]}>Kara Liste ({blacklistedEmails.length})</Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'users' && (
          <>
            <View style={styles.searchContainer}>
              <Ionicons name="search-outline" size={20} color={colors.textSecondary} style={styles.searchIcon} />
              <TextInput
                style={styles.searchInput}
                placeholder="İsim veya e-posta ile ara..."
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCapitalize="none"
              />
              {searchQuery.length > 0 ? (
                <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn}>
                  <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Cinsiyet Filtreleme */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionLabel}>Cinsiyet Filtresi</Text>
              <View style={styles.filterBtnGroup}>
                {['Hepsi', 'Erkek', 'Kadın', 'Belirtmek İstemiyorum'].map((gender) => {
                  const isSelected = genderFilter === gender;
                  return (
                    <TouchableOpacity
                      key={gender}
                      onPress={() => setGenderFilter(gender)}
                      style={[
                        styles.filterPill,
                        isSelected && styles.filterPillActive,
                      ]}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.filterPillText,
                          isSelected && styles.filterPillTextActive,
                        ]}
                      >
                        {gender === 'Belirtmek İstemiyorum' ? 'Belirtilmedi' : gender}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Sıralama Seçenekleri */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionLabel}>Sıralama Seçeneği</Text>
              <View style={styles.sortBtnGroup}>
                {[
                  { id: 'activity', label: 'En Aktifler', icon: 'flame-outline' },
                  { id: 'date', label: 'Yeni Kayıtlar', icon: 'calendar-outline' },
                  { id: 'name', label: 'İsim (A-Z)', icon: 'text-outline' },
                ].map((option) => {
                  const isSelected = sortBy === option.id;
                  return (
                    <TouchableOpacity
                      key={option.id}
                      onPress={() => setSortBy(option.id)}
                      style={[
                        styles.sortBtn,
                        isSelected && styles.sortBtnActive,
                      ]}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={option.icon}
                        size={13}
                        color={isSelected ? '#fff' : colors.textSecondary}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.sortBtnText,
                          isSelected && styles.sortBtnTextActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </>
        )}
      </View>
    );
  };

  const renderUserItem = ({ item }) => {
    const recordCount = userCounts[item.id] || 0;
    const initials = item.name
      ? item.name.charAt(0).toUpperCase()
      : item.email
      ? item.email.charAt(0).toUpperCase()
      : 'U';

    return (
      <TouchableOpacity
        style={styles.userCard}
        activeOpacity={0.85}
        onPress={() => setSelectedUser(item)}
      >
        <View style={styles.userLeft}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.userDetails}>
            <Text style={styles.userName} numberOfLines={1}>
              {item.name || 'İsimsiz Kullanıcı'}
            </Text>
            <Text style={styles.userEmail} numberOfLines={1}>
              {item.email}
            </Text>
            <Text style={styles.userDate}>
              Kayıt: {formatDate(item.createdAt)}
            </Text>
          </View>
        </View>

        <View style={styles.userRight}>
          <View style={styles.badgeContainer}>
            <Ionicons name="folder-open" size={14} color={colors.primaryLight} style={{ marginRight: 4 }} />
            <Text style={styles.badgeText}>{recordCount} Yapım</Text>
          </View>

          <View style={[
            styles.genderBadgeContainer,
            {
              backgroundColor: item.gender === 'Erkek' ? 'rgba(59, 130, 246, 0.08)' : item.gender === 'Kadın' ? 'rgba(236, 72, 153, 0.08)' : 'rgba(113, 113, 122, 0.08)',
              borderColor: item.gender === 'Erkek' ? 'rgba(59, 130, 246, 0.25)' : item.gender === 'Kadın' ? 'rgba(236, 72, 153, 0.25)' : 'rgba(113, 113, 122, 0.25)',
              marginBottom: 8
            }
          ]}>
            <Ionicons
              name={item.gender === 'Erkek' ? 'male-outline' : item.gender === 'Kadın' ? 'female-outline' : 'remove-circle-outline'}
              size={11}
              color={item.gender === 'Erkek' ? '#3B82F6' : item.gender === 'Kadın' ? '#EC4899' : colors.textSecondary}
              style={{ marginRight: 4 }}
            />
            <Text style={[
              styles.genderBadgeText,
              { color: item.gender === 'Erkek' ? '#3B82F6' : item.gender === 'Kadın' ? '#EC4899' : colors.textSecondary }
            ]}>
              {item.gender || 'Belirtilmedi'}
            </Text>
          </View>
          <View style={{flexDirection: 'row', gap: 6, marginTop: 4}}>
            <TouchableOpacity 
              style={{flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(59, 130, 246, 0.1)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: 'rgba(59, 130, 246, 0.3)'}}
              onPress={(e) => { e.stopPropagation(); navigation.navigate('Chat', { targetUserId: item.id, targetUserName: item.name }); }}
            >
              <Ionicons name="chatbubbles-outline" size={12} color="#3B82F6" style={{marginRight: 4}} />
              <Text style={{color: '#3B82F6', fontSize: 10, fontWeight: 'bold'}}>Mesaj</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={{flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(239, 68, 68, 0.1)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)'}}
              onPress={(e) => { e.stopPropagation(); handleBanUser(item); }}
            >
              <Ionicons name="ban-outline" size={12} color="#EF4444" style={{marginRight: 4}} />
              <Text style={{color: '#EF4444', fontSize: 10, fontWeight: 'bold'}}>Engelle</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Custom Header Bar */}
      <View style={styles.appBar}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.appBarTitle}>Yönetici Paneli</Text>
        <View style={{ width: 40 }} /> {/* Spacer to align title center */}
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Yönetici paneli yükleniyor...</Text>
        </View>
      ) : (
        <>
          {activeTab === 'users' ? (
            <FlatList
              data={filteredUsers}
              keyExtractor={(item) => item.id}
              renderItem={renderUserItem}
              ListHeaderComponent={renderHeader}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              }
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="search-outline" size={48} color={colors.textMuted} />
                  <Text style={styles.emptyText}>Aradığınız kriterlere uygun kullanıcı bulunamadı.</Text>
                </View>
              }
            />
          ) : activeTab === 'messages' ? (
            <FlatList
              data={chatConversations}
              keyExtractor={(item) => item.userId}
              ListHeaderComponent={renderHeader}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              }
              renderItem={({ item: conv }) => {
                // Kullanıcı adını users listesinden bul
                const userInfo = users.find(u => u.id === conv.userId);
                const userName = userInfo?.name || 'Bilinmeyen Kullanıcı';
                const userEmail = userInfo?.email || '';
                const initials = userName.charAt(0).toUpperCase();
                const lastMsg = conv.lastMessage;
                const timeStr = lastMsg?.createdAt
                  ? new Date(lastMsg.createdAt).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                  : '';

                return (
                  <TouchableOpacity
                    style={[styles.userCard, conv.unreadCount > 0 && styles.messageCardUnread]}
                    activeOpacity={0.8}
                    onPress={() => navigation.navigate('Chat', { targetUserId: conv.userId, targetUserName: userName })}
                  >
                    <View style={styles.userLeft}>
                      <View style={[styles.avatarCircle, conv.unreadCount > 0 && { backgroundColor: colors.primary + '30', borderColor: colors.primary + '60' }]}>
                        <Text style={[styles.avatarText, conv.unreadCount > 0 && { color: colors.primaryLight }]}>{initials}</Text>
                      </View>
                      <View style={styles.userDetails}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={[styles.userName, conv.unreadCount > 0 && { color: colors.primaryLight }]} numberOfLines={1}>{userName}</Text>
                          {conv.unreadCount > 0 && (
                            <View style={styles.unreadBadgeSm}>
                              <Text style={styles.unreadBadgeSmText}>{conv.unreadCount}</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.userEmail} numberOfLines={1}>{userEmail}</Text>
                        <Text style={[styles.userDate, conv.unreadCount > 0 && { color: colors.textSecondary }]} numberOfLines={1}>
                          {timeStr}
                        </Text>
                      </View>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 6 }}>
                      <View style={[styles.badgeContainer, conv.unreadCount > 0 && { backgroundColor: colors.primary + '18', borderColor: colors.primary + '40' }]}>
                        <Ionicons name="chatbubbles-outline" size={14} color={conv.unreadCount > 0 ? colors.primaryLight : colors.textSecondary} style={{ marginRight: 4 }} />
                        <Text style={[styles.badgeText, conv.unreadCount > 0 && { color: colors.primaryLight }]}>{conv.messages.length} Mesaj</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                    </View>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="chatbubbles-outline" size={60} color={colors.textMuted} />
                  <Text style={styles.emptyText}>Henüz hiç mesaj gelmemiş.</Text>
                  <Text style={[styles.emptyText, { marginTop: 4, fontSize: 12 }]}>Kullanıcılar size mesaj gönderdiğinde burada görünecek.</Text>
                </View>
              }
            />
          ) : (
            <FlatList
              data={blacklistedEmails}
              keyExtractor={(item) => item.id}
              ListHeaderComponent={renderHeader}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              }
              renderItem={({ item }) => (
                <View style={[styles.userCard, { alignItems: 'center' }]}>
                  <View style={styles.userLeft}>
                    <View style={[styles.avatarCircle, { backgroundColor: '#EF444430' }]}>
                      <Ionicons name="ban" size={24} color="#EF4444" />
                    </View>
                    <View style={styles.userDetails}>
                      <Text style={styles.userName}>{item.email}</Text>
                      <Text style={styles.userDate}>Ban Tarihi: {formatDate(item.bannedAt)}</Text>
                    </View>
                  </View>
                  <TouchableOpacity 
                    style={{ backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.3)' }}
                    onPress={() => handleUnban(item.id)}
                  >
                    <Text style={{ color: '#10B981', fontWeight: 'bold' }}>Engeli Kaldır</Text>
                  </TouchableOpacity>
                </View>
              )}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="shield-checkmark-outline" size={60} color={colors.textMuted} />
                  <Text style={styles.emptyText}>Kara liste boş.</Text>
                </View>
              }
            />
          )}
        </>
      )}

      {/* Kullanıcı Detay Modalı (Eklediklerini Görme) */}
      <Modal
        visible={selectedUser !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedUser(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {selectedUser?.name || 'Kullanıcı'}
                </Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {selectedUser?.email}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSelectedUser(null)}
                style={styles.modalCloseBtn}
                activeOpacity={0.7}
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Records List */}
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollContent}
            >
              {getSelectedUserRecords().length === 0 ? (
                <View style={styles.modalEmptyContainer}>
                  <Ionicons name="film-outline" size={40} color={colors.textMuted} />
                  <Text style={styles.modalEmptyText}>Bu kullanıcının henüz eklediği bir yapım bulunmuyor.</Text>
                </View>
              ) : (
                getSelectedUserRecords().map((record) => (
                  <RecordCard 
                    key={record.id} 
                    item={record} 
                    onView={() => {}} 
                    onEdit={() => {}} 
                    onDelete={() => {}} 
                  />
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Ban Şifre Onay Modalı */}
      <Modal
        visible={banModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setBanModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: 300, padding: 20 }]}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: colors.text, marginBottom: 10 }}>
              Yönetici Onayı Gerekli
            </Text>
            <Text style={{ color: colors.textSecondary, marginBottom: 20 }}>
              Kullanıcıyı engellemek için yönetici hesap şifrenizi girin.
            </Text>
            
            <TextInput
              style={[styles.searchInput, { width: '100%', marginBottom: 20, backgroundColor: colors.background, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
              placeholder="Hesap Şifreniz"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              value={adminPasswordInput}
              onChangeText={setAdminPasswordInput}
            />

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <TouchableOpacity
                style={{ paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8, backgroundColor: colors.surfaceLight }}
                onPress={() => setBanModalVisible(false)}
              >
                <Text style={{ color: colors.textSecondary, fontWeight: 'bold' }}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8, backgroundColor: '#EF4444' }}
                onPress={confirmBan}
              >
                <Text style={{ color: '#fff', fontWeight: 'bold' }}>Engelle</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.native || StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  backButton: {
    padding: layout.spacing.xs,
  },
  appBarTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: colors.textSecondary,
    fontSize: 14,
  },
  listContent: {
    paddingBottom: 40,
  },
  headerContainer: {
    padding: layout.spacing.md,
    position: 'relative',
    overflow: 'hidden',
  },
  glowTop: {
    position: 'absolute',
    top: -150,
    left: -50,
    width: 350,
    height: 350,
    borderRadius: 175,
    backgroundColor: colors.primary,
    opacity: 0.05,
    ...Platform.select({
      web: {
        filter: 'blur(70px)',
      },
    }),
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: layout.spacing.md,
    gap: 10,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.glassSurface,
    padding: 12,
    borderRadius: layout.borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  statIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary + '15',
    borderWidth: 1,
    borderColor: colors.primary + '30',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  statValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
  },
  statLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    fontWeight: '500',
    textAlign: 'center',
  },
  sectionCard: {
    backgroundColor: colors.glassSurface,
    borderRadius: layout.borderRadius.md,
    padding: layout.spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: layout.spacing.lg,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 12,
    letterSpacing: 0.5,
  },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  categoryItem: {
    width: '47%',
    backgroundColor: colors.surfaceLight + '40',
    borderRadius: layout.borderRadius.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border + '60',
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  categoryLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  categoryValue: {
    fontSize: 15,
    fontWeight: 'bold',
  },
  categoryPercent: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: 'normal',
  },
  listHeaderRow: {
    marginBottom: layout.spacing.sm,
  },
  listTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.text,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.glassInput,
    borderRadius: layout.borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 6,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    height: '100%',
    padding: 0,
  },
  clearBtn: {
    padding: 4,
  },
  userCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.glassSurface,
    borderRadius: layout.borderRadius.md,
    padding: layout.spacing.md,
    marginHorizontal: layout.spacing.md,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  userLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight + '20',
    borderWidth: 1,
    borderColor: colors.primaryLight + '40',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.primaryLight,
  },
  userDetails: {
    flex: 1,
  },
  userName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
  },
  userEmail: {
    fontSize: 12.5,
    color: colors.textSecondary,
    marginTop: 2,
  },
  userDate: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 4,
  },
  userRight: {
    alignItems: 'flex-end',
    marginLeft: 12,
  },
  badgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary + '10',
    borderColor: colors.primary + '30',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: layout.borderRadius.xs,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryLight,
  },
  genderBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: layout.borderRadius.xs,
    marginTop: 6,
  },
  genderBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: layout.spacing.xl,
  },
  emptyText: {
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 12,
    fontSize: 14,
  },

  /* Filter & Sort Styles */
  filterSection: {
    marginTop: 12,
  },
  filterSectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  filterBtnGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: layout.borderRadius.round,
    backgroundColor: colors.glassInput,
    borderWidth: 1,
    borderColor: colors.border,
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  tabBtnActive: {
    borderBottomColor: colors.primary,
  },
  tabBtnText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  tabBtnTextActive: {
    color: colors.primary,
    fontWeight: 'bold',
  },
  filterPillActive: {
    backgroundColor: colors.primary + '18',
    borderColor: colors.primaryLight,
  },
  filterPillText: {
    fontSize: 11.5,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  filterPillTextActive: {
    color: colors.primaryLight,
    fontWeight: '850',
  },
  sortBtnGroup: {
    flexDirection: 'row',
    gap: 8,
  },
  sortBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassInput,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: layout.borderRadius.sm,
    paddingVertical: 8,
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  sortBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  sortBtnText: {
    fontSize: 11.5,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  sortBtnTextActive: {
    color: '#fff',
    fontWeight: '800',
  },

  /* Modal Styles */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: layout.spacing.md,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: layout.borderRadius.lg,
    padding: layout.spacing.md,
    width: '100%',
    maxWidth: 480,
    maxHeight: '80%',
    borderWidth: 1,
    borderColor: colors.border,
    ...layout.shadows.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 12,
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 16.5,
    fontWeight: '900',
    color: colors.text,
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.glassInput,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' }
    })
  },
  modalScrollContent: {
    paddingBottom: 16,
  },
  modalEmptyContainer: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  modalEmptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
  },
  /* Record Card Styles */
  recordCard: {
    backgroundColor: colors.surfaceLight + '50',
    borderRadius: layout.borderRadius.sm,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 10,
  },
  recordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  recordTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    flex: 1,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.borderRadius.xs,
  },
  categoryBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fff',
  },
  recordGenre: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 2,
  },
  recordDetailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusBadge: {
    backgroundColor: colors.glassInput,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.borderRadius.xs,
  },
  statusBadgeText: {
    fontSize: 10.5,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  notesContainer: {
    marginTop: 8,
    backgroundColor: colors.glassInput,
    borderRadius: layout.borderRadius.sm,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border + '60',
  },
  notesLabel: {
    fontSize: 10.5,
    color: colors.primaryLight,
    fontWeight: '700',
    marginBottom: 2,
  },
  notesText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
  },

  /* Mesaj Badge Styles */
  unreadBadge: {
    backgroundColor: '#EF4444',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  unreadBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '900',
  },
  unreadBadgeSm: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 5,
  },
  unreadBadgeSmText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '900',
  },
  messageCardUnread: {
    borderColor: colors.primary + '50',
    backgroundColor: colors.primary + '08',
  },
});

export default AdminScreen;
