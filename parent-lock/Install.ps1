# ParentLock installer - run via install.bat (it asks for administrator rights).
# Console text is in English because the Windows console cannot show Hebrew correctly.
#
# Unattended mode (for automation):  Install.ps1 -AnswersFile C:\path\answers.json
#   answers.json = { "pcName": "...", "token": "...", "kidAccounts": ["noa","ben"],
#                    "parentName": "Parent", "parentPassword": "...",      (optional: creates/updates an admin account)
#                    "demoteAdmins": ["dad"],                               (optional: remove admin rights)
#                    "dailyNet": "19:00",                                   (optional: block the internet every day at this time)
#                    "demoteKids": false,                                   (optional: true = remove the kids' admin rights)
#                    "chatIds": ["123"] }                                   (optional: default = whoever messaged the bot)
#   The answers file is deleted after reading (it holds the token and password).
#   Output goes to install-result.txt next to the answers file; it ends with INSTALL OK or INSTALL FAILED.
#Requires -Version 5.1
param([string]$AnswersFile)

$ErrorActionPreference = 'Stop'
if ($AnswersFile) {
    $AnswersFile = (Resolve-Path $AnswersFile).Path
    $ResultFile = Join-Path (Split-Path -Parent $AnswersFile) 'install-result.txt'
    Start-Transcript -Path $ResultFile -Force | Out-Null
}
trap {
    Write-Host "INSTALL FAILED: $_" -ForegroundColor Red
    if ($AnswersFile) { try { Stop-Transcript | Out-Null } catch {} }
    exit 1
}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Base     = 'C:\ProgramData\ParentLock'
$TaskName = 'ParentLock'
$SrcDir   = Split-Path -Parent $MyInvocation.MyCommand.Path

function Say([string]$t, [string]$color = 'White') { Write-Host $t -ForegroundColor $color }
function Ask-YesNo([string]$q, [bool]$default) {
    $hint = if ($default) { '[Y/n]' } else { '[y/N]' }
    while ($true) {
        $a = (Read-Host "$q $hint").Trim().ToLower()
        if ($a -eq '') { return $default }
        if ($a -in 'y', 'yes') { return $true }
        if ($a -in 'n', 'no') { return $false }
    }
}
function Tg([string]$token, [string]$method, $params) {
    if ($null -eq $params) { $params = @{} }
    $wc = New-Object System.Net.WebClient
    $wc.Encoding = [Text.Encoding]::UTF8
    $wc.Headers['Content-Type'] = 'application/json; charset=utf-8'
    $bytes = [Text.Encoding]::UTF8.GetBytes(($params | ConvertTo-Json -Depth 10 -Compress))
    try { $resp = $wc.UploadData("https://api.telegram.org/bot$token/$method", 'POST', $bytes) }
    finally { $wc.Dispose() }
    [Text.Encoding]::UTF8.GetString($resp) | ConvertFrom-Json
}
function Get-AdminNames {
    $grpName = (New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')).Translate(
        [Security.Principal.NTAccount]).Value.Split('\')[-1]
    $grp = [ADSI]"WinNT://$env:COMPUTERNAME/$grpName,group"
    @($grp.psbase.Invoke('Members') | ForEach-Object { $_.GetType().InvokeMember('Name', 'GetProperty', $null, $_, $null) })
}
function SecureToPlain($s) {
    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
function Stop-Agent {
    try { Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue } catch {}
    Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
        Where-Object { $_.CommandLine -like '*ParentLock.ps1*' } |
        ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate | Out-Null }
}

# ------------------------------------------------------------------ checks
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Say 'Please run install.bat (it asks for administrator rights).' Red; exit 1
}
if (-not (Test-Path (Join-Path $SrcDir 'ParentLock.ps1'))) {
    Say 'ParentLock.ps1 is missing. Extract the whole ZIP folder first, then run install.bat from it.' Red; exit 1
}

function Demote-User([string]$name) {
    try { Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $name } catch {}
    try { Remove-LocalGroupMember -SID 'S-1-5-32-544' -Member $name }
    catch {
        $grpName = (New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')).Translate(
            [Security.Principal.NTAccount]).Value.Split('\')[-1]
        & net.exe localgroup "$grpName" "$name" /delete | Out-Null
    }
    Say "   '$name' is now a standard user (takes effect at next sign-in)." Green
}
function Set-ParentAccount([string]$pname, $securePassword) {
    if (Get-LocalUser -Name $pname -ErrorAction SilentlyContinue) {
        Set-LocalUser -Name $pname -Password $securePassword -PasswordNeverExpires $true
        Enable-LocalUser -Name $pname
    } else {
        New-LocalUser -Name $pname -FullName $pname -Password $securePassword -PasswordNeverExpires -AccountNeverExpires | Out-Null
    }
    try { Add-LocalGroupMember -SID 'S-1-5-32-544' -Member $pname } catch {}
    try { Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $pname } catch {}
    Say "   Administrator account '$pname' is ready." Green
}

if (-not $AnswersFile) { Clear-Host }
Say '==============================================' Cyan
Say '   ParentLock - lock this PC from your phone' Cyan
Say '==============================================' Cyan
Say ''

$configPath = Join-Path $Base 'config.json'
$keepConfig = $false
if (-not $AnswersFile -and (Test-Path $configPath)) {
    Say 'ParentLock is already installed on this computer.' Yellow
    $keepConfig = Ask-YesNo 'Keep the current settings and only update the program?' $true
}

if ($AnswersFile) {
    # ================================================================ unattended
    $ans = Get-Content -Path $AnswersFile -Raw -Encoding UTF8 | ConvertFrom-Json
    Remove-Item -Path $AnswersFile -Force
    $pcName = if ($ans.pcName) { [string]$ans.pcName } else { $env:COMPUTERNAME }
    $token = ([string]$ans.token).Trim()
    $me = Tg $token 'getMe'
    if (-not $me.ok) { throw 'The bot token is invalid.' }
    Say "Bot: @$($me.result.username)"
    try { [void](Tg $token 'deleteWebhook' @{}) } catch {}

    $lastUpdate = 0
    $found = [ordered]@{}
    $upd = $null
    for ($try = 0; $try -lt 5 -and -not $upd; $try++) { try { $upd = Tg $token 'getUpdates' @{ timeout = 0 } } catch { Start-Sleep -Seconds 1 } }
    if (-not $upd) { throw 'Could not read messages from Telegram. Try again.' }
    foreach ($u in @($upd.result)) {
        if ($null -eq $u) { continue }
        if ([long]$u.update_id -gt $lastUpdate) { $lastUpdate = [long]$u.update_id }
        if ($u.message -and $u.message.chat.type -eq 'private') {
            $c = $u.message.chat
            $found[[string]$c.id] = ("{0} {1}" -f $c.first_name, $c.last_name).Trim()
        }
    }
    $chatIds = if ($ans.chatIds) { @($ans.chatIds | ForEach-Object { [string]$_ }) } else { @($found.Keys) }
    if ($chatIds.Count -eq 0) { throw "No Telegram chat found. Send /start to @$($me.result.username) first, then run again." }
    foreach ($k in $found.Keys) { if ($chatIds -contains $k) { Say "Controller: $($found[$k]) ($k)" } }
    # (not confirmed here: other computers sharing this bot must still see these messages)

    $kids = @($ans.kidAccounts | ForEach-Object { [string]$_ } | Where-Object { $_ })
    if ($kids.Count -eq 0) { throw 'kidAccounts is empty.' }
    foreach ($k in $kids) {
        if (-not (Get-LocalUser -Name $k -ErrorAction SilentlyContinue)) { throw "Windows account '$k' does not exist." }
    }
    Say "Kids' accounts: $($kids -join ', ')"

    if ($ans.parentPassword) {
        $pname = if ($ans.parentName) { [string]$ans.parentName } else { 'Parent' }
        if ($kids -contains $pname) { throw 'parentName cannot be one of the kids'' accounts.' }
        Set-ParentAccount $pname (ConvertTo-SecureString ([string]$ans.parentPassword) -AsPlainText -Force)
    }

    $admins = Get-AdminNames
    $kidDemote = if ($ans.demoteKids -eq $true) { @($kids | Where-Object { $admins -contains $_ }) } else { @() }
    $toDemote = @(@($kidDemote) + @($ans.demoteAdmins | Where-Object { $_ }) | Select-Object -Unique)
    $remaining = @(Get-LocalUser | Where-Object {
        $_.Enabled -and ($admins -contains $_.Name) -and ($toDemote -notcontains $_.Name) })
    if ($remaining.Count -eq 0) {
        throw 'No administrator account would be left. Add parentName/parentPassword to create one.'
    }
    foreach ($name in $toDemote) { Demote-User $name }
    Say "Administrator accounts left: $(($remaining | ForEach-Object Name) -join ', ')"

    $config = [ordered]@{ pcName = $pcName; token = $token; chatIds = @($chatIds); kidAccounts = @($kids) }
    $dailyNet = if ($ans.dailyNet) { [string]$ans.dailyNet } else { '' }
    $state = [ordered]@{ locked = $false; netBlocked = $false; graceUntil = 0; lockAt = 0; warned = $false; offset = $lastUpdate + 1 }
}
elseif (-not $keepConfig) {
    # -------------------------------------------------------------- 1. computer name
    $pcName = (Read-Host "1) A name for this computer, as it will appear in Telegram (Enter = $env:COMPUTERNAME)").Trim()
    if (-not $pcName) { $pcName = $env:COMPUTERNAME }

    # -------------------------------------------------------------- 2. bot token
    Say ''
    Say '2) Telegram bot token (from @BotFather). Several computers may share the SAME bot.' Cyan
    do {
        $token = (Read-Host '   Paste the bot token here (looks like 123456789:ABC...)').Trim()
        $me = $null
        try { $me = Tg $token 'getMe' } catch {}
        if (-not ($me -and $me.ok)) { Say '   This token did not work. Check it and try again.' Red }
    } until ($me -and $me.ok)
    $botUser = $me.result.username
    Say "   OK - bot @$botUser" Green
    try { [void](Tg $token 'deleteWebhook' @{}) } catch {}

    # -------------------------------------------------------------- 3. who controls it
    Say ''
    Say "3) On your phone, open Telegram, search for @$botUser, open it and press START." Cyan
    Say '   (A second parent can do the same now, on their own phone.)' Cyan
    $chats = [ordered]@{}
    $lastUpdate = 0
    do {
        [void](Read-Host '   When done, press Enter here')
        $upd = $null
        # another computer on the same bot may poll at the same moment (409) - just try again
        for ($try = 0; $try -lt 5 -and -not $upd; $try++) { try { $upd = Tg $token 'getUpdates' @{ timeout = 0 } } catch { Start-Sleep -Seconds 1 } }
        if (-not $upd) { $upd = @{ result = @() } }
        foreach ($u in @($upd.result)) {
            if ($null -eq $u) { continue }
            if ([long]$u.update_id -gt $lastUpdate) { $lastUpdate = [long]$u.update_id }
            if ($u.message -and $u.message.chat.type -eq 'private') {
                $c = $u.message.chat
                $chats[[string]$c.id] = ("{0} {1}" -f $c.first_name, $c.last_name).Trim()
            }
        }
        if ($chats.Count -eq 0) { Say '   No message arrived yet. Press START in the bot (or send it "hi") and try again.' Yellow }
    } until ($chats.Count -gt 0)
    Say '   These Telegram users will control this computer:' Green
    foreach ($k in $chats.Keys) { Say "     - $($chats[$k])" Green }
    if (-not (Ask-YesNo '   Is that correct?' $true)) { Say 'Setup cancelled. Run install.bat again.' Red; exit 1 }
    # mark these messages as read
    # (not confirmed here: other computers sharing this bot must still see these messages)

    # -------------------------------------------------------------- 4. kids' accounts
    Say ''
    Say "4) Windows accounts on this computer:" Cyan
    $admins = Get-AdminNames
    $users = @(Get-LocalUser | Where-Object {
        [int]($_.SID.Value.Split('-')[-1]) -ge 1000 -and $_.Name -notlike 'defaultuser*' })
    for ($i = 0; $i -lt $users.Count; $i++) {
        $u = $users[$i]
        $tags = @()
        if ($admins -contains $u.Name) { $tags += 'administrator' }
        if (-not $u.Enabled) { $tags += 'disabled' }
        $t = if ($tags) { '  (' + ($tags -join ', ') + ')' } else { '' }
        Say ("   [{0}] {1}{2}" -f ($i + 1), $u.Name, $t)
    }
    do {
        $sel = Read-Host '   Type the numbers of the KIDS'' accounts, separated by commas (e.g. 2 or 2,3)'
        $kids = @()
        $okSel = $true
        foreach ($p in ($sel -split '[,\s]+' | Where-Object { $_ })) {
            $n = 0
            if ([int]::TryParse($p, [ref]$n) -and $n -ge 1 -and $n -le $users.Count) { $kids += $users[$n - 1].Name }
            else { $okSel = $false }
        }
        $kids = @($kids | Select-Object -Unique)
        if (-not $okSel -or $kids.Count -eq 0) { Say '   Please type numbers from the list.' Red; $okSel = $false }
    } until ($okSel)
    Say "   Kids' accounts: $($kids -join ', ')" Green

    # -------------------------------------------------------------- 5. administrator safety
    Say ''
    Say '5) Important: the lock DISABLES the kids'' accounts, so their password will not help them.' Cyan
    Say '   Note: anyone with administrator rights could remove this program. You decide below.' Cyan
    $otherAdmins = @($users | Where-Object { $_.Enabled -and ($admins -contains $_.Name) -and ($kids -notcontains $_.Name) })
    $needParent = $otherAdmins.Count -eq 0
    if ($needParent) {
        Say '   There is no other administrator account, so we will create a secret PARENT account now.' Yellow
    } else {
        Say "   Other administrator accounts: $(($otherAdmins | ForEach-Object Name) -join ', ')"
        $needParent = Ask-YesNo '   Do the kids know the password of any of these accounts?' $true
    }

    $demote = @()
    if ($needParent) {
        $pname = (Read-Host '   Name for the new parent account (Enter = Parent)').Trim()
        if (-not $pname) { $pname = 'Parent' }
        while ($true) {
            $p1 = Read-Host "   New password for '$pname' (the kids must NOT know it)" -AsSecureString
            $p2 = Read-Host '   Type the password again' -AsSecureString
            $a = SecureToPlain $p1; $b = SecureToPlain $p2
            if ($a.Length -lt 4) { Say '   Use at least 4 characters.' Red; continue }
            if ($a -ne $b) { Say '   The passwords do not match. Try again.' Red; continue }
            break
        }
        if (Get-LocalUser -Name $pname -ErrorAction SilentlyContinue) {
            Set-LocalUser -Name $pname -Password $p1 -PasswordNeverExpires $true
            Enable-LocalUser -Name $pname
        } else {
            New-LocalUser -Name $pname -FullName $pname -Password $p1 -PasswordNeverExpires -AccountNeverExpires | Out-Null
        }
        try { Add-LocalGroupMember -SID 'S-1-5-32-544' -Member $pname } catch {}
        try { Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $pname } catch {}
        Say "   Created administrator account '$pname'. Use it from now on for anything that needs admin rights." Green

        foreach ($oa in $otherAdmins) {
            if ($oa.Name -eq $pname) { continue }
            if (Ask-YesNo "   Remove administrator rights from '$($oa.Name)' (the kids know its password)?" $true) {
                $demote += $oa.Name
            }
        }
    }

    # demote kids only if the parent wants it (default: keep their rights)
    $kidAdmins = @($kids | Where-Object { $admins -contains $_ })
    $kidDemote = @()
    if ($kidAdmins.Count -gt 0 -and (Ask-YesNo "   Remove administrator rights from the kids' accounts ($($kidAdmins -join ', '))? Safer, but Windows will then ask for the parent password to install programs." $false)) {
        $kidDemote = $kidAdmins
    }
    $toDemote = @($kidDemote) + @($demote)
    foreach ($name in ($toDemote | Select-Object -Unique)) {
        try { Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $name } catch {}
        try { Remove-LocalGroupMember -SID 'S-1-5-32-544' -Member $name }
        catch {
            $grpName = (New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')).Translate(
                [Security.Principal.NTAccount]).Value.Split('\')[-1]
            & net.exe localgroup "$grpName" "$name" /delete | Out-Null
        }
        Say "   '$name' is now a standard user (takes effect at next sign-in)." Green
    }

    $config = [ordered]@{
        pcName      = $pcName
        token       = $token
        chatIds     = @($chats.Keys)
        kidAccounts = @($kids)
    }
    $state = [ordered]@{ locked = $false; netBlocked = $false; graceUntil = 0; lockAt = 0; warned = $false; offset = $lastUpdate + 1 }
    Say ''
    $dailyNet = (Read-Host '6) Block the internet automatically every day at (HH:MM, Enter = 19:00, "none" = no)').Trim()
    if ($dailyNet -eq '') { $dailyNet = '19:00' }
    if ($dailyNet -eq 'none') { $dailyNet = '' }
}

# daily internet block (the agent reads dailyNet / dailyDone from state.json)
if (-not $keepConfig -and $dailyNet) {
    $m = [regex]::Match($dailyNet, '^(\d{1,2}):(\d{2})$')
    if (-not $m.Success -or [int]$m.Groups[1].Value -gt 23 -or [int]$m.Groups[2].Value -gt 59) { throw "Bad daily time '$dailyNet' (use HH:MM)." }
    $hh = [int]$m.Groups[1].Value; $mm = [int]$m.Groups[2].Value
    $state['dailyNet'] = '{0:00}:{1:00}' -f $hh, $mm
    # if today's time already passed, start tomorrow (don't cut the internet during the install)
    $state['dailyDone'] = if ((Get-Date) -ge (Get-Date).Date.AddHours($hh).AddMinutes($mm)) { (Get-Date).ToString('yyyy-MM-dd') } else { '' }
    Say "Daily internet block: every day at $($state['dailyNet'])" Green
}

# ------------------------------------------------------------------ install files
Say ''
Say 'Installing...' Cyan
Stop-Agent
New-Item -ItemType Directory -Path $Base -Force | Out-Null
Copy-Item -Path (Join-Path $SrcDir 'ParentLock.ps1') -Destination (Join-Path $Base 'ParentLock.ps1') -Force
Copy-Item -Path (Join-Path $SrcDir 'Uninstall.ps1') -Destination (Join-Path $Base 'Uninstall.ps1') -Force -ErrorAction SilentlyContinue
if (-not $keepConfig) {
    $config | ConvertTo-Json | Set-Content -Path $configPath -Encoding UTF8
    $state  | ConvertTo-Json | Set-Content -Path (Join-Path $Base 'state.json') -Encoding UTF8
}
# Only SYSTEM and Administrators may read/change the folder (it holds the bot token).
# Set the ACL on the folder only, then make every file inside inherit it.
# (Applying (OI)(CI) grants to files with /T leaves the files with an EMPTY ACL - even SYSTEM is denied.)
& icacls.exe $Base /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /Q | Out-Null
& icacls.exe "$Base\*" /reset /T /Q | Out-Null

# ------------------------------------------------------------------ scheduled task (runs as SYSTEM)
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Base\ParentLock.ps1`""
$triggers = @(
    (New-ScheduledTaskTrigger -AtStartup),
    # watchdog: if the agent ever stops, start it again within 5 minutes
    (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) `
        -RepetitionDuration (New-TimeSpan -Days 3650))
)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$taskPrincipal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Settings $settings `
    -Principal $taskPrincipal -Description 'ParentLock - remote lock from Telegram' -Force | Out-Null
$startedAt = Get-Date
Start-ScheduledTask -TaskName $TaskName

# Make sure the agent really started: it writes "agent started" to the log within seconds.
$logPath = Join-Path $Base 'log.txt'
$agentOk = $false
for ($i = 0; $i -lt 30 -and -not $agentOk; $i++) {
    Start-Sleep -Seconds 1
    if ((Test-Path $logPath) -and (Get-Item $logPath).LastWriteTime -ge $startedAt.AddSeconds(-2)) {
        $agentOk = [bool](Get-Content $logPath -Tail 20 -Encoding UTF8 | Select-String -SimpleMatch 'agent started')
    }
}
if (-not $agentOk) {
    $info = Get-ScheduledTaskInfo -TaskName $TaskName
    throw "The agent did not start (task result: $($info.LastTaskResult)). Check $Base and the scheduled task 'ParentLock'."
}
Say 'Agent is running.' Green

Say ''
Say 'Done! Within a few seconds you should get a message in Telegram that this computer is on.' Green
Say 'Buttons will appear at the bottom of the chat - use them to lock / unlock.' Green
Say "Log file: $Base\log.txt" DarkGray
if ($AnswersFile) {
    Say "Task state: $((Get-ScheduledTask -TaskName $TaskName).State)"
    Say 'INSTALL OK'
    try { Stop-Transcript | Out-Null } catch {}
}
