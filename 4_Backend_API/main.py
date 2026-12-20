import uuid
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import or_
from database import get_db, engine, Base
from models import Sehitlik, Sehit, Fotograf, Oneri
from ai_moderasyon import gorsel_denetle

# Yeni tablolar yoksa otomatik oluştur
Base.metadata.create_all(bind=engine)

UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

app = FastAPI(
    title="Şehitlik Bilgi Sistemi API",
    description="CBS ve Yapay Zeka Destekli Şehitlik Bilgi ve Moderasyon Sistemi Backend Servisi",
    version="0.3.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")


# --- Pydantic Veri Şemaları (POST/PATCH İstekleri İçin) ---

class SehitlikOlustur(BaseModel):
    isim: str
    ilce: str
    kisa_bilgi: Optional[str] = ""
    bagis: Optional[str] = ""
    kapak_foto: Optional[str] = ""
    yaricap: int = 500
    enlem: float
    boylam: float


class SehitOlustur(BaseModel):
    ad_soyad: str
    rutbe: Optional[str] = ""
    memleket: Optional[str] = ""
    sehadet_tarihi: Optional[str] = ""
    kisa_ozgecmis: Optional[str] = ""


class AdminKarar(BaseModel):
    karar: str  # "onaylandi" veya "reddedildi"

class OneriOlustur(BaseModel):
    tip: str  # "sehitlik" veya "sehit"
    # Şehitlik alanları
    sehitlik_adi: Optional[str] = None
    ilce: Optional[str] = None
    kisa_bilgi: Optional[str] = None
    enlem: Optional[float] = None
    boylam: Optional[float] = None
    # Şehit alanları
    hedef_sehitlik_id: Optional[int] = None
    ad_soyad: Optional[str] = None
    rutbe: Optional[str] = None
    memleket: Optional[str] = None
    sehadet_tarihi: Optional[str] = None
    kisa_ozgecmis: Optional[str] = None    


@app.post("/oneriler")
def oneri_gonder(veri: OneriOlustur, db: Session = Depends(get_db)):
    if veri.tip not in ("sehitlik", "sehit"):
        raise HTTPException(status_code=400, detail="Geçersiz öneri tipi.")

    if veri.tip == "sehitlik":
        if not veri.sehitlik_adi or not veri.ilce or veri.enlem is None or veri.boylam is None:
            raise HTTPException(status_code=400, detail="Şehitlik adı, ilçe ve konum zorunludur.")
    elif veri.tip == "sehit":
        if not veri.hedef_sehitlik_id or not veri.ad_soyad:
            raise HTTPException(status_code=400, detail="Şehitlik seçimi ve şehit adı zorunludur.")

    yeni_oneri = Oneri(**veri.model_dump(), durum="onay_bekliyor")
    db.add(yeni_oneri)
    db.commit()
    db.refresh(yeni_oneri)
    return {
        "mesaj": "Öneriniz alındı ve yönetici onayına gönderildi.",
        "id": yeni_oneri.id,
        "durum": yeni_oneri.durum,
    }


@app.get("/admin/oneriler")
def bekleyen_onerileri_getir(db: Session = Depends(get_db)):
    return db.query(Oneri).filter(Oneri.durum == "onay_bekliyor").all()


@app.post("/admin/oneriler/{oneri_id}/onayla")
def oneri_onayla(oneri_id: int, db: Session = Depends(get_db)):
    oneri = db.query(Oneri).filter(Oneri.id == oneri_id).first()
    if not oneri:
        raise HTTPException(status_code=404, detail="Öneri bulunamadı.")
    if oneri.durum != "onay_bekliyor":
        raise HTTPException(status_code=400, detail="Bu öneri zaten işlenmiş.")

    if oneri.tip == "sehitlik":
        yeni_sehitlik = Sehitlik(
            isim=oneri.sehitlik_adi,
            ilce=oneri.ilce,
            kisa_bilgi=oneri.kisa_bilgi or f"{oneri.ilce} ilçesinde yer alan şehitlik alanıdır.",
            bagis="https://www.mehmetcik.org.tr/bagis",
            kapak_foto="",
            yaricap=400,
            enlem=oneri.enlem,
            boylam=oneri.boylam,
        )
        db.add(yeni_sehitlik)
    elif oneri.tip == "sehit":
        yeni_sehit = Sehit(
            sehitlik_id=oneri.hedef_sehitlik_id,
            ad_soyad=oneri.ad_soyad,
            rutbe=oneri.rutbe or "",
            memleket=oneri.memleket or "",
            sehadet_tarihi=oneri.sehadet_tarihi or "",
            kisa_ozgecmis=oneri.kisa_ozgecmis or "",
        )
        db.add(yeni_sehit)

    oneri.durum = "onaylandi"
    db.commit()
    return {"mesaj": f"{oneri_id} numaralı öneri onaylandı ve ana veritabanına eklendi."}


@app.post("/admin/oneriler/{oneri_id}/reddet")
def oneri_reddet(oneri_id: int, db: Session = Depends(get_db)):
    oneri = db.query(Oneri).filter(Oneri.id == oneri_id).first()
    if not oneri:
        raise HTTPException(status_code=404, detail="Öneri bulunamadı.")

    oneri.durum = "reddedildi"
    db.commit()
    return {"mesaj": f"{oneri_id} numaralı öneri reddedildi."}


# --- Genel ve Şehitlik Uç Noktaları ---

@app.get("/")
def root():
    return {"mesaj": "Şehitlik Bilgi Sistemi API aktif."}


@app.get("/sehitlikler")
def sehitlikleri_getir(db: Session = Depends(get_db)):
    return db.query(Sehitlik).all()


@app.post("/sehitlikler", status_code=201)
def sehitlik_ekle(veri: SehitlikOlustur, db: Session = Depends(get_db)):
    yeni_sehitlik = Sehitlik(**veri.model_dump())
    db.add(yeni_sehitlik)
    db.commit()
    db.refresh(yeni_sehitlik)
    return yeni_sehitlik


@app.get("/sehitlikler/{sehitlik_id}")
def sehitlik_detay(sehitlik_id: int, db: Session = Depends(get_db)):
    kayit = db.query(Sehitlik).filter(Sehitlik.id == sehitlik_id).first()
    if not kayit:
        raise HTTPException(status_code=404, detail="Şehitlik bulunamadı.")
    return kayit


# --- Şehit Kayıtları Uç Noktaları ---

@app.get("/sehitlikler/{sehitlik_id}/sehitler")
def sehitleri_getir(sehitlik_id: int, db: Session = Depends(get_db)):
    sehitlik = db.query(Sehitlik).filter(Sehitlik.id == sehitlik_id).first()
    if not sehitlik:
        raise HTTPException(status_code=404, detail="Şehitlik bulunamadı.")
    return db.query(Sehit).filter(Sehit.sehitlik_id == sehitlik_id).all()


@app.post("/sehitlikler/{sehitlik_id}/sehitler", status_code=201)
def sehit_ekle(sehitlik_id: int, veri: SehitOlustur, db: Session = Depends(get_db)):
    sehitlik = db.query(Sehitlik).filter(Sehitlik.id == sehitlik_id).first()
    if not sehitlik:
        raise HTTPException(status_code=404, detail="Şehitlik bulunamadı.")

    yeni_sehit = Sehit(sehitlik_id=sehitlik_id, **veri.model_dump())
    db.add(yeni_sehit)
    db.commit()
    db.refresh(yeni_sehit)
    return yeni_sehit

@app.put("/sehitler/{sehit_id}")
def sehit_guncelle(sehit_id: int, veri: SehitOlustur, db: Session = Depends(get_db)):
    sehit = db.query(Sehit).filter(Sehit.id == sehit_id).first()
    if not sehit:
        raise HTTPException(status_code=404, detail="Şehit kaydı bulunamadı.")

    for alan, deger in veri.model_dump().items():
        setattr(sehit, alan, deger)

    db.commit()
    db.refresh(sehit)
    return sehit


@app.delete("/sehitler/{sehit_id}")
def sehit_sil(sehit_id: int, db: Session = Depends(get_db)):
    sehit = db.query(Sehit).filter(Sehit.id == sehit_id).first()
    if not sehit:
        raise HTTPException(status_code=404, detail="Şehit kaydı bulunamadı.")

    db.delete(sehit)
    db.commit()
    return {"mesaj": f"{sehit_id} numaralı şehit kaydı silindi."}

@app.get("/ara")
def arama_yap(q: str, db: Session = Depends(get_db)):
    kelime = q.strip()
    if not kelime:
        return {"sehitlikler": [], "sehitler": []}

    desen = f"%{kelime}%"

    sehitlikler = (
        db.query(Sehitlik)
        .filter(
            or_(
                Sehitlik.isim.ilike(desen),
                Sehitlik.ilce.ilike(desen),
            )
        )
        .all()
    )

    sehitler = (
        db.query(Sehit)
        .filter(Sehit.ad_soyad.ilike(desen))
        .all()
    )

    return {
        "sehitlikler": [
            {
                "id": s.id,
                "isim": s.isim,
                "ilce": s.ilce,
                "enlem": s.enlem,
                "boylam": s.boylam,
            }
            for s in sehitlikler
        ],
        "sehitler": [
            {
                "id": sh.id,
                "ad_soyad": sh.ad_soyad,
                "rutbe": sh.rutbe,
                "sehitlik_id": sh.sehitlik_id,
            }
            for sh in sehitler
        ],
    }


# --- Fotoğraf Yükleme ve AI Ön Eleme Uç Noktaları ---

@app.get("/sehitlikler/{sehitlik_id}/fotograflar")
def fotograflari_getir(sehitlik_id: int, db: Session = Depends(get_db)):
    return (
        db.query(Fotograf)
        .filter(Fotograf.sehitlik_id == sehitlik_id, Fotograf.durum == "onaylandi")
        .order_by(Fotograf.id.desc())
        .all()
    )


@app.post("/sehitlikler/{sehitlik_id}/fotograf-yukle")
async def fotograf_yukle(
    sehitlik_id: int,
    dosya: UploadFile = File(...),
    aciklama: str = Form(""),
    db: Session = Depends(get_db),
):
    sehitlik = db.query(Sehitlik).filter(Sehitlik.id == sehitlik_id).first()
    if not sehitlik:
        raise HTTPException(status_code=404, detail="Şehitlik bulunamadı.")

    if dosya.content_type not in ["image/jpeg", "image/png", "image/webp"]:
        raise HTTPException(status_code=400, detail="Sadece JPEG, PNG veya WEBP formatı desteklenir.")

    image_bytes = await dosya.read()
    if len(image_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Dosya boyutu 5 MB'ı aşamaz.")

    # 1. Aşama: Yapay Zeka Ön Elemesi
    denetim = gorsel_denetle(image_bytes, dosya.content_type)

    if not denetim["uygun_mu"]:
        return {
            "durum": "reddedildi",
            "ai_gerekce": denetim["gerekce"],
        }

    # AI onayladı -> diske kaydet ve yönetici onayı için "onay_bekliyor" olarak işaretle
    uzanti = dosya.filename.split(".")[-1] if dosya.filename and "." in dosya.filename else "jpg"
    benzersiz_ad = f"{sehitlik_id}_{uuid.uuid4().hex[:8]}.{uzanti}"
    kayit_yolu = UPLOAD_DIR / benzersiz_ad

    with open(kayit_yolu, "wb") as f:
        f.write(image_bytes)

    yeni_foto = Fotograf(
        sehitlik_id=sehitlik_id,
        dosya_yolu=f"/uploads/{benzersiz_ad}",
        aciklama=aciklama,
        durum="onay_bekliyor",
        ai_gerekce=denetim["gerekce"],
    )
    db.add(yeni_foto)
    db.commit()
    db.refresh(yeni_foto)

    return {
        "durum": "onay_bekliyor",
        "mesaj": "Fotoğraf yapay zeka ön elemesinden geçti ve yönetici onayına gönderildi.",
        "ai_gerekce": denetim["gerekce"],
        "fotograf": yeni_foto,
    }


# --- 2. Aşama: Yönetici (Admin) Moderasyon Uç Noktaları ---

@app.get("/admin/bekleyen-fotograflar")
def bekleyen_fotograflari_getir(db: Session = Depends(get_db)):
    return (
        db.query(Fotograf)
        .filter(Fotograf.durum == "onay_bekliyor")
        .order_by(Fotograf.id.desc())
        .all()
    )


@app.patch("/admin/fotograflar/{foto_id}/karar")
def fotograf_karar_ver(foto_id: int, veri: AdminKarar, db: Session = Depends(get_db)):
    if veri.karar not in ["onaylandi", "reddedildi"]:
        raise HTTPException(status_code=400, detail="Karar sadece 'onaylandi' veya 'reddedildi' olabilir.")

    foto = db.query(Fotograf).filter(Fotograf.id == foto_id).first()
    if not foto:
        raise HTTPException(status_code=404, detail="Fotoğraf kaydı bulunamadı.")

    foto.durum = veri.karar
    db.commit()
    db.refresh(foto)
    return {
        "mesaj": f"Fotoğraf durumu '{veri.karar}' olarak güncellendi.",
        "fotograf": foto,
    }