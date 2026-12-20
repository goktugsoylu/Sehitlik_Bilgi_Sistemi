import json
from pathlib import Path
from database import SessionLocal, engine, Base
from models import Sehitlik, Sehit

# Tablolar yoksa oluştur
Base.metadata.create_all(bind=engine)

GEOJSON_PATH = Path(__file__).resolve().parent.parent / "2_Veri_Setleri" / "sakarya_pilot_veri.geojson"


def seed_data():
    if not GEOJSON_PATH.exists():
        print(f"HATA: GeoJSON dosyası bulunamadı -> {GEOJSON_PATH}")
        return

    with open(GEOJSON_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    db = SessionLocal()
    eklenen = 0

    try:
        for feature in data.get("features", []):
            props = feature.get("properties", {})
            coords = feature.get("geometry", {}).get("coordinates", [0.0, 0.0])

            # GeoJSON formatı: [boylam, enlem]
            boylam, enlem = coords[0], coords[1]

            sehitlik_id = props.get("id")
            mevcut = db.query(Sehitlik).filter(Sehitlik.id == sehitlik_id).first()
            if mevcut:
                continue

            yeni_kayit = Sehitlik(
                id=sehitlik_id,
                isim=props.get("isim", "Bilinmiyor"),
                ilce=props.get("ilce", ""),
                kisa_bilgi=props.get("kısa_bilgi") or props.get("kisa_bilgi", ""),
                bagis=props.get("bagis", ""),
                kapak_foto=props.get("kapak_foto", ""),
                yaricap=props.get("yarıcap") or props.get("yaricap") or 500,
                enlem=enlem,
                boylam=boylam,
            )
            db.add(yeni_kayit)
            eklenen += 1

        db.commit()
        print(f"İşlem tamamlandı! Veritabanına {eklenen} yeni şehitlik kaydı eklendi.")

        # Örnek şehit kayıtları (tablo boşsa ekle)
        if db.query(Sehit).count() == 0:
            yorgalar = db.query(Sehitlik).filter(Sehitlik.isim.contains("Yorgalar")).first()
            serdivan = db.query(Sehitlik).filter(Sehitlik.isim.contains("Serdivan")).first()
            emirdag = db.query(Sehitlik).filter(Sehitlik.isim.contains("Emirdağ")).first()

            ornek_sehitler = []
            if yorgalar:
                ornek_sehitler.extend([
                    Sehit(
                        sehitlik_id=yorgalar.id,
                        ad_soyad="Örnek Şehit 1 (MSB Kaydı Eklenecek)",
                        rutbe="Piyade Uzman Çavuş",
                        memleket="Sakarya / Adapazarı",
                        sehadet_tarihi="15.08.2016",
                        kisa_ozgecmis="Görev başında şehit düşmüştür. Yorgalar Şehitliği'nde medfundur."
                    ),
                    Sehit(
                        sehitlik_id=yorgalar.id,
                        ad_soyad="Örnek Şehit 2 (MSB Kaydı Eklenecek)",
                        rutbe="Jandarma Astsubay Çavuş",
                        memleket="Sakarya / Erenler",
                        sehadet_tarihi="22.11.2018",
                        kisa_ozgecmis="İç güvenlik harekatında şehit düşmüştür."
                    ),
                ])
            if serdivan:
                ornek_sehitler.append(
                    Sehit(
                        sehitlik_id=serdivan.id,
                        ad_soyad="Örnek Şehit 3 (MSB Kaydı Eklenecek)",
                        rutbe="Polis Memuru",
                        memleket="Sakarya / Serdivan",
                        sehadet_tarihi="10.04.2017",
                        kisa_ozgecmis="Görev esnasında şehit düşmüştür. Serdivan Şehitliği'nde medfundur."
                    )
                )
            if emirdag:
                ornek_sehitler.append(
                    Sehit(
                        sehitlik_id=emirdag.id,
                        ad_soyad="Örnek Şehit 4 (MSB Kaydı Eklenecek)",
                        rutbe="Piyade Er",
                        memleket="Sakarya / Adapazarı",
                        sehadet_tarihi="03.09.2015",
                        kisa_ozgecmis="Emirdağ Şehitliği'nde medfundur."
                    )
                )

            db.add_all(ornek_sehitler)
            db.commit()
            print(f"Veritabanına {len(ornek_sehitler)} adet örnek şehit kaydı eklendi.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_data()