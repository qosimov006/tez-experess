"""Demo (namunaviy) jo'natmalar: so'nggi N kunning har biriga, bugunni ham qo'shib.

Server muhit o'zgaruvchilari bilan, xizmat TO'XTATILGAN holda ishga tushiring:
  python3 seed_demo.py [kunlar=120]

Qayta ishga tushirish xavfsiz: har kun uchun maqsadli son bor, faqat yetishmagani qo'shiladi.
Qo'shilgan buyurtmalar "demo": true bilan belgilanadi.
"""
import math
import os
import random
import sys
import time
from datetime import datetime, timedelta

if hasattr(time, "tzset"):  # faqat Linux: Windows "Asia/Tashkent" ni tushunmay UTC ga o'tib ketadi
    os.environ.setdefault("TZ", "Asia/Tashkent")
    time.tzset()

import cloud
import storage

MALE = ["Aziz", "Jasur", "Sardor", "Bobur", "Otabek", "Sherzod", "Jamshid", "Akmal", "Rustam", "Ulug'bek"]
FEMALE = ["Dilnoza", "Malika", "Nigora", "Gulnora", "Feruza", "Madina", "Zarina", "Shahnoza", "Kamola", "Sevara"]
LAST = ["Karimov", "Rahimov", "Toshev", "Yusupov", "Aliyev", "Nazarov", "Islomov", "Qodirov",
        "Ergashev", "Saidov", "Xolmatov", "Abdullayev", "Mirzayev", "Sobirov", "Tursunov"]


# Tasodifiy o'zbekcha ism-familiya.
def person(rng):
    if rng.random() < 0.5:
        return "%s %s" % (rng.choice(MALE), rng.choice(LAST))
    return "%s %sa" % (rng.choice(FEMALE), rng.choice(LAST))
STREETS = ["Amir Temur", "Mustaqillik", "Navoiy", "Bobur", "Istiqlol", "Do'stlik", "Bunyodkor", "Mirzo Ulug'bek"]
CANCEL = ["Qabul qiluvchi rad etdi", "Manzil noto'g'ri", "Yuboruvchi bekor qildi"]


# Sanani bazadagi formatga keltiradi.
def fmt(dt):
    return dt.strftime("%Y-%m-%d %H:%M")


# Demo buyurtma narxini tarif bo'yicha hisoblaydi (server.compute_quote ning soddalashgan nusxasi).
def quote(db, region, weight, category, package):
    t = db["settings"]
    reg = t.get("region_prices", {}).get(region)
    base = reg["price"] if reg else t["base"]
    pct = next((c["pct"] for c in t.get("categories", []) if c["name"] == category), 0)
    tariff = math.ceil((base + t["per_kg"] * max(0, weight - t["free_kg"])) * (1 + pct / 100.0) / t["round_to"] - 1e-9) * t["round_to"]
    pkg = 0
    if package:
        ptype, size = package.split(" - ", 1)
        g = next((g for g in db["dict"].get("packaging", []) if g["type"] == ptype), None)
        pkg = next((s["price"] for s in (g or {}).get("sizes", []) if s["size"] == size), 0)
    net = tariff + pkg
    return net + int(math.floor(net * t["vat"] / 100 + 0.5))


# Bitta tasodifiy demo buyurtma yaratadi (yuboruvchi, oluvchi, holat, kuryer, narx).
def make_order(db, rng, oid, created, now, op=None, branch=None):
    ops = [u for u in db["users"] if u["role"] == "operator" and u.get("active", True)]
    couriers = [u for u in db["users"] if u["role"] == "courier" and u.get("active", True)]
    branches = {b["code"]: b for b in db["dict"]["branches"]}
    op = op or rng.choice(ops)
    br = branches.get(branch or op.get("branch")) or rng.choice(list(branches.values()))
    regions = list(db["settings"]["region_prices"])
    region = rng.choice(regions[:4] * 3 + regions)  # Toshkent atrofi ko'proq
    district = rng.choice(db["dict"]["regions"].get(region) or [""])
    cats = [c["name"] for c in db["settings"].get("categories", [])] or [""]
    category = rng.choices(cats, weights=[4, 3, 2, 1] if len(cats) == 4 else None)[0]
    pk = rng.choice([g for g in db["dict"].get("packaging", []) if g["type"] in ("Tez Paket", "Tez Qutisi")] or [None])
    package = "%s - %s" % (pk["type"], rng.choice(pk["sizes"])["size"]) if pk and rng.random() < 0.6 else ""
    weight = round(rng.choice([0.3, 0.5, 1, 1.5, 2, 3, 5, 8, 12]) * rng.uniform(0.8, 1.2), 1)
    sender, receiver = person(rng), person(rng)
    sp, rp = ("+99890%07d" % rng.randrange(10 ** 7), "+99891%07d" % rng.randrange(10 ** 7))
    address = "%s, %s ko'chasi %d-uy" % (district or region, rng.choice(STREETS), rng.randint(1, 120))
    courier = rng.choice(couriers) if couriers else None
    vehicles = [v for v in db.get("vehicles", []) if v.get("active", True)]
    veh = rng.choice(vehicles) if vehicles and rng.random() < 0.7 else None

    age = (now.date() - created.date()).days
    r = rng.random()
    if age >= 3:
        status = "Yetkazildi" if r < 0.85 else "Bekor qilindi" if r < 0.9 else "Yo'lda"
    elif age >= 1:
        status = "Yetkazildi" if r < 0.5 else "Yo'lda" if r < 0.85 else "Qabul qilindi"
    else:
        status = "Qabul qilindi" if r < 0.6 else "Yo'lda"

    hist = [{"status": "Qabul qilindi", "time": fmt(created), "by": op["name"]}]
    t = created
    if status in ("Yo'lda", "Yetkazildi"):
        t = min(now, created + timedelta(hours=rng.randint(1, 5)))
        hist.append({"status": "Yo'lda", "time": fmt(t), "by": courier["name"] if courier else op["name"]})
    if status == "Yetkazildi":
        t = min(now, t + timedelta(hours=rng.randint(4, 40)))
        hist.append({"status": "Yetkazildi", "time": fmt(t), "by": courier["name"] if courier else op["name"]})
    reason = ""
    if status == "Bekor qilindi":
        reason = rng.choice(CANCEL)
        hist.append({"status": "Bekor qilindi", "time": fmt(created + timedelta(hours=rng.randint(2, 30))),
                     "by": op["name"], "note": reason})

    o = {"sender_name": sender, "sender_phone": sp, "receiver_name": receiver, "receiver_phone": rp,
         "product": rng.choice(db["dict"].get("contents") or ["Boshqa"]),
         "sender_region": br.get("region", ""), "sender_district": br.get("district", ""),
         "sender_branch": "%s - %s" % (br["code"], br["name"]),
         "receiver_region": region, "receiver_district": district, "address": address,
         "category": category, "package": package, "weight": weight, "quantity": 1,
         "length": 0, "width": 0, "height": 0, "volume_cm3": 0, "extra_service": 0, "door_delivery": False,
         "price": float(quote(db, region, weight, category, package)), "payer": "Yuboruvchi",
         "payment_type": rng.choice(["Naqd", "Naqd", "Karta"]), "cod": 0, "note": "",
         "id": oid, "code": "TEZ-%05d" % oid, "status": status, "courier_id": courier["id"] if courier else None,
         "cancel_reason": reason, "created": fmt(created), "created_by": op["name"], "created_by_id": op["id"],
         "pickup_code": "%04d" % rng.randrange(10000), "history": hist, "demo": True}
    if veh:
        o["vehicle_id"], o["vehicle"] = veh["id"], "%s · %s" % (veh["name"], veh["plate"])
    for name, phone, addr in ((sender, sp, ""), (receiver, rp, address)):
        c = db["customers"].setdefault(phone, {"phone": phone, "name": name, "address": addr, "orders": 0,
                                               "created": fmt(created), "balance": 0, "ledger": []})
        c["orders"] = c.get("orders", 0) + 1
        c["last"] = fmt(created)
    return o


def seed_cod(db, now):
    """Demo jo'natmalarning ~30% iga COD: yetkazilganida kuryer yig'gan, 3 kundan eskisi yuboruvchiga to'langan."""
    cashier = next((u["name"] for u in db["users"] if u["role"] == "cashier"), "Kassir")
    couriers = {u["id"]: u["name"] for u in db["users"] if u["role"] == "courier"}
    n = 0
    for o in db["orders"]:
        if not o.get("demo") or "cod_seeded" in o:
            continue
        o["cod_seeded"] = True
        rng = random.Random("cod-%d" % o["id"])
        if rng.random() > 0.3 or o["status"] == "Bekor qilindi":
            continue
        o["cod"] = rng.choice([50, 80, 120, 150, 200, 250, 350, 450, 600, 800, 1200, 1500]) * 1000
        o["payment_type"] = "Naqd"
        n += 1
        done = next((h["time"] for h in o["history"] if h["status"] == "Yetkazildi"), None)
        if not done:
            continue
        o["cod_collected"] = o["cod"]
        o["cod_collected_at"] = done
        o["cod_collected_by"] = couriers.get(o.get("courier_id"), "Kuryer")
        paid = datetime.strptime(done, "%Y-%m-%d %H:%M") + timedelta(days=rng.randint(1, 3), hours=rng.randint(0, 5))
        if paid < now - timedelta(hours=2):
            o["cod_paid_out"] = True
            o["cod_paid_out_at"] = fmt(paid)
            o["cod_paid_out_by"] = cashier
    return n


def seed_handovers(db, now):
    """Smena kassalari: 14 kunlik qabul tarixi, kutilayotgan 3 ta topshiriq va qarzlar (bir marta)."""
    shifts = db.setdefault("shifts", [])
    if any(s.get("demo") for s in shifts):
        return 0
    debts = db.setdefault("cash_debts", [])
    cashier = next((u for u in db["users"] if u["role"] == "cashier"), {"id": 0, "name": "Kassir"})
    ops = {u["username"]: u for u in db["users"] if u["role"] == "operator" and u.get("active", True)}
    # Menejerlarga biriktirilgan filiallar: qarz xabari o'sha filial menejeriga borishi ko'rinsin
    branches = [b for u in db["users"] if u["role"] == "manager" for b in (u.get("branches") or [])] \
        or [b["code"] for b in db["dict"]["branches"]]
    rng = random.Random("handovers")
    nid = [max([s["id"] for s in shifts] or [0])]

    # Operatorga bitta yopilgan smena qo'shadi (kassa topshirig'i bilan).
    def add_shift(op, day, expected, handover, received=None, recv_at=None):
        nid[0] += 1
        start = datetime.combine(day, datetime.min.time()) + timedelta(hours=9, minutes=rng.randint(0, 30))
        end = start + timedelta(hours=rng.randint(8, 10))
        branch = op.get("branch") or branches[sum(map(ord, op["username"])) % len(branches)]
        s = {"id": nid[0], "code": "S-%05d" % nid[0], "user_id": op["id"], "user": op["name"], "branch": branch,
             "start": fmt(start), "end": fmt(end), "status": "Yopilgan", "orders": rng.randint(6, 25),
             "sum": expected + rng.randint(0, 8) * 50000, "by_payment": {"Naqd": expected},
             "cash_expected": expected, "cash": expected, "diff": 0, "note": "", "codes": [],
             "handover": handover, "demo": True}
        if handover == "accepted":
            s.update(received=received, received_at=fmt(recv_at or end + timedelta(minutes=40)),
                     received_by=cashier["name"], received_by_id=cashier["id"], shortage=max(0, expected - received))
        shifts.append(s)
        return s

    names = [n for n in ("operator", "Zikirilo", "dilshoda", "gulbahor", "nurbek", "komil", "shavkat") if n in ops]
    for i in range(14, 1, -1):
        day = (now - timedelta(days=i)).date()
        for n in rng.sample(names, k=min(3, len(names))):
            exp = rng.randint(6, 50) * 50000
            short = 0 if n != "komil" or i != 9 else 80000
            add_shift(ops[n], day, exp, "accepted", exp - short)
            if short:
                debts.append({"id": len(debts) + 1, "user_id": ops[n]["id"], "user": ops[n]["name"],
                              "branch": shifts[-1]["branch"], "shift_id": shifts[-1]["id"],
                              "shift_code": shifts[-1]["code"], "amount": short, "paid": short,
                              "payments": [{"amount": short, "time": fmt(now - timedelta(days=i - 1)), "cashier": cashier["name"]}],
                              "status": "Yopilgan", "created": shifts[-1]["received_at"],
                              "closed_at": fmt(now - timedelta(days=i - 1)), "cashier": cashier["name"], "demo": True})
    yesterday = (now - timedelta(days=1)).date()
    for n in ("dilshoda", "gulbahor", "nurbek"):
        if n in ops:
            add_shift(ops[n], yesterday, rng.randint(10, 40) * 50000, "pending")
    if "shavkat" in ops:
        s = add_shift(ops["shavkat"], (now - timedelta(days=2)).date(), 1450000, "accepted", 1300000)
        s["branch"] = branches[1 % len(branches)]
        debts.append({"id": len(debts) + 1, "user_id": s["user_id"], "user": s["user"], "branch": s["branch"],
                      "shift_id": s["id"], "shift_code": s["code"], "amount": 150000, "paid": 50000,
                      "payments": [{"amount": 50000, "time": fmt(now - timedelta(days=1, hours=3)), "cashier": cashier["name"]}],
                      "status": "Ochiq", "created": s["received_at"], "cashier": cashier["name"], "demo": True})
    return nid[0]


def seed_operator_shifts(db, now, min_closed=5, days=10):
    """Smenalari kam operatorlarga: so'nggi kunlarda jo'natmali smenalar tarixi; ochiq bo'sh smenaga — bugungi jo'natmalar."""
    shifts = db.setdefault("shifts", [])
    cashier = next((u for u in db["users"] if u["role"] == "cashier"), {"id": 0, "name": "Kassir"})
    branch_codes = [b["code"] for b in db["dict"]["branches"]]
    added_orders = 0

    # Smena vaqtiga to'g'ri keladigan n ta buyurtma qo'shadi.
    def add_orders(op, branch, start, end, rng, n):
        nonlocal added_orders
        made = []
        span = max(1, int((end - start).total_seconds() // 60) - 10)
        for k in range(n):
            created = start + timedelta(minutes=5 + rng.randrange(span))
            oid = db["next_order"]
            db["next_order"] += 1
            o = make_order(db, rng, oid, created, now, op=op, branch=branch)
            db["orders"].append(o)
            made.append(o)
            added_orders += 1
        return made

    for op in [u for u in db["users"] if u["role"] == "operator" and u.get("active", True)]:
        mine = [s for s in shifts if s.get("user_id") == op["id"]]
        rng = random.Random("opshift-%s" % op["username"])
        branch = next((s.get("branch") for s in reversed(mine) if s.get("branch")), None) \
            or op.get("branch") or branch_codes[sum(map(ord, op["username"])) % len(branch_codes)]
        closed = [s for s in mine if s.get("status") == "Yopilgan"]
        if len(closed) < min_closed and not any(s.get("demo_op") for s in mine):
            for i in range(days, 0, -1):
                day = (now - timedelta(days=i)).date()
                if day.weekday() == 6:  # yakshanba dam olish
                    continue
                start = datetime.combine(day, datetime.min.time()) + timedelta(hours=9, minutes=rng.randint(0, 25))
                end = start + timedelta(hours=rng.randint(8, 10), minutes=rng.randint(0, 40))
                made = add_orders(op, branch, start, end, rng, rng.randint(6, 16))
                live = [o for o in made if o["status"] != "Bekor qilindi"]
                by = {}
                for o in live:
                    by[o["payment_type"]] = by.get(o["payment_type"], 0) + o["price"]
                cash = int(by.get("Naqd", 0))
                short = 30000 if rng.random() < 0.12 else 0
                sid = max([s["id"] for s in shifts] or [0]) + 1
                shifts.append({"id": sid, "code": "S-%05d" % sid, "user_id": op["id"], "user": op["name"],
                               "branch": branch, "start": fmt(start), "end": fmt(end), "status": "Yopilgan",
                               "orders": len(live), "sum": int(sum(o["price"] for o in live)),
                               "by_payment": {k: int(v) for k, v in by.items()}, "cash_expected": cash, "cash": cash,
                               "diff": 0, "note": "", "codes": [o["code"] for o in made],
                               "handover": "accepted" if cash else "none", "received": cash - short,
                               "received_at": fmt(end + timedelta(minutes=rng.randint(20, 60))),
                               "received_by": cashier["name"], "received_by_id": cashier["id"], "shortage": short,
                               "demo": True, "demo_op": True})
                if short:
                    debts = db.setdefault("cash_debts", [])
                    debts.append({"id": max([d["id"] for d in debts] or [0]) + 1, "user_id": op["id"],
                                  "user": op["name"], "branch": branch, "shift_id": sid, "shift_code": "S-%05d" % sid,
                                  "amount": short, "paid": short, "status": "Yopilgan",
                                  "payments": [{"amount": short, "time": fmt(end + timedelta(days=1)), "cashier": cashier["name"]}],
                                  "created": fmt(end + timedelta(minutes=40)), "closed_at": fmt(end + timedelta(days=1)),
                                  "cashier": cashier["name"], "demo": True})
        cur = next((s for s in mine if s.get("status") == "Ochiq"), None)
        if cur and cur["start"][:10] == now.strftime("%Y-%m-%d") and not cur.get("demo_filled"):
            has = any(o.get("created_by_id") == op["id"] and o["created"] >= cur["start"] for o in db["orders"])
            start = datetime.strptime(cur["start"], "%Y-%m-%d %H:%M")
            if not has and now - start > timedelta(minutes=30):
                add_orders(op, cur.get("branch") or branch, start, now - timedelta(minutes=5), rng, rng.randint(4, 8))
                cur["demo_filled"] = True
    return added_orders


# Demo ma'lumotlarni qo'shadi: kunlik buyurtmalar, operator smenalari, COD, kassa topshiriqlari.
# Saralash markazi xodimi profili (Toshkent markazi, S01). Bor bo'lsa qayta yaratilmaydi.
# Parol server.py dagi scrypt_pw bilan bir xil usulda xeshlanadi.
def seed_sorter(db):
    if any(u["role"] == "sorter" for u in db["users"]):
        return None
    import hashlib, secrets
    salt = secrets.token_hex(8)
    pw = "saralash123"
    uid = db.get("next_user") or (max(u["id"] for u in db["users"]) + 1)
    db["next_user"] = uid + 1
    u = {"id": uid, "username": "saralash", "salt": salt,
         "password": "s1$" + hashlib.scrypt(pw.encode(), salt=salt.encode(), n=2 ** 14, r=8, p=1, dklen=32).hex(),
         "role": "sorter", "name": "Bekzod Saralashev", "phone": "+998901230045", "active": True,
         "created": datetime.now().strftime("%Y-%m-%d %H:%M"), "branch": "", "branches": [],
         "hub": "S01", "temp_password": pw}
    db["users"].append(u)
    return u


# server.py dagi DEFAULT_HUBS ro'yxatini o'qiydi (server.py ni import qilmasdan — u import qilinganda bazaga ulanadi).
def default_hubs():
    import ast
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "server.py"), encoding="utf-8").read()
    for node in ast.parse(src).body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "DEFAULT_HUBS":
            return ast.literal_eval(node.value)
    return []


# Demo jo'natmalarga to'liq harakat tarixini yozadi: qabul → jo'natildi → saralash → filialga keldi → (kuryer) → yetkazildi.
# Faqat "demo" belgili va hali harakat tarixi yo'q buyurtmalarga; qayta ishga tushirish xavfsiz.
def seed_tracks(db, now):
    branches = [b for b in db["dict"]["branches"] if b.get("active", True)]
    by_code = {b["code"]: b for b in branches}
    couriers = {u["id"]: u["name"] for u in db["users"] if u["role"] == "courier"}
    label = lambda b: "%s - %s" % (b["code"], b["name"]) if b else ""
    # Filialga kelgan jo'natmani o'sha filial operatori qabul qiladi
    branch_ops = {}
    for u in db["users"]:
        if u["role"] == "operator" and u.get("branch"):
            branch_ops.setdefault(u["branch"], u["name"])

    def office(o):
        m = (o.get("receiver_branch") or "").split(" ")[0]
        return (by_code.get(m)
                or next((b for b in branches if b.get("district") and b["district"] == o.get("receiver_district")), None)
                or next((b for b in branches if b.get("region") == o.get("receiver_region")), None))

    if not db["dict"].get("hubs"):
        db["dict"]["hubs"] = default_hubs()
    hubs = db["dict"]["hubs"]

    # Jo'natma boradigan viloyatni saralaydigan markaz ("S02 - Samarqand saralash markazi")
    def hub_of(region):
        h = next((x for x in hubs if region in x.get("regions", [])), hubs[0] if hubs else None)
        return "%s - %s" % (h["code"], h["name"]) if h else "Saralash markazi"

    sorters = {u.get("hub"): u["name"] for u in db["users"] if u["role"] == "sorter"}

    # Markaz xodimi ismi: shu markazga biriktirilgan saralash xodimi bo'lsa — uning ismi
    def sorter_name(hub_lbl):
        return sorters.get(hub_lbl.split(" ")[0], "Saralash xodimi")

    n = 0
    for o in db["orders"]:
        # Avvalgi versiyada hammasi "Toshkent saralash markazi" deb yozilgan — to'g'ri markazga almashtiramiz
        if o.get("demo") and o.get("track"):
            for t in o["track"]:
                if t["event"] == "Saralash markazida" and t.get("place") == "Toshkent saralash markazi":
                    t["place"] = hub_of(o.get("receiver_region"))
                    t["by"] = "Saralash xodimi"
            # Saralash va filialga kelish orasiga "Markazdan jo'natildi" bosqichi (bo'lmasa qo'shiladi)
            tr = o["track"]
            for i in range(len(tr) - 1):
                if (tr[i]["event"] == "Saralash markazida" and tr[i + 1]["event"] == "Filialga yetib keldi"
                        and tr[i].get("by") == "Saralash xodimi"):
                    a = datetime.strptime(tr[i]["time"], "%Y-%m-%d %H:%M")
                    b = datetime.strptime(tr[i + 1]["time"], "%Y-%m-%d %H:%M")
                    mid = a + (b - a) / 3
                    tr.insert(i + 1, {"event": "Markazdan jo'natildi", "time": mid.strftime("%Y-%m-%d %H:%M"),
                                      "place": tr[i + 1].get("place", ""), "hub": tr[i].get("place", ""),
                                      "by": sorter_name(tr[i].get("place", "")),
                                      **({"note": "Mashina: %s" % o["vehicle"]} if o.get("vehicle") else {})})
                    break
            # Yo'ldagi demo jo'natmalarning ~45% i hali saralash markazida tursin (markazlar sahifasi bo'sh qolmasin):
            # avtomatik yozilgan oxirgi "Filialga yetib keldi" bosqichini olib tashlaymiz. Qo'lda qo'shilganlarga tegmaydi.
            if (o["status"] == "Yo'lda" and len(tr) >= 3 and tr[-1]["event"] == "Filialga yetib keldi"
                    and tr[-1].get("note") == "Olib ketish uchun SMS yuborildi" and tr[-2]["event"] == "Markazdan jo'natildi"
                    and tr[-3]["event"] == "Saralash markazida"
                    and tr[-3]["time"] >= (now - timedelta(days=7)).strftime("%Y-%m-%d %H:%M")
                    and random.Random("hubstay-%s" % o["code"]).random() < 0.6):
                tr.pop(); tr.pop()
            # Eng yangi yo'ldagilarning bir qismi hali markazga yetib kelmagan (saralash paneli "Kelayotgan" bo'limi uchun)
            if (o["status"] == "Yo'lda" and len(tr) >= 3 and tr[-1]["event"] == "Saralash markazida"
                    and tr[-1].get("by") == "Saralash xodimi" and tr[-2]["event"] == "Jo'natildi"
                    and tr[-2]["time"] >= (now - timedelta(days=2)).strftime("%Y-%m-%d %H:%M")
                    and random.Random("incoming-%s" % o["code"]).random() < 0.5):
                tr.pop()
            continue
        if not o.get("demo") or o.get("track"):
            continue
        rng = random.Random("track-%s" % o["code"])
        h = {x["status"]: x for x in o.get("history", [])}
        created = datetime.strptime(o["created"], "%Y-%m-%d %H:%M")
        recv = office(o)
        hub = None if o.get("sender_region") == o.get("receiver_region") else hub_of(o.get("receiver_region"))
        ops_name = o.get("created_by", "")
        cname = couriers.get(o.get("courier_id"), "")
        tr = [{"event": "Qabul qilindi", "time": o["created"], "place": o.get("sender_branch", ""), "by": ops_name}]
        if "Yo'lda" in h:
            t_way = datetime.strptime(h["Yo'lda"]["time"], "%Y-%m-%d %H:%M")
            end = datetime.strptime(h["Yetkazildi"]["time"], "%Y-%m-%d %H:%M") if "Yetkazildi" in h else now
            tr.append({"event": "Jo'natildi", "time": h["Yo'lda"]["time"], "place": o.get("sender_branch", ""),
                       "by": h["Yo'lda"].get("by", ""), **({"note": "Mashina: %s" % o["vehicle"]} if o.get("vehicle") else {})})
            span = max(0, (end - t_way).total_seconds() / 60)
            steps = []
            if hub:
                steps.append(("Saralash markazida", hub, "Saralash xodimi", ""))
            if "Yetkazildi" in h or (span > 18 * 60 and (not hub or span > 7 * 24 * 60 or rng.random() >= 0.6)):
                recv_op = branch_ops.get(recv["code"], "Filial operatori") if recv else "Filial operatori"
                if hub:
                    steps.append(("Markazdan jo'natildi", label(recv), sorter_name(hub), ""))
                steps.append(("Filialga yetib keldi", label(recv), recv_op, "Olib ketish uchun SMS yuborildi"))
                if "Yetkazildi" in h and rng.random() < 0.35 and cname:
                    steps.append(("Kuryerga berildi", "", recv_op, "Kuryer: %s" % cname))
            # Bosqichlar jo'natish va yetkazish orasiga teng taqsimlanadi (hech biri hozirdan keyin bo'lmaydi)
            for i, (ev, place, by, note) in enumerate(steps):
                t = t_way + timedelta(minutes=span * (i + 1) / (len(steps) + 1) + rng.randint(-20, 20))
                # Filial va kuryer bosqichlari ish vaqtiga (08:00–20:00) suriladi; saralash markazi 24 soat ishlaydi
                if ev != "Saralash markazida":
                    if t.hour < 8:
                        t = t.replace(hour=8, minute=rng.randint(0, 59))
                    elif t.hour >= 20:
                        t = t.replace(hour=19, minute=rng.randint(0, 59))
                t = min(max(t, t_way + timedelta(minutes=5)), end - timedelta(minutes=5), now)
                if ev == "Saralash markazida" and span < 90 and "Yetkazildi" not in h:
                    continue
                tr.append({"event": ev, "time": t.strftime("%Y-%m-%d %H:%M"), "place": place, "by": by,
                           **({"note": note} if note else {}), **({"hub": hub} if ev == "Markazdan jo'natildi" else {})})
        if "Yetkazildi" in h:
            tr.append({"event": "Yetkazildi", "time": h["Yetkazildi"]["time"],
                       "place": label(recv) if not o.get("door_delivery") else o.get("address", ""),
                       "by": h["Yetkazildi"].get("by", ""), "note": "Qabul qiluvchiga topshirildi"})
        if "Bekor qilindi" in h:
            x = h["Bekor qilindi"]
            tr.append({"event": "Bekor qilindi", "time": x["time"], "place": "", "by": x.get("by", ""),
                       **({"note": x.get("note") or x.get("reason")} if (x.get("note") or x.get("reason")) else {})})
        tr.sort(key=lambda e: e["time"])
        o["track"] = tr
        n += 1
    return n


# Saralash markazlari uchun jonli demo: har bir markazga kelayotgan va markazda turgan jo'natmalar,
# qoplar (ochiq, muhrlangan, jo'natilgan), reyslar, og'irlik farqlari va muammolar.
# Har kuni qayta ishga tushirish xavfsiz: yetishmagan miqdorgacha to'ldiradi, bor qop/muammolarga tegmaydi.
def seed_hub_ops(db, now):
    hubs = db["dict"].get("hubs") or []
    branches = [b for b in db["dict"]["branches"] if b.get("active", True)]
    by_code = {b["code"]: b for b in branches}
    sorters = {u.get("hub"): u["name"] for u in db["users"] if u["role"] == "sorter"}
    vehicles = [v for v in db.get("vehicles", []) if v.get("active", True)]
    db.setdefault("bags", [])
    db.setdefault("trips", [])
    fmt_t = lambda t: t.strftime("%Y-%m-%d %H:%M")
    label = lambda b: "%s - %s" % (b["code"], b["name"]) if b else ""
    added = {"flow": 0, "bags": 0, "trips": 0, "issues": 0}

    def office(o):
        m = (o.get("receiver_branch") or "").split(" ")[0]
        return (by_code.get(m)
                or next((b for b in branches if b.get("district") and b["district"] == o.get("receiver_district")), None)
                or next((b for b in branches if b.get("region") == o.get("receiver_region")), None))

    def last_loc(tr):
        return next((t for t in reversed(tr) if t["event"] not in ("Izoh", "Og'irlik farqi", "Muammo qayd etildi")), None)

    for h in hubs:
        hl = "%s - %s" % (h["code"], h["name"])
        sname = sorters.get(h["code"], "Saralash xodimi")
        rng = random.Random("hubops-%s-%s" % (h["code"], now.date().isoformat()))
        recent = fmt_t(now - timedelta(days=3))

        def here_list():
            out = []
            for o in db["orders"]:
                ll = last_loc(o.get("track") or [])
                if o["status"] not in ("Yetkazildi", "Bekor qilindi") and ll and ll["event"] == "Saralash markazida" and ll.get("place") == hl:
                    out.append(o)
            return out

        incoming = [o for o in db["orders"] if o["status"] == "Yo'lda" and o.get("receiver_region") in h["regions"]
                    and o.get("sender_region") != o.get("receiver_region")
                    and (last_loc(o.get("track") or []) or {}).get("event") == "Jo'natildi"
                    and last_loc(o["track"])["time"] >= recent]
        need_here = max(0, 10 - len(here_list()))
        need_in = max(0, 6 - len(incoming))

        # 1) Oqim: yetishmagan jo'natmalarni yaratamiz (boshqa viloyat filialidan → markaz viloyatlariga)
        for k in range(need_here + need_in):
            at_hub = k < need_here
            region = rng.choice(h["regions"])
            src = rng.choice([b for b in branches if b.get("region") != region])
            created = now - timedelta(minutes=rng.randint(6 * 60, 40 * 60) if at_hub else rng.randint(90, 20 * 60))
            oid = db["next_order"]
            db["next_order"] += 1
            o = make_order(db, rng, oid, created, now, branch=src["code"])
            o["sender_region"], o["sender_district"] = src.get("region", ""), src.get("district", "")
            o["sender_branch"] = label(src)
            o["receiver_region"] = region
            o["receiver_district"] = rng.choice(db["dict"]["regions"].get(region) or [""])
            o["address"] = "%s, %s ko'chasi %d-uy" % (o["receiver_district"] or region, rng.choice(STREETS), rng.randint(1, 120))
            o["price"] = float(quote(db, region, o["weight"], o.get("category", ""), o.get("package", "")))
            o["status"], o["cancel_reason"] = "Yo'lda", ""
            t1 = min(created + timedelta(minutes=rng.randint(40, 180)), now - timedelta(minutes=120 if at_hub else 30))
            by1 = o["created_by"]
            o["history"] = [{"status": "Qabul qilindi", "time": o["created"], "by": by1},
                            {"status": "Yo'lda", "time": fmt_t(t1), "by": by1}]
            o["track"] = [{"event": "Qabul qilindi", "time": o["created"], "place": o["sender_branch"], "by": by1},
                          {"event": "Jo'natildi", "time": fmt_t(t1), "place": o["sender_branch"], "by": by1,
                           **({"note": "Mashina: %s" % o["vehicle"]} if o.get("vehicle") else {})}]
            if at_hub:
                t2 = min(t1 + timedelta(minutes=rng.randint(120, 480)), now - timedelta(minutes=60))
                o["track"].append({"event": "Saralash markazida", "time": fmt_t(t2), "place": hl, "by": sname})
            o["flow"] = True
            db["orders"].append(o)
            added["flow"] += 1

        # 2) Qoplar va reyslar (markazda hali qop bo'lmasa)
        if not any(b["hub"] == h["code"] for b in db["bags"]):
            groups = {}
            for o in here_list():
                b = office(o)
                if b:
                    groups.setdefault(b["code"], []).append(o)
            order = sorted(groups, key=lambda c: -len(groups[c]))

            def new_bag(code, items, status, t_open):
                bag = {"id": max([x["id"] for x in db["bags"]] + [0]) + 1,
                       "code": "Q-%04d" % (max([int(x["code"][2:]) for x in db["bags"]] + [0]) + 1),
                       "hub": h["code"], "branch": code, "orders": [o["id"] for o in items], "status": status,
                       "created": fmt_t(t_open), "by": sname}
                db["bags"].append(bag)
                added["bags"] += 1
                return bag

            def new_trip(veh, bag_ids, status, t_open):
                t = {"id": max([x["id"] for x in db["trips"]] + [0]) + 1,
                     "code": "R-%04d" % (max([int(x["code"][2:]) for x in db["trips"]] + [0]) + 1),
                     "hub": h["code"], "vehicle_id": veh["id"], "vehicle": "%s · %s" % (veh["name"], veh["plate"]),
                     "driver": veh.get("driver", ""), "driver_phone": veh.get("phone", ""), "bags": bag_ids,
                     "status": status, "created": fmt_t(t_open), "by": sname}
                db["trips"].append(t)
                added["trips"] += 1
                return t

            # a) jo'natilgan reys: 2 ta filialning hamma jo'natmalari qoplarda, 1–3 soat oldin jo'nagan
            sent_groups = order[2:4] if len(order) >= 4 else order[1:2]
            if sent_groups and vehicles:
                # Reys markazga kelgan eng oxirgi jo'natmadan keyin jo'nagan bo'lsin
                latest = max(last_loc(o["track"])["time"] for c in sent_groups for o in groups[c])
                t_dep = max(datetime.strptime(latest, "%Y-%m-%d %H:%M") + timedelta(minutes=20),
                            now - timedelta(minutes=rng.randint(60, 180)))
                t_dep = min(t_dep, now - timedelta(minutes=5))
                veh = rng.choice(vehicles)
                trip_bags = []
                for code in sent_groups:
                    items = groups[code]
                    bag = new_bag(code, items, "Jo'natildi", t_dep - timedelta(minutes=15))
                    bag.update(sealed_at=fmt_t(t_dep - timedelta(minutes=8)), sealed_by=sname, sent_at=fmt_t(t_dep))
                    trip_bags.append(bag)
                trip = new_trip(veh, [b["id"] for b in trip_bags], "Yo'lda", t_dep - timedelta(minutes=12))
                trip.update(departed_at=fmt_t(t_dep), departed_by=sname)
                for bag in trip_bags:
                    bag["trip"] = trip["code"]
                    for o in groups[bag["branch"]]:
                        o["track"].append({"event": "Markazdan jo'natildi", "time": fmt_t(t_dep), "place": label(by_code[bag["branch"]]),
                                           "hub": hl, "by": sname, "note": "Qop %s · Reys %s · %s" % (bag["code"], trip["code"], trip["vehicle"])})
            # b) muhrlangan qop, yuklanayotgan reysda
            if len(order) >= 2 and vehicles:
                code = order[1]
                bag = new_bag(code, groups[code], "Muhrlangan", now - timedelta(minutes=70))
                bag.update(sealed_at=fmt_t(now - timedelta(minutes=25)), sealed_by=sname)
                new_trip(rng.choice(vehicles), [bag["id"]], "Yuklanmoqda", now - timedelta(minutes=20))
            # c) ochiq qop: eng ko'p kutayotgan filial, yarmi solingan
            if order:
                items = groups[order[0]]
                new_bag(order[0], items[:max(1, len(items) // 2)], "Ochiq", now - timedelta(minutes=35))

        # 3) Og'irlik farqi va muammolar (markazda hali qayd etilmagan bo'lsa)
        if not any(x.get("place") == hl for o in db["orders"] for x in o.get("issues", []) + ([o["weight_issue"]] if o.get("weight_issue") else [])):
            pool = [o for o in here_list() if not o.get("issues") and not o.get("weight_issue")]
            rng.shuffle(pool)
            kinds = [("weight", None), ("issue", "Qadoq yirtilgan"), ("issue", "Ho'l bo'lgan")]
            for o, (kind, typ) in zip(pool, kinds):
                t = fmt_t(now - timedelta(minutes=rng.randint(15, 240)))
                if kind == "weight":
                    actual = round(o["weight"] + rng.choice([1.5, 2.2, 3.4]), 1)
                    extra = max(0, quote(db, o["receiver_region"], actual, o.get("category", ""), o.get("package", "")) - int(o["price"]))
                    o["hub_weight"] = {"actual": actual, "time": t, "by": sname, "place": hl}
                    o["weight_issue"] = {"declared": o["weight"], "actual": actual, "extra": extra, "time": t,
                                         "by": sname, "place": hl, "status": "Ochiq"}
                    o["track"].append({"event": "Og'irlik farqi", "time": t, "place": hl, "by": sname,
                                       "note": "E'lon qilingan %s kg, tarozida %s kg · qo'shimcha to'lov %s so'm"
                                               % (o["weight"], actual, "{:,}".format(extra).replace(",", " "))})
                else:
                    note = {"Qadoq yirtilgan": "Karobka burchagi yirtilgan, skotch bilan yopildi",
                            "Ho'l bo'lgan": "Yomg'irda qolgan, qadoq namlangan"}[typ]
                    o["issues"] = [{"n": 1, "type": typ, "note": note, "time": t, "by": sname, "role": "sorter",
                                    "place": hl, "status": "Ochiq", "has_image": False}]
                    o["track"].append({"event": "Muammo qayd etildi", "time": t, "place": hl, "by": sname,
                                       "note": "%s: %s" % (typ, note)})
                o["track"].sort(key=lambda e: e["time"])
                added["issues"] += 1
    return added


def main(argv):
    days = int(argv[0]) if argv else 120
    cfg = cloud.Config()
    store = storage.make_store(cfg)
    db = store.load()
    if db is None:
        raise SystemExit("Baza bo'sh: avval serverni bir marta ishga tushiring")
    if "region_prices" not in db.get("settings", {}):
        raise SystemExit("Tarif sozlamalari yo'q: avval yangi server kodini bir marta ishga tushiring")
    now = datetime.now()
    per_day = {}
    for o in db["orders"]:
        per_day[o["created"][:10]] = per_day.get(o["created"][:10], 0) + 1
    added = 0
    for i in range(days, -1, -1):
        day = (now - timedelta(days=i)).date()
        rng = random.Random("tezexpress-%s" % day.isoformat())
        target = rng.randint(2, 6) if day.weekday() == 6 else rng.randint(5, 14)
        if i == 0:
            target = max(3, min(target, now.hour - 6))
        for k in range(per_day.get(day.isoformat(), 0), target):
            latest = now - timedelta(minutes=5) if i == 0 else datetime.combine(day, datetime.min.time()) + timedelta(hours=20)
            start = min(datetime.combine(day, datetime.min.time()) + timedelta(hours=8), latest - timedelta(minutes=60))
            span = max(1, int((latest - start).total_seconds() // 60))
            created = start + timedelta(minutes=rng.randrange(span))
            oid = db["next_order"]
            db["next_order"] += 1
            db["orders"].append(make_order(db, rng, oid, created, now))
            added += 1
    db["orders"].sort(key=lambda o: o["id"])
    op_orders = seed_operator_shifts(db, now)
    if op_orders:
        print("Operator smenalariga %d ta jo'natma qo'shildi" % op_orders)
    cods = seed_cod(db, now)
    hand = seed_handovers(db, now)
    srt = seed_sorter(db)
    if srt:
        print("Saralash xodimi qo'shildi: %s (login: %s)" % (srt["name"], srt["username"]))
    tracks = seed_tracks(db, now)
    if tracks:
        print("Harakat tarixi yozildi: %d ta jo'natma" % tracks)
    ops = seed_hub_ops(db, now)
    if any(ops.values()):
        print("Saralash markazlari: %(flow)d ta yangi jo'natma, %(bags)d qop, %(trips)d reys, %(issues)d muammo" % ops)
    store.save(db)
    print("Qo'shildi: %d ta demo jo'natma (jami %d), %d tasiga COD%s" % (
        added, len(db["orders"]), cods, ", smena kassalari ham" if hand else ""))


if __name__ == "__main__":
    main(sys.argv[1:])
