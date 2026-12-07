import json
from pathlib import Path
from database import SessionLocal, engine, Base
from models import Sehitlik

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
    finally:
        db.close()

if __name__ == "__main__":
    seed_data()