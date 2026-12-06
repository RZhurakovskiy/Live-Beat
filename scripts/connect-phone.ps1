[CmdletBinding()]
param(
    [ValidatePattern('^\S+:\d+$')]
    [string] $Address,

    [ValidatePattern('^\S+:\d+$')]
    [string] $PairAddress
)

$ErrorActionPreference = 'Stop'
$adb = (Get-Command adb -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source

if (!$adb) {
    throw 'Добавь Android SDK Platform-Tools в PATH, чтобы команда adb была доступна.'
}

if ($PairAddress) {
    if (!$Address) {
        throw 'Для сопряжения укажи -PairAddress из окна с кодом и -Address с главного экрана отладки.'
    }

    & $adb pair $PairAddress
    if ($LASTEXITCODE -ne 0) {
        throw 'Сопряжение не прошло. Открой новый код на телефоне и используй порт из окна с кодом.'
    }
}

if (!$Address) {
    $connected = @(
        & $adb devices | ForEach-Object {
            if ($_ -match '^(\S+(?::\d+|\._adb-tls-connect\._tcp(?:\.local\.?)?))\s+device\s*$') {
                $Matches[1]
            }
        }
    )

    if ($connected.Count -eq 1) {
        Write-Output "Телефон уже подключён по Wi-Fi ($($connected[0]))."
        return
    }

    for ($attempt = 0; $attempt -lt 6; $attempt++) {
        if ($attempt -gt 0) {
            Start-Sleep -Seconds 1
        }

        $targets = @(
            & $adb mdns services | ForEach-Object {
                if ($_ -match '\s_adb-tls-connect\._tcp\s+(\S+)\s*$') {
                    $Matches[1]
                }
            } | Sort-Object -Unique
        )

        if ($targets.Count -gt 0) {
            break
        }
    }

    if ($targets.Count -eq 0) {
        throw 'ADB не обнаружил телефон по Wi-Fi. Укажи текущий IP-адрес и порт с главного экрана «Отладка по Wi-Fi» через -Address.'
    }

    if ($targets.Count -gt 1 -or $connected.Count -gt 1) {
        throw "Обнаружено несколько подключений. Укажи адрес нужного телефона через -Address. Адреса в сети: $($targets -join ', ')."
    }

    $Address = $targets[0]
}

& $adb connect $Address
$state = & $adb -s $Address get-state 2>$null
if ($LASTEXITCODE -ne 0 -or $state -ne 'device') {
    throw 'ADB не подключился. Проверь «Отладку по Wi-Fi» и адрес. Если ПК исчез из списка сопряжённых устройств, укажи -PairAddress из окна с кодом и -Address с главного экрана отладки.'
}

Write-Output "Телефон подключён по Wi-Fi ($Address)."
