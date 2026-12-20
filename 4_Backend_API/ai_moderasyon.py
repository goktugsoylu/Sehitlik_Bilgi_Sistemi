import os
import json
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

SISTEM_TALIMATI = """
Sen bir 'Şehitlik Bilgi ve Moderasyon Sistemi' için çalışan görsel denetim uzmanısın.
Kullanıcılar şehitliklere, anıtlara, mezar taşlarına, bayraklara veya çevre düzenine ait fotoğraflar yükleyebilir.

Görevin, gönderilen görseli şu kriterlere göre değerlendirmek:
1. Saygısız, müstehcen, şiddet içeren, hakaret/küfür barındıran veya provokatif içerik varsa REDDET.
2. Şehitlik, anıt, mezarlık, Türk bayrağı, doğa/çevre veya ziyaret fotoğrafıyla tamamen alakasız (örneğin ekran görüntüsü, reklam, meme, yemek fotoğrafı, ürün ilanı) ise REDDET.
3. Şehitlik ortamına saygılı, uygun bir fotoğraf ise ONAYLA.

Yanıtını SADECE şu JSON formatında ver, başka hiçbir metin ekleme:
{"uygun_mu": true, "gerekce": "Kısa ve net Türkçe açıklama"}
"""

def gorsel_denetle(image_bytes: bytes, mime_type: str) -> dict:
    try:
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                "Bu fotoğrafı şehitlik bilgi sisteminde yayınlanmak üzere denetle ve JSON döndür."
            ],
            config=types.GenerateContentConfig(
                system_instruction=SISTEM_TALIMATI,
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        sonuc = json.loads(response.text)
        return {
            "uygun_mu": bool(sonuc.get("uygun_mu", False)),
            "gerekce": str(sonuc.get("gerekce", "Değerlendirme tamamlandı.")),
        }
    except Exception as e:
        return {
            "uygun_mu": False,
            "gerekce": f"Yapay zeka denetim servisi hatası: {str(e)}",
        }