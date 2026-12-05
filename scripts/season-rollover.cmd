@echo off
REM ตัวห่อสำหรับ Windows Task Scheduler เรียก npm run season:rollover
REM
REM ทำไมต้องมีไฟล์นี้แทนที่จะให้ Task Scheduler เรียก npm ตรงๆ:
REM path ของ npm บน Windows คือ "C:\Program Files\nodejs\npm.cmd" ซึ่งมีช่องว่าง พอเอาไปใส่เป็น
REM argument ของ cmd.exe /c พร้อมกับ >> redirect แล้ว cmd แกะเครื่องหมายคำพูดผิด งานจบด้วย exit 1
REM และไม่มี log ออกมาเลย (เจอจริง 2026-09-10) · ไฟล์นี้อยู่ใน path ที่ไม่มีช่องว่าง จึงเรียกได้ตรงๆ
REM
REM ตั้งงานรายวัน (ตี 4) ด้วย PowerShell:
REM   $a = New-ScheduledTaskAction -Execute 'C:\football-blacksheep\scripts\season-rollover.cmd'
REM   $t = New-ScheduledTaskTrigger -Daily -At 4:00am
REM   Register-ScheduledTask -TaskName 'football-blacksheep season rollover' -Action $a -Trigger $t
REM
REM ลบทิ้ง:
REM   Unregister-ScheduledTask -TaskName 'football-blacksheep season rollover' -Confirm:$false
REM
REM ปลอดภัยเมื่อถูกเรียกทุกวัน: สคริปต์จะไม่ทำอะไรจนกว่าฤดูกาลจะครบ SEASON_LENGTH_DAYS จริง

setlocal
REM ตั้ง code page เป็น UTF-8 ไม่งั้นข้อความภาษาไทยใน log กลายเป็นตัวอ่านไม่ออก
REM (ค่า default ของ cmd คือ 874/CP-Thai ซึ่งไม่ตรงกับที่ node เขียนออกมา)
chcp 65001 >nul
set "REPO=%~dp0.."
cd /d "%REPO%" || exit /b 1

if not exist "%REPO%\logs" mkdir "%REPO%\logs"

echo. >> "%REPO%\logs\season-rollover.log"
echo ===== %DATE% %TIME% ===== >> "%REPO%\logs\season-rollover.log"
call "C:\Program Files\nodejs\npm.cmd" run season:rollover >> "%REPO%\logs\season-rollover.log" 2>&1
set "CODE=%ERRORLEVEL%"
echo exit=%CODE% >> "%REPO%\logs\season-rollover.log"
exit /b %CODE%
