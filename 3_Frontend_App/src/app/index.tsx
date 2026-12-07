import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
} from 'react-native';
import MapView, { Marker, Circle } from 'react-native-maps';

// KENDİ BİLGİSAYARININ IPv4 ADRESİNİ BURAYA YAZ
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

export default function App() {
  const [sehitlikler, setSehitlikler] = useState<Sehitlik[]>([]);
  const [seciliSehitlik, setSeciliSehitlik] = useState<Sehitlik | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);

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