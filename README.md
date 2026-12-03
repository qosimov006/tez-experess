# TezExpress — Pochta Boshqaruv Tizimi

O'zbekiston pochta xizmati uchun web tizim.

## Texnologiyalar

- **Backend**: Python 3.11+ standart kutubxona (`ThreadingHTTPServer`). Flask/FastAPI yo'q.
- **Frontend**: Sof HTML + CSS + Vanilla JavaScript SPA (hash routing).
- **Ma'lumotlar bazasi**: JSON fayl (lokal) yoki PostgreSQL / Amazon RDS (bulut).
- **Fayllar**: Lokal papka yoki Amazon S3.
- **Autentifikatsiya**: scrypt + Bearer token sessiyalar.

## Ishga tushirish

**Windows:**
```
start.bat
```

**Linux / Mac:**
```sh
./start.sh
```

Yoki qo'lda:
```sh
python3 server.py
```

Keyin brauzerda: http://localhost:8000

### Demo foydalanuvchilar (lokal rejimda)

| Login | Parol | Rol |
|---|---|---|
| admin | admin123 | Administrator |
| operator | operator123 | Operator |
| kuryer1 | kuryer123 | Kuryer |
| menejer | menejer123 | Menejer |
| kassir | kassir123 | Kassir |

**Birinchi ishga tushgandan so'ng parollarni o'zgartiring!**

## 6 Rol

1. **Admin** — hammasiga ruxsat: foydalanuvchilar, filiallar, tariflar, audit
2. **Operator** — ofisda ishlaydi, buyurtma qabul qiladi, smena ochadi
3. **Kuryer** — o'z buyurtmalarini oladi, holat yangilaydi, POD rasm+imzo
4. **Menejer** — filial boshlig'i, o'z filiali hisobotlari
5. **Kassir** — COD va kassa, inkassatsiya
6. **Mijoz** — telefon raqami bilan ro'yxatdan o'tadi, buyurtma kuzatadi

## Xususiyatlar

- 4 ta status: Qabul qilindi → Yo'lda → Yetkazildi / Bekor qilindi
- Shtrix-kod (Code 128) va QR kod avtomatik yaratish
- Smena boshqaruvi (filial tanlash, kassa yopish)
- COD (naloplatejniy) kuryer yig'adi, kassir qaytaradi
- POD (yetkazish isboti) kuryer rasm+imzo yuklaydi
- Mijoz baholashi (1-5 yulduz)
- Promo kodlar
- Audit log (oxirgi 1000 yozuv)
- CSV eksport
- PWA (oflayn ishlash)

## Bulut rejimi

```
BTS_STORAGE=postgres \
DB_HOST=<rds-endpoint> \
DB_USER=bts DB_PASSWORD=<...> DB_NAME=bts \
S3_BUCKET=<bucket> \
AWS_REGION=eu-central-1 \
CW_NAMESPACE=TezExpress \
python3 server.py
```

## AWS Deploy

Qarang: [deploy/README-deploy.md](deploy/README-deploy.md)

Taxminiy xarajat: **~$7-10/oy** (t3.micro + db.t4g.micro + S3 kam joy).

## Fayllar

```
bts-express/
├── server.py           # ~700 qator, hamma API
├── storage.py          # JSON + SQL storage
├── cloud.py            # LocalStore, S3Store, Metrics
├── requirements.txt
├── start.sh / start.bat
├── static/
│   ├── index.html
│   ├── style.css       # dark login + light inside
│   ├── app.js          # login + SPA + dashboard + orders
│   ├── pages.js        # users, customers, reports va h.k.
│   ├── label.js        # QR + Code128 + yorliq
│   ├── manifest.webmanifest
│   ├── sw.js
│   └── icon-{192,512}.svg
├── deploy/             # AWS skriptlar (keyingi seansda to'ldiriladi)
└── data/               # avtomatik yaratiladi
```
