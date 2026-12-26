#!/bin/bash
# Mac tarama köprüsünü derler: kopru-mac/build/4D1A Tarama.app (Apple işlemcili + Intel, macOS 13+).
#   KOPRU_IMZA="Developer ID Application: …" ./derle.sh   → gerçek imza; verilmezse yerel (ad-hoc) imza atılır
#   ./derle.sh --sinama                                    → sahte tarayıcılı sınama derlemesi (build-sinama/), dağıtılmaz
set -euo pipefail
cd "$(dirname "$0")"
cikti=build; ek=(); bayrak=()
if [[ "${1:-}" == "--sinama" ]]; then cikti=build-sinama; ek=(sinama/SahteArka.swift); bayrak=(-D SINAMA); fi
app="$cikti/4D1A Tarama.app"
rm -rf "$cikti"; mkdir -p "$app/Contents/MacOS" "$cikti/ara"
for mimari in arm64 x86_64; do
  xcrun swiftc -O -swift-version 5 -target "$mimari-apple-macos13.0" ${bayrak[@]+"${bayrak[@]}"} \
    Kaynak/*.swift ${ek[@]+"${ek[@]}"} -o "$cikti/ara/$mimari"
done
lipo -create "$cikti/ara/arm64" "$cikti/ara/x86_64" -output "$app/Contents/MacOS/4D1A-Tarama"
cp Info.plist "$app/Contents/Info.plist"
[[ $cikti == build-sinama ]] && plutil -replace CFBundleIdentifier -string com.4d1a.tarama-koprusu.sinama "$app/Contents/Info.plist"
rm -rf "$cikti/ara"
imza="${KOPRU_IMZA:--}"
if [[ "$imza" == "-" ]]; then codesign --force --options runtime --sign - "$app"
else codesign --force --options runtime --timestamp --sign "$imza" "$app"; fi
codesign --verify --strict "$app"
echo "Hazır: kopru-mac/$app"
