from sqlalchemy import Column, Integer, String, Float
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