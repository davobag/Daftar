#!/usr/bin/env bash
# پاک کردن همه‌ی داده‌های دفتر (سندها، حساب‌ها، زیرحساب‌ها، تفصیلی‌ها) برای شروع از صفر.
#   sudo daftar-reset
# قبل از پاک کردن، حتماً یک بکاپ کامل در /var/backups/daftar/ گرفته می‌شود؛ اگر بکاپ نشود، چیزی پاک نمی‌شود.
# کاربر و رمز ورود و تنظیمات (پورت، واحد پول) دست نمی‌خورند.
# برگرداندن بکاپ:
#   sudo systemctl stop daftar
#   sudo cat /var/backups/daftar/pre-reset-....dump | sudo -u postgres pg_restore --clean --if-exists -d daftar
#   sudo systemctl start daftar
set -euo pipefail
DB=daftar
DIR=/var/backups/daftar
CONFIRM="پاک کن"

if [[ $EUID -ne 0 ]]; then echo "با sudo اجرا کنید: sudo daftar-reset"; exit 1; fi

psql_q() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -tAc "$1"; }

echo "تعداد فعلی:"
echo "  سند:      $(psql_q 'SELECT count(*) FROM journal_entries')"
echo "  حساب:     $(psql_q 'SELECT count(*) FROM accounts')"
echo "  تفصیلی:   $(psql_q 'SELECT count(*) FROM details')"
echo
echo "همه‌ی سندها، حساب‌ها، زیرحساب‌ها و تفصیلی‌ها پاک می‌شوند. کاربر، رمز و تنظیمات می‌مانند."
echo "قبلش فایل اکسل را از صفحه‌ی تنظیمات دانلود کرده باشید."
read -r -p "برای ادامه دقیقاً بنویسید «$CONFIRM»: " ans
if [[ "$ans" != "$CONFIRM" ]]; then echo "لغو شد. چیزی پاک نشد."; exit 1; fi

mkdir -p "$DIR"
BK="$DIR/pre-reset-$(date +%F-%H%M%S).dump"
echo "==> گرفتن بکاپ در $BK"
if ! sudo -u postgres pg_dump -Fc "$DB" > "$BK" || [[ ! -s "$BK" ]]; then
  echo "بکاپ گرفته نشد؛ هیچ چیزی پاک نشد."; rm -f "$BK"; exit 1
fi
# مطمئن شو فایل بکاپ سالم و قابل خواندن است
if ! pg_restore --list "$BK" >/dev/null; then
  echo "فایل بکاپ سالم نیست؛ هیچ چیزی پاک نشد."; exit 1
fi
chmod 600 "$BK"
echo "    بکاپ سالم است ($(du -h "$BK" | cut -f1))."

echo "==> پاک کردن داده‌ها"
psql_q 'BEGIN; TRUNCATE journal_entries, details, accounts RESTART IDENTITY; COMMIT;' >/dev/null
echo "انجام شد. دفتر خالی است و کدها دوباره از اول (۱۰۱) شروع می‌شوند."
echo "برای برگرداندن همه چیز:"
echo "  sudo systemctl stop daftar && sudo cat $BK | sudo -u postgres pg_restore --clean --if-exists -d $DB && sudo systemctl start daftar"
