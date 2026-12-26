# Üretilen Windows dosyalarının imzasını denetler ve durumu taslak sürüm notuna yazar.
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot '../dist'
$files = @(Get-ChildItem $out -Filter *.exe) + @(Get-ChildItem (Join-Path $out 'win*-unpacked') -Filter *.exe -Recurse)
if (-not (Get-ChildItem $out -Filter *.exe)) { throw 'Kurulum dosyası üretilmemiş.' }
$signed = [bool]$env:ES_USERNAME
$bad = @()
foreach ($f in $files) {
  $s = Get-AuthenticodeSignature $f.FullName
  Write-Host ("{0,-45} {1,-14} {2}" -f $f.Name, $s.Status, $s.SignerCertificate.Subject)
  if (-not $signed) { continue }
  # Deneme sertifikasının kökü Windows'ta tanınmaz; denemede imzanın varlığına ve zaman damgasına bakılır.
  if ($env:IMZA_DENEME -eq '1') { $ok = $s.SignerCertificate -and $s.Status -notin 'NotSigned', 'HashMismatch' }
  else {
    $cn = $s.SignerCertificate.GetNameInfo('SimpleName', $false)
    $ok = $s.Status -eq 'Valid' -and $s.TimeStamperCertificate -and $cn -eq $env:WIN_PUBLISHER_NAME
  }
  if (-not $ok) { $bad += $f.Name }
}
if ($bad) { throw "İmzası geçersiz dosyalar: $($bad -join ', ')" }
$text = if ($env:IMZA_DENEME -eq '1') { 'Windows: deneme imzası (dağıtılmaz)' } elseif ($signed) { 'Windows: imzalı' } else { 'Windows: İMZASIZ. Kurulumda SmartScreen uyarısı çıkar, program kendini güncellemez.' }
Set-Content -Path (Join-Path $out 'imza-durumu-windows.txt') -Value "- $text" -Encoding utf8
