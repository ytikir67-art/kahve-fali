export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  try {
    const { isim, dogumTarihi, burc, gorseller } = await req.json();
    const rawKey = process.env.GEMINI_API_KEY || "";
    const apiKey = rawKey.trim().replace(/^["']|["']$/g, "");

    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Netlify'da GEMINI_API_KEY tanımlı değil veya boş." }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const parts = [];
    gorseller.forEach((g, idx) => {
      parts.push({
        text: `Fotoğraf index ${idx} - Telve Yoğunluğu: %${g.telveYuzde}, Aydınlık: %${g.aydinlikYuzde}, Durum: ${g.durum}`
      });
      parts.push({
        inline_data: {
          mime_type: g.mimeType,
          data: g.base64
        }
      });
    });

    const ortTelve = (
      gorseller.reduce((acc, g) => acc + parseFloat(g.telveYuzde), 0) / gorseller.length
    ).toFixed(1);
    const ortAydinlik = (100 - ortTelve).toFixed(1);

    const prompt = `
Sen hem geleneksel tasseografi (kahve falı) kurallarına hakim hem de görüntü analizi ve psikolojik farkındalık (pareidolia) prensiplerini birleştiren gerçekçi bir yorumcusun.

Danışan: ${isim}
Doğum Tarihi: ${dogumTarihi || "Verilmedi"} (Burç: ${burc})
Genel Telve Yoğunluğu: %${ortTelve} (Aydınlık Alan: %${ortAydinlik})

YÖNTEM VE ÜSLUP KURALLARI:
1. Çok resmi veya mesafeli olma; sıcak, samimi ama ölçülü ve saygılı konuş. Klişe falcı sözlerine ("3 vakte kadar", "kara haber") girme.
2. Bölgesel Tasseografi Haritası:
  - Üst %30 (y: 0-300): Yakın gelecek (1-7 gün) ve güncel zihinsel odak.
  - Orta %30-%70 (y: 300-700): Önümüzdeki 1-3 ay, kariyer/okul/ilişki süreci.
  - Dip %30 (y: 700-1000): Geçmişten gelen alışkanlıklar, bilinçaltı veya uzun vadeli sonuçlar.
  - Sağ (x > 500): Dışa dönük aksiyon. Sol (x < 500): İçe dönük değerlendirme.
3. Sadece gerçekten seçilebilir, güven skoru 55 ve üzerinde olan 3 ila 6 şekli tespit et; boşlukta şekil uydurma.
4. Sadece geçerli JSON döndür. Şema:
{
  "isaretler": [
    {
      "gorsel_index": 0,
      "numara": 1,
      "sekil_adi": "Kuş",
      "bolge": "Üst/Ağız - Sağ (Yakın Gelecek)",
      "guven_skoru": 78,
      "x": 540,
      "y": 280,
      "yorum": "Geleneksel anlam ve psikolojik/farkındalık yorumu"
    }
  ],
  "psikolojik_ve_genel_yorum": "Genel değerlendirme ve kapanış tavsiyesi"
}
`;
    parts.push({ text: prompt });

    // Gemini REST API isteği (503 yoğunluk hatasına karşı 3 deneme)
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    let data = null;

    for (let deneme = 0; deneme < 3; deneme++) {
      const apiRes = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            response_mime_type: "application/json",
            temperature: 0.6
          }
        })
      });

      if (apiRes.ok) {
        data = await apiRes.json();
        break;
      }
      if (apiRes.status === 503 && deneme < 2) {
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      const errText = await apiRes.text();
      return new Response(
        JSON.stringify({ error: `Gemini API Hatası (Anahtar başı: ${apiKey.slice(0, 6)}...): ${errText}` }),
        {
          status: apiRes.status,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(rawText);

    return new Response(JSON.stringify(parsed), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
};
