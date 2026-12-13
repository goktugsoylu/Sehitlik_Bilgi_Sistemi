import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  Alert,
} from 'react-native';
import MapView, { Marker, Circle } from 'react-native-maps';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { mesafeHesaplaMetre } from '../utils/geofence';

const API_URL = 'http://192.168.1.149:8000/sehitlikler';

interface Sehitlik {
  id: number;
  isim: string;
  ilce: string;
  kisa_bilgi: string;
  bagis: string;
  kapak_foto: string;
  yaricap: number;
  enlem: number;
  boylam: number;
}

// Uygulama açıkken de bildirimin ekranda görünmesini sağlar
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function App() {
  const [sehitlikler, setSehitlikler] = useState<Sehitlik[]>([]);
  const [seciliSehitlik, setSeciliSehitlik] = useState<Sehitlik | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [enYakinBilgi, setEnYakinBilgi] = useState<string>('Konum bekleniyor...');

  // Aynı şehitlik için sürekli bildirim gitmesini engeller
  const bildirimGonderilenler = useRef<Set<number>>(new Set());

  // 1. Backend'den şehitlik verilerini çek
  useEffect(() => {
    fetch(API_URL)
      .then((res) => res.json())
      .then((data) => {
        setSehitlikler(data);
        setYukleniyor(false);
      })
      .catch((err) => {
        console.error('API bağlantı hatası:', err);
        setYukleniyor(false);
      });
  }, []);

  // Bildirim gönderme yardımcı fonksiyonu
  const bildirimGonder = async (sehitlik: Sehitlik, mesafe: number) => {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '🇹🇷 Burada Bir Kahraman Yatıyor',
        body: `${sehitlik.isim} alanına ${mesafe} metre yaklaştınız. Detaylar ve bilgi için dokunun.`,
        sound: true,
      },
      trigger: null, // Anında tetikle
    });
  };

  // Geofence kontrol fonksiyonu (hem canlı GPS hem simülasyon kullanır)
  const geofenceKontrolEt = (lat: number, lon: number, liste: Sehitlik[]) => {
    if (liste.length === 0) return;

    let enYakin: Sehitlik | null = null;
    let minMesafe = Infinity;

    liste.forEach((sehitlik) => {
      const mesafe = mesafeHesaplaMetre(lat, lon, sehitlik.enlem, sehitlik.boylam);

      if (mesafe < minMesafe) {
        minMesafe = mesafe;
        enYakin = sehitlik;
      }

      // Yarıçap içine girildiyse ve henüz bildirim atılmadıysa tetikle
      if (mesafe <= sehitlik.yaricap) {
        if (!bildirimGonderilenler.current.has(sehitlik.id)) {
          bildirimGonderilenler.current.add(sehitlik.id);
          bildirimGonder(sehitlik, mesafe);
        }
      } else {
        // Alandan çıkıldıysa tekrar girişte bildirim atılabilmesi için sıfırla
        bildirimGonderilenler.current.delete(sehitlik.id);
      }
    });

    if (enYakin) {
      const hedef = enYakin as Sehitlik;
      const mesafeMetni =
        minMesafe >= 1000
          ? `${(minMesafe / 1000).toFixed(2)} km`
          : `${minMesafe} m`;
      setEnYakinBilgi(`En yakın: ${hedef.isim} (${mesafeMetni})`);
    }
  };

  // 2. Konum ve Bildirim izinlerini al, canlı takibi başlat
  useEffect(() => {
    let konumAboneligi: Location.LocationSubscription | null = null;

    const takibiBaslat = async () => {
      const { status: bildirimIzni } = await Notifications.requestPermissionsAsync();
      if (bildirimIzni !== 'granted') {
        Alert.alert('İzin Gerekli', 'Yaklaşım uyarıları için bildirim izni vermelisiniz.');
      }

      const { status: konumIzni } = await Location.requestForegroundPermissionsAsync();
      if (konumIzni !== 'granted') {
        setEnYakinBilgi('Konum izni verilmedi.');
        return;
      }

      konumAboneligi = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 10,
        },
        (location) => {
          const { latitude, longitude } = location.coords;
          geofenceKontrolEt(latitude, longitude, sehitlikler);
        }
      );
    };

    if (sehitlikler.length > 0) {
      takibiBaslat();
    }

    return () => {
      if (konumAboneligi) {
        konumAboneligi.remove();
      }
    };
  }, [sehitlikler]);

  // Masa başı test için simülasyon (Yorgalar Şehitliği'nin ~50m yakınına konumlandırır)
  const simulasyonTestiYap = () => {
    if (sehitlikler.length === 0) return;
    const hedef = sehitlikler[0];
    bildirimGonderilenler.current.delete(hedef.id); // Testin tekrar çalışması için sıfırla
    const testLat = hedef.enlem + 0.0004;
    const testLon = hedef.boylam + 0.0002;
    geofenceKontrolEt(testLat, testLon, sehitlikler);
  };

  if (yukleniyor) {
    return (
      <View style={styles.merkez}>
        <ActivityIndicator size="large" color="#c0392b" />
        <Text style={{ marginTop: 10 }}>Şehitlik verileri yükleniyor...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        showsUserLocation={true}
        showsMyLocationButton={true}
        initialRegion={{
          latitude: 40.7778,
          longitude: 30.3869,
          latitudeDelta: 0.12,
          longitudeDelta: 0.12,
        }}
      >
        {sehitlikler.map((item) => (
          <React.Fragment key={item.id}>
            <Marker
              coordinate={{
                latitude: item.enlem,
                longitude: item.boylam,
              }}
              title={item.isim}
              description={item.ilce}
              pinColor="#c0392b"
              onPress={() => setSeciliSehitlik(item)}
            />
            <Circle
              center={{
                latitude: item.enlem,
                longitude: item.boylam,
              }}
              radius={item.yaricap}
              fillColor="rgba(192, 57, 43, 0.15)"
              strokeColor="rgba(192, 57, 43, 0.6)"
            />
          </React.Fragment>
        ))}
      </MapView>

      {/* Üst Mesafe Bilgi Çubuğu */}
      <View style={styles.ustBar}>
        <Text style={styles.ustBarText}>📍 {enYakinBilgi}</Text>
      </View>

      {/* Geofence Test (Simülasyon) Butonu */}
      <TouchableOpacity style={styles.testButon} onPress={simulasyonTestiYap}>
        <Text style={styles.testButonText}>🎯 Geofence Test Et</Text>
      </TouchableOpacity>

      {/* Detay Kartı (Modal) */}
      <Modal
        visible={seciliSehitlik !== null}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setSeciliSehitlik(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {seciliSehitlik && (
              <>
                <Text style={styles.baslik}>{seciliSehitlik.isim}</Text>
                <Text style={styles.ilce}>📍 {seciliSehitlik.ilce} / Sakarya</Text>
                <Text style={styles.bilgi}>{seciliSehitlik.kisa_bilgi}</Text>
                <Text style={styles.yaricap}>
                  Bildirim Yarıçapı (Geofence): {seciliSehitlik.yaricap} metre
                </Text>

                <TouchableOpacity
                  style={styles.bagisButon}
                  onPress={() => Linking.openURL('https://www.mehmetcik.org.tr/bagis')}
                >
                  <Text style={styles.butonText}>TSK Mehmetçik Vakfı Bağış</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.kapatButon}
                  onPress={() => setSeciliSehitlik(null)}
                >
                  <Text style={styles.kapatText}>Kapat</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { width: '100%', height: '100%' },
  merkez: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  ustBar: {
    position: 'absolute',
    top: 50,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(20, 20, 20, 0.85)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  ustBarText: { color: '#fff', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  testButon: {
    position: 'absolute',
    bottom: 24,
    right: 16,
    backgroundColor: '#c0392b',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 25,
    elevation: 5,
  },
  testButonText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  modalCard: {
    backgroundColor: '#fff',
    padding: 20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  baslik: { fontSize: 20, fontWeight: 'bold', color: '#2c3e50' },
  ilce: { fontSize: 14, color: '#7f8c8d', marginTop: 4, marginBottom: 12 },
  bilgi: { fontSize: 15, color: '#34495e', lineHeight: 22, marginBottom: 12 },
  yaricap: { fontSize: 13, color: '#c0392b', fontWeight: '600', marginBottom: 16 },
  bagisButon: {
    backgroundColor: '#c0392b',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 10,
  },
  butonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  kapatButon: { padding: 10, alignItems: 'center' },
  kapatText: { color: '#7f8c8d', fontSize: 15 },
});