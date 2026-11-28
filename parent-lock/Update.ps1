# ParentLock updater for a computer where ParentLock is ALREADY installed.
# Run via update.bat (asks for administrator rights). Keeps the bot, chat and kids' accounts.
#   -DailyNet "19:00"      block the internet every day at this time ("none" turns it off; default 19:00)
#   -KeepKidsStandard      do NOT give the kids' accounts their administrator rights back
#   -PcName "name"         the name this computer shows in Telegram (several computers can share one bot)
# Output also goes to update-result.txt next to this script; it ends with UPDATE OK or UPDATE FAILED.
#Requires -Version 5.1
param([string]$DailyNet = '19:00', [switch]$KeepKidsStandard, [string]$PcName = '')

$ErrorActionPreference = 'Stop'
$Base     = 'C:\ProgramData\ParentLock'
$TaskName = 'ParentLock'
$SrcDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
Start-Transcript -Path (Join-Path $SrcDir 'update-result.txt') -Force | Out-Null
trap { Write-Host "UPDATE FAILED: $_" -ForegroundColor Red; try { Stop-Transcript | Out-Null } catch {}; exit 1 }

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run update.bat (it asks for administrator rights).' }
if (-not (Test-Path (Join-Path $Base 'config.json'))) { throw 'ParentLock is not installed here - run install.bat instead.' }
if (-not (Test-Path (Join-Path $SrcDir 'ParentLock.ps1'))) { throw 'ParentLock.ps1 is missing next to Update.ps1.' }

# 1. stop the running agent
Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -like '*ParentLock.ps1*' } |
    ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate | Out-Null }
Start-Sleep -Seconds 2

# 2. new program files
Copy-Item (Join-Path $SrcDir 'ParentLock.ps1') (Join-Path $Base 'ParentLock.ps1') -Force
Copy-Item (Join-Path $SrcDir 'Uninstall.ps1') (Join-Path $Base 'Uninstall.ps1') -Force -ErrorAction SilentlyContinue
Write-Host 'Program files updated.'

# 3. daily internet block -> state.json
$statePath = Join-Path $Base 'state.json'
$state = if (Test-Path $statePath) { Get-Content $statePath -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }
if ($DailyNet -eq 'none') {
    $state | Add-Member -NotePropertyName dailyNet -NotePropertyValue '' -Force
    Write-Host 'Daily internet block: off'
} else {
    $m = [regex]::Match($DailyNet, '^(\d{1,2}):(\d{2})$')
    if (-not $m.Success -or [int]$m.Groups[1].Value -gt 23 -or [int]$m.Groups[2].Value -gt 59) { throw "Bad -DailyNet '$DailyNet' (use HH:MM)." }
    $hh = [int]$m.Groups[1].Value; $mm = [int]$m.Groups[2].Value
    $done = if ((Get-Date) -ge (Get-Date).Date.AddHours($hh).AddMinutes($mm)) { (Get-Date).ToString('yyyy-MM-dd') } else { '' }
    $state | Add-Member -NotePropertyName dailyNet -NotePropertyValue ('{0:00}:{1:00}' -f $hh, $mm) -Force
    $state | Add-Member -NotePropertyName dailyDone -NotePropertyValue $done -Force
    Write-Host "Daily internet block: every day at $($state.dailyNet)"
}
if ($PcName) {
    $state | Add-Member -NotePropertyName pcName -NotePropertyValue $PcName -Force
    Write-Host "Name in Telegram: $PcName"
}
$state | ConvertTo-Json | Set-Content $statePath -Encoding UTF8

# 4. give the kids' accounts their administrator rights back (unless told not to)
$config = Get-Content (Join-Path $Base 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $KeepKidsStandard) {
    foreach ($u in @($config.kidAccounts)) {
        try { Add-LocalGroupMember -SID 'S-1-5-32-544' -Member $u; Write-Host "'$u' is an administrator again (from the next sign-in)." }
        catch { Write-Host "'$u' is already an administrator." }
    }
}

# 5. permissions: folder for SYSTEM + Administrators only, files inherit
& icacls.exe $Base /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /Q | Out-Null
& icacls.exe "$Base\*" /reset /T /Q | Out-Null

# 6. start again and make sure it really runs
$startedAt = Get-Date
Start-ScheduledTask -TaskName $TaskName
$logPath = Join-Path $Base 'log.txt'
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
    Start-Sleep -Seconds 1
    if ((Test-Path $logPath) -and (Get-Item $logPath).LastWriteTime -ge $startedAt.AddSeconds(-2)) {
        $ok = [bool](Get-Content $logPath -Tail 20 -Encoding UTF8 | Select-String -SimpleMatch 'agent started')
    }
}
if (-not $ok) { throw "The agent did not start (task result: $((Get-ScheduledTaskInfo -TaskName $TaskName).LastTaskResult))." }
Write-Host 'Agent is running. You should get a Telegram message that the computer is on.' -ForegroundColor Green
Write-Host 'UPDATE OK'
try { Stop-Transcript | Out-Null } catch {}
