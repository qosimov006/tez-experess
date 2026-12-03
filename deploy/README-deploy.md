# AWS Deploy — TezExpress

Bu papkada AWS'da ishga tushirish uchun skriptlar va konfiguratsiyalar bo'ladi.

## Rejalashtirilgan fayllar (keyingi bosqich)

- `config.env.example` — muhit sozlamalari namunasi
- `01-create-aws.sh` — bir buyruqda 8 ta resurs yaratish (SG, S3, Secrets, RDS, IAM, EC2, CloudWatch, Budget)
- `teardown.sh` — hamma narsani o'chirish
- `ec2-userdata.sh.tpl` — EC2 ichida avtomatik sozlash (Python, nginx, systemd, certbot, DuckDNS)
- `nginx/bts-express.conf` — nginx proxy (rate limit, HTTPS)
- `nginx/bts-proxy.inc` — qo'shimcha sozlama
- `systemd/bts-express.service` — systemd unit
- `cloudwatch/agent.json` — CloudWatch agent sozlamasi
- `iam/ec2-app-policy.json.tpl` — minimal IAM policy
- `iam/ec2-trust.json` — trust policy

## Namunaviy xarajatlar (eu-central-1)

| Resurs | Bir oyga |
|---|---|
| EC2 t3.micro (750 soat bepul 1-yil) | $0-7 |
| RDS db.t4g.micro (750 soat bepul 1-yil) | $0-12 |
| S3 (1 GB) | ~$0.02 |
| Secrets Manager (2 ta sir) | ~$0.80 |
| CloudWatch (kam metrika) | ~$0.50 |
| Data transfer | ~$0.5 |
| **Jami** | **~$7-10/oy** (free tier bo'lsa $1-3) |

## Birinchi bosqich — eski loyihani demo qilish

Hozircha lokal rejimda ishlatiladi:

```sh
cd bts-express
python3 server.py
# http://localhost:8000
```

To'liq AWS deploy skriptlari keyingi seansda yoziladi.
