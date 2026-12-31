' Runs the COMP Voucher OneDrive backup with no console window (Task Scheduler launcher).
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
Set shell = CreateObject("WScript.Shell")
node = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\nodejs-portable\node-v24.9.0-win-x64\node.exe"
' The company network inspects TLS; trust the Windows certificate store (verification stays on).
shell.Environment("PROCESS")("NODE_USE_SYSTEM_CA") = "1"
shell.Run """" & node & """ """ & here & "\local-backup.js""", 0, True
