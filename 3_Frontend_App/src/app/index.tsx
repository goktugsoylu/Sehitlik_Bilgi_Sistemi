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
  ScrollView,
  Image,
  TextInput,
  Keyboard,
} from 'react-native';
import MapView, { Marker, Circle, MapPressEvent } from 'react-native-maps';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { mesafeHesaplaMetre } from '../utils/geofence';

const BASE_URL = 'http://192.168.1.149:8000';
const API_URL = `${BASE_URL}/sehitlikler`;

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

interface Sehit {
  id: number;
  sehitlik_id: number;
  ad_soyad: string;
  rutbe?: string;
  memleket?: string;
  sehadet_tarihi?: string;
  kisa_ozgecmis?: string;
}

interface Fotograf {
  id: number;
  sehitlik_id: number;
  dosya_yolu: string;
  aciklama?: string;
  durum: string;
  ai_gerekce?: string;
}

interface AramaSonuclari {
  sehitlikler: {
    id: number;
    isim: string;
    ilce: string;
    enlem: number;
    boylam: number;
  }[];
  sehitler: {
    id: number;
    ad_soyad: string;
    rutbe?: string;
    sehitlik_id: number;
  }[];
}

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
  const [sehitler, setSehitler] = useState<Sehit[]>([]);
  const [fotograflar, setFotograflar] = useState<Fotograf[]>([]);
  const [detayYukleniyor, setDetayYukleniyor] = useState(false);
  const [fotoYukleniyor, setFotoYukleniyor] = useState(false);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [enYakinBilgi, setEnYakinBilgi] = useState<string>('Konum bekleniyor...');
  const [mevcutKonum, setMevcutKonum] = useState<{ lat: number; lon: number } | null>(null);

  // Arama state'leri ve harita referansı
  const mapRef = useRef<MapView | null>(null);
  const [aramaMetni, setAramaMetni] = useState('');
  const [aramaSonuclari, setAramaSonuclari] = useState<AramaSonuclari>({
    sehitlikler: [],
    sehitler: [],
  });
  const [vurgulananSehitId, setVurgulananSehitId] = useState<number | null>(null);

  // Katkıda Bulun (Öneri) state'leri
  const [oneriModalAcik, setOneriModalAcik] = useState(false);
  const [oneriTipi, setOneriTipi] = useState<'sehitlik' | 'sehit'>('sehitlik');
  const [konumSecimModu, setKonumSecimModu] = useState(false);
  const [oneriGonderiliyor, setOneriGonderiliyor] = useState(false);

  // Şehitlik öneri formu
  const [oneriSehitlikAdi, setOneriSehitlikAdi] = useState('');
  const [oneriIlce, setOneriIlce] = useState('');
  const [oneriKisaBilgi, setOneriKisaBilgi] = useState('');
  const [oneriKoordinat, setOneriKoordinat] = useState<{ lat: number; lon: number } | null>(null);

  // Şehit öneri formu
  const [oneriHedefSehitlikId, setOneriHedefSehitlikId] = useState<number | null>(null);
  const [oneriAdSoyad, setOneriAdSoyad] = useState('');
  const [oneriRutbe, setOneriRutbe] = useState('');
  const [oneriMemleket, setOneriMemleket] = useState('');
  const [oneriSehadetTarihi, setOneriSehadetTarihi] = useState('');
  const [oneriOzgecmis, setOneriOzgecmis] = useState('');

  const bildirimGonderilenler = useRef<Set<number>>(new Set());

  // 1. Backend'den şehitlik verilerini çek
  useEffect(() => {
    fetch(API_URL)
      .then((res) => res.json())
      .then((data) => {
        setSehitlikler(data);
        if (data.length > 0) {
          setOneriHedefSehitlikId(data[0].id);
        }
        setYukleniyor(false);
      })
      .catch((err) => {
        console.error('API bağlantı hatası:', err);
        setYukleniyor(false);
      });
  }, []);

  // Pin'e tıklandığında veya aramadan seçildiğinde şehitleri ve onaylı fotoğrafları çek
  const sehitlikSec = async (sehitlik: Sehitlik, hedefSehitId: number | null = null) => {
    if (konumSecimModu) return;
    setVurgulananSehitId(hedefSehitId);
    setSeciliSehitlik(sehitlik);
    setSehitler([]);
    setFotograflar([]);
    setDetayYukleniyor(true);

    try {
      const [sehitRes, fotoRes] = await Promise.all([
        fetch(`${API_URL}/${sehitlik.id}/sehitler`),
        fetch(`${API_URL}/${sehitlik.id}/fotograflar`),
      ]);

      if (sehitRes.ok) {
        const sehitData: Sehit[] = await sehitRes.json();
        setSehitler(sehitData);
      }
      if (fotoRes.ok) {
        const fotoData: Fotograf[] = await fotoRes.json();
        setFotograflar(fotoData);
      }
    } catch (err) {
      console.error('Detay verileri alınamadı:', err);
    } finally {
      setDetayYukleniyor(false);
    }
  };

  // Şehitlik veya şehit adına göre arama yap
  const aramaYap = async (metin: string) => {
    setAramaMetni(metin);
    if (metin.trim().length < 2) {
      setAramaSonuclari({ sehitlikler: [], sehitler: [] });
      return;
    }

    try {
      const res = await fetch(`${BASE_URL}/ara?q=${encodeURIComponent(metin.trim())}`);
      if (res.ok) {
        const data: AramaSonuclari = await res.json();
        setAramaSonuclari(data);
      }
    } catch (err) {
      console.error('Arama hatası:', err);
    }
  };

  // Arama sonucuna tıklayınca haritayı odakla ve detay kartını aç
  const sehitligeOdaklan = (sehitlikId: number, sehitId: number | null = null) => {
    const hedef = sehitlikler.find((s) => s.id === sehitlikId);
    if (!hedef) return;

    Keyboard.dismiss();
    setAramaMetni('');
    setAramaSonuclari({ sehitlikler: [], sehitler: [] });

    mapRef.current?.animateToRegion(
      {
        latitude: hedef.enlem,
        longitude: hedef.boylam,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015,
      },
      700
    );
    sehitlikSec(hedef, sehitId);
  };

  // Katkıda Bulun modalını açarken mevcut GPS konumunu varsayılan olarak doldur
  const oneriModaliniAc = () => {
    if (!oneriKoordinat && mevcutKonum) {
      setOneriKoordinat(mevcutKonum);
    }
    setOneriModalAcik(true);
  };

  // Haritaya dokunulduğunda (konum seçim modundaysa) koordinatı al
  const haritayaDokunuldu = (e: MapPressEvent) => {
    if (!konumSecimModu) return;
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setOneriKoordinat({ lat: latitude, lon: longitude });
    setKonumSecimModu(false);
    setOneriModalAcik(true);
  };

  const oneriFormunuTemizle = () => {
    setOneriSehitlikAdi('');
    setOneriIlce('');
    setOneriKisaBilgi('');
    setOneriKoordinat(mevcutKonum);
    setOneriAdSoyad('');
    setOneriRutbe('');
    setOneriMemleket('');
    setOneriSehadetTarihi('');
    setOneriOzgecmis('');
  };

  // Öneriyi backend'e gönder
  const oneriyiGonder = async () => {
    let payload: any = { tip: oneriTipi };

    if (oneriTipi === 'sehitlik') {
      if (!oneriSehitlikAdi.trim() || !oneriIlce.trim() || !oneriKoordinat) {
        Alert.alert('Eksik Bilgi', 'Lütfen şehitlik adı, ilçe ve konum bilgilerini girin.');
        return;
      }
      payload = {
        ...payload,
        sehitlik_adi: oneriSehitlikAdi.trim(),
        ilce: oneriIlce.trim(),
        kisa_bilgi: oneriKisaBilgi.trim(),
        enlem: oneriKoordinat.lat,
        boylam: oneriKoordinat.lon,
      };
    } else {
      if (!oneriHedefSehitlikId || !oneriAdSoyad.trim()) {
        Alert.alert('Eksik Bilgi', 'Lütfen şehitlik seçimi yapın ve şehit adını girin.');
        return;
      }
      payload = {
        ...payload,
        hedef_sehitlik_id: oneriHedefSehitlikId,
        ad_soyad: oneriAdSoyad.trim(),
        rutbe: oneriRutbe.trim(),
        memleket: oneriMemleket.trim(),
        sehadet_tarihi: oneriSehadetTarihi.trim(),
        kisa_ozgecmis: oneriOzgecmis.trim(),
      };
    }

    setOneriGonderiliyor(true);
    try {
      const res = await fetch(`${BASE_URL}/oneriler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        Alert.alert('Hata', data.detail || 'Öneri gönderilemedi.');
        return;
      }

      Alert.alert(
        'Katkınız İçin Teşekkürler',
        'Öneriniz kaydedildi ve yönetici onayına gönderildi. Doğrulandıktan sonra haritada yayınlanacaktır.'
      );
      oneriFormunuTemizle();
      setOneriModalAcik(false);
    } catch (err) {
      console.error('Öneri hatası:', err);
      Alert.alert('Bağlantı Hatası', 'Sunucuya ulaşılamadı.');
    } finally {
      setOneriGonderiliyor(false);
    }
  };

  // Galeriden fotoğraf seç ve AI moderasyon için backend'e gönder
  const fotografSecVeYukle = async () => {
    if (!seciliSehitlik) return;

    const izin = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!izin.granted) {
      Alert.alert('İzin Gerekli', 'Fotoğraf seçebilmek için galeri izni vermelisiniz.');
      return;
    }

    const sonuc = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.7,
    });

    if (sonuc.canceled || !sonuc.assets || sonuc.assets.length === 0) {
      return;
    }

    const secilen = sonuc.assets[0];
    setFotoYukleniyor(true);

    try {
      const response = await FileSystem.uploadAsync(
        `${API_URL}/${seciliSehitlik.id}/fotograf-yukle`,
        secilen.uri,
        {
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: 'dosya',
          mimeType: secilen.mimeType || 'image/jpeg',
          parameters: {
            aciklama: `${seciliSehitlik.isim} ziyaret fotoğrafı`,
          },
        }
      );

      const data = JSON.parse(response.body);

      if (response.status < 200 || response.status >= 300) {
        Alert.alert('Hata', data.detail || 'Fotoğraf yüklenirken bir sorun oluştu.');
        return;
      }

      if (data.durum === 'reddedildi') {
        Alert.alert(
          'Fotoğraf Reddedildi',
          `Yapay zeka denetimi sonucu:\n${data.ai_gerekce}`
        );
      } else if (data.durum === 'onay_bekliyor') {
        Alert.alert(
          'Yönetici Onayına Gönderildi',
          `${data.mesaj}\n\nYapay zeka notu: ${data.ai_gerekce}`
        );
      }
    } catch (err: any) {
      console.error('Yükleme hatası:', err);
      Alert.alert(
        'Bağlantı Hatası',
        `Sunucuya ulaşılamadı.\nDetay: ${err?.message || String(err)}`
      );
    } finally {
      setFotoYukleniyor(false);
    }
  };

  const bildirimGonder = async (sehitlik: Sehitlik, mesafe: number) => {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '🇹🇷 Burada Bir Kahraman Yatıyor',
        body: `${sehitlik.isim} alanına ${mesafe} metre yaklaştınız. Detaylar ve bilgi için dokunun.`,
        sound: true,
      },
      trigger: null,
    });
  };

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

      if (mesafe <= sehitlik.yaricap) {
        if (!bildirimGonderilenler.current.has(sehitlik.id)) {
          bildirimGonderilenler.current.add(sehitlik.id);
          bildirimGonder(sehitlik, mesafe);
        }
      } else {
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
          setMevcutKonum({ lat: latitude, lon: longitude });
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

  const simulasyonTestiYap = () => {
    if (sehitlikler.length === 0) return;
    const hedef = sehitlikler[0];
    bildirimGonderilenler.current.delete(hedef.id);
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
        ref={mapRef}
        style={styles.map}
        showsUserLocation={true}
        showsMyLocationButton={true}
        onPress={haritayaDokunuldu}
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
              onPress={() => sehitlikSec(item)}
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

        {/* Konum seçiminde işaretlenen geçici pin */}
        {oneriKoordinat && (konumSecimModu || oneriModalAcik) && (
          <Marker
            coordinate={{
              latitude: oneriKoordinat.lat,
              longitude: oneriKoordinat.lon,
            }}
            pinColor="#2980b9"
            title="Seçilen Öneri Konumu"
          />
        )}
      </MapView>

      {/* Haritadan Konum Seçme Modu Uyarısı */}
      {konumSecimModu ? (
        <View style={styles.konumSecimBar}>
          <Text style={styles.konumSecimText}>
            📍 Haritada şehitliğin bulunduğu noktaya dokunun
          </Text>
          <TouchableOpacity
            style={styles.konumIptalButon}
            onPress={() => {
              setKonumSecimModu(false);
              setOneriModalAcik(true);
            }}
          >
            <Text style={styles.konumIptalText}>İptal</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* Arama Çubuğu ve Sonuç Listesi */}
          <View style={styles.aramaKapsayici}>
            <View style={styles.aramaSatiri}>
              <TextInput
                style={styles.aramaInput}
                placeholder="Şehitlik veya şehit adı ara..."
                placeholderTextColor="#666"
                value={aramaMetni}
                onChangeText={aramaYap}
              />
              {aramaMetni.length > 0 && (
                <TouchableOpacity
                  style={styles.temizleButon}
                  onPress={() => {
                    setAramaMetni('');
                    setAramaSonuclari({ sehitlikler: [], sehitler: [] });
                  }}
                >
                  <Text style={styles.temizleText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>

            {(aramaSonuclari.sehitlikler.length > 0 || aramaSonuclari.sehitler.length > 0) && (
              <ScrollView
                style={styles.sonucListesi}
                keyboardShouldPersistTaps="handled"
              >
                {aramaSonuclari.sehitlikler.map((s) => (
                  <TouchableOpacity
                    key={`s-${s.id}`}
                    style={styles.sonucSatiri}
                    onPress={() => sehitligeOdaklan(s.id)}
                  >
                    <Text style={styles.sonucBaslik}>{s.isim}</Text>
                    <Text style={styles.sonucAlt}>Şehitlik • {s.ilce}</Text>
                  </TouchableOpacity>
                ))}

                {aramaSonuclari.sehitler.map((sh) => (
                  <TouchableOpacity
                    key={`sh-${sh.id}`}
                    style={styles.sonucSatiri}
                    onPress={() => sehitligeOdaklan(sh.sehitlik_id, sh.id)}
                  >
                    <Text style={styles.sonucBaslik}>{sh.ad_soyad}</Text>
                    <Text style={styles.sonucAlt}>
                      Şehit{sh.rutbe ? ` • ${sh.rutbe}` : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>

          {/* En Yakın Şehitlik Bilgi Barı */}
          <View style={styles.ustBar}>
            <Text style={styles.ustBarText}>📍 {enYakinBilgi}</Text>
          </View>

          {/* Sol Alt: Katkıda Bulun Butonu */}
          <TouchableOpacity style={styles.katkiButon} onPress={oneriModaliniAc}>
            <Text style={styles.testButonText}>+ Katkıda Bulun</Text>
          </TouchableOpacity>

          {/* Sağ Alt: Geofence Test Butonu */}
          <TouchableOpacity style={styles.testButon} onPress={simulasyonTestiYap}>
            <Text style={styles.testButonText}>🎯 Geofence Test Et</Text>
          </TouchableOpacity>
        </>
      )}

      {/* Şehitlik Detay Modalı */}
      <Modal
        visible={seciliSehitlik !== null}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setSeciliSehitlik(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {seciliSehitlik && (
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.baslik}>{seciliSehitlik.isim}</Text>
                <Text style={styles.ilce}>📍 {seciliSehitlik.ilce} / Sakarya</Text>
                <Text style={styles.bilgi}>{seciliSehitlik.kisa_bilgi}</Text>
                <Text style={styles.yaricap}>
                  Bildirim Yarıçapı (Geofence): {seciliSehitlik.yaricap} metre
                </Text>

                {/* Onaylı Fotoğraf Galerisi */}
                <Text style={styles.altBaslik}>
                  Fotoğraf Galerisi ({fotograflar.length})
                </Text>
                {detayYukleniyor ? (
                  <ActivityIndicator size="small" color="#c0392b" style={{ marginVertical: 10 }} />
                ) : fotograflar.length === 0 ? (
                  <Text style={styles.bosListeText}>
                    Henüz onaylanmış fotoğraf bulunmuyor.
                  </Text>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.galeriScroll}
                  >
                    {fotograflar.map((foto) => (
                      <Image
                        key={foto.id}
                        source={{ uri: `${BASE_URL}${foto.dosya_yolu}` }}
                        style={styles.galeriFoto}
                      />
                    ))}
                  </ScrollView>
                )}

                {/* Fotoğraf Yükleme Butonu */}
                <TouchableOpacity
                  style={styles.fotoYukleButon}
                  onPress={fotografSecVeYukle}
                  disabled={fotoYukleniyor}
                >
                  {fotoYukleniyor ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.butonText}>📷 Fotoğraf Ekle (AI Denetimli)</Text>
                  )}
                </TouchableOpacity>

                {/* Şehit Listesi */}
                <Text style={styles.altBaslik}>
                  Burada Yatan Şehitlerimiz ({sehitler.length})
                </Text>
                {detayYukleniyor ? (
                  <ActivityIndicator size="small" color="#c0392b" style={{ marginVertical: 10 }} />
                ) : sehitler.length === 0 ? (
                  <Text style={styles.bosListeText}>
                    Henüz kayıtlı şehit bilgisi bulunmuyor.
                  </Text>
                ) : (
                  [...sehitler]
                    .sort((a, b) =>
                      a.id === vurgulananSehitId ? -1 : b.id === vurgulananSehitId ? 1 : 0
                    )
                    .map((s) => {
                      const secilen = s.id === vurgulananSehitId;
                      return (
                        <View
                          key={s.id}
                          style={[styles.sehitKart, secilen && styles.vurgulananSehitKart]}
                        >
                          {secilen && <Text style={styles.arananEtiket}>ARAMA SONUCU</Text>}
                          <Text style={styles.sehitAd}>
                            {s.rutbe ? `${s.rutbe} ` : ''}
                            {s.ad_soyad}
                          </Text>
                          <Text style={styles.sehitMeta}>
                            {s.memleket || 'Bilinmiyor'} • {s.sehadet_tarihi || '-'}
                          </Text>
                          {s.kisa_ozgecmis ? (
                            <Text style={styles.sehitOzgecmis}>{s.kisa_ozgecmis}</Text>
                          ) : null}
                        </View>
                      );
                    })
                )}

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
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Katkıda Bulun (Öneri) Modalı */}
      <Modal
        visible={oneriModalAcik}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setOneriModalAcik(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.baslik}>Veri Katkısında Bulun</Text>
              <Text style={styles.ilce}>
                Gönderdiğiniz bilgiler yönetici doğrulamasından sonra haritaya eklenir.
              </Text>

              {/* Sekme Seçici */}
              <View style={styles.sekmeRow}>
                <TouchableOpacity
                  style={[styles.sekmeButon, oneriTipi === 'sehitlik' && styles.sekmeAktif]}
                  onPress={() => setOneriTipi('sehitlik')}
                >
                  <Text
                    style={[
                      styles.sekmeText,
                      oneriTipi === 'sehitlik' && styles.sekmeAktifText,
                    ]}
                  >
                    Yeni Şehitlik Öner
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sekmeButon, oneriTipi === 'sehit' && styles.sekmeAktif]}
                  onPress={() => setOneriTipi('sehit')}
                >
                  <Text
                    style={[styles.sekmeText, oneriTipi === 'sehit' && styles.sekmeAktifText]}
                  >
                    Şehit Bilgisi Öner
                  </Text>
                </TouchableOpacity>
              </View>

              {oneriTipi === 'sehitlik' ? (
                <>
                  <TextInput
                    style={styles.formInput}
                    placeholder="Şehitlik Adı (örn: Hendek Şehitliği)"
                    placeholderTextColor="#7f8c8d"
                    value={oneriSehitlikAdi}
                    onChangeText={setOneriSehitlikAdi}
                  />
                  <TextInput
                    style={styles.formInput}
                    placeholder="İlçe (örn: Hendek)"
                    placeholderTextColor="#7f8c8d"
                    value={oneriIlce}
                    onChangeText={setOneriIlce}
                  />
                  <TextInput
                    style={[styles.formInput, { height: 70, textAlignVertical: 'top' }]}
                    placeholder="Kısa Bilgi (isteğe bağlı)"
                    placeholderTextColor="#7f8c8d"
                    multiline
                    value={oneriKisaBilgi}
                    onChangeText={setOneriKisaBilgi}
                  />

                  <View style={styles.konumKutu}>
                    <Text style={styles.konumKutuBaslik}>Seçili Konum:</Text>
                    <Text style={styles.konumKutuDeger}>
                      {oneriKoordinat
                        ? `${oneriKoordinat.lat.toFixed(5)}, ${oneriKoordinat.lon.toFixed(5)}`
                        : 'Henüz konum seçilmedi'}
                    </Text>
                    <View style={styles.konumButonRow}>
                      <TouchableOpacity
                        style={styles.kucukButon}
                        onPress={() => {
                          if (mevcutKonum) {
                            setOneriKoordinat(mevcutKonum);
                          } else {
                            Alert.alert('Konum Yok', 'Mevcut GPS konumu henüz alınamadı.');
                          }
                        }}
                      >
                        <Text style={styles.kucukButonText}>Mevcut Konumum</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.kucukButon, { backgroundColor: '#2980b9' }]}
                        onPress={() => {
                          setOneriModalAcik(false);
                          setKonumSecimModu(true);
                        }}
                      >
                        <Text style={styles.kucukButonText}>Haritadan Seç</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.altBaslik}>Şehitlik Seçin:</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginBottom: 12 }}
                  >
                    {sehitlikler.map((s) => {
                      const secili = oneriHedefSehitlikId === s.id;
                      return (
                        <TouchableOpacity
                          key={s.id}
                          style={[styles.chip, secili && styles.chipAktif]}
                          onPress={() => setOneriHedefSehitlikId(s.id)}
                        >
                          <Text style={[styles.chipText, secili && styles.chipAktifText]}>
                            {s.isim}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <TextInput
                    style={styles.formInput}
                    placeholder="Şehit Adı Soyadı"
                    placeholderTextColor="#7f8c8d"
                    value={oneriAdSoyad}
                    onChangeText={setOneriAdSoyad}
                  />
                  <TextInput
                    style={styles.formInput}
                    placeholder="Rütbe (örn: Piyade Er)"
                    placeholderTextColor="#7f8c8d"
                    value={oneriRutbe}
                    onChangeText={setOneriRutbe}
                  />
                  <TextInput
                    style={styles.formInput}
                    placeholder="Memleket (örn: Adapazarı / Sakarya)"
                    placeholderTextColor="#7f8c8d"
                    value={oneriMemleket}
                    onChangeText={setOneriMemleket}
                  />
                  <TextInput
                    style={styles.formInput}
                    placeholder="Şehadet Tarihi (örn: 10.09.1994)"
                    placeholderTextColor="#7f8c8d"
                    value={oneriSehadetTarihi}
                    onChangeText={setOneriSehadetTarihi}
                  />
                  <TextInput
                    style={[styles.formInput, { height: 70, textAlignVertical: 'top' }]}
                    placeholder="Kısa Özgeçmiş / Bilgi"
                    placeholderTextColor="#7f8c8d"
                    multiline
                    value={oneriOzgecmis}
                    onChangeText={setOneriOzgecmis}
                  />
                </>
              )}

              <TouchableOpacity
                style={styles.bagisButon}
                onPress={oneriyiGonder}
                disabled={oneriGonderiliyor}
              >
                {oneriGonderiliyor ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.butonText}>Öneriyi Onaya Gönder</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.kapatButon}
                onPress={() => setOneriModalAcik(false)}
              >
                <Text style={styles.kapatText}>Vazgeç</Text>
              </TouchableOpacity>
            </ScrollView>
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
  aramaKapsayici: {
    position: 'absolute',
    top: 48,
    left: 16,
    right: 16,
    zIndex: 20,
  },
  aramaSatiri: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  aramaInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: '#111',
  },
  temizleButon: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  temizleText: {
    fontSize: 16,
    color: '#7f8c8d',
    fontWeight: 'bold',
  },
  sonucListesi: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginTop: 6,
    maxHeight: 240,
    elevation: 5,
  },
  sonucSatiri: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  sonucBaslik: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111',
  },
  sonucAlt: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  ustBar: {
    position: 'absolute',
    top: 102,
    left: 16,
    right: 16,
    zIndex: 10,
    backgroundColor: 'rgba(20, 20, 20, 0.85)',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  ustBarText: { color: '#fff', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  konumSecimBar: {
    position: 'absolute',
    top: 52,
    left: 16,
    right: 16,
    backgroundColor: '#2980b9',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 6,
  },
  konumSecimText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    marginRight: 10,
  },
  konumIptalButon: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  konumIptalText: { color: '#fff', fontWeight: 'bold', fontSize: 12 },
  katkiButon: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    backgroundColor: '#2c3e50',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 25,
    elevation: 5,
  },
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
    maxHeight: '85%',
  },
  baslik: { fontSize: 20, fontWeight: 'bold', color: '#2c3e50' },
  ilce: { fontSize: 13, color: '#7f8c8d', marginTop: 4, marginBottom: 12 },
  bilgi: { fontSize: 14, color: '#34495e', lineHeight: 20, marginBottom: 8 },
  yaricap: { fontSize: 13, color: '#c0392b', fontWeight: '600', marginBottom: 12 },
  altBaslik: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginTop: 6,
    marginBottom: 8,
  },
  bosListeText: {
    fontSize: 13,
    color: '#7f8c8d',
    marginBottom: 10,
  },
  galeriScroll: {
    marginBottom: 12,
  },
  galeriFoto: {
    width: 120,
    height: 90,
    borderRadius: 8,
    marginRight: 10,
    backgroundColor: '#ecf0f1',
  },
  fotoYukleButon: {
    backgroundColor: '#2c3e50',
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 14,
  },
  sehitKart: {
    backgroundColor: '#f8f9fa',
    borderLeftWidth: 3,
    borderLeftColor: '#c0392b',
    padding: 10,
    borderRadius: 6,
    marginBottom: 8,
  },
  vurgulananSehitKart: {
    backgroundColor: '#fdecea',
    borderLeftWidth: 5,
    borderLeftColor: '#c0392b',
    borderWidth: 1,
    borderColor: '#e6b0aa',
  },
  arananEtiket: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#c0392b',
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  sehitAd: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  sehitMeta: {
    fontSize: 12,
    color: '#7f8c8d',
    marginTop: 2,
  },
  sehitOzgecmis: {
    fontSize: 12,
    color: '#34495e',
    marginTop: 4,
    lineHeight: 17,
  },
  sekmeRow: {
    flexDirection: 'row',
    backgroundColor: '#ecf0f1',
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
  },
  sekmeButon: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  sekmeAktif: {
    backgroundColor: '#c0392b',
  },
  sekmeText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2c3e50',
  },
  sekmeAktifText: {
    color: '#fff',
  },
  formInput: {
    backgroundColor: '#f8f9fa',
    borderWidth: 1,
    borderColor: '#dfe6e9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#2c3e50',
    marginBottom: 10,
  },
  konumKutu: {
    backgroundColor: '#f8f9fa',
    borderWidth: 1,
    borderColor: '#dfe6e9',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  konumKutuBaslik: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#7f8c8d',
  },
  konumKutuDeger: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
    marginVertical: 6,
  },
  konumButonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kucukButon: {
    flex: 1,
    backgroundColor: '#2c3e50',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  kucukButonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#ecf0f1',
    marginRight: 8,
  },
  chipAktif: {
    backgroundColor: '#c0392b',
  },
  chipText: {
    fontSize: 12,
    color: '#2c3e50',
    fontWeight: '600',
  },
  chipAktifText: {
    color: '#fff',
  },
  bagisButon: {
    backgroundColor: '#c0392b',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 10,
  },
  butonText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  kapatButon: { padding: 10, alignItems: 'center' },
  kapatText: { color: '#7f8c8d', fontSize: 15 },
});