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
    delegate bool EnumChildProc(IntPtr window, IntPtr param);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumChildProc callback, IntPtr param);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wparam, string text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wparam, StringBuilder text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wparam, IntPtr lparam);
    public static IntPtr Control(IntPtr dialog, int id, string className) {
        IntPtr found = IntPtr.Zero;
        EnumChildWindows(dialog, (window, param) => {
            var name = new StringBuilder(256);
            GetClassName(window, name, name.Capacity);
            if (GetDlgCtrlID(window) == id && name.ToString() == className) { found = window; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }
    public static void SetPath(IntPtr edit, string path) {
        IntPtr result;
        if (SendMessageTimeout(edit, 0x000C, IntPtr.Zero, path, 2, 5000, out result) == IntPtr.Zero || result == IntPtr.Zero)
            throw new IOException("Folder field rejected the path");
        var text = new StringBuilder(32768);
        if (SendMessageTimeout(edit, 0x000D, (IntPtr)text.Capacity, text, 2, 5000, out result) == IntPtr.Zero)
            throw new IOException("Cannot read the folder field");
        if (text.ToString() != path) throw new IOException("Folder field value does not match the test folder");
    }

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
# UIA exposes the shell view but may omit the HWND-based bottom controls.
# edt1 (1152) and IDOK (1) are standard common-dialog control identifiers.
$deadline = [DateTime]::UtcNow.AddSeconds(15)
$handle = [IntPtr]$dialog.Current.NativeWindowHandle
$field = [IntPtr]::Zero
$select = [IntPtr]::Zero
while ([DateTime]::UtcNow -lt $deadline) {
    $field = [NativePickerPath]::Control($handle, 1152, 'Edit')
    $select = [NativePickerPath]::Control($handle, 1, 'Button')
    if ($field -ne [IntPtr]::Zero -and $select -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 100
}
if ($field -eq [IntPtr]::Zero -or $select -eq [IntPtr]::Zero) { throw 'Native folder field or Select Folder button was not available.' }
[NativePickerPath]::SetPath($field, [IO.Path]::GetFullPath($Folder))
# BM_CLICK targets this verified dialog's button, without requiring global focus.
if (-not [NativePickerPath]::PostMessage($select, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)) { throw 'Select Folder click could not be posted.' }
