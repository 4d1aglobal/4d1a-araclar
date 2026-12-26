#!/bin/bash
# DMG'den kurar, imzayı ve mimariyi denetler, kurulu programı dener, kaldırır.
#   desktop/mac/kur-dene.sh <arm64|x64>        (x64, Apple işlemcili makinede Rosetta ile çalışır)
set -euo pipefail
mimari=$1; bagli=$(mktemp -d)
dmg=$(ls desktop/dist/*-"$mimari".dmg)
hdiutil attach "$dmg" -nobrowse -mountpoint "$bagli"
test -L "$bagli/Applications"
app="/Applications/$(cd "$bagli" && ls -d -- *.app)"
rm -rf "$app"; cp -R "$bagli"/*.app /Applications/
hdiutil detach "$bagli"
codesign --verify --deep --strict --verbose=2 "$app"
exe="$app/Contents/MacOS/$(defaults read "$app/Contents/Info" CFBundleExecutable)"
beklenen=$mimari; [[ $mimari == x64 ]] && beklenen=x86_64
[[ "$(lipo -archs "$exe")" == "$beklenen" ]]
[[ -x "$app/Contents/Helpers/4D1A Tarama.app/Contents/MacOS/4D1A-Tarama" ]]
if [[ $mimari == arm64 && $(uname -m) == x86_64 ]]; then
  rm -rf "$app"; echo "✓ imza ve içerik doğru (Intel makinede açılamaz, çalıştırılmadı)"; exit 0
fi
if [[ $mimari == x64 && $(uname -m) == arm64 ]]; then /usr/bin/pgrep -q oahd || softwareupdate --install-rosetta --agree-to-license; fi
if [[ $mimari == x64 && $(uname -m) == arm64 ]]; then
  # Rosetta ilk açılışta programın tamamını çevirir, dakikalar sürebilir. Kur-kaldır denemesi gerçek Intel makinede yapılır.
  ACILIS_SURESI=300000 node desktop/test/mac-dene.mjs "$exe" "$mimari"; rm -rf "$app"; exit 0
fi
node desktop/test/mac-dene.mjs "$exe" "$mimari"
rm -rf "$app"
node scripts/kurulum-denemesi/deneme.mjs --kurulum "$dmg"
