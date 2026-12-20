from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime
from database import Base


class Sehitlik(Base):
    __tablename__ = "sehitlikler"

    id = Column(Integer, primary_key=True, index=True)
    isim = Column(String, index=True, nullable=False)
    ilce = Column(String, index=True)
    kisa_bilgi = Column(String)
    bagis = Column(String)
    kapak_foto = Column(String)
    yaricap = Column(Integer, default=500)
    enlem = Column(Float, nullable=False)
    boylam = Column(Float, nullable=False)

    # 1-N İlişki: Bir şehitlikte birden fazla şehit kaydı olabilir
    sehitler = relationship(
        "Sehit",
        back_populates="sehitlik",
        cascade="all, delete-orphan"
    )

    # 1-N İlişki: Bir şehitliğe birden fazla onaylı fotoğraf eklenebilir
    fotograflar = relationship(
        "Fotograf",
        back_populates="sehitlik",
        cascade="all, delete-orphan"
    )


class Sehit(Base):
    __tablename__ = "sehitler"

    id = Column(Integer, primary_key=True, index=True)
    sehitlik_id = Column(Integer, ForeignKey("sehitlikler.id"), nullable=False, index=True)
    ad_soyad = Column(String, index=True, nullable=False)
    rutbe = Column(String)
    memleket = Column(String, index=True)
    sehadet_tarihi = Column(String)
    kisa_ozgecmis = Column(String)

    sehitlik = relationship("Sehitlik", back_populates="sehitler")


class Fotograf(Base):
    __tablename__ = "fotograflar"

    id = Column(Integer, primary_key=True, index=True)
    sehitlik_id = Column(Integer, ForeignKey("sehitlikler.id"), nullable=False, index=True)
    dosya_yolu = Column(String, nullable=False)
    aciklama = Column(String)
    durum = Column(String, default="onaylandi", index=True)  # onaylandi / reddedildi
    ai_gerekce = Column(String)
    yuklenme_tarihi = Column(DateTime, default=datetime.utcnow)

    sehitlik = relationship("Sehitlik", back_populates="fotograflar")

class Oneri(Base):
    __tablename__ = "oneriler"

    id = Column(Integer, primary_key=True, index=True)
    tip = Column(String, nullable=False)  # "sehitlik" veya "sehit"
    durum = Column(String, default="onay_bekliyor")  # onay_bekliyor, onaylandi, reddedildi

    # Şehitlik önerisi alanları
    sehitlik_adi = Column(String, nullable=True)
    ilce = Column(String, nullable=True)
    kisa_bilgi = Column(String, nullable=True)
    enlem = Column(Float, nullable=True)
    boylam = Column(Float, nullable=True)

    # Şehit önerisi alanları
    hedef_sehitlik_id = Column(Integer, nullable=True)
    ad_soyad = Column(String, nullable=True)
    rutbe = Column(String, nullable=True)
    memleket = Column(String, nullable=True)
    sehadet_tarihi = Column(String, nullable=True)
    kisa_ozgecmis = Column(String, nullable=True)

    olusturulma_tarihi = Column(DateTime, default=datetime.utcnow)