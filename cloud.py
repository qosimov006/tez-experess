"""Bulut sozlamalari va xizmatlari (AWS).

Hamma sozlama MUHIT O'ZGARUVCHILARIDAN o'qiladi - kodda parol, kalit yoki manzil YO'Q.

  BTS_STORAGE     json (standart) | postgres | sqlite
  DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD     - RDS ulanishi
  DB_SECRET_ID    - AWS Secrets Manager'dagi sir nomi
  DB_SSLMODE      - standart "require"
  S3_BUCKET       - bo'sh bo'lsa fayllar lokal papkada saqlanadi
  S3_PREFIX       - standart "bts/"
  AWS_REGION      - masalan eu-central-1
  CW_NAMESPACE    - CloudWatch metrikalari
  TRUST_PROXY     - 1 bo'lsa X-Forwarded-For ishlatiladi
  BTS_ADMIN_PASSWORD / ADMIN_SECRET_ID - admin paroli
  BTS_SEED_DEMO   - 1 bo'lsa demo operator/kuryer ham yaratiladi
  BTS_SECRET_KEY  - lokal fayl havolalarini imzolash kaliti
"""
import hashlib
import hmac
import json
import os
import secrets
import sys
import threading
import time
from datetime import datetime, timezone
from urllib.parse import quote

BASE = os.path.dirname(os.path.abspath(__file__))


# Muhit o'zgaruvchisini o'qiydi (bo'shliqlarsiz).
def env(name, default=""):
    return os.environ.get(name, default).strip()


# Barcha sozlamalar muhit o'zgaruvchilaridan o'qiladi (baza turi, fayllar joyi, AWS va h.k.).
class Config:
    # Boshlang'ich sozlash.
    def __init__(self):
        self.storage = env("BTS_STORAGE", "json").lower()
        self.json_path = env("BTS_DB", os.path.join(BASE, "data", "db.json"))
        self.sqlite_path = env("BTS_SQLITE", os.path.join(BASE, "data", "db.sqlite3"))
        self.db_sslmode = env("DB_SSLMODE", "require")
        self.region = env("AWS_REGION") or env("AWS_DEFAULT_REGION") or None
        self.s3_bucket = env("S3_BUCKET")
        self.s3_prefix = env("S3_PREFIX", "bts/")
        if self.s3_prefix and not self.s3_prefix.endswith("/"):
            self.s3_prefix += "/"
        self.cw_namespace = env("CW_NAMESPACE")
        self.trust_proxy = env("TRUST_PROXY") in ("1", "true", "yes")
        self.local_files = env("BTS_FILES", os.path.join(BASE, "data", "files"))
        self.secret_key = env("BTS_SECRET_KEY") or secrets.token_hex(32)

    # AWS xizmati uchun boto3 klient yaratadi.
    def boto(self, service):
        import boto3
        return boto3.client(service, region_name=self.region)

    # Admin paroli: muhit o'zgaruvchisidan yoki AWS Secrets Manager dan.
    def admin_password(self):
        pw = env("BTS_ADMIN_PASSWORD")
        sid = env("ADMIN_SECRET_ID")
        if not pw and sid:
            raw = self.boto("secretsmanager").get_secret_value(SecretId=sid)["SecretString"]
            try:
                pw = json.loads(raw).get("password", "")
            except ValueError:
                pw = raw
        return pw

    # Postgres ulanish ma'lumotlari: muhit o'zgaruvchilaridan yoki Secrets Manager dan.
    def db_credentials(self):
        sid = env("DB_SECRET_ID")
        c = {"host": env("DB_HOST"), "port": int(env("DB_PORT", "5432")), "dbname": env("DB_NAME", "bts"),
             "user": env("DB_USER"), "password": env("DB_PASSWORD")}
        if sid:
            raw = self.boto("secretsmanager").get_secret_value(SecretId=sid)["SecretString"]
            s = json.loads(raw)
            c["user"] = s.get("username", c["user"])
            c["password"] = s.get("password", c["password"])
            c["host"] = s.get("host") or c["host"]
            c["port"] = int(s.get("port") or c["port"])
            c["dbname"] = s.get("dbname") or c["dbname"]
        missing = [k for k in ("host", "user", "password") if not c[k]]
        if missing:
            raise SystemExit("Postgres uchun sozlama yetishmaydi: %s" % ", ".join(missing))
        return c


# Fayl saqlash (S3/lokal) bilan bog'liq xato.
class ObjectError(Exception):
    pass


# Fayllarni (rasm, isbot) AWS S3 da saqlash.
class S3Store:
    kind = "s3"

    # Boshlang'ich sozlash.
    def __init__(self, cfg):
        self.cfg, self.bucket, self.prefix = cfg, cfg.s3_bucket, cfg.s3_prefix
        self._c = None

    # S3 klient (birinchi ishlatilganda yaratiladi).
    @property
    def c(self):
        if self._c is None:
            self._c = self.cfg.boto("s3")
        return self._c

    # Kalitga prefiks qo'shadi.
    def _k(self, key):
        return self.prefix + key

    # Faylni saqlaydi.
    def put(self, key, data, content_type="application/octet-stream", filename=None):
        self.c.put_object(Bucket=self.bucket, Key=self._k(key), Body=data,
                          ContentType=content_type, ServerSideEncryption="AES256")

    # Faylni o'qiydi: (ma'lumot, content-type).
    def get(self, key):
        r = self.c.get_object(Bucket=self.bucket, Key=self._k(key))
        return r["Body"].read(), r.get("ContentType", "application/octet-stream")

    # Faylni o'chiradi.
    def delete(self, key):
        self.c.delete_object(Bucket=self.bucket, Key=self._k(key))

    # Prefiks bo'yicha fayllar ro'yxati.
    def list(self, prefix=""):
        out, token = [], None
        while True:
            kw = {"Bucket": self.bucket, "Prefix": self._k(prefix)}
            if token:
                kw["ContinuationToken"] = token
            r = self.c.list_objects_v2(**kw)
            for o in r.get("Contents", []):
                out.append({"key": o["Key"][len(self.prefix):], "size": o["Size"],
                            "modified": o["LastModified"].strftime("%Y-%m-%d %H:%M")})
            if not r.get("IsTruncated"):
                return out
            token = r["NextContinuationToken"]

    # Faylni yuklab olish uchun vaqtinchalik havola.
    def url(self, key, filename=None, expires=300):
        params = {"Bucket": self.bucket, "Key": self._k(key)}
        if filename:
            params["ResponseContentDisposition"] = 'attachment; filename="%s"' % quote(filename)
        return self.c.generate_presigned_url("get_object", Params=params, ExpiresIn=expires)

    # Saqlash joyi haqida ma'lumot.
    def info(self):
        return {"kind": "s3", "target": "s3://%s/%s" % (self.bucket, self.prefix)}


# Fayllarni serverning o'z diskida saqlash; havolalar imzo bilan himoyalangan.
class LocalStore:
    kind = "local"

    # Boshlang'ich sozlash.
    def __init__(self, cfg):
        self.root, self.secret = cfg.local_files, cfg.secret_key.encode()
        os.makedirs(self.root, exist_ok=True)

    # Kalitdan disk yo'lini yasaydi va papkadan tashqariga chiqib ketishning oldini oladi.
    def _p(self, key):
        p = os.path.normpath(os.path.join(self.root, key))
        if not p.startswith(os.path.normpath(self.root) + os.sep):
            raise ObjectError("Noto'g'ri kalit")
        return p

    # Faylni saqlaydi.
    def put(self, key, data, content_type="application/octet-stream", filename=None):
        p = self._p(key)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(data)
        with open(p + ".ctype", "w") as f:
            f.write(content_type)

    # Faylni o'qiydi: (ma'lumot, content-type).
    def get(self, key):
        p = self._p(key)
        if not os.path.isfile(p):
            raise ObjectError("Fayl topilmadi")
        ct = "application/octet-stream"
        if os.path.exists(p + ".ctype"):
            ct = open(p + ".ctype").read().strip() or ct
        with open(p, "rb") as f:
            return f.read(), ct

    # Faylni o'chiradi.
    def delete(self, key):
        p = self._p(key)
        for x in (p, p + ".ctype"):
            if os.path.exists(x):
                os.remove(x)

    # Prefiks bo'yicha fayllar ro'yxati.
    def list(self, prefix=""):
        out = []
        for d, _, files in os.walk(self.root):
            for fn in files:
                if fn.endswith(".ctype"):
                    continue
                full = os.path.join(d, fn)
                key = os.path.relpath(full, self.root).replace(os.sep, "/")
                if key.startswith(prefix):
                    st = os.stat(full)
                    out.append({"key": key, "size": st.st_size,
                                "modified": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M")})
        return sorted(out, key=lambda x: x["key"])

    # Havola uchun HMAC imzo.
    def sign(self, key, exp):
        return hmac.new(self.secret, ("%s|%d" % (key, exp)).encode(), hashlib.sha256).hexdigest()

    # Havola imzosi to'g'ri va muddati o'tmaganmi.
    def verify(self, key, exp, sig):
        try:
            return int(exp) > time.time() and hmac.compare_digest(self.sign(key, int(exp)), sig)
        except (ValueError, TypeError):
            return False

    # Faylni yuklab olish uchun vaqtinchalik havola.
    def url(self, key, filename=None, expires=300):
        exp = int(time.time()) + expires
        u = "/files/%s?exp=%d&sig=%s" % (quote(key), exp, self.sign(key, exp))
        return u + ("&name=" + quote(filename) if filename else "")

    # Saqlash joyi haqida ma'lumot.
    def info(self):
        return {"kind": "local", "target": self.root}


# S3 sozlangan bo'lsa S3, aks holda lokal disk.
def make_object_store(cfg):
    return S3Store(cfg) if cfg.s3_bucket else LocalStore(cfg)


# Bitta qatorli JSON log yozadi (CloudWatch/journalctl uchun qulay).
def log_json(event, **fields):
    rec = {"ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "event": event}
    rec.update(fields)
    sys.stdout.write(json.dumps(rec, ensure_ascii=False) + "\n")
    sys.stdout.flush()


# So'rovlar, xatolar, buyurtmalar sonini sanaydi va har daqiqada CloudWatch ga yuboradi.
class Metrics:
    NAMES = ("Requests", "Errors5xx", "OrdersCreated", "LoginFailed", "FilesUploaded")

    # Boshlang'ich sozlash.
    def __init__(self, cfg):
        self.cfg = cfg
        self.counts = {n: 0 for n in self.NAMES}
        self.started = time.time()
        self.lock = threading.Lock()
        self.last_error = None
        self.last_push = None
        self._cw = None
        if cfg.cw_namespace:
            threading.Thread(target=self._loop, daemon=True, name="cw-metrics").start()

    # Hisoblagichni oshiradi.
    def inc(self, name, n=1):
        with self.lock:
            self.counts[name] = self.counts.get(name, 0) + n

    # Hisoblagichlarning hozirgi qiymatlari.
    def snapshot(self):
        with self.lock:
            return dict(self.counts)

    # Ko'paygan qiymatlarni CloudWatch ga yuboradi.
    def _push(self, delta):
        if self._cw is None:
            self._cw = self.cfg.boto("cloudwatch")
        data = [{"MetricName": k, "Value": float(v), "Unit": "Count"} for k, v in delta.items() if v]
        if data:
            self._cw.put_metric_data(Namespace=self.cfg.cw_namespace, MetricData=data)

    # Fon oqimi: har 60 soniyada metrikalarni yuboradi.
    def _loop(self):
        sent = {n: 0 for n in self.NAMES}
        while True:
            time.sleep(60)
            cur = self.snapshot()
            delta = {k: cur[k] - sent.get(k, 0) for k in cur}
            try:
                self._push(delta)
                sent = cur
                self.last_push = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                self.last_error = None
            except Exception as e:
                self.last_error = "%s: %s" % (type(e).__name__, e)
                log_json("metrics_error", error=self.last_error)

    # CloudWatch ulanishini tekshiradi.
    def selftest(self):
        if not self.cfg.cw_namespace:
            return {"ok": None, "detail": "CW_NAMESPACE sozlanmagan"}
        try:
            if self._cw is None:
                self._cw = self.cfg.boto("cloudwatch")
            self._cw.put_metric_data(Namespace=self.cfg.cw_namespace,
                                     MetricData=[{"MetricName": "SelfTest", "Value": 1.0, "Unit": "Count"}])
            return {"ok": True, "detail": "SelfTest %s ga yuborildi" % self.cfg.cw_namespace}
        except Exception as e:
            return {"ok": False, "detail": "%s: %s" % (type(e).__name__, e)}
