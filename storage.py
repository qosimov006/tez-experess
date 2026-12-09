"""Ma'lumotlarni saqlash qatlami: json | postgres | sqlite."""
import json
import os
import shutil
import threading
from datetime import datetime

SCALAR_KEYS = ("next_user", "next_order", "dict_version")
DOC_KEYS = ("settings", "dict", "audit", "collections", "shifts", "complaints",
            "trips", "blacklist", "packaging_sales", "promos", "telegram", "packaging_prices",
            "supply_requests", "supply_stock", "vehicles", "cash_debts", "bags")


# Obyektni JSON matnga aylantiradi (kalitlar tartiblangan — o'zgarishni solishtirish oson bo'lsin).
def _dump(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


# Lokal rejim: butun baza bitta data/db.json faylida saqlanadi.
class JsonFileStore:
    kind = "json"

    # Ulanish sozlamalarini saqlab qo'yadi.
    def __init__(self, path):
        self.path = path

    # Bazani o'qiydi (yo'q bo'lsa None).
    def load(self):
        if not os.path.exists(self.path):
            return None
        with open(self.path, encoding="utf-8") as f:
            return json.load(f)

    # Bazani saqlaydi.
    def save(self, db):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(db, f, ensure_ascii=False, indent=2)
        os.replace(tmp, self.path)

    # Zaxira nusxa oladi.
    def backup(self):
        if os.path.exists(self.path):
            d = os.path.join(os.path.dirname(self.path), "backup")
            os.makedirs(d, exist_ok=True)
            shutil.copy(self.path, os.path.join(d, "db-%s.json" % datetime.now().strftime("%Y%m%d")))
            for old in sorted(os.listdir(d))[:-14]:
                os.remove(os.path.join(d, old))

    # Baza ishlayaptimi — tekshiruv.
    def ping(self):
        return True

    # Saqlash turi haqida ma'lumot (health sahifasi uchun).
    def info(self):
        return {"kind": self.kind, "path": self.path}


# Postgres yoki SQLite: baza bo'laklarga bo'linib jadvallarda saqlanadi; faqat o'zgargan qismlar yoziladi.
class SqlStore:
    # Ulanish sozlamalarini saqlab qo'yadi.
    def __init__(self, dialect, connect, label=""):
        assert dialect in ("postgres", "sqlite")
        self.dialect, self.kind, self._connect, self.label = dialect, dialect, connect, label
        self._conn = None
        self._cache = {}
        self._lock = threading.RLock()

    # Postgres ishlatilyaptimi.
    @property
    def _pg(self):
        return self.dialect == "postgres"

    # SQL so'rovni tanlangan bazaga moslaydi (JSONB/TEXT turlari, ? yoki %s belgilar).
    def _q(self, sql):
        sql = sql.replace("{J}", "JSONB" if self._pg else "TEXT")
        sql = sql.replace("{JP}", "CAST(? AS JSONB)" if self._pg else "?")
        return sql.replace("?", "%s") if self._pg else sql

    # Ochiq ulanishni beradi, yo'q bo'lsa yangisini ochadi.
    def _conn_get(self):
        if self._conn is None:
            self._conn = self._connect()
        return self._conn

    # Ulanishni yopadi (uzilib qolsa qayta ulanish uchun).
    def _reset(self):
        try:
            if self._conn is not None:
                self._conn.close()
        except Exception:
            pass
        self._conn = None

    # Baza amalini bajaradi; ulanish uzilsa bir marta qayta urinadi.
    def _run(self, fn):
        with self._lock:
            for attempt in (1, 2):
                try:
                    return fn(self._conn_get())
                except Exception as e:
                    name = type(e).__name__
                    try:
                        self._conn.rollback()
                    except Exception:
                        pass
                    if attempt == 1 and name in ("OperationalError", "InterfaceError", "ProgrammingError") and self._pg:
                        self._reset()
                        continue
                    raise

    SCHEMA = (
        "CREATE TABLE IF NOT EXISTS kv (k VARCHAR(64) PRIMARY KEY, data {J} NOT NULL)",
        "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username VARCHAR(64) NOT NULL UNIQUE, data {J} NOT NULL)",
        "CREATE TABLE IF NOT EXISTS customers (phone VARCHAR(20) PRIMARY KEY, data {J} NOT NULL)",
        "CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, code VARCHAR(20) NOT NULL UNIQUE, "
        "status VARCHAR(32) NOT NULL, created VARCHAR(16) NOT NULL, data {J} NOT NULL)",
        "CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status)",
    )
    UPSERT = {
        "kv": "INSERT INTO kv (k, data) VALUES (?, {JP}) ON CONFLICT (k) DO UPDATE SET data = EXCLUDED.data",
        "users": "INSERT INTO users (id, username, data) VALUES (?, ?, {JP}) ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, data = EXCLUDED.data",
        "customers": "INSERT INTO customers (phone, data) VALUES (?, {JP}) ON CONFLICT (phone) DO UPDATE SET data = EXCLUDED.data",
        "orders": "INSERT INTO orders (id, code, status, created, data) VALUES (?, ?, ?, ?, {JP}) "
                  "ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, status = EXCLUDED.status, created = EXCLUDED.created, data = EXCLUDED.data",
    }
    DELETE = {"kv": "DELETE FROM kv WHERE k = ?", "users": "DELETE FROM users WHERE id = ?",
              "customers": "DELETE FROM customers WHERE phone = ?", "orders": "DELETE FROM orders WHERE id = ?"}

    # Bazani saqlanadigan bo'laklarga ajratadi (kv kalitlar, foydalanuvchilar, mijozlar, buyurtmalar).
    def _rows(self, db):
        r = {}
        for k in SCALAR_KEYS + DOC_KEYS:
            if k in db:
                j = _dump(db[k])
                r[("kv", k)] = ((k, j), j)
        for u in db["users"]:
            j = _dump(u)
            r[("users", u["id"])] = ((u["id"], u["username"], j), j)
        for phone, c in db["customers"].items():
            j = _dump(c)
            r[("customers", phone)] = ((phone, j), j)
        for o in db["orders"]:
            j = _dump(o)
            r[("orders", o["id"])] = ((o["id"], o["code"], o["status"], o["created"], j), j)
        return r

    # Bazani o'qiydi (yo'q bo'lsa None).
    def load(self):
        # Shu amalning bazada bajariladigan ichki qismi.
        def work(conn):
            cur = conn.cursor()
            for stmt in self.SCHEMA:
                cur.execute(self._q(stmt))
            conn.commit()
            cur.execute(self._q("SELECT k, data FROM kv"))
            kv = {k: (json.loads(v) if isinstance(v, str) else v) for k, v in cur.fetchall()}
            if "next_order" not in kv:
                return None
            db = dict(kv)
            for table, key in (("users", "id"), ("orders", "id")):
                cur.execute(self._q("SELECT data FROM %s ORDER BY id" % table))
                db[table] = [json.loads(v) if isinstance(v, str) else v for (v,) in cur.fetchall()]
            cur.execute(self._q("SELECT phone, data FROM customers"))
            db["customers"] = {p: (json.loads(v) if isinstance(v, str) else v) for p, v in cur.fetchall()}
            return db

        db = self._run(work)
        if db is not None:
            self._cache = {k: v[1] for k, v in self._rows(db).items()}
        return db

    # Bazani saqlaydi.
    def save(self, db):
        rows = self._rows(db)

        # Shu amalning bazada bajariladigan ichki qismi.
        def work(conn):
            cur = conn.cursor()
            changed = [k for k, v in rows.items() if self._cache.get(k) != v[1]]
            gone = [k for k in self._cache if k not in rows]
            for k in gone:
                cur.execute(self._q(self.DELETE[k[0]]), (k[1],))
            for k in changed:
                cur.execute(self._q(self.UPSERT[k[0]]), rows[k][0])
            conn.commit()
            return len(changed), len(gone)

        result = self._run(work)
        self._cache = {k: v[1] for k, v in rows.items()}
        return result

    # Zaxira nusxa oladi.
    def backup(self):
        pass

    # Baza ishlayaptimi — tekshiruv.
    def ping(self):
        # Shu amalning bazada bajariladigan ichki qismi.
        def work(conn):
            cur = conn.cursor()
            cur.execute("SELECT 1")
            return cur.fetchone()[0] == 1
        return self._run(work)

    # O'z-o'zini tekshirish: yozib, qayta o'qib ko'radi.
    def roundtrip(self, marker):
        key = "selftest"

        # Shu amalning bazada bajariladigan ichki qismi.
        def work(conn):
            cur = conn.cursor()
            cur.execute(self._q(self.UPSERT["kv"]), (key, _dump({"marker": marker})))
            conn.commit()
            cur.execute(self._q("SELECT data FROM kv WHERE k = ?"), (key,))
            v = cur.fetchone()[0]
            v = json.loads(v) if isinstance(v, str) else v
            cur.execute(self._q(self.DELETE["kv"]), (key,))
            conn.commit()
            return v.get("marker") == marker
        return self._run(work)

    # Saqlash turi haqida ma'lumot (health sahifasi uchun).
    def info(self):
        # Shu amalning bazada bajariladigan ichki qismi.
        def work(conn):
            cur = conn.cursor()
            cur.execute("SELECT version()" if self._pg else "SELECT 'SQLite ' || sqlite_version()")
            version = cur.fetchone()[0]
            counts = {}
            for t in ("users", "customers", "orders"):
                cur.execute("SELECT COUNT(*) FROM " + t)
                counts[t] = cur.fetchone()[0]
            return {"kind": self.kind, "target": self.label, "version": version, "rows": counts}
        return self._run(work)


# Sozlamaga (BTS_STORAGE) qarab kerakli saqlash turini yaratadi: json, sqlite yoki postgres.
def make_store(cfg):
    kind = cfg.storage
    if kind == "json":
        return JsonFileStore(cfg.json_path)
    if kind == "sqlite":
        import sqlite3
        path = cfg.sqlite_path

        # Bazaga yangi ulanish ochadi.
        def connect():
            os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
            return sqlite3.connect(path, check_same_thread=False)
        return SqlStore("sqlite", connect, label=path)
    if kind == "postgres":
        c = cfg.db_credentials()

        # Bazaga yangi ulanish ochadi.
        def connect():
            import psycopg2
            return psycopg2.connect(host=c["host"], port=c["port"], dbname=c["dbname"],
                                    user=c["user"], password=c["password"],
                                    sslmode=cfg.db_sslmode, connect_timeout=10, application_name="bts-express")
        return SqlStore("postgres", connect, label="%s:%s/%s" % (c["host"], c["port"], c["dbname"]))
    raise SystemExit("Noma'lum BTS_STORAGE: %s" % kind)
