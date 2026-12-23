# The nightly copy of the files that people uploaded to ByKonsol, on a Windows computer. Needs nothing installed.
# Made for Windows PowerShell 5.1. Explained in docs/engineering/DISASTER_RECOVERY.md.
#   files-copy.ps1 -Setup    once: makes the key of this computer, shows its fingerprint, starts the copy every night
#   files-copy.ps1           one copy now
# In the folder of this script: "current" (the files as they are now), "old" (replaced and deleted files, 30 days),
# "list of files.csv", "LAST COPY.txt", and "COPY FAILED.txt" when the last copy did not work.
param(
  [switch]$Setup,
  [string]$Address = 'https://ffbdbvfbcayxmemqddxd.supabase.co/functions/v1/files-copy',
  [string]$At = '01:30'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$KeepDays = 30
$LongestPath = 230
$Root = $PSScriptRoot
$Current = Join-Path $Root 'current'
$Old = Join-Path $Root 'old'
$KeyFile = Join-Path $Root 'key.txt'
$ListFile = Join-Path $Root 'list.json'
$Failed = Join-Path $Root 'COPY FAILED.txt'
$Stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$Utf8 = New-Object System.Text.UTF8Encoding $false
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Get-TextHash([string]$Text) {
  $sha = [Security.Cryptography.SHA256]::Create()
  return -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Text)) | ForEach-Object { $_.ToString('x2') })
}

function Install-Copy {
  if (-not (Test-Path -LiteralPath $KeyFile)) {
    $bytes = New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $new = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    # Windows locks the key: only this person on this computer can read it
    ConvertTo-SecureString $new -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $KeyFile -Encoding ASCII
  }
  $command = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "{0}"' -f $PSCommandPath
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $command -WorkingDirectory $Root
  # a computer that is off at that time makes the copy when it is on again
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2)
  $trigger = New-ScheduledTaskTrigger -Daily -At $At
  Register-ScheduledTask -TaskName 'ByKonsol files copy' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Write-Output ('Fingerprint of the key: ' + (Get-TextHash (Read-Key)))
}

function Read-Key {
  $locked = (Get-Content -LiteralPath $KeyFile -Raw).Trim() | ConvertTo-SecureString
  return (New-Object System.Net.NetworkCredential '', $locked).Password
}

function Send-Question($Question) {
  $body = $Utf8.GetBytes((ConvertTo-Json $Question -Compress))
  return Invoke-RestMethod -Uri $Address -Method Post -Body $body -ContentType 'application/json; charset=utf-8' -UseBasicParsing -TimeoutSec 120
}

# The place of a file under "current". A name that Windows cannot keep, a very long one, or one that differs from another
# only in capitals gets a short name; "list of files.csv" says which is which.
function Get-Place($File, $Taken) {
  $sep = [IO.Path]::DirectorySeparatorChar
  $place = $File.bucket + $sep + $File.path.Replace('/', $sep)
  $odd = "$($File.bucket)/$($File.path)" -match '[<>:"|?*\\\x00-\x1f]|[ .](/|$)|(^|/)(/|$)|(^|/)(con|prn|aux|nul|com\d|lpt\d)(\.|/|$)'
  if ($odd -or ($Current.Length + $place.Length) -gt $LongestPath -or $Taken.ContainsKey($place.ToLowerInvariant())) {
    $ending = if ($File.path -match '\.[A-Za-z0-9]{1,8}$') { $Matches[0] } else { '' }
    $place = 'short names' + $sep + (Get-TextHash "$($File.bucket)/$($File.path)").Substring(0, 32) + $ending
  }
  $Taken[$place.ToLowerInvariant()] = $true
  return $place
}

function Test-Copy($Entry, [string]$Path) {
  return (Test-Path -LiteralPath $Path -PathType Leaf) -and ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -eq $Entry.sha256)
}

function Move-ToOld([string]$Place) {
  $from = Join-Path $Current $Place
  if (-not (Test-Path -LiteralPath $from)) { return }
  $to = Join-Path (Join-Path $Old $Stamp) $Place
  [IO.Directory]::CreateDirectory((Split-Path -Parent $to)) | Out-Null
  Move-Item -LiteralPath $from -Destination $to
}

# Downloads beside the old copy and looks at it before it takes its place: a night that is cut off spoils nothing.
function Save-File($File, [string]$Place) {
  if (-not $File.url) { throw 'Supabase lists this file but does not give it' }
  $target = Join-Path $Current $Place
  $part = Join-Path $Root 'unfinished.part'
  [IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
  for ($turn = 1; ; $turn++) {
    try { Invoke-WebRequest -Uri $File.url -OutFile $part -UseBasicParsing -TimeoutSec 600; break }
    catch { if ($turn -ge 3) { throw }; Start-Sleep -Seconds (2 * $turn) }
  }
  $size = (Get-Item -LiteralPath $part).Length
  if ($size -ne $File.size) { throw "It has $size bytes instead of $($File.size)" }
  if ($File.md5 -and (Get-FileHash -LiteralPath $part -Algorithm MD5).Hash -ne $File.md5) { throw 'It is not what Supabase has' }
  Move-ToOld $Place
  Move-Item -LiteralPath $part -Destination $target
  return (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
}

function Copy-Files {
  $key = Read-Key
  $before = @()
  if (Test-Path -LiteralPath $ListFile) { $before = @((Get-Content -LiteralPath $ListFile -Raw -Encoding UTF8 | ConvertFrom-Json).files) }
  $files = @((Send-Question @{ key = $key }).files)
  if ($files.Count -eq 0 -and $before.Count -gt 0) { throw 'Supabase shows no files at all, last time there were some. Nothing was changed.' }
  $known = @{}
  foreach ($b in $before) { $known["$($b.bucket)/$($b.path)"] = $b }
  $taken = @{}; $now = @(); $wrong = @(); $added = 0; $bytes = 0
  foreach ($f in $files) {
    $name = "$($f.bucket)/$($f.path)"
    $place = Get-Place $f $taken
    $had = $known[$name]
    try {
      # every copy is read again every night: a damaged one is fetched again
      if ($had -and $had.version -ceq $f.version -and $had.place -ceq $place -and (Test-Copy $had (Join-Path $Current $place))) { $sha = $had.sha256 }
      else { $sha = Save-File $f $place; $added++ }
      $now += [pscustomobject]@{ bucket = $f.bucket; path = $f.path; version = $f.version; type = $f.type; size = $f.size; sha256 = $sha; place = $place }
      $bytes += $f.size
    } catch {
      $wrong += "${name}: $($_.Exception.Message)"
      if ($had) { $now += $had; $taken[$had.place.ToLowerInvariant()] = $true }
    }
  }
  foreach ($b in $before) { if (-not $taken.ContainsKey($b.place.ToLowerInvariant())) { Move-ToOld $b.place } }
  [IO.File]::WriteAllText("$ListFile.new", (ConvertTo-Json @{ made = (Get-Date).ToString('o'); files = $now } -Depth 4), $Utf8)
  Move-Item -LiteralPath "$ListFile.new" -Destination $ListFile -Force
  $now | Select-Object bucket, path, size, place | Export-Csv -LiteralPath (Join-Path $Root 'list of files.csv') -NoTypeInformation -Encoding UTF8
  if (Test-Path -LiteralPath $Old) {
    $limit = (Get-Date).AddDays(-$KeepDays).ToString('yyyy-MM-dd_HHmmss')
    Get-ChildItem -LiteralPath $Old -Directory | Where-Object { $_.Name -match '^\d{4}-\d\d-\d\d_\d{6}$' -and [string]::CompareOrdinal($_.Name, $limit) -lt 0 } |
      Remove-Item -Recurse -Force
  }
  if ($wrong.Count) { throw ("$($wrong.Count) of $($files.Count) files could not be copied, the others were:`r`n" + ($wrong -join "`r`n")) }
  Send-Question @{ key = $key; done = @{ files = $now.Count; bytes = $bytes } } | Out-Null
  return '{0}: {1} files, {2:N1} MB, {3} new. Every file was compared.' -f (Get-Date -Format 'yyyy-MM-dd HH:mm'), $now.Count, ($bytes / 1MB), $added
}

if ($Setup) { Install-Copy; exit 0 }
try {
  $said = Copy-Files
  [IO.File]::WriteAllText((Join-Path $Root 'LAST COPY.txt'), $said + "`r`n", $Utf8)
  if (Test-Path -LiteralPath $Failed) { Remove-Item -LiteralPath $Failed }
  Write-Output $said
} catch {
  $said = "$(Get-Date -Format 'yyyy-MM-dd HH:mm'): the copy did not work. $($_.Exception.Message)"
  [IO.File]::WriteAllText($Failed, $said + "`r`n", $Utf8)
  Write-Output $said
  exit 1
}
