param([Parameter(Mandatory=$true)][string]$AppPath, [Parameter(Mandatory=$true)][string]$Folder)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
# Windows may report the same executable with a long-path prefix or an 8.3 path.
# Compare file identity through GetFinalPathNameByHandle instead of path spelling.
Add-Type @'
using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class NativePickerPath {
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
# Retain the native UI structure as evidence; WebDriver screenshots contain only
# the webview and cannot show the Windows picker itself.
$evidence = Join-Path (Get-Location) 'test-results/native'
New-Item -ItemType Directory -Force -Path $evidence | Out-Null
$nodes = $dialog.FindAll([System.Windows.Automation.TreeScope]::Subtree, [System.Windows.Automation.Condition]::TrueCondition)
$tree = @()
foreach ($node in $nodes) {
    try {
        $tree += [PSCustomObject]@{ Name=$node.Current.Name; Id=$node.Current.AutomationId; Type=$node.Current.ControlType.ProgrammaticName; Class=$node.Current.ClassName; Handle=$node.Current.NativeWindowHandle; Patterns=@($node.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName }) }
    } catch { }
}
$tree | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $evidence 'folder-picker-tree.json')
Add-Type -AssemblyName System.Drawing
$bounds = $dialog.Current.BoundingRectangle
$bitmap = New-Object System.Drawing.Bitmap ([int]$bounds.Width), ([int]$bounds.Height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
    $graphics.CopyFromScreen([int]$bounds.X, [int]$bounds.Y, 0, 0, $bitmap.Size)
    $bitmap.Save((Join-Path $evidence 'folder-picker.png'))
} finally { $graphics.Dispose(); $bitmap.Dispose() }
# Use the common dialog's folder-name field directly. Keyboard shortcuts and
# clipboard input depend on an interactive foreground desktop in CI.
$deadline = [DateTime]::UtcNow.AddSeconds(15)
$field = $null
$observedFields = @()
while ([DateTime]::UtcNow -lt $deadline) {
    $edits = $dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants, ([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)))
    $observedFields = @()
    foreach ($edit in $edits) {
        $parent = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($edit)
        $id = $edit.Current.AutomationId
        $parentId = if ($parent) { $parent.Current.AutomationId } else { '' }
        $observedFields += "id=$id parent=$parentId name=$($edit.Current.Name)"
        if (($id -in @('1148', '1152') -or $parentId -in @('1148', '1152') -or $edit.Current.Name -match '^(Folder|Folder name|File name):?$') -and $edit.Current.IsEnabled) {
            $pattern = $null
            if ($edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern) -and -not $pattern.Current.IsReadOnly) { $field = $edit; break }
        }
    }
    if ($field) { break }
    Start-Sleep -Milliseconds 100
}
if (-not $field) { throw "Folder name field not found. Fields: $($observedFields -join '; ')" }
$value = $field.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
$value.SetValue([IO.Path]::GetFullPath($Folder))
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
