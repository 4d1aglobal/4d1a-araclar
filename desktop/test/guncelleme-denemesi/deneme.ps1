# Gerçek güncelleme denemesi (GitHub'ın geçici Windows makinesi içindir; sertifika deposuna yazar).
# 1) 1.0.0 kurulur, 1.0.1 yerel adresten sunulur: program indirir, imzayı doğrular, kapanınca kurar.
# 2) Başka yayıncının imzaladığı 1.0.2 sunulur: program reddeder.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
if (-not $env:GITHUB_ACTIONS) { throw 'Bu deneme yalnızca GitHub Actions makinesinde çalışır.' }

function New-Cert($name) {
  $c = New-SelfSignedCertificate -Type CodeSigningCert -Subject "CN=$name" -CertStoreLocation Cert:\CurrentUser\My
  $f = Join-Path $env:RUNNER_TEMP "$name.cer"
  Export-Certificate -Cert $c -FilePath $f | Out-Null
  Import-Certificate -FilePath $f -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
  $c.Thumbprint
}
function Build($version, $publisher, $sha) {
  $env:DENEME_SURUM = $version; $env:DENEME_YAYINCI = $publisher; $env:DENEME_SHA1 = $sha; $env:DENEME_CIKTI = "deneme-$version"
  npx electron-builder --win --config test/guncelleme-denemesi/ayar.js --publish never
  if ($LASTEXITCODE) { throw "Derlenemedi: $version" }
}
$bizim = New-Cert 'Deneme Yayinci'; $baska = New-Cert 'Baska Yayinci'
Build '1.0.0' 'Deneme Yayinci' $bizim
Build '1.0.1' 'Deneme Yayinci' $bizim
Build '1.0.2' 'Baska Yayinci' $baska

$setup = (Resolve-Path 'deneme-1.0.0/*Kurulum*.exe').Path
Start-Process $setup -ArgumentList '/S' -Wait
$exe = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter '4D1A Optik Okuma.exe' | Select-Object -First 1
if (-not $exe) { throw 'Program kurulmadı.' }
$exe = $exe.FullName
$data = Join-Path $env:APPDATA '4D1A Optik Okuma'
if (-not (Test-Path $data)) { $data = Join-Path $env:APPDATA '4d1a-optik-okuma' }
New-Item -ItemType Directory -Force $data | Out-Null
# Soru ekranını atlamak için izin önceden verilmiş sayılır; iki olası klasöre de yazılır.
foreach ($n in '4D1A Optik Okuma', '4d1a-optik-okuma') {
  $d = Join-Path $env:APPDATA $n; New-Item -ItemType Directory -Force $d | Out-Null
  Set-Content (Join-Path $d 'guncelleme.json') '{"otomatik":true}' -Encoding ascii
  Set-Content (Join-Path $d 'ogrenci-verisi-yerine.txt') 'durmali' -Encoding ascii
}
function Version { (Get-Item $exe).VersionInfo.ProductVersion }
function Try-Update($folder, $seconds) {
  $log = Join-Path $env:RUNNER_TEMP "sunucu-$(Split-Path $folder -Leaf).txt"
  $srv = Start-Process node -ArgumentList 'test/guncelleme-denemesi/sunucu.js', $folder, $log -PassThru -NoNewWindow
  try {
    $p = Start-Process $exe -PassThru
    Start-Sleep $seconds
    $p.CloseMainWindow() | Out-Null
    if (-not $p.WaitForExit(20000)) { throw 'Program kapanmadı.' }
    Start-Sleep 40
  } finally { Stop-Process -Id $srv.Id }
  $text = Get-Content $log -Raw
  Write-Host $text
  $text
}
if ((Version) -notlike '1.0.0*') { throw "Beklenmeyen ilk sürüm: $(Version)" }
$log = Try-Update 'deneme-1.0.1' 90
if ((Version) -notlike '1.0.1*') { throw "Güncelleme kurulmadı, sürüm: $(Version)" }
if ($log -match 'kimlik: (?!00000000-0000-0000-0000-000000000000|yok)') { throw 'İstekte kurulum kimliği gitti.' }
if (-not (Test-Path (Join-Path $env:APPDATA '4D1A Optik Okuma\ogrenci-verisi-yerine.txt'))) { throw 'Güncelleme kullanıcı verisini sildi.' }
Write-Host 'TAMAM: 1.0.0 -> 1.0.1 kendiliğinden kuruldu, veri duruyor.'
$log = Try-Update 'deneme-1.0.2' 90
if ($log -notmatch '\.exe') { throw 'Yabancı imzalı paket hiç istenmedi; ret denenmiş olmadı.' }
if ((Version) -notlike '1.0.1*') { throw "Yabancı imzalı sürüm kuruldu: $(Version)" }
Write-Host 'TAMAM: başka yayıncının imzaladığı 1.0.2 reddedildi.'
