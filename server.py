#!/usr/bin/env python3
"""TezExpress Pochta Tizimi - backend.

Standart kutubxona. JSON fayl / PostgreSQL / SQLite.
"""
import base64, csv, io, json, math, os, platform, re, secrets, hashlib, hmac, socket, threading, mimetypes, time
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote

import cloud
import storage

# Barcha vaqtlar Toshkent vaqtida (server UTC'da bo'lsa ham). Windows'da tzset yo'q — u yerda kompyuter vaqti ishlatiladi
if hasattr(time, "tzset"):  # faqat Linux: Windows "Asia/Tashkent" ni tushunmay UTC ga o'tib ketadi
    os.environ.setdefault("TZ", "Asia/Tashkent")
    time.tzset()

BASE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(BASE, "static")
CFG = cloud.Config()
STORE = storage.make_store(CFG)
OBJECTS = cloud.make_object_store(CFG)
METRICS = cloud.Metrics(CFG)
DEMO_MODE = STORE.kind == "json" or os.environ.get("BTS_SEED_DEMO") == "1"
STARTED = time.time()
VERSION = "3.0-cloud"
MAX_UPLOAD = 5 * 1024 * 1024
LOCK = threading.RLock()

SESSION_TTL = 12 * 3600
SESSIONS = {}
FAILS = {}
MAX_FAILS, FAIL_WINDOW = 5, 300

STATUSES = ["Qabul qilindi", "Yo'lda", "Yetkazildi", "Bekor qilindi"]
COURIER_STATUSES = ["Yo'lda", "Yetkazildi", "Bekor qilindi"]
FINAL = ("Yetkazildi", "Bekor qilindi")
PAYERS = ["Yuboruvchi", "Qabul qiluvchi"]
ROLES = ["admin", "operator", "courier", "manager", "cashier", "customer", "taminot", "sorter"]
ROLE_LABELS = {"admin": "Administrator", "operator": "Operator", "courier": "Kuryer",
               "customer": "Mijoz", "manager": "Menejer", "cashier": "Kassir",
               "taminot": "Ta'minotchi", "sorter": "Saralash xodimi"}
ROLE_CAN = {
    "admin":    {"orders.read": True, "orders.write": True, "users.manage": True, "dict.manage": True, "finance": True, "complaints": True, "export": True, "reports": True, "audit": True, "supply.manage": True},
    "operator": {"orders.read": True, "orders.write": True, "complaints": True, "reports": True, "supply.request": True},
    "courier":  {"orders.read": True, "orders.update_status": True},
    "manager":  {"orders.read": True, "orders.write": True, "complaints": True, "reports": True, "export": True, "users.view": True, "supply.view": True},
    "cashier":  {"orders.read": True, "finance": True, "reports": True},
    "customer": {},
    "taminot":  {"supply.manage": True, "supply.deliver": True},
    "sorter":   {"orders.read": True, "hub.sort": True},   # saralash markazi xodimi
}

SUPPLY_STATUSES = ["Yuborildi", "Qabul qilindi", "Yo'lda", "Yetkazildi", "Bekor qilindi"]

DEFAULT_TARIFF = {"base": 10000, "per_kg": 3000, "free_kg": 1, "round_to": 500,
                  "door_fee": 10000, "vat": 12, "vol_divisor": 5000, "courier_fee": 5000,
                  "per_km": 40}
TARIFF_NUMBERS = tuple(DEFAULT_TARIFF)

# Toshkentdan taxminiy yo'l masofasi (km); viloyat narxi = Toshkent narxi + km * per_km
REGION_KM = {
    "Toshkent shahri": 0, "Toshkent viloyati": 40, "Sirdaryo viloyati": 120, "Jizzax viloyati": 200,
    "Namangan viloyati": 290, "Samarqand viloyati": 300, "Farg'ona viloyati": 320, "Andijon viloyati": 380,
    "Navoiy viloyati": 470, "Qashqadaryo viloyati": 520, "Buxoro viloyati": 570, "Surxondaryo viloyati": 700,
    "Xorazm viloyati": 1000, "Qoraqalpog'iston": 1150,
}
CITY_PRICE = 30000
DEFAULT_CATEGORIES = [
    {"name": "Oddiy pochta", "pct": 0},
    {"name": "Sinmaydigan / aynimaydigan yuk", "pct": 20},
    {"name": "Sinadigan yuk", "pct": 50},
    {"name": "Aynidigan (tez buziladigan) yuk", "pct": 70},
]


# Saralash markazlari: jo'natmalar viloyatlararo yo'lda shu yerda saralanib, kerakli filialga yuboriladi.
# "regions" — markaz qaysi viloyatlarga boradigan jo'natmalarni saralaydi.
DEFAULT_HUBS = [
    {"code": "S01", "name": "Toshkent saralash markazi", "region": "Toshkent shahri",
     "address": "Toshkent shahri, Sergeli tumani, Yangi Sergeli yo'li, 35-uy", "phone": "+998 71 200 10 01",
     "hours": "24/7", "regions": ["Toshkent shahri", "Toshkent viloyati", "Sirdaryo viloyati", "Jizzax viloyati"]},
    {"code": "S02", "name": "Samarqand saralash markazi", "region": "Samarqand viloyati",
     "address": "Samarqand shahri, Spitamen shoh ko'chasi, 210-uy", "phone": "+998 66 200 20 02",
     "hours": "24/7", "regions": ["Samarqand viloyati", "Qashqadaryo viloyati", "Surxondaryo viloyati",
                                  "Navoiy viloyati", "Buxoro viloyati"]},
    {"code": "S03", "name": "Farg'ona vodiysi saralash markazi", "region": "Farg'ona viloyati",
     "address": "Qo'qon shahri, Turkiston ko'chasi, 88-uy", "phone": "+998 73 200 30 03",
     "hours": "06:00 – 24:00", "regions": ["Farg'ona viloyati", "Andijon viloyati", "Namangan viloyati"]},
    {"code": "S04", "name": "Xorazm saralash markazi", "region": "Xorazm viloyati",
     "address": "Urganch shahri, Al-Xorazmiy ko'chasi, 120-uy", "phone": "+998 62 200 40 04",
     "hours": "06:00 – 24:00", "regions": ["Xorazm viloyati", "Qoraqalpog'iston"]},
]


DEFAULT_VEHICLES = [
    {"id": 1, "name": "Isuzu NQR", "plate": "01 A 123 BC", "driver": "Akmal Karimov", "phone": "+998901234501", "capacity_kg": 5000, "region": "Toshkent shahri", "active": True},
    {"id": 2, "name": "Labo", "plate": "01 B 456 CA", "driver": "Bobur Aliyev", "phone": "+998901234502", "capacity_kg": 800, "region": "Toshkent shahri", "active": True},
    {"id": 3, "name": "Damas", "plate": "10 C 789 DA", "driver": "Sardor Rahimov", "phone": "+998901234503", "capacity_kg": 600, "region": "Toshkent viloyati", "active": True},
    {"id": 4, "name": "Isuzu NPR", "plate": "30 D 321 EA", "driver": "Jasur Toshev", "phone": "+998901234504", "capacity_kg": 4000, "region": "Samarqand viloyati", "active": True},
    {"id": 5, "name": "GAZel Next", "plate": "40 E 654 FA", "driver": "Otabek Yusupov", "phone": "+998901234505", "capacity_kg": 1500, "region": "Farg'ona viloyati", "active": True},
    {"id": 6, "name": "KAMAZ", "plate": "80 F 987 GA", "driver": "Rustam Nazarov", "phone": "+998901234506", "capacity_kg": 10000, "region": "Buxoro viloyati", "active": True},
]


UZ_MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust",
             "Sentabr", "Oktabr", "Noyabr", "Dekabr"]


def resolve_range(q):
    """?period=today|7|30|month|year yoki ?from=&to= -> (period, sana1, sana2)."""
    today = datetime.now().date()
    period = q.get("period", ["7"])[0]
    f, t = q.get("from", [""])[0], q.get("to", [""])[0]
    if f and t:
        d1, d2 = (datetime.strptime(x, "%Y-%m-%d").date() for x in (f, t))
        period = "custom"
    elif period == "today":
        d1 = d2 = today
    elif period == "30":
        d1, d2 = today - timedelta(days=29), today
    elif period == "month":
        d1, d2 = today.replace(day=1), today
    elif period == "year":
        d1, d2 = today.replace(month=1, day=1), today
    else:
        period, d1, d2 = "7", today - timedelta(days=6), today
    if d1 > d2:
        d1, d2 = d2, d1
    return period, d1, d2


# Dashboard uchun buyurtmalar: admin/menejer hammasini, qolganlar faqat o'ziga ko'rinadiganini oladi.
def dashboard_orders(db, u):
    return db["orders"] if u["role"] in ("admin", "manager") else [o for o in db["orders"] if visible(u, o)]


# Buyurtma yaratilgan sana [d1, d2] oralig'iga tushadimi (sanalar date obyektlari).
def in_range(o, d1, d2):
    return d1.isoformat() <= o["created"][:10] <= d2.isoformat()


def report_rows(orders, d1, d2, group):
    """Davrni kun/hafta/oy bo'yicha guruhlab, har bir guruh uchun holatlar va tushum."""
    buckets = []
    if group == "month":
        y, m = d1.year, d1.month
        while (y, m) <= (d2.year, d2.month):
            k = "%04d-%02d" % (y, m)
            buckets.append(("%s %d" % (UZ_MONTHS[m - 1], y), lambda o, k=k: o["created"][:7] == k))
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    elif group == "week":
        a = d1 - timedelta(days=d1.weekday())
        while a <= d2:
            s, e = max(a, d1), min(a + timedelta(days=6), d2)
            buckets.append(("%s — %s" % (s.strftime("%d.%m.%Y"), e.strftime("%d.%m.%Y")),
                            lambda o, s=s, e=e: in_range(o, s, e)))
            a += timedelta(days=7)
    else:
        for i in range((d2 - d1).days + 1):
            day = d1 + timedelta(days=i)
            buckets.append((day.strftime("%d.%m.%Y"), lambda o, k=day.isoformat(): o["created"][:10] == k))
    rows, tot = [], [0] * (len(STATUSES) + 3)
    for label, match in buckets:
        grp = [o for o in orders if in_range(o, d1, d2) and match(o)]
        vals = [len(grp)] + [sum(1 for o in grp if o["status"] == s) for s in STATUSES] + [
            money_int(sum(o["price"] for o in grp if o["status"] == "Yetkazildi")),
            money_int(sum(o["price"] for o in grp if o["status"] != "Bekor qilindi"))]
        tot = [a + b for a, b in zip(tot, vals)]
        rows.append([label] + vals)
    rows.append(["JAMI"] + tot)
    return ["Davr", "Jo'natmalar"] + STATUSES + ["Tushum (yetkazilgan), so'm", "Jami summa, so'm"], rows


def dashboard_data(db, u, q):
    """Tanlangan davr bo'yicha dashboard: holatlar, tushum, kunlik/oylik qator, viloyatlar, oylar."""
    orders = dashboard_orders(db, u)
    today = datetime.now().date()
    period, d1, d2 = resolve_range(q)
    span = (d2 - d1).days + 1
    p2 = d1 - timedelta(days=1)
    p1 = p2 - timedelta(days=span - 1)

    # Buyurtma [a, b] sanalar oralig'idami (taqqoslash uchun ichki yordamchi).
    def within(o, a, b):
        return a.isoformat() <= o["created"][:10] <= b.isoformat()

    # Ro'yxat bo'yicha xulosa: jami soni, har bir holat soni, tushum (yetkazilganlar) va umumiy summa (bekor qilinmaganlar).
    def summary(lst):
        st = {s: 0 for s in STATUSES}
        for o in lst:
            st[o["status"]] = st.get(o["status"], 0) + 1
        return {"total": len(lst), "status": st,
                "revenue": money_int(sum(o["price"] for o in lst if o["status"] == "Yetkazildi")),
                "amount": money_int(sum(o["price"] for o in lst if o["status"] != "Bekor qilindi"))}

    cur = [o for o in orders if within(o, d1, d2)]
    series = []
    if span <= 62:
        for i in range(span):
            d = (d1 + timedelta(days=i)).isoformat()
            day = [o for o in cur if o["created"][:10] == d]
            series.append({"key": d, "count": len(day),
                           "revenue": money_int(sum(o["price"] for o in day if o["status"] == "Yetkazildi"))})
    else:
        y, m = d1.year, d1.month
        while (y, m) <= (d2.year, d2.month):
            k = "%04d-%02d" % (y, m)
            mon = [o for o in cur if o["created"][:7] == k]
            series.append({"key": k, "count": len(mon),
                           "revenue": money_int(sum(o["price"] for o in mon if o["status"] == "Yetkazildi"))})
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)

    regions = {}
    for o in cur:
        r = o.get("receiver_region") or "Noma'lum"
        regions[r] = regions.get(r, 0) + 1

    months = []
    y, m = today.year, today.month
    for _ in range(12):
        k = "%04d-%02d" % (y, m)
        mon = [o for o in orders if o["created"][:7] == k]
        if mon or not months:
            months.append(dict(summary(mon), key=k, label="%s %d" % (UZ_MONTHS[m - 1], y)))
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)

    recent = sorted(cur, key=lambda o: -o["id"])[:10]
    return {"period": period, "from": d1.isoformat(), "to": d2.isoformat(), "days": span,
            "current": summary(cur), "previous": summary([o for o in orders if within(o, p1, p2)]),
            "series": series, "series_unit": "day" if span <= 62 else "month",
            "regions": sorted(({"region": k, "count": v} for k, v in regions.items()), key=lambda x: -x["count"])[:7],
            "months": months,
            "recent": [{"id": o["id"], "code": o["code"], "receiver_name": o["receiver_name"],
                        "receiver_region": o.get("receiver_region", ""), "address": o.get("address", ""),
                        "price": o["price"], "status": o["status"], "created": o["created"],
                        "created_by": o.get("created_by", "")} for o in recent]}


# COD (naloplatejniy) holati: '' (COD yo'q), 'waiting' (kutilmoqda), 'collected' (mijozdan olindi), 'paid' (yuboruvchiga to'landi).
def cod_state(o):
    if not o.get("cod"):
        return ""
    if o.get("cod_paid_out"):
        return "paid"
    return "collected" if o.get("cod_collected") else "waiting"


def cashier_data(db, q):
    """Kassa: davr bo'yicha to'lov turlari, COD holatlari, kunlik kassa va COD ro'yxati."""
    _, d1, d2 = resolve_range(q)
    orders = db["orders"]
    cur = [o for o in orders if in_range(o, d1, d2) and o["status"] != "Bekor qilindi"]
    by_pay = {}
    for o in cur:
        k = o.get("payment_type") or "Naqd"
        by_pay[k] = by_pay.get(k, 0) + o["price"]
    cods = [o for o in orders if o.get("cod") and o["status"] != "Bekor qilindi"]
    st = {"waiting": [0, 0], "collected": [0, 0], "paid": [0, 0]}
    for o in cods:
        s = st[cod_state(o)]
        s[0] += 1
        s[1] += o.get("cod_collected") or o["cod"]
    days = []
    for i in range((d2 - d1).days + 1):
        d = (d1 + timedelta(days=i)).isoformat()
        day = [o for o in cur if o["created"][:10] == d]
        days.append({"date": d,
                     "naqd": money_int(sum(o["price"] for o in day if (o.get("payment_type") or "Naqd") == "Naqd")),
                     "karta": money_int(sum(o["price"] for o in day if o.get("payment_type") == "Karta")),
                     "cod_in": money_int(sum(o.get("cod_collected", 0) for o in cods if (o.get("cod_collected_at") or "")[:10] == d)),
                     "cod_out": money_int(sum(o.get("cod_collected", 0) for o in cods if (o.get("cod_paid_out_at") or "")[:10] == d)),
                     "count": len(day)})
    cr = {x["id"]: x["name"] for x in db["users"]}
    items = [{"id": o["id"], "code": o["code"], "status": o["status"], "created": o["created"],
              "sender_name": o["sender_name"], "sender_phone": o["sender_phone"], "receiver_name": o["receiver_name"],
              "cod": o["cod"], "cod_collected": o.get("cod_collected", 0), "cod_collected_at": o.get("cod_collected_at", ""),
              "cod_paid_out_at": o.get("cod_paid_out_at", ""), "cod_paid_out_by": o.get("cod_paid_out_by", ""),
              "courier": cr.get(o.get("courier_id"), ""), "state": cod_state(o)}
             for o in sorted(cods, key=lambda x: -x["id"])]
    return {"from": d1.isoformat(), "to": d2.isoformat(),
            "by_payment": {k: money_int(v) for k, v in by_pay.items()}, "total": money_int(sum(by_pay.values())),
            "cod": {k: {"count": v[0], "sum": money_int(v[1])} for k, v in st.items()},
            "days": days, "items": items}


def pickup_office(db, o):
    """Qabul qiluvchi pochtani oladigan ofis: yozilgan filial, bo'lmasa shu tuman, bo'lmasa shu viloyat."""
    b = find_branch(db, branch_code_of(o.get("receiver_branch")))
    active = [x for x in db["dict"]["branches"] if x.get("active", True)]
    return (b or next((x for x in active if x.get("district") and x.get("district") == o.get("receiver_district")), None)
            or next((x for x in active if x.get("region") == o.get("receiver_region")), None))


# ------ Harakat tarixi (jo'natma qayerdan qayerga, qachon o'tgani) ------
# Har bir bosqich: {"event", "time", "place", "by", "note"}. Holat o'zgarganda o'zi yoziladi,
# oraliq bosqichlarni (saralash, filialga keldi, kuryerga berildi) xodim qo'lda qo'shadi.
TRACK_EVENTS = ["Qabul qilindi", "Jo'natildi", "Saralash markazida", "Markazdan jo'natildi", "Filialga yetib keldi",
                "Kuryerga berildi", "Yetkazildi", "Bekor qilindi", "Izoh", "Og'irlik farqi", "Muammo qayd etildi"]
# Joy o'zgartirmaydigan bosqichlar (izoh, tarozi, muammo) — "hozir qayerda" hisobida e'tiborga olinmaydi
NOTE_EVENTS = ("Izoh", "Og'irlik farqi", "Muammo qayd etildi")
# Lentada ko'rinadigan oraliq bosqichlar
FEED_TRACK_EVENTS = ("Saralash markazida", "Markazdan jo'natildi", "Filialga yetib keldi", "Kuryerga berildi",
                     "Og'irlik farqi", "Muammo qayd etildi")
ISSUE_TYPES = ["Qadoq yirtilgan", "Ho'l bo'lgan", "Shikastlangan", "Manzil noaniq", "Og'irlik mos emas", "Boshqa"]
MANUAL_TRACK_EVENTS = ["Saralash markazida", "Markazdan jo'natildi", "Filialga yetib keldi", "Kuryerga berildi", "Izoh"]
STATUS_TRACK_EVENT = {"Qabul qilindi": "Qabul qilindi", "Yo'lda": "Jo'natildi",
                      "Yetkazildi": "Yetkazildi", "Bekor qilindi": "Bekor qilindi"}


# Filialni "6001 - ANDIJON" ko'rinishida yozadi.
def branch_label(b):
    return "%s - %s" % (b["code"], b["name"]) if b else ""


# Saralash markazini "S01 - Toshkent saralash markazi" ko'rinishida yozadi.
def hub_label(h):
    return "%s - %s" % (h["code"], h["name"]) if h else ""


# Shu viloyatga boradigan jo'natmalarni qaysi saralash markazi saralaydi.
def hub_for_region(db, region):
    hubs = db["dict"].get("hubs", [])
    return next((h for h in hubs if region in h.get("regions", [])), hubs[0] if hubs else None)


# ------ Qoplar va reyslar ------
# Qop: bitta filialga ketadigan jo'natmalar yig'indisi. Holatlar: Ochiq → Muhrlangan → Jo'natildi → Qabul qilindi.
# Reys: markazdan chiqadigan mashina va unga yuklangan qoplar. Holatlar: Yuklanmoqda → Yo'lda → Yetib keldi.
BAG_STATUSES = ["Ochiq", "Muhrlangan", "Jo'natildi", "Qabul qilindi"]


# Keyingi kod: Q-0001, R-0001 ...
def next_code(items, prefix):
    n = max([int(x["code"].split("-")[1]) for x in items if x.get("code", "").startswith(prefix)] + [0]) + 1
    return "%s-%04d" % (prefix, n)


# Jo'natma hozir qaysi faol qopda (jo'natilmagan qopda) turibdi.
def bag_of_order(db, oid):
    return next((b for b in db.get("bags", []) if oid in b["orders"] and b["status"] in ("Ochiq", "Muhrlangan")), None)


# Qopning frontendga ko'rinishi: jo'natmalar qisqacha (kod, oluvchi, og'irlik).
def bag_view(db, b):
    by_id = {o["id"]: o for o in db["orders"]}
    items = [by_id[i] for i in b["orders"] if i in by_id]
    br = find_branch(db, b["branch"])
    return dict(b, branch_label=branch_label(br) if br else b["branch"],
                weight=round(sum(o.get("weight") or 0 for o in items), 1),
                items=[{"id": o["id"], "code": o["code"], "barcode": waybill_number(o), "receiver_name": o["receiver_name"],
                        "receiver_district": o.get("receiver_district", ""), "weight": o.get("weight"),
                        "product": o.get("product", "")} for o in items])


# Reysning ko'rinishi: qoplar ichidagi jo'natmalari bilan (reys varaqasi uchun ham).
def trip_view(db, t):
    bags = [bag_view(db, b) for b in db.get("bags", []) if b["id"] in t["bags"]]
    return dict(t, bag_items=bags, orders_count=sum(len(b["items"]) for b in bags),
                weight=round(sum(b["weight"] for b in bags), 1),
                received=sum(1 for b in bags if b["status"] == "Qabul qilindi"))


# Saralash xodimi ishlaydigan markaz (foydalanuvchidagi "hub" kodi bo'yicha).
def hub_of_user(db, u):
    return next((h for h in db["dict"].get("hubs", []) if h["code"] == u.get("hub")), None)


# Jo'natma shu markaz orqali o'tadimi: viloyatlararo va qabul qiluvchi viloyati markazga tegishli,
# yoki harakat tarixida shu markaz bor.
def via_hub(db, o, h):
    if not h:
        return False
    lbl = hub_label(h)
    if any(t.get("place") == lbl or t.get("hub") == lbl for t in (o.get("track") or [])):
        return True
    return (o.get("receiver_region") in h.get("regions", [])
            and o.get("sender_region") != o.get("receiver_region"))


# Jo'natma oxirida qayerga boradi: eshikkacha bo'lsa manzil, aks holda olib ketiladigan ofis.
def receiver_place(db, o):
    if o.get("door_delivery"):
        return ", ".join(x for x in (o.get("receiver_region"), o.get("receiver_district"), o.get("address")) if x)
    return branch_label(pickup_office(db, o)) or o.get("receiver_region", "")


# Harakat tarixidagi oxirgi "joy" bosqichi (izoh/tarozi/muammo hisobga olinmaydi).
def last_loc(tr):
    return next((t for t in reversed(tr) if t["event"] not in NOTE_EVENTS), None)


# Holatlar tarixidan harakat tarixini tiklaydi (harakat tarixi yozilmagan eski buyurtmalar uchun).
def order_track(db, o):
    if o.get("track"):
        return o["track"]
    out = []
    for h in o.get("history", []):
        st = h["status"]
        place = o.get("sender_branch", "") if st in ("Qabul qilindi", "Yo'lda") else \
            receiver_place(db, o) if st == "Yetkazildi" else ""
        note = h.get("reason") or h.get("note") or ""
        if st == "Yo'lda" and o.get("vehicle"):
            note = note or "Mashina: %s" % o["vehicle"]
        out.append({"event": STATUS_TRACK_EVENT.get(st, st), "time": h["time"], "place": place,
                    "by": h.get("by", ""), **({"note": note} if note else {})})
    return out


# Harakat tarixiga yangi bosqich qo'shadi (eski buyurtmada avval tarixni tiklab oladi).
def track_add(db, o, event, place="", by="", note=""):
    if not o.get("track"):
        o["track"] = [dict(x) for x in order_track(db, o)]
    o["track"].append({"event": event, "time": now(), "place": place, "by": by, **({"note": note} if note else {})})


def parcel_location(db, o):
    """Pochta hozir qayerda — odam tushunadigan bitta jumla."""
    st, last = o["status"], o["history"][-1]["time"] if o.get("history") else o["created"]
    tr = order_track(db, o)
    ev = last_loc(tr)
    if ev and st in ("Qabul qilindi", "Yo'lda"):
        if ev["event"] == "Filialga yetib keldi":
            return "%s ofisiga yetib keldi — olib ketish mumkin" % (ev.get("place") or "Qabul qiluvchi")
        if ev["event"] == "Saralash markazida":
            return "Saralash markazida%s" % (" (%s)" % ev["place"] if ev.get("place") else "")
        if ev["event"] == "Markazdan jo'natildi":
            return "Saralash markazidan %s filialiga jo'natildi" % (ev.get("place") or "qabul qiluvchi")
        if ev["event"] == "Kuryerga berildi":
            return "Kuryerda: manzilga yetkazilmoqda%s" % (" (%s)" % ev["note"] if ev.get("note") else "")
    sb = find_branch(db, branch_code_of(o.get("sender_branch")))
    office = "%s - %s ofisida" % (sb["code"], sb["name"]) if sb else "Qabul qilingan ofisda"
    if st == "Qabul qilindi":
        return "%s, jo'natishga tayyorlanmoqda" % office
    if st == "Yo'lda":
        how = o.get("vehicle") or "kuryer"
        return "Yo'lda: %s tomon ketmoqda (%s)" % (o.get("receiver_region") or "manzil", how)
    if st == "Yetkazildi":
        return "Qabul qiluvchiga topshirilgan (%s)" % last
    return "Bekor qilingan%s" % (": " + o["cancel_reason"] if o.get("cancel_reason") else "")


# Mashinani ro'yxatda ko'rsatish uchun matn: 'Nomi · Davlat raqami'.
def vehicle_label(v):
    return "%s · %s" % (v["name"], v["plate"])


# Har bir viloyat uchun boshlang'ich narx: shahar narxi + masofa (km) × 1 km narxi, 1000 ga yaxlitlangan.
def default_region_prices():
    return {r: {"km": km, "price": int(math.ceil((CITY_PRICE + km * DEFAULT_TARIFF["per_km"]) / 1000.0) * 1000)}
            for r, km in REGION_KM.items()}

REGIONS = {
    "Toshkent shahri": ["Chilonzor tumani", "Yunusobod tumani", "Mirzo Ulug'bek tumani", "Shayxontohur tumani"],
    "Toshkent viloyati": ["Angren shahri", "Chirchiq shahri", "Yangiyo'l shahri"],
    "Andijon viloyati": ["Andijon shahri", "Asaka tumani", "Shahrixon tumani"],
    "Buxoro viloyati": ["Buxoro shahri", "Kogon shahri", "G'ijduvon tumani"],
    "Samarqand viloyati": ["Samarqand shahri", "Urgut tumani", "Payariq tumani"],
    "Farg'ona viloyati": ["Farg'ona shahri", "Marg'ilon shahri", "Qo'qon shahri"],
    "Namangan viloyati": ["Namangan shahri", "Chortoq tumani", "Chust tumani"],
    "Qashqadaryo viloyati": ["Qarshi shahri", "Shahrisabz shahri", "Kitob tumani"],
    "Surxondaryo viloyati": ["Termiz shahri", "Denov tumani", "Sho'rchi tumani"],
    "Xorazm viloyati": ["Urganch shahri", "Xiva shahri", "Shovot tumani"],
    "Qoraqalpog'iston": ["Nukus shahri", "Xo'jayli tumani", "Chimboy tumani"],
    "Sirdaryo viloyati": ["Guliston shahri", "Yangiyer shahri"],
    "Navoiy viloyati": ["Navoiy shahri", "Zarafshon shahri", "Karmana tumani"],
    "Jizzax viloyati": ["Jizzax shahri", "G'allaorol tumani"],
}

# Har bir viloyat uchun 2 xonali kod — filial kodi (va shundan kelib chiqqan
# shtrix-kod/QR) shu kod bilan boshlanadi. Masalan: Farg'ona = 40 -> filiallar
# 4001, 4002, 4003... -> o'sha filialdan chiqqan jo'natmalar "40..." bilan boshlanadi.
REGION_CODE = {
    "Toshkent shahri": "01",
    "Toshkent viloyati": "10",
    "Sirdaryo viloyati": "20",
    "Jizzax viloyati": "25",
    "Samarqand viloyati": "30",
    "Farg'ona viloyati": "40",
    "Namangan viloyati": "50",
    "Andijon viloyati": "60",
    "Qashqadaryo viloyati": "65",
    "Surxondaryo viloyati": "70",
    "Buxoro viloyati": "80",
    "Navoiy viloyati": "85",
    "Qoraqalpog'iston": "90",
    "Xorazm viloyati": "95",
}

DEFAULT_BRANCHES = []
for region, items in REGIONS.items():
    rc = REGION_CODE.get(region, "99")
    for seq, d in enumerate(items, 1):
        DEFAULT_BRANCHES.append({
            "code": "%s%02d" % (rc, seq), "name": re.sub(r" (shahri|tumani)$", "", d).upper(),
            "region": region, "district": d, "address": "%s, %s" % (region, d), "active": True,
        })

DEFAULT_PACKAGING = [
    {"type": "Tez Paket", "sizes": [
        {"size": "S", "price": 2000}, {"size": "M", "price": 2500},
        {"size": "L", "price": 3000}, {"size": "XL", "price": 4000}]},
    {"type": "Tez Qutisi", "sizes": [
        {"size": "0.3", "price": 2500}, {"size": "0.5", "price": 3000},
        {"size": "1", "price": 5000}, {"size": "1.5", "price": 6000},
        {"size": "2.5", "price": 9000}, {"size": "4", "price": 13000},
        {"size": "6", "price": 18000}, {"size": "10", "price": 28000}]},
    {"type": "Mayka paket", "sizes": [{"size": "standart", "price": 500}]},
    {"type": "Sumka", "sizes": [{"size": "60x60x60", "price": 8000}, {"size": "45x45", "price": 5000}]},
    {"type": "Chek lentasi", "sizes": [{"size": "57x12x12 mm", "price": 3000}]},
    {"type": "Shotlandiya (scotch)", "sizes": [{"size": "T50m x 4,5 sm", "price": 4000}]},
    {"type": "Yopishqoq lenta", "sizes": [{"size": "qog'oz (100x100)", "price": 2000}]},
    {"type": "Ko'pikli rezina (PPH)", "sizes": [{"size": "PPH1", "price": 6000}, {"size": "PH2", "price": 8000}]},
    {"type": "Puffakchali plyonka", "sizes": [{"size": "2X", "price": 10000}]},
    {"type": "Film", "sizes": [{"size": "standart", "price": 5000}]},
    {"type": "Konvert", "sizes": [{"size": "A4", "price": 1500}, {"size": "A5", "price": 1000}]},
    {"type": "Muhr", "sizes": [{"size": "standart", "price": 500}]},
]

DEFAULT_DICT = {
    "regions": REGIONS, "branches": DEFAULT_BRANCHES,
    "contents": ["Hujjatlar", "Kiyim", "Elektronika", "Oziq-ovqat", "Kosmetika", "Boshqa"],
    "packaging": DEFAULT_PACKAGING,
    "packages": ["Standart", "Mayka paket", "Karton qutisi", "Konvert"],
    "payment_types": ["Naqd", "Karta", "Oldindan", "Balans"],
    "transports": ["Avtotransport", "Aviatransport", "Temir yo'l"],
    "org": {"name": "TezExpress", "inn": "301050182",
            "address": "Toshkent, Chilonzor", "site": "https://bts.uz"},
}
DICT_VERSION = 5

BRANCH_STREETS = ["Amir Temur", "Mustaqillik", "Alisher Navoiy", "Bobur", "Bunyodkor",
                  "Mirzo Ulug'bek", "Istiqlol", "Do'stlik"]


def branch_defaults(b):
    """Filialda ish vaqti, telefon va ko'cha bo'lmasa — namunaviy qiymat qo'yadi."""
    code = str(b.get("code", ""))
    n = int(code) if code.isdigit() else 0
    if code.startswith("01"):
        sched = [{"days": "Dushanba – Yakshanba", "hours": "08:00 – 20:00"}]
    elif code.endswith("01"):
        sched = [{"days": "Dushanba – Juma", "hours": "08:00 – 19:00"},
                 {"days": "Shanba", "hours": "09:00 – 16:00"},
                 {"days": "Yakshanba", "hours": "Dam olish"}]
    else:
        sched = [{"days": "Dushanba – Juma", "hours": "09:00 – 18:00"},
                 {"days": "Shanba", "hours": "09:00 – 14:00"},
                 {"days": "Yakshanba", "hours": "Dam olish"}]
    b.setdefault("schedule", sched)
    b.setdefault("lunch", "" if code.startswith("01") else "13:00 – 14:00")
    b.setdefault("street", "%s ko'chasi, %d-uy" % (BRANCH_STREETS[n % len(BRANCH_STREETS)], n % 97 + 3))
    b.setdefault("phone", "+998 71 2%s %s %02d" % (code[:2], code[2:], n % 90 + 10))


# ----------------------------- yordamchi
def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M")


# Eski usul (PBKDF2) bilan parol xeshi — eski foydalanuvchilarni tekshirish uchun qoldirilgan.
def hash_pw(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 60000).hex()


# Yangi usul (scrypt) bilan parol xeshi; natija 's1$' bilan boshlanadi.
def scrypt_pw(pw, salt):
    return "s1$" + hashlib.scrypt(pw.encode(), salt=salt.encode(), n=2 ** 14, r=8, p=1, dklen=32).hex()


# Kiritilgan parol to'g'rimi — xesh turiga qarab tekshiradi (vaqtga chidamli taqqoslash).
def check_pw(u, pw):
    stored = u["password"]
    calc = scrypt_pw(pw, u["salt"]) if stored.startswith("s1$") else hash_pw(pw, u["salt"])
    return hmac.compare_digest(calc, stored)


# Foydalanuvchiga yangi parol o'rnatadi (yangi tuz + scrypt).
def set_pw(u, pw):
    u["salt"] = secrets.token_hex(8)
    u["password"] = scrypt_pw(pw, u["salt"])


# Yangi foydalanuvchi yozuvini yaratadi (parol xeshlangan holda).
def make_user(uid, username, password, role, name, phone="", temp_password=None):
    salt = secrets.token_hex(8)
    return {"id": uid, "username": username, "salt": salt, "password": scrypt_pw(password, salt),
            "role": role, "name": name, "phone": phone, "active": True, "created": now(),
            "branch": "", "branches": [], "temp_password": temp_password or ""}


# Telefonni '+998XXXXXXXXX' ko'rinishiga keltiradi; noto'g'ri bo'lsa None qaytaradi.
def norm_phone(v):
    digits = re.sub(r"\D", "", str(v or ""))
    if len(digits) == 9:
        digits = "998" + digits
    if len(digits) == 12 and digits.startswith("998"):
        return "+" + digits
    if 10 <= len(digits) <= 15 and str(v).strip().startswith("+"):
        return "+" + digits
    return None


AUDIT_GROUPS = [
    ("Kirish", ("login", "ro'yxatdan")),
    ("Jo'natmalar", ("buyurtma", "holat", "harakat", "yetkazish", "COD", "mijoz pochtasi", "qop", "reys", "og'irlik", "muammo")),
    ("Smena", ("smena", "qarz")),
    ("Qadoqlash", ("qadoqlash",)),
    ("Xodimlar", ("foydalanuvchi", "parol", "profil")),
    ("Sozlamalar", ("tarif", "dict", "mashina", "sozlama")),
]


QUICK_LOGIN_DENY = ("admin", "customer")


# Audit amalining guruhini aniqlaydi (Kirish, Buyurtma, Kassa va h.k.) — filtr uchun.
def audit_group(action):
    return next((g for g, keys in AUDIT_GROUPS if any(action.startswith(k) for k in keys)), "Boshqa")


# Audit jurnaliga yozuv qo'shadi: kim, qachon, qanday amal, qaysi IP dan.
def audit(db, u, action, detail="", ip=""):
    log = db.setdefault("audit", [])
    log.append({"time": now(), "user": (u or {}).get("username", "-"), "role": (u or {}).get("role", "-"),
                "action": action, "detail": str(detail)[:200], "ip": ip})
    del log[:-1000]


# Matnni tozalaydi (ortiqcha bo'shliqlar) va majburiy maydon bo'sh bo'lsa xato beradi.
def clean_text(v, field, required=True):
    v = re.sub(r"\s+", " ", str(v or "")).strip()
    if required and not v:
        raise ValueError("Maydon to'ldirilmagan: %s" % field)
    if len(v) > 300:
        raise ValueError("Matn juda uzun: %s" % field)
    return v


# Pul summasini butun so'mga yaxlitlaydi.
def money_int(v):
    return int(round(v))


def fold_text(v):
    """Qidiruv uchun: kichik harf, o'zbekcha apostrof turlari (ʻ ’ ‘ `) bitta ' ga."""
    return re.sub(r"[‘’ʻʼ`´]", "'", str(v or "").lower())


ORDER_SEARCH_KEYS = ("code", "sender_name", "sender_phone", "receiver_name", "receiver_phone", "address", "product")


def search_orders(orders, text):
    """Ism, telefon, manzil, TEZ-kod yoki 12 xonali shtrix-kod bo'yicha qidiruv."""
    s = fold_text(str(text or "").strip())
    if not s:
        return orders
    digits = re.sub(r"\D", "", s) if re.fullmatch(r"[\d\s+()-]+", s) else ""

    # Bitta buyurtma qidiruv so'ziga mos keladimi (matn maydonlari yoki raqamlar bo'yicha).
    def hit(o):
        if any(s in fold_text(o.get(k)) for k in ORDER_SEARCH_KEYS):
            return True
        return bool(digits) and any(digits in re.sub(r"\D", "", str(x or ""))
                                    for x in (waybill_number(o), o.get("sender_phone"), o.get("receiver_phone")))
    return [o for o in orders if hit(o)]


# '6001 - ANDIJON' kabi matndan filial kodini ('6001') ajratib oladi.
def branch_code_of(text):
    m = re.match(r"\s*(\d+)", str(text or ""))
    return m.group(1) if m else ""


# Filialni kodi bo'yicha topadi (topilmasa None).
def find_branch(db, code):
    return next((b for b in db["dict"].get("branches", []) if b["code"] == code), None) if code else None


# Foydalanuvchi ishlayotgan ofis (filial) ma'lumotlari — Yangi qabul sahifasi uchun.
def office_of(db, u):
    b = find_branch(db, u.get("branch"))
    if not b:
        return None
    return {"code": b["code"], "name": b["name"], "region": b.get("region", ""),
            "district": b.get("district", ""), "address": b.get("address", "")}


# Foydalanuvchining hozir ochiq turgan smenasi (bo'lmasa None).
def open_shift(db, u):
    return next((x for x in reversed(db.get("shifts", [])) if x.get("user_id") == u["id"] and x.get("status") == "Ochiq"), None)


# Smena holati frontend uchun: ochiqmi, kechadan qolganmi (stale), kodi va boshlanish vaqti.
def shift_state(db, u):
    sh = open_shift(db, u)
    return {"open": bool(sh), "stale": bool(sh and sh["start"][:10] != now()[:10]),
            "code": sh["code"] if sh else "", "start": sh["start"] if sh else ""}


def operator_debt(db, uid):
    """Operatorning kassaga to'lanmagan qarzi (so'm). >0 bo'lsa jo'natma qabul qila olmaydi."""
    return money_int(sum(d["amount"] - d.get("paid", 0) for d in db.get("cash_debts", [])
                         if d["user_id"] == uid and d["status"] == "Ochiq"))


# Shu foydalanuvchi berilgan qarz yozuvini ko'ra oladimi (rol va filialga qarab).
def debt_visible(db, u, branch, user_id):
    if u["role"] in ("admin", "cashier"):
        return True
    if u["role"] == "operator":
        return u["id"] == user_id
    if u["role"] == "manager":
        bs = manager_branches(u)
        return not bs or branch in bs
    return False


def manager_branches(u):
    """Menejer uchun biriktirilgan filiallar ro'yxati.
    'branches' ro'yxati bo'lsa — undan, bo'lmasa — eski 'branch' maydonidan."""
    bs = u.get("branches") or []
    if not bs and u.get("branch"):
        bs = [u["branch"]]
    return [b for b in bs if b]


# Shu foydalanuvchi berilgan buyurtmani ko'ra oladimi (rol, filial, kuryer, mijoz bo'yicha).
def visible(u, o):
    if u["role"] in ("admin", "cashier"):
        return True
    if u["role"] == "manager":
        bs = manager_branches(u)
        if not bs:
            return True  # filial biriktirilmagan bo'lsa barcha jo'natmalarni ko'radi
        sender = branch_code_of(o.get("sender_branch"))
        recv = branch_code_of(o.get("receiver_branch"))
        return sender in bs or recv in bs
    if u["role"] == "courier":
        return o.get("courier_id") == u["id"]
    if u["role"] == "customer":
        return u.get("phone") in (o.get("sender_phone"), o.get("receiver_phone"))
    if u["role"] == "sorter":
        return via_hub(DB, o, hub_of_user(DB, u))
    if u["role"] == "taminot":
        return False
    b = u.get("branch")
    if not b:
        return o.get("created_by_id") == u["id"]
    return (o.get("created_by_id") == u["id"] or branch_code_of(o.get("sender_branch")) == b
            or branch_code_of(o.get("receiver_branch")) == b)


# Foydalanuvchi ma'lumotlarining frontendga beriladigan xavfsiz qismi (parolsiz).
def public_user(u):
    d = {k: u.get(k) for k in ("id", "username", "role", "name", "phone", "active", "created", "branch")}
    d["branches"] = u.get("branches") or []
    d["hub"] = u.get("hub", "")
    d["avatar"] = u.get("avatar", "")   # profil rasmi (kichik data URL, ~10 KB)
    d["shift"] = shift_state(DB, u) if u["role"] in ("operator", "admin", "manager", "cashier") else None
    d["debt"] = operator_debt(DB, u["id"]) if u["role"] == "operator" else 0
    d["role_label"] = ROLE_LABELS.get(u["role"], u["role"])
    d["can"] = ROLE_CAN.get(u["role"], {})
    d["office"] = office_of(DB, u) if u.get("branch") else None
    # Menejer uchun — o'z filiallari ro'yxati (nom bilan)
    if u["role"] == "manager":
        d["my_branches"] = []
        for bc in (u.get("branches") or []):
            b = find_branch(DB, bc)
            if b:
                d["my_branches"].append({"code": b["code"], "name": b["name"],
                                          "region": b.get("region", ""),
                                          "district": b.get("district", "")})
    return d


def packaging_price(db, package):
    """'Tez Paket - M' ko'rinishidagi qadoq nomi bo'yicha katalog narxi."""
    if not package or " - " not in package:
        return 0
    ptype, size = package.split(" - ", 1)
    for g in db["dict"].get("packaging", []):
        if g["type"] == ptype:
            return next((int(s["price"]) for s in g["sizes"] if s["size"] == size), 0)
    return 0


# Narx hisoblash: viloyat narxi + og'irlik/hajm + yuk turi foizi + qadoq + eshikkacha + qo'shimcha xizmat + QQS.
def compute_quote(db, weight, length=0, width=0, height=0, door=False, extra=0,
                  region="", category="", package=""):
    t = db["settings"]
    volume = max(0, length) * max(0, width) * max(0, height)
    vol_weight = volume / t["vol_divisor"]
    chargeable = max(weight, vol_weight)
    reg = t.get("region_prices", {}).get(region)
    region_price = reg["price"] if reg else t["base"]
    cat = next((c for c in t.get("categories", []) if c["name"] == category), None)
    pct = cat["pct"] if cat else 0
    raw = (region_price + t["per_kg"] * max(0, chargeable - t["free_kg"])) * (1 + pct / 100.0)
    tariff = math.ceil(raw / t["round_to"] - 1e-9) * t["round_to"] if chargeable > 0 else 0
    door_fee = t["door_fee"] if door else 0
    pkg = packaging_price(db, package)
    extra = max(0, extra)
    net = tariff + door_fee + pkg + extra
    vat = int(math.floor(net * t["vat"] / 100 + 0.5))
    return {"volume_cm3": round(volume, 2), "vol_weight": round(vol_weight, 3),
            "chargeable_kg": round(chargeable, 3), "region_price": region_price, "category_pct": pct,
            "tariff": tariff, "door_fee": door_fee, "packaging": pkg,
            "extra_service": extra, "price_net": net, "vat_amount": vat, "price": net + vat}


# Yangi buyurtma ma'lumotlarini tekshiradi va tozalaydi; xato bo'lsa ValueError beradi.
def validate_order(d, db=None):
    c = {}
    for f in ("sender_name", "receiver_name", "product"):
        c[f] = clean_text(d.get(f), f)
    for f in ("sender_phone", "receiver_phone"):
        p = norm_phone(d.get(f))
        if not p:
            raise ValueError("Telefon raqam noto'g'ri")
        c[f] = p
    if d.get("receiver_phone2"):
        p2 = norm_phone(d.get("receiver_phone2"))
        if not p2:
            raise ValueError("Qabul qiluvchining 2-telefon raqami noto'g'ri")
        c["receiver_phone2"] = p2
    for f in ("sender_region", "sender_district", "sender_branch", "receiver_region",
              "receiver_district", "receiver_branch", "package", "transport", "payment_type", "category"):
        if f in d:
            c[f] = clean_text(d.get(f), f, required=False)
    for f in ("door_delivery",):
        if f in d:
            c[f] = bool(d[f]) and d[f] not in ("false", "0", "off")
    addr = clean_text(d.get("address"), "address", required=False)
    if not addr:
        if not c.get("receiver_branch") and not d.get("receiver_branch"):
            raise ValueError("Manzilni yoki qabul qiluvchi filialini ko'rsating")
        br = clean_text(d.get("receiver_branch"), "receiver_branch", required=False)
        place = ", ".join(x for x in (c.get("receiver_region", ""), c.get("receiver_district", "")) if x)
        addr = ("Filial: %s %s" % (br, ("(%s)" % place) if place else "")).strip()
    c["address"] = addr
    try:
        c["weight"] = round(float(d.get("weight")), 3)
    except (TypeError, ValueError):
        raise ValueError("Og'irlik son bo'lishi kerak")
    if not 0 < c["weight"] <= 1000:
        raise ValueError("Og'irlik 0 dan 1000 kg gacha")
    for f, label in (("length", "Uzunlik"), ("width", "Kenglik"), ("height", "Balandlik")):
        try:
            v = float(d.get(f) or 0)
        except (TypeError, ValueError):
            raise ValueError("%s son bo'lishi kerak" % label)
        if not 0 <= v <= 1000:
            raise ValueError("%s 0 dan 1000 sm gacha" % label)
        c[f] = round(v, 1)
    try:
        c["quantity"] = max(1, min(int(d.get("quantity") or 1), 10000))
    except (TypeError, ValueError):
        c["quantity"] = 1
    try:
        c["extra_service"] = max(0, round(float(d.get("extra_service") or 0), 2))
    except (TypeError, ValueError):
        c["extra_service"] = 0
    if db is not None:
        # Hajm har doim hisoblanadi (yorliq va hisobotlar uchun), narx esa auto_price'ga bog'liq
        q = compute_quote(db, c["weight"], c["length"], c["width"], c["height"],
                          c.get("door_delivery", False), c["extra_service"],
                          c.get("receiver_region", ""), c.get("category", ""), c.get("package", ""))
        c["volume_cm3"] = q["volume_cm3"]
        if d.get("auto_price"):
            c["price"] = q["price"]
    if "price" not in c:
        try:
            c["price"] = round(float(d.get("price")), 2)
        except (TypeError, ValueError):
            raise ValueError("Narx son bo'lishi kerak")
    c["payer"] = d.get("payer") if d.get("payer") in PAYERS else PAYERS[0]
    try:
        c["cod"] = max(0, int(float(d.get("cod") or 0)))
    except (TypeError, ValueError):
        c["cod"] = 0
    c["note"] = clean_text(d.get("note"), "note", required=False)
    return c


# Mijozni telefon bo'yicha qo'shadi yoki yangilaydi (ism, manzil, buyurtmalar soni).
def upsert_customer(db, name, phone, address=None):
    c = db["customers"].setdefault(phone, {"phone": phone, "name": name, "address": "",
                                            "orders": 0, "created": now(), "balance": 0, "ledger": []})
    c["name"] = name
    if address:
        c["address"] = address
    c["orders"] += 1
    c["last"] = now()


# Yo'l varaqasi (shtrix-kod) raqami: filial kodi (4 xona) + buyurtma ID (8 xona).
def waybill_number(o):
    m = re.match(r"\s*(\d+)", str(o.get("sender_branch") or ""))
    return (m.group(1)[:4].zfill(4) if m else "0000") + "%08d" % o["id"]


# Buyurtmani frontendga yuborish ko'rinishi: maxfiy olish kodi olib tashlanadi, kuryer ismi va shtrix-kod qo'shiladi.
def order_view(o, db):
    d = dict(o)
    d.pop("pickup_code", None)
    d["barcode"] = waybill_number(o)
    d["track"] = order_track(db, o)
    cr = next((u for u in db["users"] if u["id"] == o.get("courier_id")), None)
    d["courier_name"] = cr["name"] if cr else None
    d["courier_phone"] = cr["phone"] if cr else None
    return d


# Baza bo'sh bo'lsa boshlang'ich ma'lumotlar: admin, demo foydalanuvchilar, sozlamalar.
def seed_db():
    demo = STORE.kind == "json" or os.environ.get("BTS_SEED_DEMO") == "1"
    pw = CFG.admin_password()
    if demo:
        admin_pw = pw or "admin123"
        users = [
            make_user(1, "admin", admin_pw, "admin", "Administrator", temp_password=admin_pw),
            make_user(2, "operator", "operator123", "operator", "Operator", temp_password="operator123"),
            make_user(3, "kuryer1", "kuryer123", "courier", "Kuryer Aziz", "+998901112233", temp_password="kuryer123"),
            make_user(4, "menejer", "menejer123", "manager", "Menejer Jasur", temp_password="menejer123"),
            make_user(5, "kassir", "kassir123", "cashier", "Kassir Dilnoza", temp_password="kassir123"),
            make_user(6, "taminot", "taminot123", "taminot", "Ta'minotchi Botir", temp_password="taminot123"),
        ]
        nxt = 7
    else:
        if len(pw) < 10:
            raise SystemExit("Bulut rejimida 10+ belgili parol kerak (BTS_ADMIN_PASSWORD)")
        users, nxt = [make_user(1, "admin", pw, "admin", "Administrator")], 2
    return {"users": users, "orders": [], "customers": {}, "settings": dict(DEFAULT_TARIFF),
            "dict": json.loads(json.dumps(DEFAULT_DICT)), "dict_version": DICT_VERSION,
            "next_user": nxt, "next_order": 1}


# Bazani yuklaydi va yangi qo'shilgan maydonlar uchun standart qiymatlarni to'ldiradi.
def load_db():
    db = STORE.load()
    if db is None:
        db = seed_db()
        STORE.save(db)
    db.setdefault("customers", {})
    db.setdefault("settings", dict(DEFAULT_TARIFF))
    for k, v in DEFAULT_TARIFF.items():
        db["settings"].setdefault(k, v)
    rp = db["settings"].setdefault("region_prices", {})
    for r, v in default_region_prices().items():
        rp.setdefault(r, v)
    db["settings"].setdefault("categories", json.loads(json.dumps(DEFAULT_CATEGORIES)))
    db.setdefault("vehicles", json.loads(json.dumps(DEFAULT_VEHICLES)))
    db.setdefault("dict", json.loads(json.dumps(DEFAULT_DICT)))
    db["dict"].setdefault("hubs", json.loads(json.dumps(DEFAULT_HUBS)))
    db.setdefault("bags", [])     # saralash markazidagi qoplar
    db.setdefault("trips", [])    # markazdan chiqadigan reyslar (mashina + qoplar)
    for b in db["dict"].get("branches", []):
        branch_defaults(b)
    for u in db["users"]:
        u.setdefault("active", True)
    return db


# Bazani saqlaydi (JSON fayl yoki Postgres — sozlamaga qarab).
def save_db(db):
    STORE.save(db)


# Bazaning zaxira nusxasini oladi.
def backup_db():
    STORE.backup()


DB = load_db()
backup_db()


# ----------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = "TezExpress/3.0"

    # Standart konsol logini o'chiradi (o'rniga log_request JSON log yozadi).
    def log_message(self, *a):
        pass

    _t0 = None

    # Har bir so'rovni JSON ko'rinishida loglaydi (yo'l, kod, davomiylik) va metrikalarni oshiradi.
    def log_request(self, code="-", size="-"):
        p = urlparse(self.path).path
        try:
            code = int(code)
        except (TypeError, ValueError):
            code = 0
        if p.startswith("/api/"):
            METRICS.inc("Requests")
            if code >= 500:
                METRICS.inc("Errors5xx")

    # Mijozning IP manzili (nginx orqasida bo'lsa X-Forwarded-For dan).
    def ip(self):
        if CFG.trust_proxy:
            xf = self.headers.get("X-Forwarded-For", "")
            if xf:
                return xf.split(",")[-1].strip()
        return self.client_address[0]

    # JSON javob yuboradi.
    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    # CSV fayl (Excel uchun) yuklab olish javobini yuboradi.
    def send_csv(self, header, rows, fname):
        buf = io.StringIO()
        w = csv.writer(buf, quoting=csv.QUOTE_ALL)
        w.writerow(header)
        w.writerows(rows)
        data = ("﻿" + buf.getvalue()).encode("utf-8")  # BOM: Excel o'zbekcha harflarni to'g'ri ochadi
        self.send_response(200)
        self.send_header("Content-Type", "text/csv; charset=utf-8")
        self.send_header("Content-Disposition", 'attachment; filename="%s"' % fname)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # Xato javobi: {"error": "..."}.
    def err(self, code, msg):
        self.send_json(code, {"error": msg})

    # So'rov tanasini (JSON) o'qiydi; hajm chegarasi bor, natija keshlanadi.
    def body(self, limit=1_000_000):
        if hasattr(self, "_body_cache"):
            return self._body_cache
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > limit:
                raise ValueError("So'rov hajmi juda katta")
            self._body_cache = json.loads(self.rfile.read(n).decode()) if n else {}
            return self._body_cache
        except ValueError:
            raise
        except Exception:
            self._body_cache = {}
            return self._body_cache

    # Authorization sarlavhasidagi 'Bearer ...' tokenni oladi.
    def token(self):
        a = self.headers.get("Authorization", "")
        return a[7:] if a.startswith("Bearer ") else ""

    # Token bo'yicha tizimga kirgan foydalanuvchini topadi (sessiya muddati tekshiriladi).
    def user(self):
        s = SESSIONS.get(self.token())
        if not s:
            return None
        if s["exp"] < time.time():
            SESSIONS.pop(self.token(), None)
            return None
        u = next((x for x in DB["users"] if x["id"] == s["uid"]), None)
        return u if u and u.get("active", True) else None

    # Ruxsat tekshiruvi: foydalanuvchi kirmagan yoki roli mos kelmasa xato qaytaradi, aks holda foydalanuvchini beradi.
    def need(self, *roles):
        u = self.user()
        if not u:
            self.err(401, "Tizimga kiring")
            return None
        if roles and u["role"] not in roles:
            self.err(403, "Ruxsat yo'q")
            return None
        return u

    # GET so'rovlar: /api/... bo'lsa API ga, aks holda statik fayl (index.html, app.js ...).
    def do_GET(self):
        self._t0 = time.time()
        p = urlparse(self.path)
        if p.path.startswith("/api/"):
            return self.api("GET", p)
        path = "/index.html" if p.path == "/" else p.path
        full = os.path.normpath(os.path.join(STATIC, path.lstrip("/")))
        if not full.startswith(STATIC + os.sep) or not os.path.isfile(full):
            self.send_response(404)
            self.end_headers()
            return
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        with open(full, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text") or "javascript" in ctype else ""))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    # POST so'rovlarni API ga yo'naltiradi.
    def do_POST(self): self._t0 = time.time(); self.api("POST", urlparse(self.path))
    # PUT so'rovlarni API ga yo'naltiradi.
    def do_PUT(self): self._t0 = time.time(); self.api("PUT", urlparse(self.path))
    # DELETE so'rovlarni API ga yo'naltiradi.
    def do_DELETE(self): self._t0 = time.time(); self.api("DELETE", urlparse(self.path))

    # API so'rovini bitta qulf (LOCK) ostida bajaradi va xatolarni JSON javobga aylantiradi.
    def api(self, method, p):
        with LOCK:
            try:
                self.route(method, p.path.rstrip("/"), parse_qs(p.query))
            except ValueError as e:
                self.err(400, str(e))
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as e:
                cloud.log_json("error", path=p.path, error=repr(e)[:300])
                try:
                    self.err(500, "Ichki server xatosi")
                except (BrokenPipeError, ConnectionResetError):
                    pass

    # Barcha API marshrutlari shu yerda: yo'l va metodga qarab tegishli bo'limga o'tadi.
    def route(self, method, path, q):
        db = DB

        # ------ ochiq ------
        if method == "GET" and path == "/api/health":
            try:
                dbok = bool(STORE.ping())
            except Exception:
                dbok = False
            return self.send_json(200 if dbok else 503, {
                "status": "ok" if dbok else "degraded", "storage": STORE.kind,
                "objects": OBJECTS.kind, "version": VERSION, "demo": DEMO_MODE,
                "uptime_s": int(time.time() - STARTED)})

        if method == "POST" and path == "/api/login":
            d = self.body()
            uname = str(d.get("username", "")).strip()
            key = (self.ip(), uname.lower())
            recent = [t for t in FAILS.get(key, []) if t > time.time() - FAIL_WINDOW]
            if len(recent) >= MAX_FAILS:
                return self.err(429, "Juda ko'p urinish. 5 daqiqadan so'ng urinib ko'ring")
            u = next((x for x in db["users"] if x["username"].lower() == uname.lower()), None)
            ok = u and check_pw(u, str(d.get("password", "")))
            if not ok:
                FAILS[key] = recent + [time.time()]
                METRICS.inc("LoginFailed")
                return self.err(401, "Login yoki parol noto'g'ri")
            if not u.get("active", True):
                return self.err(403, "Hisob o'chirilgan")
            FAILS.pop(key, None)
            audit(db, u, "login", "", self.ip())
            save_db(db)
            token = secrets.token_hex(24)
            SESSIONS[token] = {"uid": u["id"], "exp": time.time() + SESSION_TTL}
            return self.send_json(200, {"token": token, "user": public_user(u)})

        if method == "POST" and path == "/api/logout":
            SESSIONS.pop(self.token(), None)
            return self.send_json(200, {"ok": True})

        if method == "POST" and path == "/api/register":
            d = self.body()
            name = clean_text(d.get("name"), "name")
            phone = norm_phone(d.get("phone"))
            pw = str(d.get("password", ""))
            if not phone:
                return self.err(400, "Telefon raqam noto'g'ri")
            if len(pw) < 6:
                return self.err(400, "Parol kamida 6 belgi")
            if any(x["username"] == phone for x in db["users"]):
                return self.err(409, "Bu telefon ro'yxatdan o'tgan")
            u = make_user(db["next_user"], phone, pw, "customer", name, phone)
            db["next_user"] += 1
            db["users"].append(u)
            audit(db, u, "ro'yxatdan o'tdi", phone, self.ip())
            save_db(db)
            token = secrets.token_hex(24)
            SESSIONS[token] = {"uid": u["id"], "exp": time.time() + SESSION_TTL}
            return self.send_json(201, {"token": token, "user": public_user(u)})

        if method == "GET" and path == "/api/track":
            code = q.get("id", [""])[0].strip().upper()
            if re.fullmatch(r"\d{1,6}", code):
                code = "TEZ-%05d" % int(code)
            o = next((x for x in db["orders"] if x["code"] == code or waybill_number(x) == code), None)
            if not o:
                return self.err(404, "Buyurtma topilmadi")
            return self.send_json(200, {
                "code": o["code"], "barcode": waybill_number(o), "status": o["status"],
                "created": o["created"], "product": o["product"], "weight": o.get("weight"),
                "from": ", ".join(x for x in (o.get("sender_region"), o.get("sender_district")) if x),
                "to": ", ".join(x for x in (o.get("receiver_region"), o.get("receiver_district")) if x),
                "history": [{"status": h["status"], "time": h["time"]} for h in o["history"]],
                # Ochiq kuzatuv: xodim ismi va izohlar ko'rsatilmaydi
                "track": [{"event": t["event"], "time": t["time"], "place": t.get("place", "")}
                          for t in order_track(db, o) if t["event"] != "Izoh"]})

        # ------ login sahifasida tezkor kirish: xodimlar ro'yxati (parolsiz) va bir bosishda kirish ------
        # Admin Sozlamalarda o'chirishi mumkin. Admin va mijoz hisoblari hech qachon kirmaydi.
        quick = DEMO_MODE or db["settings"].get("quick_login", True)
        if method == "GET" and path == "/api/demo-logins":
            if not quick:
                return self.send_json(200, {"disabled": True})
            grouped = {}
            for x in sorted(db["users"], key=lambda u: u["id"]):
                if x["role"] in QUICK_LOGIN_DENY or not x.get("active", True):
                    continue
                info = {"username": x["username"], "name": x["name"], "avatar": x.get("avatar", "")}
                if x["role"] == "manager":
                    info["branches"] = x.get("branches", [])
                elif x.get("branch"):
                    info["branch"] = x["branch"]
                grouped.setdefault(x["role"], []).append(info)
            return self.send_json(200, grouped)

        if method == "POST" and path == "/api/quick-login":
            if not quick:
                return self.err(403, "Tezkor kirish o'chirilgan. Login va parol bilan kiring")
            uname = str(self.body().get("username", "")).strip().lower()
            u = next((x for x in db["users"] if x["username"].lower() == uname), None)
            if not u or u["role"] in QUICK_LOGIN_DENY or not u.get("active", True):
                return self.err(403, "Bu hisobga tezkor kirib bo'lmaydi")
            audit(db, u, "login (tezkor)", "", self.ip())
            save_db(db)
            token = secrets.token_hex(24)
            SESSIONS[token] = {"uid": u["id"], "exp": time.time() + SESSION_TTL}
            return self.send_json(200, {"token": token, "user": public_user(u)})

        if method == "PUT" and path == "/api/settings/quick-login":
            u = self.need("admin")
            if not u:
                return
            db["settings"]["quick_login"] = bool(self.body().get("enabled"))
            audit(db, u, "sozlama o'zgardi", "tezkor kirish: %s" % ("yoqildi" if db["settings"]["quick_login"] else "o'chirildi"), self.ip())
            save_db(db)
            return self.send_json(200, {"quick_login": db["settings"]["quick_login"]})

        # ------ profil ------
        if method == "GET" and path == "/api/me":
            u = self.need()
            return u and self.send_json(200, public_user(u))

        # ------ "Mening profilim": shaxsiy ma'lumot, rolga qarab ish statistikasi, oxirgi harakatlar ------
        if method == "GET" and path == "/api/me/profile":
            u = self.need()
            if not u:
                return
            today, month = now()[:10], now()[:7]
            stats = []   # [(nom, qiymat, izoh)]

            def cnt(items, key="created"):
                return (sum(1 for x in items if (x.get(key) or "")[:10] == today),
                        sum(1 for x in items if (x.get(key) or "")[:7] == month), len(items))

            role = u["role"]
            if role == "operator":
                mine = [o for o in db["orders"] if o.get("created_by_id") == u["id"]]
                d, m_, t = cnt(mine)
                if True:
                    stats += [("Bugun qabul qilgan", d, "jo'natma"), ("Shu oy", m_, "jo'natma"), ("Jami", t, "jo'natma"),
                              ("Shu oy tushum", money_int(sum(o["price"] for o in mine if o["created"][:7] == month)), "so'm")]
            if role == "courier":
                mine = [o for o in db["orders"] if o.get("courier_id") == u["id"]]
                done = [dict(created=next((h["time"] for h in o["history"] if h["status"] == "Yetkazildi"), "")) for o in mine if o["status"] == "Yetkazildi"]
                d, m_, t = cnt(done)
                stats += [("Hozir qo'lida", sum(1 for o in mine if o["status"] not in FINAL), "jo'natma"),
                          ("Bugun yetkazdi", d, "ta"), ("Shu oy", m_, "ta"), ("Jami yetkazgan", t, "ta")]
            if role == "sorter":
                ev = [t for o in db["orders"] for t in (o.get("track") or []) if t.get("by") == u["name"]]
                acc = [dict(created=t["time"]) for t in ev if t["event"] == "Saralash markazida"]
                out = [dict(created=t["time"]) for t in ev if t["event"] == "Markazdan jo'natildi"]
                stats += [("Bugun qabul qildi", cnt(acc)[0], "ta"), ("Bugun jo'natdi", cnt(out)[0], "ta"),
                          ("Shu oy qabul", cnt(acc)[1], "ta"), ("Shu oy jo'natdi", cnt(out)[1], "ta"),
                          ("Muhrlagan qoplar", sum(1 for b in db.get("bags", []) if b.get("sealed_by") == u["name"]), "ta")]
            if role == "manager":
                bs = manager_branches(u)
                mo = [o for o in db["orders"] if o["created"][:7] == month and visible(u, o)]
                stats += [("Biriktirilgan filiallar", len(bs) or "hammasi", ""),
                          ("Shu oy jo'natmalar", len(mo), "filiallarida"),
                          ("Shu oy yetkazildi", sum(1 for o in mo if o["status"] == "Yetkazildi"), "ta"),
                          ("Shu oy tushum", money_int(sum(o["price"] for o in mo if o["status"] != "Bekor qilindi")), "so'm")]
            if role == "cashier":
                acc = [dict(created=s.get("received_at") or "") for s in db.get("shifts", []) if s.get("received_by") == u["name"]]
                d, m_, t = cnt(acc)
                stats += [("Bugun qabul qilgan kassa", d, "smena"), ("Shu oy", m_, "smena"), ("Jami", t, "smena")]
            if role == "admin":
                stats += [("Xodimlar", sum(1 for x in db["users"] if x["role"] != "customer"), "ta"),
                          ("Filiallar", len(db["dict"].get("branches", [])), "ta"),
                          ("Jami jo'natmalar", len(db["orders"]), "ta")]
            if role == "taminot":
                rs = db.get("supply_requests", [])
                stats += [("Kutilayotgan so'rovlar", sum(1 for r in rs if r.get("status") == "Yuborildi"), "ta"),
                          ("Jami so'rovlar", len(rs), "ta")]
            # Joy: filial / filiallar / saralash markazi
            place = ""
            if role == "sorter":
                place = hub_label(hub_of_user(db, u))
            elif role == "manager":
                place = ", ".join(branch_label(find_branch(db, c)) or c for c in manager_branches(u)) or "Barcha filiallar"
            elif u.get("branch"):
                place = branch_label(find_branch(db, u["branch"])) or u["branch"]
            my_audit = [a for a in db.get("audit", []) if a["user"] == u["username"]]
            logins = [a["time"] for a in my_audit if a["action"].startswith("login")]
            sh = open_shift(db, u)
            return self.send_json(200, dict(public_user(u), place=place, stats=[{"label": a, "value": b, "unit": c} for a, b, c in stats],
                                            last_login=logins[-2] if len(logins) > 1 else (logins[-1] if logins else ""),
                                            logins_month=sum(1 for t in logins if t[:7] == month),
                                            shift_open=bool(sh), shift_code=sh["code"] if sh else "",
                                            debt=operator_debt(db, u["id"]) if role == "operator" else 0,
                                            recent=[{"time": a["time"], "action": a["action"], "detail": a["detail"]} for a in my_audit[-8:]][::-1]))

        # ------ profil rasmi: o'zi qo'yadi / o'chiradi (rasm brauzerda 160x160 ga kichraytirib yuboriladi) ------
        if path == "/api/me/avatar" and method in ("PUT", "DELETE"):
            u = self.need()
            if not u:
                return
            if method == "DELETE":
                u.pop("avatar", None)
                audit(db, u, "profil rasmi o'chirildi", "", self.ip())
            else:
                img = str(self.body(limit=400_000).get("image") or "")
                if not re.match(r"^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$", img) or len(img) > 300_000:
                    return self.err(400, "Rasm noto'g'ri yoki juda katta")
                u["avatar"] = img
                audit(db, u, "profil rasmi o'zgardi", "", self.ip())
            save_db(db)
            return self.send_json(200, public_user(u))

        if method == "POST" and path == "/api/shift":
            u = self.need("operator", "admin", "manager", "cashier")
            if not u:
                return
            bc = branch_code_of(self.body().get("branch"))
            if not find_branch(db, bc) or not find_branch(db, bc).get("active", True):
                return self.err(400, "Ofis topilmadi yoki faol emas")
            sh = open_shift(db, u)
            if sh and sh["start"][:10] != now()[:10]:
                return self.err(400, "Kechagi smena yopilmagan: %s" % sh["code"])
            if sh:
                sh["branch"] = bc
            else:
                shs = db.setdefault("shifts", [])
                nid = max([x.get("id", 0) for x in shs] + [0]) + 1
                sh = {"id": nid, "code": "S-%05d" % nid, "user_id": u["id"], "user": u["name"],
                      "branch": bc, "start": now(), "end": "", "status": "Ochiq"}
                shs.append(sh)
            u["branch"], u["shift_started"] = bc, sh["start"]
            audit(db, u, "smena ochildi", "%s %s" % (sh["code"], bc), self.ip())
            save_db(db)
            return self.send_json(200, public_user(u))

        if method == "POST" and path == "/api/password":
            u = self.need()
            if not u:
                return
            d = self.body()
            if not check_pw(u, str(d.get("old", ""))):
                return self.err(400, "Joriy parol noto'g'ri")
            new = str(d.get("new", ""))
            if len(new) < 6:
                return self.err(400, "Yangi parol kamida 6 belgi bo'lishi kerak")
            set_pw(u, new)
            u["temp_password"] = ""  # endi faqat foydalanuvchining o'zi biladi — adminga ko'rinmaydi
            audit(db, u, "parol o'zgartirildi", "", self.ip())
            save_db(db)
            return self.send_json(200, {"ok": True})

        if method == "GET" and path == "/api/shift/report":
            u = self.need("operator", "admin", "manager", "cashier")
            if not u:
                return
            sh = open_shift(db, u)
            since = sh["start"] if sh else now()[:10] + " 00:00"
            mine = [o for o in db["orders"]
                    if o.get("created_by_id") == u["id"] and o["created"] >= since
                    and o["status"] != "Bekor qilindi"]
            by = {}
            for o in mine:
                k = o.get("payment_type") or "Naqd"
                by[k] = by.get(k, 0) + o["price"]
            total_sum = sum(o["price"] for o in mine)
            cash_expected = money_int(by.get("Naqd", 0) + by.get("", 0))
            history = [{k: s.get(k) for k in ("code", "start", "end", "orders", "sum", "cash_expected", "cash",
                                              "handover", "received", "received_at", "received_by", "shortage", "branch")}
                       for s in sorted(db.get("shifts", []), key=lambda s: s.get("start", ""), reverse=True)
                       if s.get("user_id") == u["id"] and s.get("status") == "Yopilgan"][:15]
            return self.send_json(200, {
                "shift": shift_state(db, u),
                "since": since,
                "office": office_of(db, u),
                "orders": len(mine),
                "sum": money_int(total_sum),
                "by_payment": {k: money_int(v) for k, v in by.items()},
                "cash_expected": cash_expected,
                "codes": [o["code"] for o in mine][-50:],
                "items": [{"code": o["code"], "created": o["created"], "receiver_name": o["receiver_name"],
                           "receiver_region": o.get("receiver_region", ""), "price": o["price"],
                           "payment_type": o.get("payment_type") or "Naqd", "status": o["status"],
                           "cod": o.get("cod", 0)} for o in reversed(mine)][:100],
                "history": history,
                "debt": operator_debt(db, u["id"]),
                "now": now(),
            })

        if method == "POST" and path == "/api/shift/close":
            u = self.need("operator", "admin", "manager", "cashier")
            if not u:
                return
            sh = open_shift(db, u)
            if not sh:
                return self.err(400, "Ochiq smena yo'q")
            mine = [o for o in db["orders"]
                    if o.get("created_by_id") == u["id"] and o["created"] >= sh["start"]
                    and o["status"] != "Bekor qilindi"]
            by = {}
            for o in mine:
                k = o.get("payment_type") or "Naqd"
                by[k] = by.get(k, 0) + o["price"]
            expected = money_int(by.get("Naqd", 0) + by.get("", 0))
            d = self.body()
            try:
                cash = money_int(float(d.get("cash"))) if d.get("cash") not in (None, "") else expected
            except (TypeError, ValueError):
                return self.err(400, "Summa son bo'lishi kerak")
            if cash < 0:
                return self.err(400, "Summa noto'g'ri")
            sh.update(end=now(), status="Yopilgan", orders=len(mine),
                      sum=money_int(sum(o["price"] for o in mine)),
                      by_payment={k: money_int(v) for k, v in by.items()},
                      cash_expected=expected, cash=cash, diff=cash - expected,
                      note=clean_text(d.get("note"), "note", False),
                      codes=[o["code"] for o in mine][-200:])
            if u["role"] == "operator":
                # Naqd pulni kassir qabul qilishi kerak; naqd bo'lmasa topshirish shart emas
                sh["handover"] = "pending" if expected > 0 else "none"
            u["shift_started"] = ""
            if u["role"] == "operator":
                u["branch"] = ""
            audit(db, u, "smena yopildi",
                  "%s: %d ta, naqd %s (farq %s)" % (sh["code"], sh["orders"], cash, sh["diff"]),
                  self.ip())
            save_db(db)
            return self.send_json(200, sh)

        # ------ dict (ma'lumotnomalar) ------
        if path == "/api/dict" and method == "GET":
            if not self.need():
                return
            return self.send_json(200, db["dict"])

        if path == "/api/dict" and method == "PUT":
            u = self.need("admin")
            if not u:
                return
            d = self.body()
            for k in ("regions", "branches", "hubs", "contents", "packages", "payment_types", "transports", "packaging", "org"):
                if k in d:
                    db["dict"][k] = d[k]
            audit(db, u, "dict yangilandi", "", self.ip())
            save_db(db)
            return self.send_json(200, db["dict"])

        if method == "GET" and path == "/api/public/offices":
            return self.send_json(200, {
                "offices": [{"code": b["code"], "name": b["name"], "region": b.get("region", ""),
                             "district": b.get("district", ""), "address": b.get("address", "")}
                            for b in db["dict"]["branches"] if b.get("active", True)],
                "regions": db["dict"]["regions"], "org": db["dict"].get("org", {})})

        # ------ tarif ------
        if path == "/api/tariff" and method == "GET":
            return self.send_json(200, db["settings"])

        if path == "/api/tariff" and method == "PUT":
            u = self.need("admin")
            if not u:
                return
            t = dict(db["settings"])
            d = self.body()
            for k in TARIFF_NUMBERS:
                if k in d:
                    try:
                        t[k] = float(d[k])
                    except (ValueError, TypeError):
                        pass
            if t["round_to"] <= 0 or t["vol_divisor"] <= 0:
                return self.err(400, "Yaxlitlash va hajm bo'luvchi 0 dan katta bo'lishi kerak")
            try:
                if isinstance(d.get("region_prices"), dict):
                    rp = {}
                    for r in t.get("region_prices", {}):
                        v = d["region_prices"].get(r) or t["region_prices"][r]
                        km, price = int(float(v["km"])), int(float(v["price"]))
                        if km < 0 or price < 0:
                            raise ValueError
                        rp[r] = {"km": km, "price": price}
                    t["region_prices"] = rp
            except (ValueError, TypeError, KeyError, AttributeError):
                return self.err(400, "Viloyat narxi qiymati noto'g'ri")
            db["settings"] = t
            audit(db, u, "tarif yangilandi", "", self.ip())
            save_db(db)
            return self.send_json(200, t)

        if path == "/api/quote" and method == "POST":
            d = self.body()
            try:
                f = lambda k: float(d.get(k) or 0)
                s = lambda k: str(d.get(k) or "")
                return self.send_json(200, compute_quote(db, f("weight"), f("length"), f("width"),
                                                         f("height"), bool(d.get("door_delivery")), f("extra_service"),
                                                         s("receiver_region"), s("category"), s("package")))
            except (TypeError, ValueError):
                return self.err(400, "Qiymatlar son bo'lishi kerak")

        # ------ CSV eksport ------
        if method == "GET" and path == "/api/orders/export":
            u = self.need("admin", "manager", "operator", "cashier")
            if not u:
                return
            orders = search_orders([o for o in db["orders"] if visible(u, o)], q.get("q", [""])[0])
            st = q.get("status", [""])[0]
            if st:
                orders = [o for o in orders if o["status"] == st]
            suffix = datetime.now().strftime("%Y%m%d-%H%M")
            if any(k in q for k in ("period", "from", "to")):
                try:
                    _, d1, d2 = resolve_range(q)
                except ValueError:
                    return self.err(400, "Sana noto'g'ri (YYYY-MM-DD)")
                orders = [o for o in orders if in_range(o, d1, d2)]
                suffix = "%s_%s" % (d1.isoformat(), d2.isoformat())
            orders.sort(key=lambda x: -x["id"])
            rows = []
            for o in orders:
                cr = next((x for x in db["users"] if x["id"] == o.get("courier_id")), None)
                rows.append([
                    o["code"], waybill_number(o), o["created"], o.get("created_by", ""),
                    o["sender_name"], o["sender_phone"], o["receiver_name"], o["receiver_phone"],
                    o.get("receiver_region", ""), o["address"], o["product"], o.get("category", ""),
                    o["weight"], o["price"], o.get("cod", 0), o.get("payment_type", ""),
                    o["status"], cr["name"] if cr else "", o.get("vehicle", ""), o.get("note", ""),
                ])
            return self.send_csv(["Kod", "Shtrix-kod", "Sana", "Qabul qildi", "Yuboruvchi", "Yub.tel",
                                  "Qabul qiluvchi", "Qab.tel", "Viloyat", "Manzil", "Mahsulot", "Yuk turi",
                                  "Og'irlik kg", "Narx", "COD", "To'lov turi", "Holat", "Kuryer", "Mashina", "Izoh"],
                                 rows, "jonatmalar-%s.csv" % suffix)

        if method == "GET" and path == "/api/report":
            u = self.need("admin", "manager", "operator", "cashier")
            if not u:
                return
            group = q.get("group", ["day"])[0]
            if group not in ("day", "week", "month"):
                return self.err(400, "group: day, week yoki month")
            try:
                _, d1, d2 = resolve_range(q)
            except ValueError:
                return self.err(400, "Sana noto'g'ri (YYYY-MM-DD)")
            header, rows = report_rows(dashboard_orders(db, u), d1, d2, group)
            name = {"day": "kunlik", "week": "haftalik", "month": "oylik"}[group]
            return self.send_csv(header, rows, "hisobot-%s-%s_%s.csv" % (name, d1.isoformat(), d2.isoformat()))

        # ------ buyurtmalar ------
        if method == "GET" and path == "/api/orders":
            u = self.need()
            if not u:
                return
            orders = search_orders([o for o in db["orders"] if visible(u, o)], q.get("q", [""])[0])
            st = q.get("status", [""])[0]
            counts = {}
            for o in orders:
                counts[o["status"]] = counts.get(o["status"], 0) + 1
            if st:
                orders = [o for o in orders if o["status"] == st]
            orders.sort(key=lambda x: -x["id"])
            per = max(1, min(int(q.get("per", ["20"])[0] or 20), 100))
            page = max(1, int(q.get("page", ["1"])[0] or 1))
            pages = max(1, -(-len(orders) // per))
            page = min(page, pages)
            items = [order_view(o, db) for o in orders[(page - 1) * per: page * per]]
            return self.send_json(200, {"items": items, "total": len(orders), "page": page, "pages": pages,
                                        "counts": counts})

        if method == "POST" and path == "/api/orders":
            # Admin buyurtma yaratmaydi — faqat operator (filialda qabul qilish)
            # yoki customer (onlayn buyurtma berish)
            u = self.need("operator", "customer")
            if not u:
                return
            d = self.body()
            if u["role"] == "customer":
                d.update(sender_name=u["name"], sender_phone=u["phone"], auto_price=True,
                         payment_type="To'lanmagan", payer="Yuboruvchi")
            else:  # operator — smena ochiq bo'lishi shart
                debt = operator_debt(db, u["id"])
                if debt > 0:
                    return self.err(403, "Sizda kassaga %s so'm qarz bor. Pulni kassirga topshirmaguningizcha "
                                         "jo'natma qabul qila olmaysiz" % "{:,}".format(debt).replace(",", " "))
                st_ = shift_state(db, u)
                if not st_["open"]:
                    return self.err(400, "Avval smena oching (Sozlamalar → Smena ochish)")
                if st_["stale"]:
                    return self.err(400, "Kechagi smena yopilmagan. Avval uni yoping, so'ng yangi smena oching")
            c = validate_order(d, db)
            if not c.get("sender_branch") and u.get("branch"):
                off = office_of(db, u)
                if off:
                    c["sender_region"], c["sender_district"] = off["region"], off["district"]
                    c["sender_branch"] = "%s - %s" % (off["code"], off["name"])
            cid = d.get("courier_id")
            if cid not in (None, ""):
                if not any(x["id"] == int(cid) and x["role"] == "courier" and x.get("active", True) for x in db["users"]):
                    return self.err(400, "Kuryer topilmadi")
                cid = int(cid)
            else:
                cid = None
            vid = d.get("vehicle_id")
            if vid not in (None, ""):
                veh = next((v for v in db.get("vehicles", []) if v["id"] == int(vid) and v.get("active", True)), None)
                if not veh:
                    return self.err(400, "Mashina topilmadi")
                c["vehicle_id"], c["vehicle"] = veh["id"], vehicle_label(veh)
            oid = db["next_order"]
            db["next_order"] += 1
            o = dict(c, id=oid, code="TEZ-%05d" % oid, status=STATUSES[0], courier_id=cid,
                     cancel_reason="", created=now(), created_by=u["name"], created_by_id=u["id"],
                     pickup_code="%04d" % secrets.randbelow(10000),
                     history=[{"status": STATUSES[0], "time": now(), "by": u["name"]}],
                     track=[{"event": "Qabul qilindi", "time": now(), "place": c.get("sender_branch", ""),
                             "by": u["name"]}])
            db["orders"].append(o)
            upsert_customer(db, c["sender_name"], c["sender_phone"])
            upsert_customer(db, c["receiver_name"], c["receiver_phone"], c["address"])
            audit(db, u, "buyurtma yaratildi", "%s, %s so'm" % (o["code"], money_int(o["price"])), self.ip())
            save_db(db)
            METRICS.inc("OrdersCreated")
            return self.send_json(201, order_view(o, db))

        m = re.fullmatch(r"/api/orders/(\d+)(/status|/assign|/cancel|/rate|/cod|/payout|/proof|/track|/weigh|/issue|/issue/resolve)?", path)
        if m:
            oid, sub = int(m.group(1)), m.group(2)
            o = next((x for x in db["orders"] if x["id"] == oid), None)
            if not o:
                return self.err(404, "Buyurtma topilmadi")

            if method == "DELETE" and not sub:
                u = self.need("admin")
                if not u:
                    return
                db["orders"].remove(o)
                save_db(db)
                return self.send_json(200, {"ok": True})

            if method == "POST" and sub == "/status":
                u = self.need("admin", "courier", "operator", "manager")
                if not u:
                    return
                d = self.body()
                st = d.get("status")
                if st not in (STATUSES if u["role"] != "courier" else COURIER_STATUSES):
                    return self.err(400, "Holat noto'g'ri")
                if u["role"] == "courier" and o.get("courier_id") != u["id"]:
                    return self.err(403, "Bu buyurtma sizga biriktirilmagan")
                reason = clean_text(d.get("reason"), "note", required=False)
                if st == "Bekor qilindi" and not reason:
                    return self.err(400, "Bekor qilish sababini kiriting")
                o["status"] = st
                o["cancel_reason"] = reason if st == "Bekor qilindi" else ""
                o["history"].append({"status": st, "time": now(), "by": u["name"], **({"reason": reason} if reason else {})})
                if st == "Yo'lda":
                    place, note = o.get("sender_branch", ""), reason or ("Mashina: %s" % o["vehicle"] if o.get("vehicle") else "")
                elif st == "Yetkazildi":
                    place, note = receiver_place(db, o), reason
                else:
                    place, note = "", reason
                track_add(db, o, STATUS_TRACK_EVENT.get(st, st), place, u["name"], note)
                audit(db, u, "holat o'zgardi", "%s → %s" % (o["code"], st), self.ip())
                save_db(db)
                return self.send_json(200, order_view(o, db))

            if method == "POST" and sub == "/assign":
                u = self.need("admin", "operator")
                if not u:
                    return
                cid = self.body().get("courier_id")
                if cid in (None, ""):
                    o["courier_id"] = None
                else:
                    c = next((x for x in db["users"] if x["id"] == int(cid) and x["role"] == "courier"), None)
                    if not c:
                        return self.err(400, "Kuryer topilmadi")
                    o["courier_id"] = c["id"]
                    track_add(db, o, "Kuryerga berildi", "", u["name"], "Kuryer: %s" % c["name"])
                save_db(db)
                return self.send_json(200, order_view(o, db))

            # ------ tarozi: markazda qayta tortish; farq bo'lsa qo'shimcha to'lov hisoblanadi ------
            if method == "POST" and sub == "/weigh":
                u = self.need("sorter", "admin", "operator", "manager")
                if not u:
                    return
                if u["role"] == "sorter" and not via_hub(db, o, hub_of_user(db, u)):
                    return self.err(403, "Bu jo'natma sizning markazingiz orqali o'tmaydi")
                try:
                    actual = round(float(self.body().get("weight")), 2)
                except (TypeError, ValueError):
                    return self.err(400, "Og'irlikni kiriting")
                if not 0 < actual <= 1000:
                    return self.err(400, "Og'irlik 0 dan 1000 kg gacha bo'lishi kerak")
                declared = float(o.get("weight") or 0)
                tol = max(0.2, declared * 0.1)   # 200 g yoki 10% gacha farq — normal
                place = hub_label(hub_of_user(db, u)) if u["role"] == "sorter" else ""
                o["hub_weight"] = {"actual": actual, "time": now(), "by": u["name"], "place": place}
                if actual - declared > tol:
                    q2 = compute_quote(db, actual, o.get("length", 0), o.get("width", 0), o.get("height", 0),
                                       o.get("door_delivery", False), o.get("extra_service", 0),
                                       o.get("receiver_region", ""), o.get("category", ""), o.get("package", ""))
                    extra = max(0, money_int(q2["price"] - (o.get("price") or 0)))
                    o["weight_issue"] = {"declared": declared, "actual": actual, "extra": extra, "time": now(),
                                         "by": u["name"], "place": place, "status": "Ochiq"}
                    track_add(db, o, "Og'irlik farqi", place, u["name"],
                              "E'lon qilingan %s kg, tarozida %s kg · qo'shimcha to'lov %s so'm"
                              % (declared, actual, "{:,}".format(extra).replace(",", " ")))
                    audit(db, u, "og'irlik farqi", "%s: %s → %s kg, +%s so'm" % (o["code"], declared, actual, extra), self.ip())
                else:
                    o.pop("weight_issue", None) if o.get("weight_issue", {}).get("status") == "Ochiq" else None
                    track_add(db, o, "Izoh", place, u["name"], "Tarozi: %s kg — e'lon qilingan og'irlikka mos" % actual)
                save_db(db)
                return self.send_json(200, order_view(o, db))

            # ------ muammo qayd etish (shikastlangan, ho'l, manzil noaniq ...) + ixtiyoriy rasm ------
            if method == "POST" and sub == "/issue":
                u = self.need("sorter", "admin", "operator", "manager", "courier")
                if not u:
                    return
                if u["role"] == "sorter" and not via_hub(db, o, hub_of_user(db, u)):
                    return self.err(403, "Bu jo'natma sizning markazingiz orqali o'tmaydi")
                if u["role"] == "courier" and o.get("courier_id") != u["id"]:
                    return self.err(403, "Bu buyurtma sizga biriktirilmagan")
                d = self.body(limit=6_000_000)
                typ = d.get("type")
                if typ not in ISSUE_TYPES:
                    return self.err(400, "Muammo turini tanlang")
                note = clean_text(d.get("note"), "note", required=False)
                img = str(d.get("image") or "")
                if img and (not img.startswith("data:image/") or len(img) > 4_000_000):
                    return self.err(400, "Rasm noto'g'ri yoki 3 MB dan katta")
                place = hub_label(hub_of_user(db, u)) if u["role"] == "sorter" else ""
                issues = o.setdefault("issues", [])
                iss = {"n": len(issues) + 1, "type": typ, "note": note, "time": now(), "by": u["name"],
                       "role": u["role"], "place": place, "status": "Ochiq", "has_image": bool(img)}
                if img:
                    key = "issues/%s-%d.json" % (o["code"], iss["n"])
                    try:
                        OBJECTS.put(key, json.dumps({"image": img}).encode(), "application/json")
                        iss["image_key"] = key
                    except Exception as e:
                        cloud.log_json("issue_image_error", error=str(e))
                        iss["has_image"] = False
                issues.append(iss)
                track_add(db, o, "Muammo qayd etildi", place, u["name"], typ + (": " + note if note else ""))
                audit(db, u, "muammo qayd etildi", "%s: %s" % (o["code"], typ), self.ip())
                save_db(db)
                return self.send_json(200, order_view(o, db))

            if method == "GET" and sub == "/issue":
                u = self.need()
                if not u or not visible(u, o):
                    return self.err(403, "Ruxsat yo'q")
                n = int(q.get("n", ["0"])[0] or 0)
                iss = next((x for x in o.get("issues", []) if x["n"] == n), None)
                if not iss or not iss.get("image_key"):
                    return self.err(404, "Rasm yo'q")
                try:
                    data, _ = OBJECTS.get(iss["image_key"])
                    return self.send_json(200, json.loads(data))
                except Exception:
                    return self.err(404, "Rasm topilmadi")

            # Muammo yoki og'irlik farqini "hal qilindi" deb belgilash (n=0 — og'irlik farqi)
            if method == "POST" and sub == "/issue/resolve":
                u = self.need("admin", "manager", "operator")
                if not u:
                    return
                if u["role"] != "admin" and not visible(u, o):
                    return self.err(403, "Ruxsat yo'q")
                d = self.body()
                note = clean_text(d.get("note"), "note", required=False)
                n = int(d.get("n") or 0)
                if n == 0:
                    if not o.get("weight_issue"):
                        return self.err(404, "Og'irlik farqi yo'q")
                    o["weight_issue"].update(status="Hal qilindi", resolved_by=u["name"], resolved_at=now(), resolve_note=note)
                    what = "og'irlik farqi"
                else:
                    iss = next((x for x in o.get("issues", []) if x["n"] == n), None)
                    if not iss:
                        return self.err(404, "Muammo topilmadi")
                    iss.update(status="Hal qilindi", resolved_by=u["name"], resolved_at=now(), resolve_note=note)
                    what = iss["type"]
                track_add(db, o, "Izoh", "", u["name"], "Hal qilindi: %s%s" % (what, (" — " + note) if note else ""))
                audit(db, u, "muammo hal qilindi", "%s: %s" % (o["code"], what), self.ip())
                save_db(db)
                return self.send_json(200, order_view(o, db))

            # ------ harakat tarixiga qo'lda bosqich qo'shish (saralash, filialga keldi, kuryerga berildi, izoh) ------
            if method == "POST" and sub == "/track":
                u = self.need("admin", "manager", "operator", "courier", "sorter")
                if not u:
                    return
                if u["role"] == "sorter":
                    my_hub = hub_of_user(db, u)
                    if not my_hub or not via_hub(db, o, my_hub):
                        return self.err(403, "Bu jo'natma sizning markazingiz orqali o'tmaydi")
                    if self.body().get("event") not in ("Saralash markazida", "Markazdan jo'natildi", "Izoh"):
                        return self.err(403, "Saralash xodimi faqat markazga qabul qiladi va filialga jo'natadi")
                    self.body()["hub"] = my_hub["code"]
                if u["role"] == "courier" and o.get("courier_id") != u["id"]:
                    return self.err(403, "Bu buyurtma sizga biriktirilmagan")
                if u["role"] in ("operator", "manager") and not visible(u, o):
                    return self.err(403, "Bu buyurtma sizning filialingizga tegishli emas")
                if o["status"] in FINAL:
                    return self.err(400, "Yakunlangan jo'natmaga bosqich qo'shib bo'lmaydi")
                d = self.body()
                ev = d.get("event")
                if ev not in MANUAL_TRACK_EVENTS:
                    return self.err(400, "Bosqich noto'g'ri")
                note = clean_text(d.get("note"), "note", required=False)
                place = ""
                code = branch_code_of(d.get("branch"))
                hub_code = str(d.get("hub") or "").strip()
                if ev == "Saralash markazida" and hub_code:
                    h = next((x for x in db["dict"].get("hubs", []) if x["code"] == hub_code), None)
                    if not h:
                        return self.err(400, "Saralash markazi topilmadi")
                    place = hub_label(h)
                elif code:
                    b = find_branch(db, code)
                    if not b:
                        return self.err(400, "Filial topilmadi")
                    place = branch_label(b)
                else:
                    place = clean_text(d.get("place"), "place", required=False)
                if ev == "Izoh" and not note:
                    return self.err(400, "Izoh matnini yozing")
                if ev == "Markazdan jo'natildi":
                    if not code:
                        return self.err(400, "Qaysi filialga jo'natilishini tanlang")
                    hub_code = str(d.get("hub") or "").strip()
                    h = next((x for x in db["dict"].get("hubs", []) if x["code"] == hub_code), None) \
                        or hub_for_region(db, o.get("receiver_region"))
                    track_add(db, o, ev, place, u["name"], note)
                    o["track"][-1]["hub"] = hub_label(h)
                else:
                    track_add(db, o, ev, place, u["name"], note)
                audit(db, u, "harakat qo'shildi", "%s: %s%s" % (o["code"], ev, (" — " + place) if place else ""), self.ip())
                save_db(db)
                return self.send_json(200, order_view(o, db))

            if method == "POST" and sub == "/cod":
                u = self.need("courier", "admin", "operator", "cashier")
                if not u:
                    return
                if not o.get("cod"):
                    return self.err(400, "COD mavjud emas")
                try:
                    amt = max(0, int(float(self.body().get("amount", 0))))
                except (TypeError, ValueError):
                    return self.err(400, "Summa noto'g'ri")
                o["cod_collected"] = amt
                o["cod_collected_at"] = now()
                o["cod_collected_by"] = u["name"]
                audit(db, u, "COD yig'ildi", "%s: %s so'm" % (o["code"], amt), self.ip())
                save_db(db)
                return self.send_json(200, order_view(o, db))

            if method == "POST" and sub == "/payout":
                u = self.need("cashier", "admin")
                if not u:
                    return
                if cod_state(o) != "collected":
                    return self.err(400, "Bu COD hali yig'ilmagan yoki allaqachon to'langan")
                o["cod_paid_out"] = True
                o["cod_paid_out_at"] = now()
                o["cod_paid_out_by"] = u["name"]
                audit(db, u, "COD to'landi", "%s: %s so'm -> %s" % (o["code"], money_int(o["cod_collected"]), o["sender_name"]), self.ip())
                save_db(db)
                return self.send_json(200, order_view(o, db))

            if method == "POST" and sub == "/rate":
                u = self.need("customer")
                if not u:
                    return
                if o.get("sender_phone") != u.get("phone") and o.get("receiver_phone") != u.get("phone"):
                    return self.err(403, "O'z buyurtmangiz emas")
                if o["status"] != "Yetkazildi":
                    return self.err(400, "Faqat yetkazilgan buyurtmani baholash mumkin")
                if o.get("rating"):
                    return self.err(400, "Allaqachon baholangan")
                r = max(1, min(int(self.body().get("rating", 0)), 5))
                o["rating"] = r
                o["rating_text"] = clean_text(self.body().get("text"), "note", False)
                save_db(db)
                return self.send_json(200, {"ok": True})

            # ------ POD: yetkazish isboti (rasm + imzo) ------
            if method == "POST" and sub == "/proof":
                u = self.need("courier", "admin", "operator")
                if not u:
                    return
                if u["role"] == "courier" and o.get("courier_id") != u["id"]:
                    return self.err(403, "Bu buyurtma sizga biriktirilmagan")
                d = self.body(limit=8_000_000)
                img = str(d.get("image") or "")
                sig = str(d.get("signature") or "")
                if not img.startswith("data:image/") or len(img) > 4_000_000:
                    return self.err(400, "Rasm noto'g'ri yoki 3 MB dan katta")
                if sig and (not sig.startswith("data:image/") or len(sig) > 500_000):
                    return self.err(400, "Imzo noto'g'ri")
                name = clean_text(d.get("receiver_name"), "name", False) or o.get("receiver_name", "")
                proof = {"image": img, "signature": sig, "receiver_name": name,
                         "time": now(), "by": u["name"],
                         "note": clean_text(d.get("note"), "note", False)}
                # S3 yoki lokal faylga saqlaymiz (bo'lmasa DB ga)
                key = "proofs/%s.json" % o["code"]
                try:
                    OBJECTS.put(key, json.dumps(proof, ensure_ascii=False).encode(),
                                "application/json")
                    o["proof_key"] = key
                except Exception as e:
                    cloud.log_json("proof_save_error", error=str(e))
                o["delivery_proof"] = {"receiver_name": name, "time": proof["time"],
                                       "by": u["name"], "note": proof["note"],
                                       "has_signature": bool(sig)}
                audit(db, u, "yetkazish isboti", "%s: %s" % (o["code"], name), self.ip())
                save_db(db)
                return self.send_json(200, order_view(o, db))

            if method == "GET" and sub == "/proof":
                u = self.need()
                if not u:
                    return
                if u["role"] == "customer" and o.get("sender_phone") != u.get("phone") and o.get("receiver_phone") != u.get("phone"):
                    return self.err(403, "Ruxsat yo'q")
                if u["role"] == "courier" and o.get("courier_id") != u["id"]:
                    return self.err(403, "Ruxsat yo'q")
                key = o.get("proof_key")
                if not key:
                    return self.err(404, "Isbot yo'q")
                try:
                    raw, _ = OBJECTS.get(key)
                    return self.send_json(200, json.loads(raw.decode()))
                except Exception:
                    return self.err(404, "Isbot fayli topilmadi")

        # ------ foydalanuvchilar ------
        if path == "/api/users" and method == "GET":
            if not self.need("admin"):
                return
            return self.send_json(200, [public_user(x) for x in db["users"]])

        if path == "/api/users" and method == "POST":
            u = self.need("admin")
            if not u:
                return
            d = self.body()
            name = clean_text(d.get("name"), "name")
            username = re.sub(r"\s", "", str(d.get("username", "")))
            pw, role = str(d.get("password", "")), d.get("role")
            if role not in ROLES:
                return self.err(400, "Rol noto'g'ri")
            if len(username) < 3 or len(pw) < 6:
                return self.err(400, "Login kamida 3, parol kamida 6 belgi")
            if any(x["username"].lower() == username.lower() for x in db["users"]):
                return self.err(400, "Bu login band")
            phone = norm_phone(d.get("phone")) if d.get("phone") else ""
            nu = make_user(db["next_user"], username, pw, role, name, phone, temp_password=pw)
            nu["branch"] = branch_code_of(d.get("branch"))
            if role == "sorter":
                hub = str(d.get("hub") or "").strip()
                if not any(h["code"] == hub for h in db["dict"].get("hubs", [])):
                    return self.err(400, "Saralash markazini tanlang")
                nu["hub"], nu["branch"] = hub, ""
            if role == "manager" and isinstance(d.get("branches"), list):
                nu["branches"] = [branch_code_of(b) for b in d["branches"] if branch_code_of(b)]
            db["next_user"] += 1
            db["users"].append(nu)
            audit(db, u, "foydalanuvchi qo'shildi", "%s (%s)" % (username, role), self.ip())
            save_db(db)
            return self.send_json(201, public_user(nu))

        m = re.fullmatch(r"/api/users/(\d+)", path)
        if m:
            me = self.need("admin")
            if not me:
                return
            uid = int(m.group(1))
            u = next((x for x in db["users"] if x["id"] == uid), None)
            if not u:
                return self.err(404, "Topilmadi")
            if method == "PUT":
                d = self.body()
                if "name" in d:
                    u["name"] = clean_text(d["name"], "name")
                if "phone" in d:
                    u["phone"] = norm_phone(d["phone"]) or ""
                if "branch" in d:
                    u["branch"] = branch_code_of(d["branch"])
                if "hub" in d and u["role"] == "sorter":
                    if not any(h["code"] == d["hub"] for h in db["dict"].get("hubs", [])):
                        return self.err(400, "Saralash markazi topilmadi")
                    u["hub"] = d["hub"]
                if "branches" in d:
                    # Menejer uchun bir nechta filial
                    raw = d["branches"] if isinstance(d["branches"], list) else []
                    u["branches"] = [branch_code_of(b) for b in raw if branch_code_of(b)]
                if d.get("password"):
                    if len(str(d["password"])) < 6:
                        return self.err(400, "Parol kamida 6 belgi")
                    set_pw(u, str(d["password"]))
                    u["temp_password"] = str(d["password"])
                    audit(db, me, "parol reset qilindi (admin tomonidan)", u["username"], self.ip())
                if "active" in d:
                    if not d["active"] and u["id"] == me["id"]:
                        return self.err(400, "O'zingizni o'chira olmaysiz")
                    u["active"] = bool(d["active"])
                save_db(db)
                return self.send_json(200, public_user(u))
            if method == "DELETE":
                if u["id"] == me["id"]:
                    return self.err(400, "O'zingizni o'chira olmaysiz")
                db["users"].remove(u)
                audit(db, me, "foydalanuvchi o'chirildi", u["username"], self.ip())
                save_db(db)
                return self.send_json(200, {"ok": True})

        # ------ mijozlar ------
        # ------ qoplar (saralash xodimi) ------
        if path == "/api/bags" and method == "POST":
            u = self.need("sorter")
            if not u:
                return
            h = hub_of_user(db, u)
            br = find_branch(db, branch_code_of(self.body().get("branch")))
            if not h or not br:
                return self.err(400, "Filialni tanlang")
            b = {"id": max([x["id"] for x in db["bags"]] + [0]) + 1, "code": next_code(db["bags"], "Q"),
                 "hub": h["code"], "branch": br["code"], "orders": [], "status": "Ochiq",
                 "created": now(), "by": u["name"]}
            db["bags"].append(b)
            audit(db, u, "qop ochildi", "%s → %s" % (b["code"], branch_label(br)), self.ip())
            save_db(db)
            return self.send_json(201, bag_view(db, b))

        m = re.fullmatch(r"/api/bags/(\d+)/(add|remove|seal|receive)", path)
        if m and method == "POST":
            b = next((x for x in db["bags"] if x["id"] == int(m.group(1))), None)
            if not b:
                return self.err(404, "Qop topilmadi")
            act = m.group(2)
            if act == "receive":
                # Filial qopni qabul qiladi: ichidagi hamma jo'natma "Filialga yetib keldi"
                u = self.need("operator", "manager", "admin")
                if not u:
                    return
                mine = manager_branches(u) if u["role"] == "manager" else [u.get("branch")]
                if u["role"] != "admin" and b["branch"] not in mine:
                    return self.err(403, "Bu qop sizning filialingizga emas")
                if b["status"] != "Jo'natildi":
                    return self.err(400, "Qop hali jo'natilmagan yoki allaqachon qabul qilingan")
                br = find_branch(db, b["branch"])
                for o in db["orders"]:
                    if o["id"] in b["orders"] and o["status"] not in FINAL:
                        track_add(db, o, "Filialga yetib keldi", branch_label(br), u["name"], "Qop %s" % b["code"])
                b.update(status="Qabul qilindi", received_at=now(), received_by=u["name"])
                t = next((x for x in db["trips"] if b["id"] in x["bags"]), None)
                if t and all(x["status"] == "Qabul qilindi" for x in db["bags"] if x["id"] in t["bags"]):
                    t.update(status="Yetib keldi", arrived_at=now())
                audit(db, u, "qop qabul qilindi", "%s (%d ta jo'natma)" % (b["code"], len(b["orders"])), self.ip())
                save_db(db)
                return self.send_json(200, bag_view(db, b))
            u = self.need("sorter")
            if not u:
                return
            h = hub_of_user(db, u)
            if not h or b["hub"] != h["code"]:
                return self.err(403, "Bu qop sizning markazingizniki emas")
            if act == "seal":
                if b["status"] != "Ochiq":
                    return self.err(400, "Qop allaqachon muhrlangan")
                if not b["orders"]:
                    return self.err(400, "Bo'sh qopni muhrlab bo'lmaydi")
                b.update(status="Muhrlangan", sealed_at=now(), sealed_by=u["name"])
                audit(db, u, "qop muhrlandi", "%s (%d ta)" % (b["code"], len(b["orders"])), self.ip())
                save_db(db)
                return self.send_json(200, bag_view(db, b))
            if b["status"] != "Ochiq":
                return self.err(400, "Muhrlangan qopni o'zgartirib bo'lmaydi")
            d = self.body()
            code = str(d.get("code") or "").strip().upper().replace(" ", "")
            o = next((x for x in db["orders"] if x["id"] == d.get("order_id") or (code and (x["code"] == code or waybill_number(x) == code))), None)
            if not o:
                return self.err(404, "Jo'natma topilmadi")
            if act == "remove":
                if o["id"] in b["orders"]:
                    b["orders"].remove(o["id"])
                save_db(db)
                return self.send_json(200, bag_view(db, b))
            ll = last_loc(order_track(db, o))
            if o["status"] in FINAL or not ll or ll["event"] != "Saralash markazida" or ll.get("place") != hub_label(h):
                return self.err(400, "%s markazda emas — avval markazga qabul qiling" % o["code"])
            other = bag_of_order(db, o["id"])
            if other and other["id"] != b["id"]:
                return self.err(400, "%s allaqachon %s qopida" % (o["code"], other["code"]))
            if o["id"] not in b["orders"]:
                b["orders"].append(o["id"])
            save_db(db)
            return self.send_json(200, bag_view(db, b))

        # ------ reyslar (saralash xodimi): mashina tanlanadi, muhrlangan qoplar yuklanadi, jo'natiladi ------
        if path == "/api/trips" and method == "POST":
            u = self.need("sorter")
            if not u:
                return
            h = hub_of_user(db, u)
            v = next((x for x in db.get("vehicles", []) if x["id"] == int(self.body().get("vehicle_id") or 0) and x.get("active", True)), None)
            if not h or not v:
                return self.err(400, "Mashinani tanlang")
            t = {"id": max([x["id"] for x in db["trips"]] + [0]) + 1, "code": next_code(db["trips"], "R"),
                 "hub": h["code"], "vehicle_id": v["id"], "vehicle": vehicle_label(v), "driver": v.get("driver", ""),
                 "driver_phone": v.get("phone", ""), "bags": [], "status": "Yuklanmoqda", "created": now(), "by": u["name"]}
            db["trips"].append(t)
            audit(db, u, "reys ochildi", "%s (%s)" % (t["code"], t["vehicle"]), self.ip())
            save_db(db)
            return self.send_json(201, trip_view(db, t))

        m = re.fullmatch(r"/api/trips/(\d+)/(load|unload|depart)", path)
        if m and method == "POST":
            u = self.need("sorter")
            if not u:
                return
            h = hub_of_user(db, u)
            t = next((x for x in db["trips"] if x["id"] == int(m.group(1))), None)
            if not t or not h or t["hub"] != h["code"]:
                return self.err(404, "Reys topilmadi")
            if t["status"] != "Yuklanmoqda":
                return self.err(400, "Reys allaqachon jo'natilgan")
            act = m.group(2)
            if act in ("load", "unload"):
                d = self.body()
                code = str(d.get("code") or "").strip().upper()
                b = next((x for x in db["bags"] if x["id"] == d.get("bag_id") or (code and x["code"] == code)), None)
                if not b or b["hub"] != h["code"]:
                    return self.err(404, "Qop topilmadi")
                if act == "unload":
                    if b["id"] in t["bags"]:
                        t["bags"].remove(b["id"])
                else:
                    if b["status"] != "Muhrlangan":
                        return self.err(400, "Faqat muhrlangan qopni yuklash mumkin")
                    if any(b["id"] in x["bags"] for x in db["trips"] if x["id"] != t["id"] and x["status"] == "Yuklanmoqda"):
                        return self.err(400, "Qop boshqa reysga yuklangan")
                    if b["id"] not in t["bags"]:
                        t["bags"].append(b["id"])
                save_db(db)
                return self.send_json(200, trip_view(db, t))
            # depart: reys jo'natiladi — har bir jo'natmaga "Markazdan jo'natildi"
            if not t["bags"]:
                return self.err(400, "Reysga qop yuklanmagan")
            for b in db["bags"]:
                if b["id"] not in t["bags"]:
                    continue
                br = find_branch(db, b["branch"])
                for o in db["orders"]:
                    if o["id"] in b["orders"] and o["status"] not in FINAL:
                        track_add(db, o, "Markazdan jo'natildi", branch_label(br), u["name"],
                                  "Qop %s · Reys %s · %s" % (b["code"], t["code"], t["vehicle"]))
                        o["track"][-1]["hub"] = hub_label(h)
                b.update(status="Jo'natildi", sent_at=now(), trip=t["code"])
            t.update(status="Yo'lda", departed_at=now(), departed_by=u["name"])
            audit(db, u, "reys jo'natildi", "%s: %d qop" % (t["code"], len(t["bags"])), self.ip())
            save_db(db)
            return self.send_json(200, trip_view(db, t))

        # ------ filialga kelayotgan qoplar (operator / menejer) ------
        if method == "GET" and path == "/api/bags/incoming":
            u = self.need("operator", "manager", "admin")
            if not u:
                return
            mine = None if u["role"] == "admin" else (manager_branches(u) if u["role"] == "manager" else [u.get("branch")])
            out = []
            for b in db["bags"]:
                if b["status"] not in ("Jo'natildi", "Qabul qilindi") or (mine is not None and b["branch"] not in mine):
                    continue
                if b["status"] == "Qabul qilindi" and (b.get("received_at") or "") < (datetime.now() - timedelta(days=3)).strftime("%Y-%m-%d"):
                    continue
                t = next((x for x in db["trips"] if b["id"] in x["bags"]), None)
                hub = next((x for x in db["dict"].get("hubs", []) if x["code"] == b["hub"]), None)
                out.append(dict(bag_view(db, b), trip_code=t["code"] if t else "", vehicle=t["vehicle"] if t else "",
                                driver=t.get("driver", "") if t else "", driver_phone=t.get("driver_phone", "") if t else "",
                                hub_label=hub_label(hub)))
            out.sort(key=lambda b: (b["status"] != "Jo'natildi", b.get("sent_at") or ""))
            return self.send_json(200, out)

        # ------ saralash xodimi paneli: o'z markaziga kelayotgan, markazdagi va bugun jo'natilgan jo'natmalar ------
        if method == "GET" and path == "/api/sorter":
            u = self.need("sorter", "admin")
            if not u:
                return
            h = hub_of_user(db, u) if u["role"] == "sorter" else \
                next((x for x in db["dict"].get("hubs", []) if x["code"] == q.get("hub", [""])[0]), None) \
                or (db["dict"].get("hubs") or [None])[0]
            if not h:
                return self.err(400, "Sizga saralash markazi biriktirilmagan. Admin bilan bog'laning")
            lbl, today = hub_label(h), now()[:10]
            recent = (datetime.now() - timedelta(days=3)).strftime("%Y-%m-%d %H:%M")
            incoming, here, sent, accepted_today, stale = [], [], [], 0, 0
            for o in db["orders"]:
                if not via_hub(db, o, h):
                    continue
                tr = order_track(db, o)
                at_hub = [t for t in tr if t["event"] == "Saralash markazida" and t.get("place") == lbl]
                out_ev = [t for t in tr if t["event"] == "Markazdan jo'natildi" and t.get("hub") == lbl]
                if at_hub and at_hub[-1]["time"][:10] == today:
                    accepted_today += 1
                if out_ev and out_ev[-1]["time"][:10] == today:
                    v = order_view(o, db); v["sent_at"] = out_ev[-1]["time"]; v["sent_to"] = out_ev[-1].get("place", "")
                    sent.append(v)
                if o["status"] in FINAL:
                    continue
                ll = last_loc(tr)
                last = ll["event"] if ll else ""
                if at_hub and ll is at_hub[-1]:
                    v = order_view(o, db); v["arrived"] = at_hub[-1]["time"]
                    v["suggest_branch"] = branch_label(pickup_office(db, o))
                    bg = bag_of_order(db, o["id"])
                    v["bag"] = bg["code"] if bg else ""
                    here.append(v)
                elif (o["status"] == "Yo'lda" and last == "Jo'natildi" and not at_hub
                      and o.get("receiver_region") in h.get("regions", [])):
                    # 3 kundan eski "yo'lda" jo'natmalar kelayotganlar ro'yxatini to'ldirib yubormasin — faqat soni
                    if ll["time"] < recent:
                        stale += 1
                        continue
                    v = order_view(o, db); v["sent_from"] = ll["time"]
                    incoming.append(v)
            here.sort(key=lambda x: x["arrived"])
            incoming.sort(key=lambda x: x["sent_from"])
            sent.sort(key=lambda x: x["sent_at"], reverse=True)
            day3 = (datetime.now() - timedelta(days=3)).strftime("%Y-%m-%d")
            bags = [bag_view(db, b) for b in db["bags"] if b["hub"] == h["code"]
                    and (b["status"] in ("Ochiq", "Muhrlangan") or (b.get("sent_at") or "") >= day3)]
            trips = [trip_view(db, t) for t in db["trips"] if t["hub"] == h["code"]
                     and (t["status"] == "Yuklanmoqda" or (t.get("departed_at") or "") >= day3)]
            # Muammolar: markazdan o'tgan jo'natmalardagi ochiq muammo va og'irlik farqlari
            issues = []
            for o in db["orders"]:
                if not via_hub(db, o, h):
                    continue
                wi = o.get("weight_issue")
                open_iss = [x for x in o.get("issues", []) if x["status"] == "Ochiq"]
                if open_iss or (wi and wi.get("status") == "Ochiq"):
                    v = order_view(o, db)
                    issues.append(v)
            issues.sort(key=lambda v: max([x["time"] for x in v.get("issues", [])] + [(v.get("weight_issue") or {}).get("time", "")]), reverse=True)
            vehicles = [{"id": v["id"], "label": vehicle_label(v), "driver": v.get("driver", ""), "capacity_kg": v.get("capacity_kg")}
                        for v in db.get("vehicles", []) if v.get("active", True)]
            return self.send_json(200, {"hub": dict(h, label=lbl), "incoming": incoming, "here": here, "sent": sent,
                                        "accepted_today": accepted_today, "stale": stale, "now": now(),
                                        "bags": bags, "trips": trips, "issues": issues, "vehicles": vehicles,
                                        "issue_types": ISSUE_TYPES})

        # ------ saralash markazlari: har birida hozir turgan jo'natmalar va bugungi oqim ------
        if method == "GET" and path == "/api/hubs":
            u = self.need("admin", "manager", "operator")
            if not u:
                return
            today = now()[:10]
            week = (datetime.now() - timedelta(days=6)).strftime("%Y-%m-%d")
            out = []
            for h in db["dict"].get("hubs", []):
                lbl = hub_label(h)
                here, today_n, week_n = [], 0, 0
                for o in db["orders"]:
                    tr = o.get("track") or []
                    hits = [t for t in tr if t["event"] == "Saralash markazida" and t.get("place") == lbl]
                    if not hits:
                        continue
                    if hits[-1]["time"][:10] == today:
                        today_n += 1
                    if hits[-1]["time"][:10] >= week:
                        week_n += 1
                    # Hozir markazda: oxirgi bosqichi shu markaz va hali yakunlanmagan
                    if o["status"] not in FINAL and last_loc(tr) is hits[-1] and (u["role"] == "admin" or visible(u, o)):
                        v = order_view(o, db)
                        v["arrived"] = hits[-1]["time"]
                        here.append(v)
                here.sort(key=lambda x: x["arrived"])
                out.append(dict(h, label=lbl, here=here, here_count=len(here), today=today_n, week=week_n))
            return self.send_json(200, out)

        # ------ telefon bo'yicha eslab qolingan ism va oxirgi manzil (Yangi qabul uchun) ------
        if method == "GET" and path == "/api/contacts/lookup":
            if not self.need("admin", "operator", "manager", "cashier"):
                return
            ph = norm_phone(q.get("phone", [""])[0])
            if not ph:
                return self.err(400, "Telefon noto'g'ri")
            as_recv = [o for o in db["orders"] if norm_phone(o.get("receiver_phone")) == ph]
            as_send = [o for o in db["orders"] if norm_phone(o.get("sender_phone")) == ph]
            last_r = max(as_recv, key=lambda o: o.get("created", ""), default=None)
            last_s = max(as_send, key=lambda o: o.get("created", ""), default=None)
            c = db["customers"].get(ph) or {}
            # Eng so'nggi yozilgan ism: mijoz kartochkasi, bo'lmasa oxirgi buyurtmadagi ism
            latest = max([x for x in (last_r, last_s) if x], key=lambda o: o.get("created", ""), default=None)
            name = c.get("name") or (latest and (latest.get("receiver_name") if latest is last_r else latest.get("sender_name"))) or ""
            last = None
            if last_r:
                last = {k: last_r.get(k, "") for k in ("receiver_region", "receiver_district", "receiver_branch",
                                                         "address", "code", "created")}
                last["door_delivery"] = bool(last_r.get("door_delivery"))
                last["receiver_phone2"] = last_r.get("receiver_phone2", "")
            return self.send_json(200, {"phone": ph, "found": bool(name or last), "name": name,
                                        "sent": len(as_send), "received": len(as_recv), "last": last})

        if method == "GET" and path == "/api/customers":
            if not self.need("admin", "operator", "manager", "cashier"):
                return
            s = q.get("q", [""])[0].lower().strip()
            items = [c for c in db["customers"].values() if not s or s in c["name"].lower() or s in c["phone"]]
            items.sort(key=lambda c: c.get("last", ""), reverse=True)
            return self.send_json(200, items[:200])

        # ------ kuryerlar ------
        # ------ mashinalar ------
        if path == "/api/vehicles" and method == "GET":
            if not self.need("admin", "operator", "manager"):
                return
            out = []
            for v in db.get("vehicles", []):
                x = dict(v)
                x["open"] = sum(1 for o in db["orders"] if o.get("vehicle_id") == v["id"] and o["status"] not in FINAL)
                out.append(x)
            return self.send_json(200, out)

        m = re.fullmatch(r"/api/vehicles(?:/(\d+))?", path)
        if m and method in ("POST", "PUT"):
            u = self.need("admin")
            if not u:
                return
            d = self.body()
            vs = db.setdefault("vehicles", [])
            if method == "PUT":
                if not m.group(1):
                    return self.err(404, "Topilmadi")
                v = next((x for x in vs if x["id"] == int(m.group(1))), None)
                if not v:
                    return self.err(404, "Mashina topilmadi")
            else:
                v = {"id": max([x["id"] for x in vs] or [0]) + 1, "active": True}
            try:
                v["name"] = clean_text(d.get("name", v.get("name")), "Mashina modeli")
                v["plate"] = clean_text(d.get("plate", v.get("plate")), "Davlat raqami").upper()
                v["driver"] = clean_text(d.get("driver", v.get("driver")), "driver", required=False)
                ph = d.get("phone", v.get("phone")) or ""
                v["phone"] = norm_phone(ph) if ph else ""
                if ph and not v["phone"]:
                    raise ValueError("Telefon raqam noto'g'ri")
                v["capacity_kg"] = max(0, int(float(d.get("capacity_kg", v.get("capacity_kg")) or 0)))
                v["region"] = clean_text(d.get("region", v.get("region")), "region", required=False)
                if "active" in d:
                    v["active"] = bool(d["active"])
            except (ValueError, TypeError) as e:
                return self.err(400, str(e) if isinstance(e, ValueError) and str(e) else "Qiymat noto'g'ri")
            if any(x["plate"] == v["plate"] and x["id"] != v["id"] for x in vs):
                return self.err(400, "Bu davlat raqamli mashina allaqachon bor")
            if method == "POST":
                vs.append(v)
            audit(db, u, "mashina saqlandi", vehicle_label(v), self.ip())
            save_db(db)
            return self.send_json(201 if method == "POST" else 200, v)

        if method == "GET" and path == "/api/couriers":
            if not self.need("admin", "operator", "manager"):
                return
            active = [x for x in db["users"] if x["role"] == "courier" and x.get("active", True)]
            out = []
            for c in active:
                v = public_user(c)
                v["open"] = sum(1 for o in db["orders"] if o.get("courier_id") == c["id"] and o["status"] not in FINAL)
                out.append(v)
            return self.send_json(200, out)

        # ------ statistika ------
        if method == "GET" and path == "/api/stats":
            u = self.need("admin", "manager")
            if not u:
                return
            orders = db["orders"]
            s = {st: sum(1 for o in orders if o["status"] == st) for st in STATUSES}
            s["total"] = len(orders)
            s["revenue"] = money_int(sum(o["price"] for o in orders if o["status"] == "Yetkazildi"))
            s["pending_revenue"] = money_int(sum(o["price"] for o in orders if o["status"] in STATUSES[:2]))
            s["unassigned"] = sum(1 for o in orders if not o.get("courier_id") and o["status"] not in FINAL)
            s["customers"] = len(db["customers"])
            today = datetime.now().date()
            days = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
            s["days"] = [{"date": d, "count": sum(1 for o in orders if o["created"][:10] == d)} for d in days]
            s["couriers"] = [{"name": c["name"],
                              "delivered": sum(1 for o in orders if o.get("courier_id") == c["id"] and o["status"] == "Yetkazildi"),
                              "open": sum(1 for o in orders if o.get("courier_id") == c["id"] and o["status"] not in FINAL)}
                             for c in db["users"] if c["role"] == "courier" and c.get("active", True)]
            return self.send_json(200, s)

        # ------ mijoz pochtasi: telefon bo'yicha unga kelgan / u yuborgan pochtalar va ular qayerda ------
        if method == "GET" and path == "/api/parcels":
            u = self.need("admin", "manager", "operator", "courier")
            if not u:
                return
            digits = re.sub(r"\D", "", q.get("phone", [""])[0])[-9:]
            if len(digits) < 9:
                return self.err(400, "To'liq telefon raqamini kiriting")

            # Telefon raqami qidirilayotgan raqam bilan tugaydimi (oxirgi raqamlar bo'yicha).
            def match(p):
                return re.sub(r"\D", "", str(p or "")).endswith(digits)
            items = []
            for o in db["orders"]:
                role = ("receiver" if match(o.get("receiver_phone")) or match(o.get("receiver_phone2"))
                        else "sender" if match(o.get("sender_phone")) else "")
                if not role:
                    continue
                b = pickup_office(db, o)
                items.append({
                    "id": o["id"], "code": o["code"], "barcode": waybill_number(o), "role": role,
                    "status": o["status"], "created": o["created"],
                    "updated": max([t["time"] for t in order_track(db, o)] + [o["created"]]),
                    "sender_name": o["sender_name"], "sender_phone": o["sender_phone"],
                    "receiver_name": o["receiver_name"], "receiver_phone": o["receiver_phone"],
                    "product": o.get("product", ""), "weight": o.get("weight"), "price": o["price"],
                    "cod": o.get("cod", 0), "from": o.get("sender_branch", ""),
                    "to": ", ".join(x for x in (o.get("receiver_region"), o.get("receiver_district")) if x),
                    "address": o.get("address", ""), "location": parcel_location(db, o),
                    "track": order_track(db, o),
                    "office": {k: b.get(k) for k in ("code", "name", "region", "district", "address", "street",
                                                     "phone", "schedule", "lunch")} if b else None})
            items.sort(key=lambda x: -x["id"])
            cust = next((c for p, c in db["customers"].items() if re.sub(r"\D", "", p).endswith(digits)), None)
            audit(db, u, "mijoz pochtasi qidirildi", "+998 ** *** %s %s (%d ta)" % (digits[-4:-2], digits[-2:], len(items)), self.ip())
            save_db(db)
            return self.send_json(200, {"customer": {"name": cust.get("name", ""), "phone": cust.get("phone", "")} if cust else None,
                                        "items": items})

        # ------ smena kassasini qabul qilish (inkassatsiya) va operator qarzlari ------
        if method == "GET" and path == "/api/handovers":
            u = self.need("cashier", "admin", "manager", "operator")
            if not u:
                return
            names = {b["code"]: b["name"] for b in db["dict"]["branches"]}

            # Smena yozuvining frontendga beriladigan qismi.
            def sh_view(s):
                return {k: s.get(k) for k in ("id", "code", "user", "user_id", "branch", "start", "end", "orders",
                                              "cash_expected", "cash", "handover", "received", "received_at",
                                              "received_by", "shortage")} | {"branch_name": names.get(s.get("branch"), "")}
            shifts = [s for s in db.get("shifts", []) if s.get("handover") in ("pending", "accepted")
                      and debt_visible(db, u, s.get("branch"), s.get("user_id"))]
            debts = [dict(d, remaining=d["amount"] - d.get("paid", 0), branch_name=names.get(d.get("branch"), ""))
                     for d in db.get("cash_debts", []) if debt_visible(db, u, d.get("branch"), d["user_id"])]
            return self.send_json(200, {
                "pending": [sh_view(s) for s in sorted(shifts, key=lambda s: s["end"]) if s["handover"] == "pending"],
                "history": [sh_view(s) for s in sorted(shifts, key=lambda s: s.get("received_at") or "", reverse=True)
                            if s["handover"] == "accepted"][:60],
                "debts": sorted(debts, key=lambda d: (d["status"] != "Ochiq", d["created"]), reverse=False)})

        m = re.fullmatch(r"/api/shifts/(\d+)/accept", path)
        if m and method == "POST":
            u = self.need("cashier", "admin")
            if not u:
                return
            sh = next((s for s in db.get("shifts", []) if s["id"] == int(m.group(1))), None)
            if not sh or sh.get("handover") != "pending":
                return self.err(400, "Bu smena kassasi topshirilmagan yoki allaqachon qabul qilingan")
            try:
                received = money_int(float(self.body().get("received")))
            except (TypeError, ValueError):
                return self.err(400, "Qabul qilingan summani kiriting")
            if received < 0:
                return self.err(400, "Summa noto'g'ri")
            short = max(0, sh["cash_expected"] - received)
            sh.update(handover="accepted", received=received, received_at=now(), received_by=u["name"],
                      received_by_id=u["id"], shortage=short)
            if short:
                debts = db.setdefault("cash_debts", [])
                debts.append({"id": max([x["id"] for x in debts] or [0]) + 1, "user_id": sh["user_id"],
                              "user": sh["user"], "branch": sh.get("branch", ""), "shift_id": sh["id"],
                              "shift_code": sh["code"], "amount": short, "paid": 0, "payments": [],
                              "status": "Ochiq", "created": now(), "cashier": u["name"]})
            audit(db, u, "smena kassasi qabul qilindi",
                  "%s (%s): kutilgan %s, keldi %s%s" % (sh["code"], sh["user"], sh["cash_expected"], received,
                                                        ", KAM %s — operator bloklandi" % short if short else ""), self.ip())
            save_db(db)
            return self.send_json(200, {"shift": sh, "shortage": short})

        m = re.fullmatch(r"/api/debts/(\d+)/pay", path)
        if m and method == "POST":
            u = self.need("cashier", "admin")
            if not u:
                return
            dbt = next((x for x in db.get("cash_debts", []) if x["id"] == int(m.group(1))), None)
            if not dbt or dbt["status"] != "Ochiq":
                return self.err(400, "Qarz topilmadi yoki allaqachon yopilgan")
            rem = dbt["amount"] - dbt.get("paid", 0)
            try:
                amt = money_int(float(self.body().get("amount")))
            except (TypeError, ValueError):
                return self.err(400, "Summani kiriting")
            if not 0 < amt <= rem:
                return self.err(400, "Summa 1 dan %s gacha bo'lishi kerak" % rem)
            dbt["paid"] = dbt.get("paid", 0) + amt
            dbt.setdefault("payments", []).append({"amount": amt, "time": now(), "cashier": u["name"]})
            if dbt["paid"] >= dbt["amount"]:
                dbt.update(status="Yopilgan", closed_at=now())
            audit(db, u, "qarz qabul qilindi", "%s: %s so'm (qoldiq %s)%s" % (
                dbt["user"], amt, dbt["amount"] - dbt["paid"],
                " — blok ochildi" if dbt["status"] == "Yopilgan" and not operator_debt(db, dbt["user_id"]) else ""), self.ip())
            save_db(db)
            return self.send_json(200, dict(dbt, remaining=dbt["amount"] - dbt["paid"],
                                            user_blocked=operator_debt(db, dbt["user_id"]) > 0))

        if method == "GET" and path == "/api/cashier":
            if not self.need("cashier", "admin", "manager"):
                return
            try:
                return self.send_json(200, cashier_data(db, q))
            except ValueError:
                return self.err(400, "Sana noto'g'ri (YYYY-MM-DD)")

        if method == "GET" and path == "/api/dashboard":
            u = self.need()
            if not u:
                return
            try:
                return self.send_json(200, dashboard_data(db, u, q))
            except ValueError:
                return self.err(400, "Sana noto'g'ri (YYYY-MM-DD)")

        if method == "GET" and path == "/api/mystats":
            u = self.need()
            if not u:
                return
            mine = [o for o in db["orders"] if visible(u, o)]
            today_d = datetime.now().date()
            today = today_d.isoformat()
            week = (datetime.now() - timedelta(days=7)).strftime("%Y-%m-%d")
            s = {st: sum(1 for o in mine if o["status"] == st) for st in STATUSES}
            s.update(total=len(mine),
                     today=sum(1 for o in mine if o["created"][:10] == today),
                     week=sum(1 for o in mine if o["created"][:10] >= week),
                     today_sum=money_int(sum(o["price"] for o in mine if o["created"][:10] == today)))
            days = [(today_d - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
            s["days"] = [{"date": d, "count": sum(1 for o in mine if o["created"][:10] == d)} for d in days]
            recent = sorted(mine, key=lambda o: -o["id"])[:8]
            s["recent"] = [{"code": o["code"], "receiver_name": o["receiver_name"],
                            "receiver_phone": o.get("receiver_phone", ""), "status": o["status"],
                            "price": o["price"], "address": o.get("address", "")} for o in recent]
            if u["role"] == "courier":
                active = [o for o in mine if o["status"] not in FINAL]
                s["today_list"] = [{"code": o["code"], "receiver_name": o["receiver_name"],
                                    "receiver_phone": o.get("receiver_phone", ""),
                                    "address": o.get("address", ""), "status": o["status"],
                                    "cod": o.get("cod", 0)} for o in active][:15]
            if u["role"] == "cashier":
                pend = [o for o in db["orders"] if o.get("cod") and not o.get("cod_paid_out")]
                s["cod_pending_count"] = len(pend)
                s["cod_pending_sum"] = money_int(sum(o.get("cod_collected", 0) for o in pend))
            return self.send_json(200, s)

        # ------ QADOQLASH SO'ROVLARI (operator -> taminot) ------
        if method == "GET" and path == "/api/supply/catalog":
            u = self.need()
            if not u:
                return
            # Qadoqlash turlari + joriy ofis qoldig'i (demo uchun bo'sh)
            return self.send_json(200, {
                "catalog": db["dict"].get("packaging", DEFAULT_PACKAGING),
                "stock": db.get("supply_stock", {}).get(u.get("branch", ""), {}),
            })

        if method == "GET" and path == "/api/supply/requests":
            u = self.need("operator", "admin", "manager", "taminot")
            if not u:
                return
            lst = db.get("supply_requests", [])
            if u["role"] in ("operator", "manager"):
                bs = set(manager_branches(u)) if u["role"] == "manager" else {u.get("branch", "")}
                lst = [r for r in lst if r.get("branch") in bs or r.get("by_id") == u["id"]]
            st_filter = q.get("status", [""])[0]
            if st_filter:
                lst = [r for r in lst if r.get("status") == st_filter]
            return self.send_json(200, list(reversed(lst))[:200])

        if method == "POST" and path == "/api/supply/requests":
            # Menejer so'rov YOZA OLMAYDI (faqat ko'radi) — ustav bo'yicha
            u = self.need("operator")
            if not u:
                return
            st_ = shift_state(db, u)
            if not st_["open"]:
                return self.err(400, "Avval smena oching")
            d = self.body()
            items = d.get("items") or []
            # Validate items: [{type, size, qty}]
            clean_items = []
            for it in items[:50]:
                try:
                    qty = int(it.get("qty") or 0)
                except (TypeError, ValueError):
                    continue
                if qty < 1 or qty > 10000:
                    continue
                t = clean_text(it.get("type"), "type", False)
                s = clean_text(it.get("size"), "size", False)
                if not t:
                    continue
                clean_items.append({"type": t, "size": s, "qty": qty,
                                    "qty_approved": 0, "qty_delivered": 0})
            if not clean_items:
                return self.err(400, "Kamida bitta qadoqlash tanlang (miqdor > 0)")
            lst = db.setdefault("supply_requests", [])
            rid = (lst[-1]["id"] + 1) if lst else 1
            rec = {
                "id": rid, "code": "Q-%05d" % rid,
                "branch": u.get("branch", ""),
                "by_id": u["id"], "by_name": u["name"], "by_role": u["role"],
                "status": SUPPLY_STATUSES[0],
                "created": now(), "updated": now(),
                "items": clean_items,
                "note": clean_text(d.get("note"), "note", False),
                "history": [{"status": SUPPLY_STATUSES[0], "time": now(), "by": u["name"]}],
            }
            lst.append(rec)
            audit(db, u, "qadoqlash so'rovi", "%s: %d tur" % (rec["code"], len(clean_items)), self.ip())
            save_db(db)
            return self.send_json(201, rec)

        m = re.fullmatch(r"/api/supply/requests/(\d+)", path)
        if m:
            u = self.need("admin", "taminot", "operator", "manager")
            if not u:
                return
            rid = int(m.group(1))
            lst = db.get("supply_requests", [])
            r = next((x for x in lst if x["id"] == rid), None)
            if not r:
                return self.err(404, "So'rov topilmadi")

            if method == "GET":
                return self.send_json(200, r)

            if method == "PUT":
                d = self.body()
                new_st = d.get("status")
                if new_st not in SUPPLY_STATUSES:
                    return self.err(400, "Holat noto'g'ri")
                # Operator faqat o'z so'rovini bekor qilishi mumkin
                if u["role"] == "operator":
                    if r["by_id"] != u["id"]:
                        return self.err(403, "O'z so'rovingiz emas")
                    if new_st != "Bekor qilindi":
                        return self.err(403, "Faqat bekor qila olasiz")
                    if r["status"] in ("Yo'lda", "Yetkazildi"):
                        return self.err(400, "Allaqachon jo'natilgan")
                # Menejer so'rovni o'zgartira olmaydi, faqat ko'radi
                if u["role"] == "manager":
                    return self.err(403, "Menejer so'rovni o'zgartira olmaydi")
                # Ta'minotchi approve va delivery qiladi
                if u["role"] == "taminot":
                    # Items miqdorlarini ham yangilaydi (qty_approved / qty_delivered)
                    if new_st == "Qabul qilindi":
                        approved = d.get("approved") or {}
                        for i, it in enumerate(r["items"]):
                            if str(i) in approved:
                                try:
                                    it["qty_approved"] = max(0, min(int(approved[str(i)]), it["qty"]))
                                except (TypeError, ValueError):
                                    it["qty_approved"] = it["qty"]
                            else:
                                it["qty_approved"] = it["qty"]
                    elif new_st == "Yetkazildi":
                        for it in r["items"]:
                            it["qty_delivered"] = it.get("qty_approved", it["qty"])
                reason = clean_text(d.get("note"), "note", False)
                r["status"] = new_st
                r["updated"] = now()
                r.setdefault("history", []).append({"status": new_st, "time": now(), "by": u["name"], "note": reason})
                audit(db, u, "qadoqlash so'rovi: " + new_st, r["code"], self.ip())
                save_db(db)
                return self.send_json(200, r)

        # ------ audit ------
        if method == "GET" and path == "/api/audit":
            if not self.need("admin"):
                return
            lim = max(1, min(int(q.get("limit", ["1000"])[0] or 1000), 1000))
            names = {x["username"]: x["name"] for x in db["users"]}
            out = []
            for a in reversed(db.get("audit", [])[-lim:]):
                x = dict(a, name=names.get(a["user"], a["user"]),
                         role_label=ROLE_LABELS.get(a["role"], a["role"]), group=audit_group(a["action"]))
                out.append(x)
            return self.send_json(200, out)

        # ------ bildirishnomalar (feed) ------
        if method == "GET" and path == "/api/feed":
            u = self.need()
            if not u:
                return
            ev = []
            for o in db["orders"]:
                if not visible(u, o):
                    continue
                for h in o["history"][-3:]:
                    first = h is o["history"][0]
                    k = ("order-new" if first else "delivered" if h["status"] == "Yetkazildi"
                         else "cancel" if h["status"] == "Bekor qilindi" else "order-way" if h["status"] == "Yo'lda" else "order")
                    txt = ("Yangi buyurtma %s qabul qilindi" % o["code"]) if first else "Buyurtma %s: %s" % (o["code"], h["status"].lower())
                    ev.append({"time": h["time"], "kind": k, "group": "Jo'natmalar", "text": txt, "code": o["code"],
                               "by": h.get("by", ""), "who": "%s, %s" % (o["receiver_name"], o.get("receiver_region") or o.get("address", ""))})
                # Oraliq harakat bosqichlari (saralash, filialga keldi, kuryerga berildi)
                for t in (o.get("track") or [])[-3:]:
                    if t["event"] in FEED_TRACK_EVENTS:
                        ev.append({"time": t["time"], "kind": "order-way", "group": "Jo'natmalar",
                                   "text": "Buyurtma %s: %s%s" % (o["code"], t["event"].lower(),
                                                                (" — " + t["place"]) if t.get("place") else ""),
                                   "code": o["code"], "by": t.get("by", ""),
                                   "who": "%s, %s" % (o["receiver_name"], o.get("receiver_region") or o.get("address", ""))})
            # Qadoqlash so'rovlari voqealari
            for r in db.get("supply_requests", []):
                # Operator: faqat o'z so'rovlari. Menejer: faqat o'z filiallari. Admin/taminot: hammasi
                if u["role"] == "operator" and r["by_id"] != u["id"]:
                    continue
                if u["role"] == "manager":
                    mbs = manager_branches(u)
                    if mbs and r.get("branch") not in mbs:
                        continue
                if u["role"] in ("courier", "cashier", "customer", "sorter"):
                    continue
                for h in r.get("history", [])[-3:]:
                    st = h["status"]
                    if st == "Qabul qilindi":
                        kind = "supply-ok"
                        summary = ""
                        # Qancha kam berilganini hisoblash
                        short = []
                        for it in r["items"]:
                            if it.get("qty_approved") is not None and it["qty_approved"] < it["qty"]:
                                short.append("%s %s: %d/%d" % (it["type"], it["size"], it["qty_approved"], it["qty"]))
                        if short:
                            summary = " (kam: " + ", ".join(short[:3]) + ")"
                        txt = "Qadoqlash %s qabul qilindi%s" % (r["code"], summary)
                        if h.get("note"):
                            txt += " · Izoh: " + h["note"]
                    elif st == "Yetkazildi":
                        kind = "supply-delivered"
                        delivered_total = sum(it.get("qty_delivered", 0) for it in r["items"])
                        asked_total = sum(it["qty"] for it in r["items"])
                        txt = "Qadoqlash %s yetkazildi: %d/%d dona" % (r["code"], delivered_total, asked_total)
                        if delivered_total < asked_total:
                            txt += " (qisman)"
                        if h.get("note"):
                            txt += " · Izoh: " + h["note"]
                    elif st == "Yo'lda":
                        kind = "supply-way"
                        txt = "Qadoqlash %s yo'lda" % r["code"]
                    elif st == "Bekor qilindi":
                        kind = "supply-cancel"
                        txt = "Qadoqlash %s bekor qilindi" % r["code"]
                    elif st == "Yuborildi":
                        if u["role"] in ("admin", "taminot"):
                            kind = "supply-new"
                            txt = "Yangi qadoqlash so'rovi %s (%s)" % (r["code"], r["by_name"])
                        else:
                            continue
                    else:
                        continue
                    ev.append({"time": h["time"], "kind": kind, "group": "Qadoqlash", "text": txt, "code": r["code"],
                               "by": h.get("by", ""), "who": "%s, filial %s" % (r.get("by_name", ""), r.get("branch", ""))})
            # Smena kamomadi (kassa to'liq emas) — operatorning o'ziga va o'sha filial menejeriga ko'rinadi
            for sh in db.get("shifts", []):
                if sh.get("status") != "Yopilgan":
                    continue
                diff = sh.get("diff", 0) or 0
                if diff >= 0:
                    continue  # faqat kamomad haqida ogohlantiramiz, ortiqcha bo'lsa jim
                branch = sh.get("branch", "")
                show = False
                if u["role"] == "admin":
                    show = True
                elif u["role"] == "operator" and sh.get("user_id") == u["id"]:
                    show = True
                elif u["role"] == "manager":
                    mbs = manager_branches(u)
                    show = (not mbs) or (branch in mbs)
                if not show:
                    continue
                amount = money_int(abs(diff))
                if u["role"] == "operator":
                    txt = "Sizning smenangizda (%s) kassa kamomadi: %s so'm" % (sh["code"], amount)
                else:
                    branch_name = ""
                    bobj = find_branch(db, branch)
                    if bobj:
                        branch_name = " — %s" % bobj["name"]
                    txt = "%s operator %s so'm kam topshirdi (smena %s%s)" % (
                        sh.get("user", "?"), amount, sh["code"], branch_name)
                ev.append({"time": sh.get("end") or sh.get("start") or now(), "kind": "shift-shortage",
                           "group": "Smena", "text": txt, "code": sh["code"], "by": sh.get("user", ""), "who": ""})
            for dbt in db.get("cash_debts", []):
                if not debt_visible(db, u, dbt.get("branch"), dbt["user_id"]):
                    continue
                amount = "{:,}".format(dbt["amount"]).replace(",", " ")
                ev.append({"time": dbt["created"], "kind": "debt-open", "group": "Smena", "code": dbt["shift_code"],
                           "by": dbt.get("cashier", ""), "who": "filial %s" % dbt.get("branch", ""),
                           "text": "%s kassaga %s so'm kam topshirdi. Qarz to'lanmaguncha jo'natma qabul qila olmaydi"
                                   % (dbt["user"], amount)})
                if dbt["status"] == "Yopilgan":
                    last = (dbt.get("payments") or [{}])[-1]
                    ev.append({"time": dbt.get("closed_at") or dbt["created"], "kind": "debt-paid", "group": "Smena",
                               "code": dbt["shift_code"], "by": last.get("cashier", ""), "who": "filial %s" % dbt.get("branch", ""),
                               "text": "%s %s so'm qarzini to'ladi. Blok ochildi" % (dbt["user"], amount)})
            ev.sort(key=lambda e: e["time"], reverse=True)
            return self.send_json(200, ev[:300])

        self.err(404, "Topilmadi")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    bind = os.environ.get("BIND", "0.0.0.0")
    print("TezExpress ishga tushdi: http://localhost:%d  (ma'lumotlar: %s, fayllar: %s)" % (port, STORE.kind, OBJECTS.kind))
    cloud.log_json("startup", version=VERSION, storage=STORE.kind, objects=OBJECTS.kind, port=port)
    ThreadingHTTPServer((bind, port), Handler).serve_forever()
