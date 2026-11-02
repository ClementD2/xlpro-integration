param(
    [string]$PackageDirectory = $PSScriptRoot,
    [string]$InstallRoot = (Join-Path $env:LOCALAPPDATA 'XLProIntegration'),
    [string]$TrustedSignerThumbprint,
    [switch]$AllowUnsignedEvaluation,
    [switch]$NoShortcut
)

$ErrorActionPreference = 'Stop'
$source = [IO.Path]::GetFullPath($PackageDirectory).TrimEnd('\')
$root = [IO.Path]::GetFullPath($InstallRoot).TrimEnd('\')
if ((Split-Path $root -Leaf) -ne 'XLProIntegration') { throw 'The installation root must be a dedicated XLProIntegration directory.' }
foreach ($directory in @($source, $root)) {
    $current = $directory
    while ($current) {
        if (Test-Path -LiteralPath $current) {
            if ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked installation directories are refused.' }
        }
        $parent = Split-Path $current -Parent
        if ($parent -eq $current) { break }
        $current = $parent
    }
}
$manifestBytes = [IO.File]::ReadAllBytes((Join-Path $source 'distribution.json'))
$manifest = (New-Object Text.UTF8Encoding($false, $true)).GetString($manifestBytes) | ConvertFrom-Json
if ($manifest.format -ne 'xlpro-integration-distribution' -or $manifest.version -notmatch '^\d+\.\d+\.\d+$' -or
    @($manifest.files).Count -lt 2 -or @($manifest.files).Count -gt 1000) { throw 'Invalid distribution manifest.' }
$seen = @{}
foreach ($entry in $manifest.files) {
    if ($entry.path -isnot [string] -or $entry.path -notmatch '^[a-zA-Z0-9 _.+\-\\]+$' -or
        $entry.path -match '(^|\\)\.\.?($|\\)' -or $entry.path -match '[. ](\\|$)' -or
        [IO.Path]::IsPathRooted($entry.path) -or $seen.ContainsKey($entry.path) -or
        $entry.sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid or duplicated package path.' }
    $seen[$entry.path] = $true
    $file = Join-Path $source $entry.path
    if ((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked package files are refused.' }
    $parent = Split-Path $file -Parent
    while ($parent -ne $source) {
        if ((Get-Item -LiteralPath $parent -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked package ancestors are refused.' }
        $parent = Split-Path $parent -Parent
    }
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $entry.sha256) { throw 'Package integrity verification failed.' }
}
if (-not $AllowUnsignedEvaluation) {
    $signature = Get-AuthenticodeSignature -LiteralPath (Join-Path $source 'XLPro Integration.exe')
    if ($TrustedSignerThumbprint -notmatch '^[a-fA-F0-9]{40}$' -or $signature.Status -ne 'Valid' -or
        $signature.SignerCertificate.Thumbprint -ne $TrustedSignerThumbprint) { throw 'A valid signature from an explicitly trusted signer is required. Do not bypass corporate policy.' }
    Add-Type -AssemblyName System.Security
    $content = New-Object Security.Cryptography.Pkcs.ContentInfo -ArgumentList (,$manifestBytes)
    $seal = New-Object Security.Cryptography.Pkcs.SignedCms -ArgumentList $content, $true
    $sealBytes = [IO.File]::ReadAllBytes((Join-Path $source 'distribution.p7s'))
    $seal.Decode($sealBytes)
    $seal.CheckSignature($false)
    if ($seal.SignerInfos.Count -ne 1 -or $seal.SignerInfos[0].Certificate.Thumbprint -ne $TrustedSignerThumbprint) {
        throw 'The complete file inventory must be sealed by the explicitly trusted signer, not merely the executable.'
    }
} elseif ($manifest.purpose -ne 'evaluation') { throw 'Unsigned installation is permitted only for an explicitly labelled evaluation.' }
$versions = Join-Path $root 'Versions'
New-Item -ItemType Directory -Path $versions -Force | Out-Null
if ((Get-Item -LiteralPath $versions -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked version directories are refused.' }
$lock = [IO.File]::Open((Join-Path $root 'install.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
$staging = Join-Path $versions ($manifest.version + '.pending-' + [Guid]::NewGuid().ToString('N'))
$target = Join-Path $versions $manifest.version
try {
    if (Test-Path -LiteralPath $target) { throw 'This version already exists. It is not overwritten or removed.' }
    New-Item -ItemType Directory -Path $staging | Out-Null
    foreach ($entry in $manifest.files) {
        $destination = Join-Path $staging $entry.path
        New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $source $entry.path) -Destination $destination
        if ((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash -ne $entry.sha256) { throw 'The staged copy failed integrity verification.' }
    }
    [IO.File]::WriteAllBytes((Join-Path $staging 'distribution.json'), $manifestBytes)
    if (-not $AllowUnsignedEvaluation) { [IO.File]::WriteAllBytes((Join-Path $staging 'distribution.p7s'), $sealBytes) }
    Move-Item -LiteralPath $staging -Destination $target
    if (-not $NoShortcut) {
        $programs = [Environment]::GetFolderPath('Programs')
        $shell = New-Object -ComObject WScript.Shell
        $shortcut = $shell.CreateShortcut((Join-Path $programs ('XLPro Integration ' + $manifest.version + '.lnk')))
        $shortcut.TargetPath = Join-Path $target 'XLPro Integration.exe'
        $shortcut.WorkingDirectory = $target
        $shortcut.Save()
    }
    Write-Output "Installed version $($manifest.version). Previous versions and the separate user profile were not modified. Close any older running version before opening this one."
} finally {
    $lock.Dispose()
    if (Test-Path -LiteralPath $staging) {
        foreach ($file in (Get-ChildItem -LiteralPath $staging -File -Recurse)) { Remove-Item -LiteralPath $file.FullName -Force }
        foreach ($directory in (Get-ChildItem -LiteralPath $staging -Directory -Recurse | Sort-Object FullName -Descending)) { Remove-Item -LiteralPath $directory.FullName }
        Remove-Item -LiteralPath $staging
    }
}
