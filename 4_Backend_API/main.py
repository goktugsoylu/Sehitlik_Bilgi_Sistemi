from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from database import get_db
from models import Sehitlik

app = FastAPI(
    title="Şehitlik Bilgi Sistemi API",
    description="CBS ve Yapay Zeka Destekli Şehitlik Bilgi ve Moderasyon Sistemi Backend Servisi",
    version="0.1.0"
)

# Mobil uygulama ve web istemcilerinin erişimi için CORS ayarı
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def root():
    return {"mesaj": "Şehitlik Bilgi Sistemi API aktif."}

@app.get("/sehitlikler")
def sehitlikleri_getir(db: Session = Depends(get_db)):
    return db.query(Sehitlik).all()

@app.get("/sehitlikler/{sehitlik_id}")
def sehitlik_detay(sehitlik_id: int, db: Session = Depends(get_db)):
    kayit = db.query(Sehitlik).filter(Sehitlik.id == sehitlik_id).first()
    if not kayit:
        raise HTTPException(status_code=404, detail="Şehitlik bulunamadı.")
    return kayit