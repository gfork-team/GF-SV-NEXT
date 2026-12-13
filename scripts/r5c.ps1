<#
    Run shell fragments on R5C (iStoreOS router, 192.168.100.1).

    Usage:
        . .\scripts\r5c.ps1
        Invoke-R5C -Script 'uname -a'
        Send-R5CFile -Local .\gateway -Remote /opt/gfork -Recurse
        Get-R5CFile  -Remote /opt/gfork/x.log -Local .\x.log

    Notes:
    - Uses PuTTY plink/pscp: Windows OpenSSH cannot take a password
      non-interactively.
    - The password is read from $env:GFORK_R5C_PASSWORD only (never stored
      here); the host key is pinned.
    - The fragment is base64-encoded before transport so PowerShell does not
      eat quotes/braces. Keep this file ASCII-only: PowerShell misreads
      BOM-less UTF-8 as ANSI and breaks string literals.
#>

$script:R5C_HOSTKEY = 'SHA256:NMIR0aavomQnwTO6B9wbUDuUfpdAfIbx2RofH2Zgsfo'
$script:R5C_HOST = '192.168.100.1'
$script:R5C_USER = 'root'
$script:Plink = 'C:\Program Files\PuTTY\plink.exe'
$script:Pscp = 'C:\Program Files\PuTTY\pscp.exe'

function Get-R5CArgs {
    $pw = $env:GFORK_R5C_PASSWORD
    if (-not $pw) { throw 'GFORK_R5C_PASSWORD is not set' }
    return @('-ssh', '-batch', '-hostkey', $script:R5C_HOSTKEY, '-l', $script:R5C_USER, '-pw', $pw)
}

function Invoke-R5C {
    param([Parameter(Mandatory)][string]$Script)
    # busybox on iStoreOS has no base64 applet: ship the fragment as a file instead.
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("r5c-" + [guid]::NewGuid().ToString('N') + ".sh")
    [IO.File]::WriteAllText($tmp, ($Script -replace "`r`n", "`n"), (New-Object Text.UTF8Encoding $false))
    try {
        Send-R5CFile -Local $tmp -Remote '/tmp/r5c.sh' | Out-Null
        $out = & $script:Plink @(Get-R5CArgs) $script:R5C_HOST 'sh /tmp/r5c.sh' 2>&1
        $code = $LASTEXITCODE
        $out
        if ($code -ne 0) { Write-Warning "R5C exit code: $code" }
    } finally {
        Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    }
}

function Send-R5CFile {
    param(
        [Parameter(Mandatory)][string]$Local,
        [Parameter(Mandatory)][string]$Remote,
        [switch]$Recurse
    )
    $pscpArgs = @('-batch', '-hostkey', $script:R5C_HOSTKEY, '-l', $script:R5C_USER,
        '-pw', $env:GFORK_R5C_PASSWORD)
    if ($Recurse) { $pscpArgs += '-r' }
    $pscpArgs += $Local
    $pscpArgs += "$($script:R5C_USER)@$($script:R5C_HOST):$Remote"
    & $script:Pscp @pscpArgs 2>&1
    if ($LASTEXITCODE -ne 0) { Write-Warning "pscp exit code: $LASTEXITCODE" }
}

function Get-R5CFile {
    param(
        [Parameter(Mandatory)][string]$Remote,
        [Parameter(Mandatory)][string]$Local
    )
    $pscpArgs = @('-batch', '-hostkey', $script:R5C_HOSTKEY, '-l', $script:R5C_USER,
        '-pw', $env:GFORK_R5C_PASSWORD,
        "$($script:R5C_USER)@$($script:R5C_HOST):$Remote", $Local)
    & $script:Pscp @pscpArgs 2>&1
    if ($LASTEXITCODE -ne 0) { Write-Warning "pscp exit code: $LASTEXITCODE" }
}
