param([Parameter(Mandatory=$true)][string]$AppPath, [Parameter(Mandatory=$true)][string]$Folder)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
# Windows may report the same executable with a long-path prefix or an 8.3 path.
# Compare file identity through GetFinalPathNameByHandle instead of path spelling.
Add-Type @'
using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class NativePickerPath {
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern uint GetFinalPathNameByHandle(SafeFileHandle file, StringBuilder path, uint size, uint flags);
    public static string Canonical(string path) {
        using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
            var buffer = new StringBuilder(32768);
            uint size = GetFinalPathNameByHandle(file.SafeFileHandle, buffer, (uint)buffer.Capacity, 0);
            if (size == 0 || size >= buffer.Capacity) throw new IOException("Cannot resolve executable path");
            return buffer.ToString();
        }
    }
}
'@
$expected = [NativePickerPath]::Canonical($AppPath)
$deadline = [DateTime]::UtcNow.AddSeconds(20)
$dialog = $null
$observed = @()
while ([DateTime]::UtcNow -lt $deadline) {
    $processIds = @(Get-Process -Name 'git-ui' -ErrorAction SilentlyContinue | Where-Object {
        try { $_.Path -and [NativePickerPath]::Canonical($_.Path) -eq $expected } catch { $false }
    } | ForEach-Object { $_.Id })
    $windows = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    $observed = @()
    foreach ($window in $windows) {
        try {
            $observed += "pid=$($window.Current.ProcessId) class=$($window.Current.ClassName) title=$($window.Current.Name)"
            if ($processIds -notcontains $window.Current.ProcessId) { continue }
            # The shell may expose its title differently, or nest the owned dialog
            # under the application's window. Do not rely on the English caption.
            if ($window.Current.ClassName -eq '#32770' -and -not $window.Current.IsOffscreen -and $window.Current.IsEnabled) { $dialog = $window; break }
            $nested = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, ([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ClassNameProperty, '#32770')))
            if ($nested -and $processIds -contains $nested.Current.ProcessId -and -not $nested.Current.IsOffscreen -and $nested.Current.IsEnabled) { $dialog = $nested; break }
        } catch [System.Windows.Automation.ElementNotAvailableException] { continue }
    }
    if ($dialog) { break }
    Start-Sleep -Milliseconds 100
}
if (-not $dialog) {
    throw "Native folder picker did not open. Test app PIDs: $($processIds -join ', '). Windows: $($observed -join '; ')"
}
# Give navigation its own timeout after waiting for the dialog to open.
$deadline = [DateTime]::UtcNow.AddSeconds(20)
# A dialog container need not implement keyboard focus through UI Automation.
# Activate its native window, then let Alt+D focus the address control itself.
$handle = [IntPtr]$dialog.Current.NativeWindowHandle
if ($handle -eq [IntPtr]::Zero) { throw 'Folder picker has no native window handle.' }
[void][NativePickerPath]::ShowWindow($handle, 9)
while ([DateTime]::UtcNow -lt $deadline) {
    [void][NativePickerPath]::SetForegroundWindow($handle)
    if ([NativePickerPath]::GetForegroundWindow() -eq $handle) { break }
    Start-Sleep -Milliseconds 100
}
if ([NativePickerPath]::GetForegroundWindow() -ne $handle) { throw 'Folder picker could not be activated; refusing to send keys to another window.' }
[System.Windows.Forms.SendKeys]::SendWait('%d')
$address = $null
while ([DateTime]::UtcNow -lt $deadline) {
    $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
    if ($focused -and $processIds -contains $focused.Current.ProcessId -and $focused.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit) {
        $address = $focused; break
    }
    Start-Sleep -Milliseconds 100
}
if (-not $address) { throw 'Folder picker address field did not receive focus.' }
$value = $address.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
$value.SetValue([IO.Path]::GetFullPath($Folder))
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
# Breadcrumb toolbar names differ across Windows builds and locales. The unique
# fixture leaf is sufficient; the caller also verifies the returned full path.
$leaf = [IO.Path]::GetFileName($Folder.TrimEnd('\', '/'))
$atFolder = $false
$names = @()
while ([DateTime]::UtcNow -lt $deadline) {
    $toolbars = $dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants, ([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ToolBar)))
    $names = @()
    foreach ($toolbar in $toolbars) {
        $names += $toolbar.Current.Name
        if ($toolbar.Current.Name.IndexOf($leaf, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $atFolder = $true; break }
    }
    if ($atFolder) { break }
    Start-Sleep -Milliseconds 100
}
if (-not $atFolder) { throw "Folder picker did not navigate to '$leaf'. Toolbars: $($names -join '; ')" }
$deadline = [DateTime]::UtcNow.AddSeconds(10)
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
