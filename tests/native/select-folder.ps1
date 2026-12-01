param([Parameter(Mandatory=$true)][string]$AppPath, [Parameter(Mandatory=$true)][string]$Folder)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
$expected = [IO.Path]::GetFullPath($AppPath)
$deadline = [DateTime]::UtcNow.AddSeconds(20)
$dialog = $null
while ([DateTime]::UtcNow -lt $deadline) {
    $processIds = @(Get-Process -Name 'git-ui' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $expected } | ForEach-Object { $_.Id })
    $windows = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($window in $windows) {
        if ($processIds -contains $window.Current.ProcessId -and $window.Current.ClassName -eq '#32770' -and $window.Current.Name -eq 'Parent folder') { $dialog = $window; break }
    }
    if ($dialog) { break }
    Start-Sleep -Milliseconds 100
}
if (-not $dialog) { throw 'Native folder picker for the dedicated test application did not open.' }
$dialog.SetFocus()
[System.Windows.Forms.SendKeys]::SendWait('%d')
# Clipboard avoids interpreting path characters as SendKeys commands.
Set-Clipboard -Value ([IO.Path]::GetFullPath($Folder))
[System.Windows.Forms.SendKeys]::SendWait('^v{ENTER}')
# Wait until the address toolbar reflects the requested folder. Its leaf name is
# unique to this temporary fixture, even if Windows expands an 8.3 parent path.
$leaf = [IO.Path]::GetFileName($Folder.TrimEnd('\', '/'))
$atFolder = $false
while ([DateTime]::UtcNow -lt $deadline) {
    $toolbars = $dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants, ([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ToolBar)))
    foreach ($toolbar in $toolbars) {
        if ($toolbar.Current.Name.StartsWith('Address:') -and $toolbar.Current.Name.TrimEnd('\', '/').EndsWith($leaf)) { $atFolder = $true; break }
    }
    if ($atFolder) { break }
    Start-Sleep -Milliseconds 100
}
if (-not $atFolder) { throw 'Folder picker did not navigate to the requested test folder.' }
$select = $null
while ([DateTime]::UtcNow -lt $deadline) {
    $buttons = $dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants, ([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)))
    foreach ($button in $buttons) {
        if ($button.Current.AutomationId -eq '1' -and $button.Current.IsEnabled) { $select = $button; break }
    }
    if ($select) { break }
    Start-Sleep -Milliseconds 100
}
if (-not $select) { throw 'Select folder button was not available.' }
$invoke = $select.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
$invoke.Invoke()
