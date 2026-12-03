# TezExpress kodini Oracle serveriga (tezexperes.uz) yuklaydi va setup-server.sh bilan o'rnatadi.
# data/ papkasi hech qachon yuborilmaydi: domendagi baza va fayllar o'zgarmaydi.
# Ishlatish: deploy.bat (yoki: powershell -File deploy\oracle\deploy.ps1 [-Yes])
param([switch]$Yes)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Server = 'ubuntu@130.61.85.37'
$Key    = Join-Path $env:USERPROFILE '.ssh\tezexpress_oci'
$Site   = 'https://tezexperes.uz'
$App    = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$SshOpt = @('-i', $Key, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes')
$Remote = '/tmp/bts-express-deploy.tgz'
$Tar    = Join-Path $env:WINDIR 'System32\tar.exe'
$Ssh    = Join-Path $env:WINDIR 'System32\OpenSSH\ssh.exe'
$Scp    = Join-Path $env:WINDIR 'System32\OpenSSH\scp.exe'

function Fail($msg) { Write-Host "XATO: $msg" -ForegroundColor Red; exit 1 }
function Step($msg) { Write-Host "`n== $msg" -ForegroundColor Cyan }

Step "Tekshiruv"
foreach ($f in 'server.py', 'deploy\oracle\setup-server.sh', 'static\index.html') {
    if (-not (Test-Path (Join-Path $App $f))) { Fail "$f topilmadi" }
}
if (-not (Test-Path $Key)) { Fail "SSH kalit topilmadi: $Key" }

$Files = @(Get-ChildItem $App -File | Where-Object { $_.Extension -in '.py', '.txt', '.md', '.sh', '.bat' } | ForEach-Object Name)
$Dirs  = @('static', 'deploy', 'docs', 'tests' | Where-Object { Test-Path (Join-Path $App $_) })

$py = @($Files | Where-Object { $_ -like '*.py' } | ForEach-Object { Join-Path $App $_ })
& py -3 -c "import ast, sys; [ast.parse(open(f, encoding='utf-8').read(), f) for f in sys.argv[1:]]" @py
if ($LASTEXITCODE -ne 0) { Fail "Python kodida sintaksis xatosi bor (yuqoriga qarang). Domen o'zgartirilmadi." }
if (Get-Command node -ErrorAction SilentlyContinue) {
    foreach ($js in Get-ChildItem (Join-Path $App 'static') -Filter *.js) {
        & node --check $js.FullName
        if ($LASTEXITCODE -ne 0) { Fail "$($js.Name) da sintaksis xatosi bor. Domen o'zgartirilmadi." }
    }
}
Write-Host "Kod sintaksisi to'g'ri"

Step "Paket"
$Pkg = Join-Path $env:TEMP ("bts-express-{0}.tgz" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
& $Tar -czf $Pkg -C $App --exclude=__pycache__ --exclude=*.pyc @($Files + $Dirs)
if ($LASTEXITCODE -ne 0) { Fail "Paket yaratilmadi" }
$entries = & $Tar -tzf $Pkg
if ($entries | Where-Object { $_ -match '^(\./)?data/' }) { Remove-Item $Pkg; Fail "Paketga data/ tushib qolgan, yuborilmadi" }
Write-Host ("{0} ta fayl, {1:N0} KB: {2}" -f @($entries | Where-Object { $_ -notmatch '/$' }).Count, ((Get-Item $Pkg).Length / 1KB), (($Files + $Dirs) -join ', '))

if (-not $Yes) {
    $a = Read-Host "`n$Site yangilansinmi? Sayt taxminan 1 daqiqa to'xtaydi (ha/yo'q)"
    if ($a -notin 'ha', 'h', 'y', 'yes') { Remove-Item $Pkg; Write-Host "Bekor qilindi"; exit 0 }
}

Step "Serverga yuklash"
& $Scp @SshOpt $Pkg "${Server}:$Remote"
if ($LASTEXITCODE -ne 0) { Fail "Yuklab bo'lmadi" }
Remove-Item $Pkg

Step "O'rnatish (setup-server.sh)"
& $Ssh @SshOpt $Server "sudo -n bash /opt/bts-express/deploy/oracle/setup-server.sh $Remote; rc=`$?; rm -f $Remote; exit `$rc"
if ($LASTEXITCODE -ne 0) {
    Fail "O'rnatishda xato. Avvalgi kod serverda /opt/bts-express.old papkasida saqlangan."
}

Step "Domen tekshiruvi"
for ($i = 1; $i -le 10; $i++) {
    try {
        $h = Invoke-RestMethod "$Site/api/health" -TimeoutSec 10
        if ($h.status -eq 'ok') {
            Write-Host "TAYYOR: $Site ishlayapti (versiya $($h.version), baza: $($h.storage))" -ForegroundColor Green
            exit 0
        }
    } catch { Start-Sleep -Seconds 3 }
}
Fail "$Site javob bermayapti. Avvalgi kod serverda /opt/bts-express.old papkasida."
