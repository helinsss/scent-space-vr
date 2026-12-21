# Scent Experiment Lab → 1:70 WebXR Space

Meta Quest 3 ve masaüstü tarayıcılarda kontrolcü kullanmadan yalnızca el hareketleriyle (hand tracking) gezilebilen, **1:70 mimari ölçekli** parametrik koku geçiş mekânı.

## 1. 1:70 Ölçek ve Birinci Şahıs Perspektif Matematiği

WebXR oturumlarında Meta Quest 3 fiziksel baş hareketlerini gerçek dünya metreleriyle (`1 birim = 1 metre`) ölçer. Kamera veya XR başlık pozisyonunu doğrudan `1/70` ile çarpmak kullanıcının doğal kafa hareketi paralaksını bozar.

Bu nedenle sistemde **iki ayrı dönüşüm katmanı** kullanılmıştır:
- **Mimari Sahne Ölçeği (`1 / 70`):** Tüm mimari geometri ve topografya `1 / 70` (`≈ 0.014286`) oranında ölçeklenmiştir. Referans insan boyu `1.70 m` (`0.02428` birim), sanal göz yüksekliği `1.60 / 70 ≈ 0.02286` birimdir.
- **XR Oyuncu Kapsayıcısı (`playerRig`):** Quest 3 VR oturumunda `playerRig.position.y = 0` (`local-floor`) olarak tutulur; böylece kullanıcının gerçek fiziksel göz yüksekliği korunur. Yürüme hızı ise gerçek insan hızının (`1.4 m/s`) `1/70` ölçeğine (`0.02 u/s`) oranlanarak uygulanır.

## 2. El Hareketleri (Hand Tracking Kontrolleri)

| El Hareketi | İşlev |
| :--- | :--- |
| Başparmak + İşaret parmağı pinch | İleri yürüme (bakış yönünün yatay düzleminde) |
| Başparmak + Serçe parmak pinch | Sağa rotasyon (Dünya Y ekseni) |
| Başparmak + Yüzük parmağı pinch | Sola rotasyon (Dünya Y ekseni) |
| Pinch bırakılması / El kaybı | Anında durma |

## 3. Veri Kaynağı ve Parametrik Kurallar (09.11.2026 Deney Kaydı)

- **Tekil Kokular:** Menthol, Lemon, Orange, Chakra Oil, Pitta (0–5 algı puanları ve serbest çağrışımlar).
- **Karışımlar:** *Minty Sweet* (3 damla Menthol + 4 damla Orange) ve *Fresh Grounding* (%50 Menthol + %30 Chakra Oil + %20 Orange).
- **Veri Şeffaflığı:** Katılımcı EEG kaydı bulunmadığından sentetik sinyal üretilmemiştir.

## 4. GitHub Pages Yayınlama ve Quest 3 Test Adımları

1. ZIP içindeki dosyaları (`index.html` en üst dizinde olacak şekilde) GitHub deponuza yükleyin.
2. GitHub deposunda **Settings → Pages → Branch: `main` / `(root)`** seçip kaydedin.
3. Üretilen `https://<kullanici-adi>.github.io/<depo-adi>/` bağlantısını açın.
4. **Masaüstü Testi:** `Start Camera` butonuna basın, kamera izni verin ve parmak uçlarınızı yaklaştırarak sahnede yürüyün.
5. **Meta Quest 3 Testi:** Quest 3 ayarlarından *Hand Tracking* özelliğini açın, Meta Quest Browser üzerinden GitHub Pages bağlantısına girin ve **Enter VR** butonuna dokunun. *(Not: Quest 3 fiziksel cihaz doğrulaması hedef cihaz üzerinde yapılmalıdır.)*
