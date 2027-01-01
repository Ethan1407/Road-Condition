# npm run live:install / live:uninstall：在 Windows 工作排程器建立或移除「每週一晚上 10 點送出警廣通報」。
# 週一沒送成，週二同一時間再試；週一已經送出時，週二會自己略過（--weekly）。
# check 只檢查設定能不能組成，不會改動系統。
param([Parameter(Mandatory = $true)][ValidateSet("install", "uninstall", "check")][string]$Action)
$ErrorActionPreference = "Stop"
$name = "RoadClosureMap-LiveRadio"
if ($Action -eq "uninstall") {
  if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $name -Confirm:$false; Write-Output "已移除排程。" } else { Write-Output "沒有找到排程，不用移除。" }
  exit 0
}
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
# conhost --headless 執行時不會跳出視窗
$do = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" -Argument "--headless `"$node`" scripts/publish-radio.ts --weekly" -WorkingDirectory $root
$when = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Tuesday -At "22:00"
$who = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$how = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$task = New-ScheduledTask -Action $do -Trigger $when -Principal $who -Settings $how -Description "每週一晚上 10 點（沒成功就週二）把警廣的坍方和道路中斷通報送到 live-data 分支。移除：npm run live:uninstall"
if ($Action -eq "check") { Write-Output "設定正確，沒有安裝。執行：$($task.Actions[0].Execute) $($task.Actions[0].Arguments)"; Write-Output "資料夾：$($task.Actions[0].WorkingDirectory)"; Write-Output "時間：每週一 22:00，沒成功就週二 22:00"; exit 0 }
Register-ScheduledTask -TaskName $name -InputObject $task -Force | Out-Null
Write-Output "已建立排程，每週一晚上 10 點執行，沒成功就週二再試。想立刻送一次用 npm run live:once；看結果用 npm run live:status；移除用 npm run live:uninstall。"
