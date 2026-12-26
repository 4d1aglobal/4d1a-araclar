#!/usr/bin/env bash
# Üretilen Mac programının imzasını ve Apple onayını denetler, durumu taslak sürüm notuna yazar.
set -euo pipefail
out="$(cd "$(dirname "$0")/.." && pwd)/dist"
found=0
while IFS= read -r app; do
  found=1
  echo "== $app"
  codesign --verify --deep --strict --verbose=2 "$app"
  if [ -n "${CSC_LINK:-}" ]; then
    codesign -dv --verbose=2 "$app" 2>&1 | grep 'Authority=Developer ID Application'
    xcrun stapler validate "$app"
    spctl --assess --type execute --verbose=2 "$app"
  fi
done < <(find "$out" -maxdepth 2 -name '*.app' -type d)
[ "$found" = 1 ] || { echo "Mac programı üretilmemiş."; exit 1; }
if [ -n "${CSC_LINK:-}" ]; then durum='Mac: imzalı ve Apple onaylı'
else durum='Mac: İMZASIZ. İlk açılışta Sistem Ayarları > Gizlilik ve Güvenlik üzerinden izin gerekir, program kendini güncellemez.'; fi
echo "- $durum" > "$out/imza-durumu-mac.txt"
