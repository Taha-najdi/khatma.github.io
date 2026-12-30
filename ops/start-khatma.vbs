' KHATMA always-on watchdog launcher (no console window).
' Double-click to start, or let Windows run it from the Startup folder.
Dim sh
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\Users\hp\Desktop\TAHA\app3\ops\keep-online.ps1""", 0, False
