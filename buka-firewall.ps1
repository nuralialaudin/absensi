# Jalankan file ini sebagai Administrator (klik kanan -> Run with PowerShell)
New-NetFirewallRule -DisplayName 'Absensi Backend 8000' -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Any -ErrorAction SilentlyContinue
New-NetFirewallRule -DisplayName 'Absensi Frontend 5173' -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Any -ErrorAction SilentlyContinue
Write-Host "Selesai. Coba akses dari HP lagi."