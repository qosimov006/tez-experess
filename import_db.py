"""db.json ma'lumotlarini sozlangan bazaga (BTS_STORAGE=postgres|sqlite) ko'chirish.

Server muhit o'zgaruvchilari bilan, xizmat TO'XTATILGAN holda ishga tushiring:
  python3 import_db.py [data/db.json] [--force]

Bazadagi mavjud admin paroli saqlab qolinadi (demo paroli serverga o'tmaydi).
"""
import json
import sys

import cloud
import storage


# db.json ni o'qib sozlangan bazaga yozadi; --force bo'lmasa bo'sh bo'lmagan bazaga tegmaydi.
def main(argv):
    force = "--force" in argv
    args = [a for a in argv if not a.startswith("--")]
    cfg = cloud.Config()
    path = args[0] if args else cfg.json_path
    if cfg.storage == "json":
        raise SystemExit("BTS_STORAGE=json - ko'chirish shart emas")

    with open(path, encoding="utf-8") as f:
        src = json.load(f)

    store = storage.make_store(cfg)
    current = store.load()
    if current and current.get("orders") and not force:
        raise SystemExit("Bazada allaqachon %d ta buyurtma bor. Ustidan yozish uchun --force qo'shing."
                         % len(current["orders"]))

    if current:
        old = next((u for u in current["users"] if u["username"] == "admin"), None)
        new = next((u for u in src["users"] if u["username"] == "admin"), None)
        if old and new:
            new.update(salt=old["salt"], password=old["password"], temp_password="")

    changed, gone = store.save(src)
    print("Ko'chirildi: %d ta yozuv yangilandi, %d ta o'chirildi" % (changed, gone))
    print("users=%d orders=%d customers=%d supply_requests=%d" % (
        len(src["users"]), len(src["orders"]), len(src["customers"]), len(src.get("supply_requests", []))))


if __name__ == "__main__":
    main(sys.argv[1:])
