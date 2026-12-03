#!/bin/bash
# Oracle Cloud (Ubuntu 24.04) serverida TezExpress'ni o'rnatadi / yangilaydi.
# Ishlatish: sudo bash setup-server.sh /tmp/bts-express.tgz
# Birinchi ishga tushishda admin va baza parollarini yaratib, /root/bts-credentials.txt ga yozadi.
set -euo pipefail
PKG="${1:?paket fayli kerak}"
APP=/opt/bts-express
ENVF=/etc/bts-express.env

id bts >/dev/null 2>&1 || useradd --system --home /var/lib/bts-express --shell /usr/sbin/nologin bts
install -d -o bts -g bts -m 750 /var/lib/bts-express /var/lib/bts-express/files

# Kod
rm -rf "$APP.new"; mkdir -p "$APP.new"
tar -xzf "$PKG" -C "$APP.new"
rm -rf "$APP.old"; [ -d "$APP" ] && mv "$APP" "$APP.old"
mv "$APP.new" "$APP"
chown -R root:root "$APP"; chmod -R go-w "$APP"

# Birinchi marta: parollar, baza, env
if [ ! -f "$ENVF" ]; then
  DBPW=$(openssl rand -hex 24)
  ADMINPW=$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
CREATE ROLE bts LOGIN PASSWORD '$DBPW';
CREATE DATABASE bts OWNER bts;
SQL
  umask 077
  cat > "$ENVF" <<ENV
BTS_STORAGE=postgres
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=bts
DB_USER=bts
DB_PASSWORD=$DBPW
DB_SSLMODE=disable
BTS_ADMIN_PASSWORD=$ADMINPW
BTS_FILES=/var/lib/bts-express/files
BTS_SECRET_KEY=$(openssl rand -hex 32)
TRUST_PROXY=1
BIND=127.0.0.1
PORT=8000
ENV
  chmod 600 "$ENVF"
  printf "TezExpress admin\nlogin: admin\nparol: %s\n" "$ADMINPW" > /root/bts-credentials.txt
  chmod 600 /root/bts-credentials.txt
fi

# systemd + nginx
install -m 644 "$APP/deploy/oracle/bts-express.service" /etc/systemd/system/bts-express.service
install -m 644 "$APP/deploy/oracle/bts-proxy.inc" /etc/nginx/bts-proxy.inc
if [ ! -f /etc/nginx/sites-available/bts-express ] || ! grep -q "listen 443" /etc/nginx/sites-available/bts-express; then
  install -m 644 "$APP/deploy/oracle/nginx-bts.conf" /etc/nginx/sites-available/bts-express
fi
ln -sf /etc/nginx/sites-available/bts-express /etc/nginx/sites-enabled/bts-express
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl daemon-reload
systemctl enable --now bts-express
systemctl restart bts-express
systemctl reload nginx

# Kunlik baza zaxirasi (14 kun saqlanadi)
cat > /etc/cron.daily/bts-backup <<'CRON'
#!/bin/sh
d=/var/backups/bts; mkdir -p $d; chmod 700 $d
sudo -u postgres pg_dump -Fc bts > $d/bts-$(date +%Y%m%d).dump
find $d -name 'bts-*.dump' -mtime +14 -delete
CRON
chmod 755 /etc/cron.daily/bts-backup

sleep 2
curl -fsS http://127.0.0.1:8000/api/health && echo
echo "TAYYOR"
