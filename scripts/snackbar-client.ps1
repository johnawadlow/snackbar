<#
.SYNOPSIS
Add, rotate, or revoke a snackbar client credential.

.DESCRIPTION
Clients are entries in the SNACKBAR_TOKENS env var on Vercel (a JSON object
mapping token -> author). This script generates the token, merges the map,
pushes it back, and redeploys.

The new connector URL goes to the clipboard, never to stdout, so the script is
safe to run from inside an AI session: the transcript sees that a rotation
happened, not the credential it produced.

.EXAMPLE
.\snackbar-client.ps1 -Name phone
.EXAMPLE
.\snackbar-client.ps1 -Name work
.EXAMPLE
.\snackbar-client.ps1 -Name phone -Remove
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-z0-9][a-z0-9-]*$')]
    [string]$Name,

    [switch]$Remove,

    [string]$BaseUrl = $env:SNACKBAR_BASE_URL,

    [switch]$NoDeploy
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0

$repoRoot = Split-Path -Parent $PSScriptRoot
$envVar = 'SNACKBAR_TOKENS'
$target = 'production'

function Invoke-Vercel {
    param([Parameter(ValueFromRemainingArguments)][string[]]$VercelArgs)
    $output = & npx --yes vercel@latest @VercelArgs 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "vercel $($VercelArgs -join ' ') failed:`n$($output -join "`n")"
    }
    return $output
}

function New-SnackbarToken {
    $bytes = [byte[]]::new(24)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }

    $b64 = [Convert]::ToBase64String($bytes)
    'snk_' + $b64.Replace('+', '-').Replace('/', '_').TrimEnd('=')
}

# Vercel writes dotenv lines as NAME="value" with embedded quotes backslashed.
function Read-EnvValue {
    param([string]$Path, [string]$Key)

    $line = Get-Content -LiteralPath $Path -Encoding UTF8 |
        Where-Object { $_ -like "$Key=*" } |
        Select-Object -First 1
    if (-not $line) { return $null }

    $raw = $line.Substring($Key.Length + 1)
    if ($raw.Length -ge 2 -and $raw.StartsWith('"') -and $raw.EndsWith('"')) {
        $raw = $raw.Substring(1, $raw.Length - 2)
    }
    $raw.Replace('\"', '"')
}

if (-not $BaseUrl) {
    throw "BaseUrl is required. Pass -BaseUrl https://your-deployment.vercel.app, or set SNACKBAR_BASE_URL in your profile."
}
$BaseUrl = $BaseUrl.TrimEnd('/')

# vercel link writes project.json for a directory link, repo.json when it
# recognizes the git remote and links the whole repo. Either one means linked.
$linked = @('project.json', 'repo.json') |
    Where-Object { Test-Path -LiteralPath (Join-Path $repoRoot ".vercel/$_") }
if (-not $linked) {
    throw "$repoRoot is not linked to a Vercel project. Run 'npx vercel login' and 'npx vercel link' first."
}

Push-Location $repoRoot
$pullFile = Join-Path ([System.IO.Path]::GetTempPath()) ("snackbar-env-{0}.tmp" -f [guid]::NewGuid())
try {
    Write-Host "Reading current clients from Vercel..."
    Invoke-Vercel env pull $pullFile --environment=$target --yes | Out-Null

    $rawMap = Read-EnvValue -Path $pullFile -Key $envVar
    if (-not $rawMap) {
        throw "$envVar came back empty. Check that it is set on the $target environment."
    }
    # Sensitive vars are write-only: env pull returns this placeholder, not the value.
    if ($rawMap -eq '[SENSITIVE]') {
        throw "$envVar is marked Sensitive in Vercel, so its value cannot be read back and cannot be merged. Unmark it, or move to one env var per client."
    }

    $parsed = $rawMap | ConvertFrom-Json

    # 5.1 has no ConvertFrom-Json -AsHashtable, so walk the properties instead.
    $map = [ordered]@{}
    foreach ($prop in $parsed.PSObject.Properties) {
        if ($prop.Value -ne $Name) { $map[$prop.Name] = $prop.Value }
    }

    $removedCount = @($parsed.PSObject.Properties).Count - $map.Count

    if ($Remove) {
        if ($removedCount -eq 0) { throw "No client named '$Name' to remove." }
        if ($map.Count -eq 0) { throw "Refusing to remove '$Name': it is the last client, and an empty map locks you out." }
        Write-Host "Revoking '$Name' ($removedCount token(s))."
        $newToken = $null
    }
    else {
        $newToken = New-SnackbarToken
        $map[$newToken] = $Name
        $verb = if ($removedCount -gt 0) { "Rotating" } else { "Adding" }
        Write-Host "$verb client '$Name'."
    }

    $json = ($map | ConvertTo-Json -Compress)

    Write-Host "Updating $envVar..."
    Invoke-Vercel env rm $envVar $target --yes | Out-Null
    $json | & npx --yes vercel@latest env add $envVar $target | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to write $envVar. The old value has been removed; re-run this script to restore a working map." }

    if ($NoDeploy) {
        Write-Host "Skipped redeploy (-NoDeploy). The change is live only after the next deploy."
    }
    else {
        $dirty = git status --porcelain
        if ($dirty) {
            throw "Working tree is dirty, so a deploy from here would ship uncommitted changes. Commit, stash, or re-run with -NoDeploy."
        }
        Write-Host "Redeploying to production..."
        Invoke-Vercel deploy --prod | Out-Null
    }

    if ($newToken) {
        Set-Clipboard -Value "$BaseUrl/api/mcp/$newToken"
        Write-Host ""
        Write-Host "Done. Connector URL for '$Name' is on your clipboard."
        Write-Host "Paste it into the claude.ai connector, then verify a capture before closing this window."
    }
    else {
        Write-Host ""
        Write-Host "Done. '$Name' is revoked. Remove its connector from claude.ai."
    }
}
finally {
    Pop-Location
    if (Test-Path -LiteralPath $pullFile) {
        Remove-Item -LiteralPath $pullFile -Force
    }
}
