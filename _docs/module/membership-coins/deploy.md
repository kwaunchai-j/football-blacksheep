# deploy.md — membership-coins

> **สถานะ: ข้อเสนอ T-2302 — รอผู้ใช้เลือกโฮสต์** · ยังไม่ได้ deploy · ยังไม่ได้สร้างบัญชีหรือสมัครบริการใดทั้งสิ้น · เขียนโดย `devops`
> **วันที่ตรวจราคา: 2026-11-26** (วันที่จากระบบของเซสชัน — ผู้ใช้ยังไม่ได้ยืนยันวันที่ตามกติกา "วันที่มาจากคน") · ราคาทุกตัวเป็น **USD ต่อเดือน** ยังไม่รวมภาษี/VAT ของไทย ไม่ได้แปลงเป็นบาท (ไม่มีแหล่งอัตราแลกเปลี่ยนที่ตรวจแล้ว) · **ราคาโฮสต์เปลี่ยนได้ — ตรวจหน้าราคาจริงอีกรอบก่อนกดซื้อ**
> ที่มาของงาน: `plan.md` T-2302 · `design.md` MA-3 · UQ-13 (ผู้ใช้ให้ `devops` เสนอตัวเลือกพร้อมราคาให้ผู้ใช้เลือก) · **การเลือกเป็นของผู้ใช้** — เอกสารนี้ไม่ตัดสินแทน

---

## 1. เงื่อนไขที่ตัวเลือกต้องผ่าน (อ่านจากของจริง ไม่ใช่ความจำ)

| # | เงื่อนไข | ที่มา |
|---|---|---|
| C1 | **process Node เดียว รันค้างตลอด** — ห้อง/คิว/สถานะเกมอยู่ใน memory ของ process เดียว รันหลาย instance ไม่ได้ · **ห้าม serverless แบบ function และห้าม scale-to-zero/sleep** | `plan.md` T-2302 · `README.md` "ก่อน deploy จริง" |
| C2 | **HTTPS + WSS** บนโฮสต์สาธารณะ (Bearer token วิ่งทุกคำขอ) | `design.md` MA-3 · `README.md` |
| C3 | **PostgreSQL 17 แบบ managed** + เข้า `pg_dump` ได้ (runner สำรองทั้งฐานก่อนขั้นที่ถอยไม่ได้) | `plan.md` T-2302 · `README.md` "migration runner" · `security.md` #26 |
| C4 | latency ไทย/SEA — region ใกล้ไทย | `plan.md` T-2302 |
| C5 | URL สาธารณะที่ **คงที่** ให้ AdMob SSV และข้อความสโตร์ (Apple notifications · Google RTDN) เรียกถึง — ถ้าเปลี่ยนโฮสต์ต้องแก้ค่าฝั่ง AdMob/สโตร์ตาม | `design.md` R-18 · T-2303 |

**ข้อเท็จจริงของโค้ดที่กระทบการเลือก**
- รีสตาร์ท/deploy ครั้งใด = **ห้องที่กำลังเล่นหายทั้งหมด** (`README.md`) — ไม่มีโฮสต์ไหนแก้ข้อนี้ได้ · ดู §6 ข้อ 3
- `migrate.js` ใช้ `pg_advisory_lock` **ระดับ session** → ต้องต่อฐาน **ตรง** (ไม่ผ่าน PgBouncer โหมด transaction) · ส่วน `season-rollover` ใช้ `pg_try_advisory_xact_lock` (ระดับ transaction) → ผ่าน pooler ได้ (`server/src/db/migrate.js:608` · `server/src/db/repositories/seasonRepository.js:30`) · แอปขนาดเปิดตัวไม่จำเป็นต้องมี PgBouncer เลย
- ไม่มี Dockerfile ใน repo ตอนนี้ — ทุกตัวเลือกต้องมีงานเตรียมเล็กน้อย (Dockerfile หรือใช้ buildpack ของโฮสต์) **งานนั้นเป็นของ engineer/คน ไม่ใช่ของเอกสารนี้**

## 2. ขนาด "เปิดตัวเล็ก" ที่ใช้คำนวณ (สมมติฐาน — ผู้ใช้แก้ได้)

(สมมติฐาน — ยังไม่ยืนยัน) 1 process Node ใช้ RAM ~0.5–1 GB, CPU 0.25–1 vCPU · Postgres ฐานเล็ก (< 5 GB, RAM 1 GB) · ผู้เล่นพร้อมกันหลักสิบถึงไม่กี่ร้อยคน · ปริมาณข้อมูลขาออก (egress) ต่อเดือน **ยังไม่มีข้อมูลวัดจริง** จึงไม่รวมในยอดรวม แต่แสดงเรทไว้ให้เทียบ (ตัวแปรที่ต่างกันมากที่สุดระหว่างโฮสต์ — ดู §3)

## 3. ตารางเทียบ (ตัวเลือก A–E ผ่านเงื่อนไขหลัก · ตัวเลือก X ไม่ผ่าน จึงแยกไว้)

| | **A. Render** | **B. Railway** | **C. Fly.io** | **D. DigitalOcean** (Droplet + Managed PG) | **E. AWS Lightsail** (Droplet-แบบ + DB) |
|---|---|---|---|---|---|
| **ค่าเดือน — เล็กสุด** | **$26** (web $7 + PG $19) | **≈ $18** (คำนวณเอง) | **≈ $46** (machine ≈ $5.6 + MPG $38 + ดิสก์ 10GB $2.8) | **$21–27** (Droplet $6–12 + PG $15.15) | **$27** (instance $12 + DB $15) |
| **ค่าเดือน — สบายใจ** | **$44** (web $25/2GB + PG $19) | **≈ $23–30** | **≈ $52** (machine 1GB ≈ $11) | **$42** (Droplet 2GiB $12 + PG 2GiB $30.45) | **$42** (DB 2GB $30 ถูกเข้ารหัส) |
| **region ใกล้ไทย** | Singapore ✓ | Singapore ✓ | Singapore (sin) ✓ ทั้ง machine และ MPG | Singapore SGP1 ✓ | Singapore (ap-southeast-1) ✓ · **ไม่มี region ในไทย** |
| **WebSocket / WSS** | ✓ (หน้าราคาระบุ) | ✓ ไม่จำกัดเวลาแม้ idle | ✓ ไม่ต้องตั้งเพิ่ม | ✓ (บน Droplet ทำเอง — ไม่มีข้อจำกัดของแพลตฟอร์ม) | ✓ (ทำเอง) |
| **รันค้าง ไม่ sleep** | ✓ แผนเสียเงิน (เอกสารระบุ spin-down เฉพาะแผน Free) | ✓ Hobby ขึ้นไปรันค้าง | ✓ ตั้ง `auto_stop_machines="off"` | ✓ VM ธรรมดา | ✓ VM ธรรมดา |
| **Postgres 17** | ✓ (13–18) | **ไม่ยืนยัน** (เห็นแค่ว่ารองรับ upgrade จาก 17) | ✓ (16 หรือ 17 — upgrade ในที่ไม่ได้) | **ไม่ยืนยัน** บน Standard Edition (เอกสารยืนยัน 16/17/18 เฉพาะ Advanced Edition เริ่ม $130) | **ไม่ยืนยัน** |
| **สำรอง/กู้คืน** | PITR 3 วัน (Hobby) + logical backup 7 วัน | volume backup รายวัน/สัปดาห์/เดือน — หน้าเอกสารเรียกว่า "ยังพัฒนาอยู่" · **ไม่ใช่ PITR** | สำรองอัตโนมัติ + PITR (แผน Basic ขึ้นไป) · ไม่ระบุจำนวนวัน | สำรองรายวัน เก็บ 7 วัน + PITR 7 วัน (ตามเอกสาร DB ทั่วไปของ DO) | **ไม่ยืนยัน** (หน้าราคาไม่ระบุ) |
| **เข้า `pg_dump` จากเครื่องเรา** | ✓ URL ภายนอก + จำกัด IP ได้ | ✓ ผ่าน TCP proxy (คิด egress $0.05/GB) | ✓ ผ่าน `fly mpg proxy`/`connect` (ไม่มี host สาธารณะ) | ✓ ต่อตรงได้ (ใช้พอร์ตตรง ไม่ใช่ pool) | ไม่ได้ตรวจ |
| **TLS** | ✓ ฟรีอัตโนมัติ | ✓ ฟรี (Let's Encrypt) | ✓ (Let's Encrypt — "ฟรี" ไม่ยืนยัน) | **ต้องตั้งเอง** (Caddy/certbot) | **ต้องตั้งเอง** |
| **egress** | 5 GB แรกฟรี แล้ว **$0.15/GB** | $0.05/GB | **$0.04/GB** (ปลายทาง APAC) | รวมในแพ็ก (Droplet 2GiB = 3,000 GiB) | รวมในแพ็ก (3 TB) |
| **ความพยายามในการ deploy** | **ต่ำ** (git → build → ขึ้น) | ต่ำ | กลาง (CLI `flyctl` + `fly.toml`) | **สูงสุด** (ดูแล OS · firewall · Caddy · อัปเดตเอง) | สูง (แบบเดียวกับ D) |
| **lock-in** | ต่ำ (Docker/Node ธรรมดา · `pg_dump` ออกได้) | ต่ำ | ต่ำ–กลาง (`fly.toml` · เครือข่ายภายใน) | **ต่ำสุด** (VM + Postgres มาตรฐาน) | ต่ำ–กลาง (ผูก AWS) |
| **จุดเสี่ยงเด่น** | ค่า egress ไม่มีเพดาน · เปลี่ยน region ภายหลังไม่ได้ | Postgres ไม่ใช่บริการจัดการเต็มรูป · มีรายงานเหตุขัดข้องที่ Singapore (บทความชุมชน — ไม่ยืนยัน) | แพงสุด · ไม่มี failover เมื่อมี 1 machine | งาน ops ตกที่เรา · PG17 บน Standard ไม่ยืนยัน | PG17/สำรอง ไม่ยืนยัน · DB 1GB ไม่เข้ารหัส |
| **X. Hetzner Singapore** *(ไม่ผ่าน C3)* | CPX22 2vCPU/4GB **€26.99** (ไม่รวม VAT) · **ไม่มี managed PostgreSQL** ในหน้าที่ตรวจ → ต้องลง/สำรอง Postgres เอง = ขัดเงื่อนไข "managed PG" ของแผน · ไม่แนะนำ | | | | |

> **หมายเหตุอ่านตาราง** — "เล็กสุด/สบายใจ" คือสองระดับของ web service + ฐานข้อมูลที่ราคาประจำ **ไม่รวม** egress, โดเมน, ตัวตั้งเวลา (cron) · ตัวเลขที่ระบุ "คำนวณเอง" คือเลขคณิตของ devops จากเรทที่อ้างอิง ไม่ใช่ราคาที่โฮสต์ประกาศ

## 4. รายละเอียดต่อตัวเลือก

### A. Render (Singapore) — web service + Render Postgres
- **ราคา** ([render.com/pricing.md](https://render.com/pricing.md) · ตรวจ 2026-11-26): web service `0.5c-512mb` $7 · `1c-2g` $25 · `2c-4g` $85 — Postgres `0.5c-1g` $19 · `1c-2g` $40 · `1c-4g` $55 — workspace Hobby $0 (Pro $25 + compute) — ที่เก็บข้อมูลขยายได้ $0.30/GB (หน้าราคาไม่ชัดว่าแผนรวมให้เท่าไร: **ไม่ยืนยัน**) — egress Hobby 5 GB แรกฟรี แล้ว $0.15/GB (Pro 25 GB)
- **region**: Oregon · Ohio · Virginia · Frankfurt · **Singapore** · เปลี่ยน region ของ service/ฐานที่สร้างแล้ว **ไม่ได้** ([docs/regions](https://render.com/docs/regions)) · ไม่พบราคาต่างตาม region
- **Postgres 17**: "เวอร์ชัน 13–18 ใช้ได้กับ instance ใหม่" (ค่าตั้งต้น 18 → ต้องเลือก 17 ให้ตรง dev ตอนสร้าง) ([postgresql-creating-connecting](https://render.com/docs/postgresql-creating-connecting.md))
- **สำรอง**: PITR 3 วัน (Hobby) / 7 วัน (Pro) · logical backup เก็บ 7 วัน ([postgresql-backups](https://render.com/docs/postgresql-backups)) · เข้า DB จากภายนอกได้ (ค่าตั้งต้นเปิดทุก IP ต้องมี credential) — **ต้องตั้ง IP allow list** · `pg_dump --dbname=<EXTERNAL_URL>` มีในเอกสาร
- **deploy**: zero-downtime สำหรับ HTTP แต่ **instance เก่าได้ SIGTERM หลัง 60 วิ แล้ว SIGKILL** ([docs/deploys](https://render.com/docs/deploys.md)) → ห้อง in-memory หายทุก deploy และช่วงซ้อนทับผู้เล่นใหม่อาจเข้าคนละ instance กับห้องเดิม (ดู §6 ข้อ 3)
- **ที่ไม่ได้ตรวจ**: ราคา Cron Job ของ Render (จำเป็นสำหรับ `season:rollover` — T-2305) · ข้อจำกัดของ workspace Hobby ที่ไม่เกี่ยวกับราคา

### B. Railway (Southeast Asia / Singapore)
- **ราคา** ([railway.com/pricing.md](https://railway.com/pricing.md) · [docs/pricing/plans](https://docs.railway.com/pricing/plans.md) · ตรวจ 2026-11-26): Hobby $5/เดือน รวมเครดิตใช้งาน $5 (จ่ายเฉพาะส่วนเกิน) · RAM ≈ $10/GB-เดือน · CPU ≈ $20/vCPU-เดือน · volume ≈ $0.15/GB-เดือน · egress $0.05/GB · คิดรายวินาที
- **ประมาณการ (คำนวณเอง)**: app 0.5 GB + 0.25 vCPU ≈ $10 · Postgres 0.5 GB + 0.1 vCPU + volume 5 GB ≈ $7.75 → ≈ **$18** (+ egress, + ค่า volume backup) · ถ้า app ใช้ 1 GB ≈ $23
- **region**: "Southeast Asia Metal — Singapore" · volume ตามไปอยู่ region เดียวกับ service ([docs/regions](https://docs.railway.com/reference/regions)) · เปลี่ยน region ของ service ที่มี volume = **downtime**
- **Postgres**: template ที่ Railway ดูแล = image Postgres + volume (ไม่ใช่ managed cluster เต็มรูป เว้นแต่แปลงเป็น HA) · เอกสาร upgrade ระบุ "รองรับ major 14–17 เป็นต้นทาง" → **ไม่ยืนยันตรง ๆ ว่า 17 สร้างใหม่ได้** ([postgresql](https://docs.railway.com/databases/postgresql.md) · [major-upgrade](https://docs.railway.com/databases/postgresql-major-upgrade.md))
- **สำรอง**: volume backup — daily เก็บ 6 วัน · weekly 27 วัน · monthly 89 วัน · เรียกตัวเองว่า "ยังพัฒนาอยู่" · "ล้าง volume = backup หายหมด" · ไม่ระบุว่ามีบน Hobby หรือไม่ ([docs/backups](https://docs.railway.com/reference/backups)) · **ไม่มี PITR ในหน้าที่ตรวจ**
- **WebSocket/TLS**: ✓ · Let's Encrypt อัตโนมัติ · Hobby มีโดเมนเอง 2 ชื่อ ([specs-and-limits](https://docs.railway.com/networking/public-networking/specs-and-limits.md))
- **deploy**: ตัวใหม่ขึ้นก่อน แล้วตัวเก่าได้ SIGTERM · ค่าตั้งต้นรอปิดอย่างนุ่ม **0 วินาที** (ปรับด้วย `RAILWAY_DEPLOYMENT_OVERLAP_SECONDS` / `…_DRAINING_SECONDS`) ([deployments/reference](https://docs.railway.com/deployments/reference.md))
- **ข้อควรระวัง (ไม่ยืนยัน)**: ชื่อกระทู้ในชุมชน Railway พูดถึงฐาน Postgres ที่ Singapore ล่มนาน/storage incident — อ่านจากชื่อกระทู้เท่านั้น ไม่ได้เปิดอ่าน ตรวจหน้า status ก่อนตัดสินใจ

### C. Fly.io (sin) — Machine + Managed Postgres (MPG)
- **ราคา** ([fly.io/pricing.md](https://fly.io/pricing.md) · [docs.fly.io/mpg](https://docs.fly.io/mpg) · ตรวจ 2026-11-26): ราคา Ashburn: shared-cpu-2x 512MB $4.39 · shared-cpu-4x 1GB $8.78 · ตัวคูณ Singapore **×1.269** (→ ≈ $5.57 / ≈ $11.14 — คำนวณเอง) · MPG: Developer $4 (**หยุดหลังไม่มี client 15 นาที ไม่มี PITR — ใช้ไม่ได้กับ production**) · **Basic $38** (shared-2x 1GB) · Starter $72 (2GB) · ดิสก์ $0.28/GB · egress ปลายทาง APAC $0.04/GB · IPv4 เฉพาะ $2 (ไม่จำเป็นสำหรับ HTTP)
- **ไม่ยืนยัน**: ราคา MPG ใน sin เท่ากับราคาประกาศหรือไม่ (หน้าบอกตัวคูณเฉพาะ Machines)
- **region**: Machines และ **MPG ใช้ได้ที่ sin** ([docs.fly.io/reference/regions](https://docs.fly.io/reference/regions))
- **Postgres**: เลือก 16 หรือ 17 ตอนสร้าง · **upgrade ในที่ไม่ได้** (ต้อง dump → cluster ใหม่) · แผน Basic ขึ้นไปมี pooling + PITR · ไม่ระบุจำนวนวันของ backup
- **เข้า DB**: ไม่มี host สาธารณะ — ใช้ `fly mpg proxy <id>` แล้วชี้ `pg_dump`/runner ไปพอร์ตท้องถิ่น ([postgres/import](https://docs.fly.io/postgres/import.md)) → ทำงานได้แต่ **runner ต้องรันบนเครื่องที่ติดตั้ง `flyctl` + `pg_dump` 17**
- **รันค้าง/deploy**: `auto_stop_machines="off"` ให้รัน 24/7 ได้ · Machine เดียวไม่ย้ายหนีเมื่อ host ล้ม (สรุปจากเอกสาร blueprint — **ไม่ยืนยัน verbatim**) · deploy แบบ rolling กับ Machine เดียว = **ดับสั้น ๆ + ปิด WebSocket ทุกการเชื่อมต่อ** (close code 1012) ([networking/websockets](https://docs.fly.io/networking/websockets.md) · [launch/deploy](https://docs.fly.io/launch/deploy.md)) · `fly launch` ครั้งแรกอาจสร้าง 2 Machine — **ต้องคุมให้เหลือ 1** ไม่งั้นละเมิด C1 (ห้องแยกกันสองชุด)
- **TLS**: Fly Proxy ทำ TLS ให้ (Let's Encrypt) ([security/tls-termination](https://docs.fly.io/security/tls-termination.md))

### D. DigitalOcean (SGP1) — Droplet + Managed PostgreSQL
- **ราคา**: Droplet Basic 1GiB $6 · 2GiB $12 · 2GiB/2vCPU $18 · 4GiB $24 ([digitalocean.com/pricing/droplets](https://www.digitalocean.com/pricing/droplets)) — Managed PG (Standard, Basic node): 1GiB **$15.15** · 2GiB $30.45 · 4GiB $60.90 ([pricing/managed-databases](https://www.digitalocean.com/pricing/managed-databases) · [docs: PG pricing](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/) อัปเดตล่าสุด 2026-09-30) · ตรวจ 2026-11-26
- **region**: SGP1 มีทั้ง Droplet (Basic ✓) และ PostgreSQL ([regional-availability](https://docs.digitalocean.com/platform/regional-availability/) อัปเดต 2026-10-28)
- **สำรอง**: สำรองรายวัน เก็บ 7 วัน + PITR 7 วัน · pool แบบ PgBouncer (ไม่จำเป็นกับเรา) · ถ้า `pg_dump` ให้ต่อ **ตรง** ไม่ผ่าน pool โหมด transaction ([docs: PostgreSQL features/limits/restore](https://docs.digitalocean.com/products/databases/postgresql/how-to/restore-from-backups/) — ผลค้นหา ไม่ได้อ่านครบหน้า)
- **ไม่ยืนยัน**: Postgres **17 บน Standard Edition** (หน้ารายการเวอร์ชันตอบ 404 · เอกสารยืนยัน 16/17/18 เฉพาะ Advanced Edition เริ่ม $130/เดือน)
- **การเปลี่ยนแผนที่เกี่ยว**: ตั้งแต่ **2026-11-30** Standard Edition ใหม่ **เพิ่ม standby/read-only node ไม่ได้** และเกิน 4 GiB ไม่ได้ (บัญชีใหม่มีผลตั้งแต่ 2026-10-15) — เรา single node 1–2 GiB จึงไม่กระทบ แต่ **ถ้าอยากได้ HA ต้องเป็น Advanced (≈ $130 + standby เท่ากัน)**
- **App Platform ทางเลือกแทน Droplet**: web service แบบ container 1 GiB shared $10/เดือน (รวมโอนข้อมูล 100 GiB) · HTTPS อัตโนมัติ · shared = **หนึ่ง container เท่านั้น** (ตรงกับ C1) ([pricing/app-platform](https://www.digitalocean.com/pricing/app-platform)) · **หน้านั้นไม่กล่าวถึง WebSocket → ไม่ยืนยัน** · รวมกับ PG 1GiB ≈ $25
- **TLS บน Droplet**: ต้องตั้งเอง (Caddy/certbot) — ไม่มีหน้าของ DO ยืนยัน (ความรู้ทั่วไป)
- **งานเพิ่มของ Droplet**: อัปเดต OS · firewall · process manager/restart-on-crash · reverse proxy → รวมแล้ว "ขั้นตอนเริ่มต้นของ deploy" สูงสุดในทุกตัวเลือก แต่ lock-in ต่ำสุด

### E. AWS Lightsail (Singapore)
- **ไม่มี region กรุงเทพ/ไทยบน Lightsail** (ตรวจรายการ 19 region — [regions](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html)) → ใช้ ap-southeast-1 (Singapore)
- **ราคา** ([aws.amazon.com/lightsail/pricing](https://aws.amazon.com/lightsail/pricing/) · ตรวจ 2026-11-26): instance 1GB $7 · 2GB $12 · 4GB $24 (โอนข้อมูล 2/3/4 TB) — DB standard: 1GB $15 (**ไม่เข้ารหัสข้อมูล**) · 2GB $30 · 4GB $60 (แผน HA = 2 เท่า) · snapshot $0.05/GB-เดือน
- **ไม่ยืนยัน**: รองรับ PostgreSQL 17 หรือไม่ · จำนวนวันสำรองอัตโนมัติ (ไม่ได้เปิดคู่มือ DB ของ Lightsail) · Lightsail DB ใช้ข้าม region กับ instance ไม่ได้ (ผลค้นหา)
- **AWS ปกติ (EC2/RDS) มี region กรุงเทพ ap-southeast-7** แต่ **ไม่ได้ตรวจราคา/ความพร้อมในรอบนี้** — ไม่ได้อยู่ในตาราง · แพงและซับซ้อนกว่าที่ขนาดเปิดตัวต้องการ

### X. Hetzner Singapore (บันทึกไว้เพื่อความครบ — ไม่แนะนำ)
- CPX22 (2 vCPU / 4 GB) ที่ SIN1 **€26.99 ไม่รวม VAT** · โอนข้อมูลรวม 1 TB · เกินคิด $8.49/TB (หน้า cloud-singapore) หรือ €7.40 (หน้า regular-performance) — **สองหน้าขัดกันเรื่องสกุลเงิน/หน่วย** ([cloud-singapore](https://www.hetzner.com/cloud-singapore/) · [regular-performance](https://www.hetzner.com/cloud/regular-performance)) · หน้าประกาศปรับราคา 15 มิ.ย. 2026 ตอบ 404 จึงไม่รู้ว่าตัวเลขนี้เป็นราคาหลังปรับหรือไม่
- ไม่พบ managed PostgreSQL ในหน้าที่ตรวจ (ไม่ได้ตรวจหน้าอื่นของ Hetzner)

## 5. คำแนะนำของ devops (ผู้ใช้เป็นผู้เลือก)

**แนะนำอันดับ 1 — A. Render (Singapore), เริ่มที่ web `1c-2g` $25 + Postgres `0.5c-1g` $19 ≈ $44/เดือน** (หรือ $26 ถ้าอยากเริ่มถูกสุดด้วย `0.5c-512mb`)
เหตุผล: เป็นตัวเดียวที่ **ยืนยันครบทุกข้อของ C1–C4 จากหน้าทางการ** (Singapore · WebSocket · Postgres 17 · PITR · `pg_dump` ภายนอก · TLS ฟรี) และงาน deploy ต่ำสุดสำหรับทีมที่ไม่มีคน ops · lock-in ต่ำ (container + `pg_dump`)
ข้อแลก: egress เกิน 5 GB คิด $0.15/GB — แพงกว่า Fly 3.75 เท่า และแพงกว่า DO/Lightsail ที่รวมโควตาไว้ ถ้าเกมส่งข้อความ realtime เยอะ ค่านี้อาจโตเร็ว → **วัด egress จริงช่วงทดสอบแล้วทบทวน**

**ทางเลือกที่ถูกกว่า — D. DigitalOcean SGP1 ≈ $27/เดือน** (Droplet 2GiB $12 + PG 1GiB $15.15): ราคาคาดเดาได้ที่สุด (egress รวมแพ็ก) lock-in ต่ำสุด — **แต่** งาน ops ตกที่เรา และ **PG 17 บน Standard Edition ยังไม่ยืนยัน** (ต้องเปิดคอนโซลตอนสร้างจึงรู้) → ถ้าเลือกทางนี้ ให้ยืนยัน PG 17 ก่อนจ่ายเงินจริง

**ไม่แนะนำเป็นตัวแรก**: B. Railway (Postgres ไม่ใช่บริการ managed เต็มรูป · ไม่มี PITR · PG17 ไม่ยืนยัน) · C. Fly (≈ $46–52 แพงสุด · เข้า DB ต้องผ่าน proxy · Machine เดียว deploy แล้วดับ) · E. Lightsail (ข้อมูลสำคัญหลายข้อไม่ยืนยัน) · X. Hetzner (ไม่มี managed PG)

## 6. สิ่งที่ผู้ใช้ต้องตัดสิน

1. **เลือกโฮสต์** (A–E) และระดับขนาด (เล็กสุด / สบายใจ)
2. **โดเมนที่เป็นของเราเอง** สำหรับ `API_BASE_URL` · SSV · RTDN · Apple notifications — แนะนำให้ใช้โดเมนของเราเองแทน URL ที่โฮสต์ให้ เพื่อย้ายโฮสต์ได้โดยไม่ต้องไปแก้ค่าที่ AdMob/สโตร์ (C5) · **ราคาโดเมนไม่ได้ตรวจ**
3. **ยอมรับว่าทุก deploy = ห้องที่กำลังเล่นหาย** — ใช้ได้กับทุกตัวเลือก ไม่มีโฮสต์ไหนแก้ได้ · ช่วงเวลา deploy ควรเป็นช่วงคนน้อยและประกาศล่วงหน้า · ผู้ใช้อาจอยากให้มีงาน `backend-engineer` ทำ graceful drain/แจ้งผู้เล่นก่อนปิด (นอกขอบเขต T-2302 — ไม่ได้ถูกเสนอเป็นงานใหม่ใน `plan.md` ตอนนี้)
4. **ตัวตั้งเวลา `season:rollover` วันละครั้ง** (T-2305): Render/Railway/Fly มีบริการ cron ของตัวเอง (ราคาไม่ได้ตรวจ) · Droplet ใช้ cron ของเครื่อง · เลือกหลังเลือกโฮสต์
5. **อนุมัติสร้างบัญชี/จ่ายเงินเอง** — `devops` สร้างบัญชีหรือใส่บัตรแทนไม่ได้ (ด่านของคน)

## 7. เช็กลิสต์ deploy production — ทำเหมือนกันทุกตัวเลือกโฮสต์ (T-2307)

> ที่มา: `plan.md` T-2307 (UQ-24 · UQ-25) · เป็น**ขั้นตอนของคน/devops ไม่ใช่โค้ด** · ตัวอย่างค่าใช้ `changeme` เท่านั้น — **ห้ามใส่ค่าจริงของ secret ในเอกสารนี้**
> **สถานะโค้ด ณ 2026-12-04** (วันที่จากสภาพแวดล้อมของ session · อัปเดตตาม QA #62 — อ่าน `server/src/config/env.js` · `server/src/index.js` · `.env.example` ตัวจริงใหม่): **T-1312 · T-1313 · T-1314 และการแก้ #58 อยู่ในโค้ดแล้ว** (`APPLE_NONCE_SECRET` รวมกติกา #45ก · `NODE_ENV` ค่าแปลกไม่บูต + พิมพ์โหมดตอนบูต · `APPLE_BUNDLE_ID` ที่มี `changeme` ไม่บูต · `JWT_SECRET` ที่เป็นอักขระตัวเดียวซ้ำไม่บูต) · **ยังไม่มี**: T-1603 (`ADMOB_REWARDED_AD_UNIT_IDS`) · ช่อง "ด่านโค้ดวันนี้" บอกสภาพ ณ วันที่นี้ · เลขบรรทัดอ้างอิงเลื่อนได้เมื่อมีการแก้ไฟล์ — ถ้าไม่ตรงให้ค้นด้วยชื่อฟังก์ชัน/ตัวแปร · **ห้ามพึ่งด่านโค้ดที่ยังไม่มี — ขั้นตอนของคนต้องตรวจเองให้ครบ**
> ใช้เช็กลิสต์นี้ทุกครั้งที่ deploy production — ทำเครื่องหมายแล้วบันทึกลง Deploy History (§9)

### 7.1 ก่อนสตาร์ท (ตรวจที่โฮสต์ — ยังไม่เริ่ม process)

| ✓ | ข้อ | ต้องเป็น / ต้องทำ | ที่มา | ด่านโค้ดวันนี้ |
|---|---|---|---|---|
| ☐ | **`NODE_ENV`** | ตั้งเป็น **`production` ตรงตัว** — ตัวพิมพ์เล็กทั้งหมด **ไม่มีช่องว่างหน้า/ท้าย** ไม่ใช่ `Production` · `prod` · `staging` · `production ` · อ่านค่าดิบที่โฮสต์เก็บจริง ไม่ใช่จำว่าตั้งไว้ | MA-7 (ชั้น deploy · UQ-25 "ทำทั้งสองชั้น") · `security.md` #23 · #42 | **มีแล้ว (T-1313)** — `resolveNodeEnv()` (`env.js:41-48`, ใช้ที่ `env.js:68`): รับเฉพาะ `development` · `test` · `production` **ตรงตัว** · ค่าอื่นทุกค่า (`staging` · `Production` · `production ` · `prod` · สตริงว่าง) → โยน error ตอนโหลด config = **ไม่บูต** ครอบ server · `db:migrate` · `db:seed` · `season:rollover` · **แต่ "ไม่ตั้งเลย" = `development` ยังผ่าน** — โฮสต์ที่ลืมตั้ง `NODE_ENV` จะบูตเป็น dev เงียบ ๆ (ด่าน `FATAL_IN_PRODUCTION` ไม่ทำงาน) จึง**ยังต้องตรวจเองว่าตั้งจริง** และดู log หลังบูต (7.3) |
| ☐ | **`AD_MOCK_REWARDED`** | ตั้ง `false` **ชัดเจน** บนโฮสต์ (ไม่พึ่งค่าตั้งต้น — ค่าตั้งต้นคือ `!isProduction` = `true` เมื่อ `NODE_ENV` ผิด) · `ADS_REWARDED_ENABLED=true` เฉพาะเมื่อมี provider จริง | AD-12 · `security.md` #23 · #42 · #3 | มี — `FATAL_IN_PRODUCTION` ปฏิเสธ mock เปิด (`env.js:191`) **เมื่อ `NODE_ENV=production`** · ค่าตั้งต้นของ `AD_MOCK_REWARDED` คือ `!isProduction` (`env.js:157`) = `true` เมื่อไม่ตั้ง `NODE_ENV` → ต้องตั้ง `false` ชัดเจนไว้ด้วยเสมอ |
| ☐ | **instance เดียว** (หรือ sticky routing) | **รัน 1 instance เท่านั้น** — ห้อง · คิวจับคู่ · ที่เก็บ nonce Apple ที่ใช้แล้ว อยู่ใน memory ของ process (หลาย replica = แต่ละตัวเห็นห้อง/คิวคนละชุด · nonce ที่ใช้ที่ตัวหนึ่งใช้ซ้ำที่อีกตัวได้) · ถ้าจำเป็นต้องหลายตัว ต้องมี sticky routing **และ**ยอมรับว่าคิว/nonce ข้ามตัวไม่ได้ · ตรวจ: จำนวน instance/replica = 1 · ปิด autoscaling · ไม่เปิด auto-stop/sleep | C-5 · R-14 · MA-8 (ที่เก็บ nonce ในหน่วยความจำ) · `README.md` "ก่อน deploy จริง" · T-2302 | ไม่มี (โค้ดไม่รู้ว่ามีกี่ตัว) |
| ☐ | **`TRUST_PROXY`** | = จำนวนชั้น proxy จริงหน้าแอป (PaaS A–C ปกติ 1 ชั้น · Droplet + Caddy 1 ชั้น — **ยืนยันด้วยคำขอจริงแล้วดู `req.ip`**) · ตั้ง 0 หลัง proxy = rate limiter เห็นทุกคนเป็น IP เดียว (แบนยกเข่ง) · ตั้งเกินจริง = ปลอม IP หนี rate limit ได้ | `security.md` #2 · `env.js` (`trustProxy` ค่าตั้งต้น 0) | ไม่มี (ตั้งผิดโค้ดไม่รู้ · ค่าตั้งต้น 0 ที่ `env.js:85`) |
| ☐ | **TLS / WSS** | แอปเรียก `https://` และ `wss://` ผ่านโดเมนที่มีใบรับรองถูกต้อง (A–C มี TLS ให้ · D–E ตั้ง reverse proxy เอง) · **ยืนยัน WebSocket ผ่านจริง** ไม่ใช่แค่ HTTPS ติด · `PUBLIC_URL` เป็น URL https จริง (ใช้ประกอบ URL ที่ AdMob SSV/สโตร์เรียก) | MA-3 · MA-10 · R-18 · `README.md` | ไม่มี |
| ☐ | **`JWT_SECRET`** | สุ่ม **≥ 32 ตัวอักษร** ค่าจริงของโปรเจกต์ (ไม่ใช่ `changeme`/ค่าตัวอย่าง) · **ไม่เป็นอักขระตัวเดียวซ้ำทั้งสตริง** | `README.md` · MA-4 · `security.md` #33 · T-1314 | มี — `FATAL_IN_PRODUCTION` (`env.js:186-189`) ไม่บูตเมื่อยาว < 32 ตัวอักษร **หรือเป็นอักขระตัวเดียวซ้ำทั้งสตริง (T-1314)** · ตรวจที่ตัวสตริง ไม่ถอดรหัส hex/base64 · ไม่ใช่การวัดเอนโทรปี · ไม่ตรวจว่าเป็น `changeme` · `APPLE_NONCE_SECRET` ห้ามซ้ำค่านี้ (ดูแถวถัดไป) |
| ☐ | **`ADMIN_KEY`** | สุ่ม **≥ 16 ตัวอักษร** คนละค่ากับ `JWT_SECRET` | `README.md` | มี — ความยาว ≥ 16 (`env.js:190`) |
| ☐ | **`RELEASE_MODE`** (เพิ่ม 2026-12-12 · ค้างจากรอบก่อน) | ตั้งเป็น **`beta` ตรงตัว** ชัดเจนบนโฮสต์/`.env` ของ server ที่ POC ใช้ (ไม่พึ่งค่าตั้งต้น) — ตัวพิมพ์เล็กทั้งหมด ไม่มีช่องว่างหน้า/ท้าย · `full` = เปิดเหรียญ/ร้าน/โฆษณา/ตารางคะแนน ซึ่ง POC/beta ห้ามมี · ค่าอื่น (`Beta` · `beta ` · `prod`) server ไม่บูต | plan T-2602 ("[2026-12-04 §3.17] server ของ POC ตั้ง `RELEASE_MODE=beta` ชัด ๆ") · `design.md` §3.17 RM-2 | **มีแล้ว (T-2701)** — `resolveReleaseMode()` (`server/src/config/env.js:77-84`): ไม่ตั้ง = `beta` · ค่านอก `beta`/`full` → โยน error ตอนโหลด = ไม่บูต · ยืนยันหลังบูตด้วยบรรทัด log `RELEASE_MODE=beta` (ไม่มีข้อความต่อท้ายเมื่อตั้งชัด · ถ้าเห็น `(ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)` แปลว่ายังไม่ได้ตั้ง แม้ผลจะเป็น beta) (`env.js:252`) |
| ☐ | **`GAME_MODE_WHOAMI`** (เพิ่ม 2026-12-12 · ค้างจากรอบก่อน — review Unverified #74) | **ไม่ตั้งเลยในช่วง beta** (= `auto` = โหมด "ฉันคือใคร" ปิดตามตาราง beta) · **ห้ามตั้ง `on`** บน POC/beta · ถ้าจะตั้ง ต้องเป็น `auto`/`on`/`off` ตรงตัวเท่านั้น (`On` · `yes` · `"off "` ไม่บูต) · ค่าอ่านครั้งเดียวตอนบูต → เปลี่ยนต้องรีสตาร์ต (ห้องที่เล่นอยู่หาย) | plan T-2719 · T-2720 · RM-18 · QA Unverified #74 | **มีแล้ว (T-2719)** — `resolveGameModeWhoami()` (`env.js:90-97`) · `features.js:42-45` (`on` ทับ `whoami=true` ได้แม้ใน beta) · ยืนยันหลังบูตด้วยบรรทัด log `GAME_MODE_WHOAMI=auto (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)` (`env.js:253`) — **บรรทัดนี้คือผลที่ถูกต้องของ beta** (ไม่ใช่ error เหมือนบรรทัด `NODE_ENV`) · ด่านโค้ดไม่กัน `on` ที่ตั้งผิด (ถือว่าตั้งใจ) → ต้องตรวจเอง |
| ☐ | **`MATCH_MODE`** (เพิ่ม 2026-12-12 · ค้างจากรอบก่อน — review Unverified #74) | **ห้ามตั้งเป็น `whoami`** ขณะ `features.whoami` ปิด (beta + `GAME_MODE_WHOAMI` ไม่ตั้ง/`off`) — **server ปฏิเสธบูต** (ตั้งใจ · RM-18) · ปล่อยไม่ตั้ง (= `blacksheep`) หรือตั้ง `blacksheep` · ตรวจค่าดิบที่โฮสต์เก็บจริง เพราะ `MATCH_MODE=whoami` เก่าที่ค้างจากสภาพแวดล้อมเดิมทำให้ deploy ล้มตอนบูต | plan T-2719 · RM-18 · `.env.example:72` | **มีแล้ว** — `server/src/config/features.js:48-51`: `env.matchmaking.mode === 'whoami' && !resolved.whoami` → โยน error `MATCH_MODE=whoami แต่โหมด "ฉันคือใคร" ปิดอยู่…` ตอนโหลด config (ครอบ server · `db:migrate` · สคริปต์ที่โหลด `features`) = ไม่บูต · **ผลของด่านนี้คือ "บูตไม่ขึ้น" ไม่ใช่คำเตือน** — ถ้า deploy แล้วไม่บูต ให้ดู log ข้อความนี้ก่อน |
| ☐ | **`APPLE_NONCE_SECRET`** (T-1312 ขึ้นแล้ว) | สร้างด้วยตัวสุ่มเท่านั้น: `openssl rand -hex 32` (ได้ hex 64 ตัว = 32 ไบต์) · ถ้าเครื่องไม่มี `openssl` ใช้ `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` · **ห้ามพิมพ์ค่าเอง** และห้ามเก็บค่าในเอกสาร/repo · **≥ 32 ไบต์**หลังถอดรหัส hex/base64 · **แยกจาก `JWT_SECRET`** · ไม่มีคำว่า `changeme` · ไม่เป็นตัวอักษร/ไบต์เดียวซ้ำ · การเปลี่ยนค่าดู §7.5 | MA-8 (1) · plan T-1312 · T-2307 (ก) · `security.md` #45 | **มีแล้ว** — `FATAL_IN_PRODUCTION` (`env.js:178-182`) ไม่บูตเมื่อ: ว่าง/< 32 ไบต์หลังถอดรหัส · มี `changeme` (ไม่สนตัวพิมพ์) · ซ้ำ `JWT_SECRET` · **(#45ก) เป็นตัวอักษรเดียวซ้ำทั้งสตริง หรือถอดรหัสแล้วทุกไบต์เท่ากัน** (`isLowEntropySecret()` `env.js:62-66`) · **ด่านนี้ไม่ใช่การวัดเอนโทรปี** — ลวดลายซ้ำอย่าง `0123456789abcdef`×4 ยังผ่าน จึงต้องใช้ตัวสุ่ม · อ่านค่าที่ `env.js:100-101` · `.env.example:21` มี `APPLE_NONCE_SECRET=` (ค่าว่าง) · นอก production ไม่ตั้ง = ใช้กุญแจสุ่มประจำ process |
| ☐ | **`APPLE_BUNDLE_ID`** | bundle id **จริง**ของแอป (ไม่ว่าง · ไม่มีคำว่า `changeme` ไม่ว่าตัวพิมพ์ใด) · **ตรวจเองว่าตรงกับแอปในสโตร์** เพราะด่านโค้ดไม่รู้ว่าค่าไหนเป็นของจริง (เช่น `com.example.myapp` ผ่าน) · `.env.example:16` เป็น `com.example.changeme` — คัดลอกไปโดยไม่แก้ = production ไม่บูต | MA-7 · UQ-21 · `security.md` #35 · #42 · review #58 | **มีแล้ว (#58 แก้แล้ว)** — ตัดช่องว่างหัวท้าย (`env.js:97`) แล้วไม่บูตเมื่อว่าง หรือ**มี `changeme` ไม่ว่าตัวพิมพ์ใด** (`env.js:196`) → `COM.EXAMPLE.CHANGEME` · `com.example.changeme2` ไม่บูต |
| ☐ | **`GOOGLE_CLIENT_IDS`** | OAuth client ID **จริง**ของแอป iOS และ Android คั่นจุลภาค ครบทุกแพลตฟอร์มที่ปล่อย (`aud` ที่ไม่อยู่ในรายการถูกปฏิเสธ) | MA-7 · `README.md` | มี — ปฏิเสธรายการว่าง (`env.js:192`) · ไม่ตรวจว่าเป็นค่าจริงของแอป |
| ☐ | **`ADMOB_REWARDED_AD_UNIT_IDS`** (ใหม่ — ใช้ได้เมื่อ T-1603 ขึ้น) | ไอดีหน่วยโฆษณา rewarded **จริง**ของเราทั้ง iOS และ Android คั่นจุลภาค · ตรงตัวอักษรกับที่ AdMob แสดง · ว่าง + เปิด rewarded บน production = ไม่บูต (ตาม AD-16) · **ค่าจริงมาจากผู้ใช้** (สร้างในบัญชี AdMob — ด่านของคน T-2304) | AD-16 · `security.md` #36 | **ยังไม่มี** (T-1603) — ไม่พบตัวแปรนี้ใน `server/src` และ `.env.example` ณ 2026-12-03 |
| ☐ | **URL ที่ AdMob/สโตร์เรียก** | URL SSV ที่ตั้งใน AdMob และ URL ข้อความจากสโตร์ (Apple notifications · Google RTDN) ชี้ที่ `PUBLIC_URL` ของ production และเรียกถึงจากอินเทอร์เน็ตได้ — ทดสอบบน localhost ไม่ได้ | AD-14 · R-18 · T-2303 | ไม่มี |
| ☐ | **ฐานข้อมูล** | `DATABASE_URL` มี `sslmode` ที่ถูกต้อง · PostgreSQL **17** · เปิดฐานเฉพาะ IP ที่จำเป็น (A: IP allow list · D: Trusted Sources) | C3 (§1) · `security.md` #25 (ปิดแล้ว) · MR-10 | มี — ตัดสิน production จาก host/socket ผ่าน `resolveTarget()` (T-2509) |

### 7.2 migration และการสำรอง (ก่อน deploy โค้ดที่มี migration)

| ✓ | ข้อ | ต้องทำ | ที่มา |
|---|---|---|---|
| ☐ | **`pg_dump` ก่อน `db:migrate` บน production ทุกครั้ง** (ไม่ใช่เฉพาะไฟล์ irreversible) | เก็บไฟล์ dump ที่กู้ได้จริงก่อนรัน · ไม่มี dump = ไม่ migrate · **ฐาน production แรกที่ว่าง** (T-2305) เป็นข้อยกเว้นเดียว: ไม่ต้อง dump/ไม่ต้องมีธง irreversible | UQ-20 · MR-12 · MR-9 (ข้อยกเว้น) · T-2305 |
| ☐ | **รัน `db:migrate` จากเครื่องผู้ปฏิบัติ** | ต่อฐาน **ตรง** (ไม่ผ่าน PgBouncer โหมด transaction — runner ใช้ `pg_advisory_lock` ระดับ session) · เครื่องต้องมี `pg_dump` ≥ 17 · ดู `--dry-run` ก่อนรันจริงทุกครั้ง · ถ้ามีไฟล์ irreversible ต้องใส่ `--confirm-production` | `README.md` · `security.md` #26 · `server/src/db/migrate.js:608` · MR-9 · MR-10 |
| ☐ | **ที่เก็บไฟล์สำรอง** | `backups/` ต้องไม่อยู่ใน image (`.dockerignore`) · สิทธิ์ 0700/0600 · กำหนดที่เก็บ/อายุนอก repo (เสนอ `BACKUP_DIR`) · ไฟล์สำรองมีข้อมูลส่วนบุคคลทั้งฐาน | `security.md` #27 (Low · ปลายทาง `devops`) |
| ☐ | **สำรองของโฮสต์เปิดอยู่จริง** | ตรวจว่า PITR/สำรองอัตโนมัติของโฮสต์ที่เลือกเปิด และ **ลองกู้ 1 ครั้งก่อนเปิดตัว** (§4 ของแต่ละโฮสต์บอกจำนวนวัน) · `pg_dump` ภายนอกเข้าถึงได้ | C3 (§1) · T-2302 |
| ☐ | **กติกา rollback** | **"ถอยโค้ด" = ต้องถอยฐานด้วย** — runner ไม่มี migration ขาลง และด่านบูต MR-12 ปฏิเสธฐานที่ล้ำหน้าโค้ด (`unknown_applied`) · มีสองทาง: (ก) **กู้ฐานจาก dump ก่อน migrate** แล้วค่อย deploy โค้ดรุ่นเก่า หรือ (ข) **roll forward** ด้วยโค้ดรุ่นใหม่ · **ห้ามลบแถว `schema_migrations` ด้วยมือเพื่อให้บูตผ่าน** · ไม่มี env/ธงข้ามด่าน | UQ-20 · MR-12 · `security.md` #29 · T-2305 |
| ☐ | **ด่านบูต MR-12 เปิดอยู่** | บน production (MR-10: `NODE_ENV=production` **หรือ** host ไม่ใช่เครื่องตัวเอง/socket มาตรฐาน) ฐานต้องตรงกับไฟล์ migration ไม่งั้น server ไม่บูต — ห้ามปิดด้วยวิธีใด | MR-10 · MR-12 · T-2305 · T-2509 |

### 7.3 หลังบูต (ยืนยันว่าเป็นโหมด production จริง)

| ✓ | ข้อ | ต้องทำ | ที่มา |
|---|---|---|---|
| ☐ | **เช็กบรรทัดโหมดใน log** | หลังบูต หาบรรทัดระดับ `INFO` ที่ server พิมพ์ตอนเริ่ม (`validateEnv()` — `server/src/config/env.js:201`, เรียกที่ `server/src/index.js:39` ก่อนเช็ก `FATAL_IN_PRODUCTION`) รูปแบบจริงของ log คือ `[<เวลา ISO>] [INFO] <ข้อความ>` (`server/src/shared/logger.js`) · **ต้องเจอ: `NODE_ENV=production`** (ไม่มีข้อความต่อท้าย) · ถ้าเจอ **`NODE_ENV=development (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)`** = โฮสต์ลืมตั้ง `NODE_ENV` → **หยุด/ปิด ไม่ปล่อยให้ผู้ใช้เข้า** แล้วตั้ง `production` ใหม่ · เจอ `NODE_ENV=development` หรือ `test` ที่ตั้งไว้ชัดเจน = ตั้งผิดค่า ทำเช่นเดียวกัน · ถ้าค่าแปลก (`staging` · `Production` · `prod` · มีช่องว่าง) process ไม่บูตและพิมพ์ error ขึ้นต้น `NODE_ENV ไม่ถูกต้อง:` (`env.js:45`) · บน production ที่ env ไม่ครบ จะเห็นบรรทัด `[ERROR] ตั้งค่า environment ไม่ครบสำหรับ production: …` ตามหลังบรรทัด `NODE_ENV=production` แล้ว exit 1 (`env.js:205-206`) | MA-7 (ชั้น deploy) · UQ-25 · T-1313 · T-2307 (ข) |
| ☐ | **health และ WebSocket** | `/api/health` ตอบ 200 ผ่าน HTTPS · เชื่อมต่อ WSS จากแอป/ไคลเอนต์ทดสอบได้ · ไม่มี log `error` ของ migration/env ตอนบูต | MA-3 · MR-12 |
| ☐ | **ตัวตั้งเวลา `season:rollover`** | ตั้ง scheduler ของโฮสต์เรียก `npm run season:rollover` วันละครั้ง (ไม่ครบกำหนด = ไม่ทำอะไร) | T-2305 · ข้อ ฉ |
| ☐ | **เฝ้าระวัง** | `ad_ssv_callbacks` ที่ outcome ≠ `credited` (ดูจบแล้วไม่ได้เหรียญ — ไม่มี error ฝั่งไหนเห็น) · จำนวนห้องที่ค้าง | T-2303 · R-9 · R-18 · AD-6 |

### 7.4 สิ่งที่ยังค้าง (ส่งต่อให้เจ้าของ) — ปรับตามโค้ด ณ 2026-12-04 · QA #62

**ขึ้นโค้ดแล้ว (เหลือตรวจว่าค่าเป็นของจริง)**: T-1312 — `APPLE_NONCE_SECRET` อยู่ใน `FATAL_IN_PRODUCTION` รวมกติกา #45ก และ `.env.example:21` · T-1313 — `NODE_ENV` ค่าแปลกไม่บูต + พิมพ์โหมดตอนบูต (`NODE_ENV=…`) · T-1314 — `JWT_SECRET` ที่เป็นอักขระตัวเดียวซ้ำไม่บูต · #58 — `APPLE_BUNDLE_ID` ที่มี `changeme` ไม่ว่าตัวพิมพ์ใดไม่บูต

**ยังค้าง**
- **`ADMOB_REWARDED_AD_UNIT_IDS`** — ยังไม่มีในโค้ดและ `.env.example` (T-1603 / AD-16) · เมื่อขึ้นต้องเพิ่มบรรทัดนี้ใน `.env.example` (ค่าว่าง) และ `FATAL_IN_PRODUCTION` ตามกติกา "ว่าง + เปิด rewarded บน production = ไม่บูต" → เจ้าของ: `backend-engineer`
- **ไม่มีด่านโค้ดสำหรับ**: จำนวน instance (7.1 "instance เดียว") · `TRUST_PROXY` ที่ถูกต้อง · TLS/WSS · สำรอง/กู้ฐาน — ต้องตรวจเองทุกครั้ง

### 7.5 หมุนกุญแจ `APPLE_NONCE_SECRET`

**ใช้เมื่อ**: สงสัยว่ากุญแจรั่วหรือเครื่อง/บัญชีโฮสต์ถูกเข้าถึง (หรือหมุนตามรอบที่ผู้ใช้กำหนด — ยังไม่ได้กำหนด)

**ผลที่ต้องรู้ก่อนทำ** (`security.md` #45 (ข))
- **ไม่มีช่วงใช้กุญแจเก่าและใหม่ซ้อนกัน และ nonce ไม่มี key id** (มีแค่เลขรุ่นรูปแบบ `v1`) → nonce ที่ออกไปแล้ว (อายุ ≤ 10 นาที) ใช้ไม่ได้ทันที
- ผู้ใช้ที่กำลังล็อกอินด้วย Apple อยู่ได้ **401** และต้อง**ขอ nonce ใหม่** (เริ่มเข้าสู่ระบบด้วย Apple ใหม่)
- ถ้าวันหนึ่งต้องหมุนแบบไม่สะดุด ต้องออกรูป nonce `v2` — เป็นงานออกแบบ+โค้ด ไม่ใช่ขั้นของ runbook นี้
- รีสตาร์ต = **ห้องที่กำลังเล่นหายทั้งหมด** (`README.md`)

**ขั้นตอน** (การเปลี่ยนค่าบน production เป็นด่านของคน)
1. ☐ สร้างค่าใหม่: `openssl rand -hex 32`
2. ☐ ตั้งค่าใหม่ใน secret/env ของโฮสต์ (ห้ามเท่ากับ `JWT_SECRET` · ห้ามวางลงแชต เอกสาร หรือ log)
3. ☐ **รีสตาร์ต server พร้อมกัน** (ค่า env ถูกอ่านตอนโหลด process — เปลี่ยนค่าอย่างเดียวไม่มีผล)
4. ☐ ตรวจตาม §7.3: เห็น `NODE_ENV=production` · ไม่มี `[ERROR]` เรื่อง env · `/api/health` ตอบ 200
5. ☐ ทดลองล็อกอิน Apple 1 ครั้งจากแอป (ขอ nonce ใหม่ → สำเร็จ)
6. ☐ บันทึกลง Deploy History (§9): เวลาและเหตุผล — **ไม่บันทึกค่ากุญแจ**

**ความเสี่ยงที่ผู้ใช้ยอมรับแล้ว** (MA-8 ข้อ 6 · `security.md` Accepted Risks · ผู้ใช้ยืนยัน 2026-12-03 ตามวันที่จากสภาพแวดล้อมของ session): รายการ nonce ที่ "ใช้แล้ว" อยู่ในหน่วยความจำ → หลังรีสตาร์ตธรรมดา ผู้ที่ถือ**ทั้ง** identity token และ `rawNonce` ที่ใช้ไปแล้วและยังไม่หมดอายุ ใช้ซ้ำได้ **ไม่เกิน 10 นาที** · **เมื่อสงสัยว่าถูกเจาะ ให้หมุนกุญแจพร้อมรีสตาร์ต** (ไม่ใช่รีสตาร์ตอย่างเดียว) เพราะ nonce เก่าทุกใบใช้ไม่ได้ ช่องใช้ซ้ำหลังรีสตาร์ตจึงปิดด้วย

**ข้อสังเกตอื่นของ #45** (ข้อ (ค) — Info · ไม่ต้องทำอะไรตอน deploy): ที่เก็บ "ใช้แล้ว" มีเพดาน 100,000 แถว เมื่อเต็มคำขอจะถูกปฏิเสธและมีค่ากวาดประมาณ 52 ms ต่อคำขอ · จะถึงเพดานต้องมีล็อกอิน Apple จริง ≥ 100,000 ครั้งใน 10 นาที

## 8. ที่ยังไม่ยืนยัน (รวมไว้ที่เดียว)

- ราคา egress จริงของเกม (ไม่มีข้อมูลวัด) · อัตราแลกเปลี่ยน THB · VAT/ภาษีของไทย · ราคาโดเมน · ราคา cron ของแต่ละโฮสต์
- Render: ที่เก็บข้อมูลรวมในแผน Postgres เท่าไร · วันที่ของหน้าราคา (ไม่แสดงวันที่)
- Railway: PG 17 สร้างใหม่ได้ · backup ใช้ได้บน Hobby · เหตุขัดข้องที่ Singapore (อ่านจากชื่อกระทู้เท่านั้น)
- Fly: ราคา MPG ที่ sin · จำนวนวัน backup · TLS ฟรีหรือไม่ · Machine ล้มแล้วย้าย host หรือไม่
- DigitalOcean: PG 17 บน Standard Edition · หน้ารายการเวอร์ชัน 404 · WebSocket บน App Platform (หน้าราคาไม่พูดถึง) · ราคาเกินโควตา Droplet
- Lightsail: PG 17 · จำนวนวัน backup · ไม่ได้ตรวจ AWS กรุงเทพ (EC2/RDS)
- ไม่ได้วัด latency จริงจากไทยไปแต่ละ region — "ใกล้ไทย" ในที่นี้หมายถึง Singapore ซึ่งเป็น region ที่ใกล้ที่สุดที่ผู้ให้บริการเหล่านี้มี

## 9. Environments · Runbook · Deploy History

**Environments**: ยังไม่มี environment production จริง · **อัปเดต 2026-12-22**: มีสภาพแวดล้อม POC บน Render แผนฟรี (web `futdiva-server` + ฐาน `futdiva-db` · Singapore) ที่ผู้ใช้กด Blueprint เอง — ดู §13 และ §14.7 · เติมสภาพแวดล้อม production จริงหลังผู้ใช้เลือกโฮสต์ตอนเปิด beta (ชื่อ env: `production` ตาม build profile ของแอป — MA-3)

**ชื่อ environment key ที่ production ต้องกำหนด (ชื่ออย่างเดียว ไม่มีค่า — อ่านจาก `server/src/config/env.js`)**: `NODE_ENV` · `PORT` · `DATABASE_URL` · `ADMIN_KEY` · `PUBLIC_URL` · `TRUST_PROXY` · `RELEASE_MODE` (`beta` ตรงตัวสำหรับ POC/beta) · `GAME_MODE_WHOAMI` (ไม่ตั้งในช่วง beta) · `MATCH_MODE` (ห้าม `whoami` ขณะโหมดปิด) · `JWT_SECRET` · `JWT_TTL_SECONDS` · `GOOGLE_CLIENT_IDS` · `APPLE_BUNDLE_ID` · `APPLE_NONCE_SECRET` (T-1312 — ขึ้นแล้ว) · `ADMOB_REWARDED_AD_UNIT_IDS` (T-1603 — ยังไม่มีในโค้ด) · `ADS_REWARDED_ENABLED` · `AD_REWARD_COOLDOWN_SECONDS` · `AD_REWARD_TICKET_TTL_SECONDS` · `COIN_SIGNUP_BONUS` · `COIN_AD_REWARD` · `COIN_DAILY_FREE_CAP` · `SEASON_LENGTH_DAYS` · `PG_DUMP_PATH` (เฉพาะเครื่องที่รัน migration) · `AD_MOCK_REWARDED` ต้องตั้ง `false` ชัดเจนบน production (เช็กลิสต์ §7.1) · คีย์ AdMob SSV / Apple / Google Play ที่เฟส 16–18 จะเพิ่ม — เติมตอนเฟสนั้นเสร็จ

**Runbook / Rollback**: **อัปเดต 2026-12-22**: ขั้นตอนปล่อยเป็นเวอร์ชัน + rollback ของ POC บน Render อยู่ที่ **§14** (กติกา UQ-20 ด้านล่างยังใช้ — §14.4 ยืนยันกับโค้ด runner จริงแล้ว) · ส่วนสำหรับ production จริง: ยังไม่เขียน — ต้องรอเลือกโฮสต์ (ขั้นตอน deploy, migrate, health check, rollback ผูกกับโฮสต์) · กติกา rollback ที่ผู้ใช้ตัดสินแล้ว (UQ-20 · MR-12): ถอยโค้ด = ต้องถอยฐานด้วย — กู้จาก `pg_dump` ที่ทำก่อน migrate แล้ว deploy รุ่นเก่า หรือ roll forward · ห้ามลบแถว `schema_migrations` ด้วยมือ (ดู §7.2) · เช็กลิสต์ก่อน/หลัง deploy อยู่ที่ §7

**Deploy History**: **อัปเดต 2026-12-22**: มี deploy จริงแล้ว 1 ครั้ง (server POC บน Render free · `v0.1.0` ตามข้อเสนอ §14.1 · commit `1fd96ae`) — แถวสุดท้ายของตารางนี้ และตารางเวอร์ชันใน §14.7 · แถวก่อนหน้านั้นยังเป็นเพียงการเตรียม

| วันที่ (ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) | ขั้น | สถานะ | หลักฐาน |
|---|---|---|---|
| 2026-12-12 | **เตรียม** T-2602 (build dev client ลงเครื่อง) + เขียนรายการตรวจ T-2603 — §11 · §12 · เพิ่มแถว `RELEASE_MODE` / `GAME_MODE_WHOAMI` / `MATCH_MODE` ใน §7.1 | **เตรียมแล้ว · ยังไม่ได้ build · ยังไม่ได้ deploy** · ไม่มี migration · ไม่มีการล็อกอิน/ส่งอะไรออกนอกเครื่อง | `npx expo config --type public` ผ่าน · `npx expo-doctor` 19/20 (ดู §11.4) |
| 2026-12-22 | **deploy server POC** เวอร์ชัน `v0.1.0` (ชื่อตามข้อเสนอ §14.1) · commit `1fd96ae` "Add Render free-plan blueprint for POC" บน `main` · Render แผนฟรี · Singapore · Manual Deploy (`autoDeployTrigger: "off"`) | **deploy แล้วโดยผู้ใช้** · ผลตามที่ผู้ใช้รายงาน: เปิด `/admin` ได้ · seed คลังคำแล้ว · **git tag `v0.1.0` ยังไม่ได้สร้าง** จนกว่าผู้ใช้จะรันคำสั่งใน §14.1 · migration 0001–0005 รันบนฐานว่าง (ไม่ต้องสำรอง) · **`devops` ไม่ได้ตรวจ URL จริงเอง** (ไม่ได้เรียก `/api/health` หรือ `/admin` — ผลทั้งหมดมาจากผู้ใช้) | คำสั่งผู้ใช้ 2026-12-22 · รายละเอียดการตั้ง §13 |

**Unverified Behaviour**: เมื่อถึงรอบ deploy จริง `devops` ต้องเอารายการจาก `review.md` `## Unverified Behaviour` ใส่ต่อหน้าผู้ใช้และขอการรับทราบก่อน (ตามสัญญา devops)

---

## 10. แหล่งอ้างอิง (ตรวจ 2026-11-26)

- Render: [pricing.md](https://render.com/pricing.md) · [regions](https://render.com/docs/regions) · [postgresql-backups](https://render.com/docs/postgresql-backups) · [postgresql-creating-connecting](https://render.com/docs/postgresql-creating-connecting.md) · [deploys](https://render.com/docs/deploys.md) · [free](https://render.com/docs/free.md)
- Railway: [pricing.md](https://railway.com/pricing.md) · [plans](https://docs.railway.com/pricing/plans.md) · [regions](https://docs.railway.com/reference/regions) · [backups](https://docs.railway.com/reference/backups) · [postgresql](https://docs.railway.com/databases/postgresql.md) · [postgresql-major-upgrade](https://docs.railway.com/databases/postgresql-major-upgrade.md) · [tcp-proxy](https://docs.railway.com/networking/tcp-proxy.md) · [specs-and-limits](https://docs.railway.com/networking/public-networking/specs-and-limits.md) · [deployments/reference](https://docs.railway.com/deployments/reference.md)
- Fly.io: [pricing.md](https://fly.io/pricing.md) · [mpg](https://docs.fly.io/mpg) · [regions](https://docs.fly.io/reference/regions) · [autostop](https://docs.fly.io/launch/autostop-autostart.md) · [deploy](https://docs.fly.io/launch/deploy.md) · [websockets](https://docs.fly.io/networking/websockets.md) · [tls-termination](https://docs.fly.io/security/tls-termination.md) · [postgres/import](https://docs.fly.io/postgres/import.md)
- DigitalOcean: [droplets](https://www.digitalocean.com/pricing/droplets) · [managed-databases](https://www.digitalocean.com/pricing/managed-databases) · [PG pricing docs](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/) · [app-platform](https://www.digitalocean.com/pricing/app-platform) · [regional-availability](https://docs.digitalocean.com/platform/regional-availability/) · [restore-from-backups](https://docs.digitalocean.com/products/databases/postgresql/how-to/restore-from-backups/)
- AWS Lightsail: [pricing](https://aws.amazon.com/lightsail/pricing/) · [regions](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html)
- Hetzner: [cloud-singapore](https://www.hetzner.com/cloud-singapore/) · [regular-performance](https://www.hetzner.com/cloud/regular-performance)
- ในโปรเจกต์: `plan.md` (Knowledge repo) T-2302 · T-2303 · T-2305 · `design.md` MA-3 · R-7 · R-18 · UQ-13 (`design-archive.md`) · `_docs/module/membership-coins/security.md` #2 #23 #25 #26 #27 #29 · `README.md` "ก่อน deploy จริง" · `server/src/db/migrate.js` · `server/src/db/repositories/seasonRepository.js`

> วิธีตรวจ: ราคาและเงื่อนไขอ่านจากหน้าทางการผ่านเครื่องมือดึงหน้าเว็บของเซสชัน (ผลดึงโดย subagent แล้วสรุป — ไม่ได้เปิดดูหน้าจริงด้วยตัวเอง) ข้อที่ผลค้นหาให้มาแต่ไม่ได้เปิดอ่านหน้านั้นจึงติดป้าย "ไม่ยืนยัน" · ตัวเลขที่ติดป้าย "คำนวณเอง" เป็นเลขคณิตของ `devops`

---

## 11. T-2602 — build dev client ลงเครื่องจริง (เตรียมแล้ว · ยังไม่ได้ build)

> เขียนโดย `devops` · วันที่ 2026-12-12 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · **ไม่มีอะไรถูก build / ส่ง / ล็อกอิน / deploy ในรอบนี้** — ทุกคำสั่งในหัวข้อนี้ผู้ใช้เป็นผู้รันเอง
> ที่มา: `plan.md` T-2602 · MA-3 · MA-12 (`expo-sensors` `expo-screen-orientation` `expo-keep-awake`) · MA-17 (`expo-font` `react-native-svg` `expo-splash-screen`) · ไม่ใช่การ submit สโตร์ (เฟส 26)
> **โลโก้ C ยังเป็นร่าง (T-2806)** — ไอคอน/splash ใน build นี้ใช้ร่างนั้น ไม่ใช่ไฟล์สุดท้าย

### 11.1 ต้องรู้ก่อนเริ่ม (อ่านจากของจริงวันนี้)

| ข้อ | สิ่งที่พบ | ผลต่อการ build |
|---|---|---|
| ทางที่ใช้ได้ | เครื่องนี้เป็น Windows · `java -version` = **1.8.0_401** · `ANDROID_HOME` ว่าง · ไม่มีโฟลเดอร์ `%LOCALAPPDATA%\Android` · ไม่มี `eas-cli` ติดตั้ง (`npx eas` หาไม่เจอ) | **build บนเครื่องนี้ไม่ได้** (Android ต้อง JDK 17 + Android SDK · iOS ต้องใช้ macOS) → ใช้ **EAS cloud build** โปรไฟล์ `development` (`mobile/eas.json` มี `developmentClient: true`) · ถ้าผู้ใช้ติดตั้ง Android SDK ไว้ที่อื่นอยู่แล้ว บอกได้ แต่ขั้นตอนนี้ไม่พึ่งมัน |
| `eas.json` | มีโปรไฟล์ `development` · `preview` · `production` · `development.env` ยังเป็น `REPLACE-ME` ทั้ง `API_BASE_URL` `GOOGLE_WEB_CLIENT_ID` `GOOGLE_IOS_CLIENT_ID` | `app.config.ts` ยอมให้ `development` ผ่านพร้อมคำเตือน (ไม่ throw) — **throw เฉพาะ `production`** |
| bundle id / package | `app.config.ts`: `ios.bundleIdentifier = REPLACE-ME.ios.bundle-identifier` · `android.package = replace_me.android.package` (ตรวจด้วย `expo config` แล้ว) | **ผู้ใช้เป็นผู้กำหนด** (MA-7 · MA-8) · ต้องตรงกับ `APPLE_BUNDLE_ID` ฝั่ง server · **เปลี่ยนทีหลัง = แอปคนละตัว ต้องติดตั้งใหม่และลงทะเบียน Google/Apple ใหม่** · Android build ด้วยค่าตัวอย่างได้ แต่ Google Sign-In จะใช้ไม่ได้จนกว่าจะลงทะเบียน OAuth client แบบ Android (package + SHA-1) · iOS ต้องมี App ID จริงที่ Apple Developer (+ capability Sign in with Apple) จึงติดตั้งลงเครื่องได้ |
| ปลั๊กอิน Google | `expo config` วันนี้ **ไม่มี** `@react-native-google-signin/google-signin` ในรายการปลั๊กอิน (`app.config.ts` ใส่เฉพาะเมื่อมี `GOOGLE_IOS_CLIENT_ID`) | ถ้าต้องการปุ่ม Google บน **iOS** ต้องใส่ `GOOGLE_IOS_CLIENT_ID` ใน `eas.json` `development.env` **ก่อน build** (ใส่ทีหลัง = build ใหม่) · Android ไม่ต้องใส่ ID ใน build · ไม่มี ID เลย = ปุ่ม Google กดไม่ได้ + ข้อความ "ยังไม่ได้ตั้งค่า Google Sign-In ในแอปรุ่นนี้" (guest และ Apple ยังใช้ได้) |
| ไฟล์ที่ยังไม่ติดตาม | `git status` วันนี้: `mobile/assets/fonts/*.ttf` (5 ไฟล์ + OFL) · `mobile/assets/splash-icon-dark.png` · `mobile/assets/brand/*` เป็น `??` (ไม่ได้ถูก ignore) | EAS สร้างไฟล์ build จาก git — **ผู้ใช้ต้อง commit งานทั้งหมดรวมไฟล์เหล่านี้ก่อนสั่ง build** (ผู้ใช้รัน git เอง) ไม่งั้น build อาจขาดฟอนต์/splash มืด หรือถามยืนยันเรื่องไฟล์ที่ยังไม่ commit · รายละเอียดว่า EAS รวมไฟล์ที่ยังไม่ commit หรือไม่ **ยังไม่ได้ยืนยัน** — commit ก่อนเป็นทางที่ชัดที่สุด และทำให้ build ผูกกับ commit ที่ QA ตรวจ |
| `@expo/vector-icons` | `plan.md` T-2602 รอบเก้าเขียนว่า build ต้องรวมตัวนี้ แต่ **ไม่อยู่ใน `mobile/package.json` และไม่มี import ใน `mobile/src`** (grep แล้ว) | ไม่มีอะไรให้ build · แจ้ง `project-manager`/`system-analyst` ให้ตัดบรรทัดนั้นออก (เอกสารไม่ตรงโค้ด) |

### 11.2 สิ่งที่ผู้ใช้ต้องทำเอง (agent ทำแทนไม่ได้)

1. ตัดสินและเติม `IOS_BUNDLE_IDENTIFIER` / `ANDROID_PACKAGE` ใน `mobile/app.config.ts` (หรือสั่งให้ `frontend-engineer` เติมตามค่าที่ผู้ใช้ให้) — ถ้าตั้งใจทดสอบ Android ด้วย guest ก่อน ใช้ค่าตัวอย่างไปก่อนได้ แต่ต้องรู้ว่าจะต้องติดตั้งใหม่เมื่อเปลี่ยน
2. (ถ้าต้องการ Google) ให้ client ID จริง: Web (ต้องอยู่ใน `GOOGLE_CLIENT_IDS` ของ server ด้วย) · iOS (ใส่ใน `eas.json` ก่อน build) · Android: ลงทะเบียน OAuth client แบบ Android ด้วย package + **SHA-1 ของ keystore ที่ EAS สร้าง** (ดูด้วย `npx eas-cli credentials`) — ค่า client ID **ไม่ใช่ความลับ** แต่ห้ามแต่งค่าเอง
3. **ล็อกอิน Expo** (`eas login`) · สร้าง project ครั้งแรก (`eas init`) · ตอบคำถามเรื่อง credentials ตอน build ครั้งแรก — Android: ให้ EAS สร้าง keystore (ผู้ใช้เป็นเจ้าของ · **ห้าม commit `*.jks` `credentials.json`** — `mobile/.gitignore` กันไว้แล้ว) · iOS: ล็อกอิน Apple Developer เอง
4. **ติดตั้งลงเครื่อง**: เปิดลิงก์/QR ที่ EAS ให้บนมือถือ → Android: อนุญาตติดตั้งจากแหล่งนี้ · iOS: ต้อง `eas device:create` ลงทะเบียน iPhone ก่อน build และเปิด Developer Mode ในเครื่อง
5. `commit` งานที่ค้าง (ดู 11.1 แถว "ไฟล์ที่ยังไม่ติดตาม")
6. ถ้า `eas init` บอกให้เติม `projectId` ลง `app.config.ts` เอง (เพราะเป็น config แบบ dynamic — **เป็นพฤติกรรมที่คาดไว้ ยังไม่ได้ยืนยัน**) ให้หยุดและส่งต่อ `frontend-engineer` — ไฟล์นั้นเป็นโค้ดแอป ไม่ใช่ของ `devops`

### 11.3 คำสั่ง (ผู้ใช้รันเอง · ทีละบรรทัด · ที่ `C:\football-blacksheep\mobile`)

**Android (ทำก่อน — เป็นทางที่ทำได้จากเครื่องนี้ทันที)**
```
cd C:\football-blacksheep\mobile
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --profile development --platform android
```
`eas init` ทำครั้งเดียวต่อโปรเจกต์ · build เป็น **cloud build** (คิวฟรีอาจรอนาน) · จบแล้วได้ลิงก์ติดตั้ง `.apk` ใช้ติดตั้งลงมือถือ

**iOS (ต่อเมื่อมี Apple Developer account และได้ bundle id จริงแล้ว)**
```
npx eas-cli@latest device:create
npx eas-cli@latest build --profile development --platform ios
```

**หลังติดตั้งแอป — ให้แอปเห็น server และ Metro** (เปิดสองหน้าต่าง ทีละอัน)
```
# หน้าต่าง 1 — server (ที่ C:\football-blacksheep)
npm start
# หน้าต่าง 2 — Metro (ที่ C:\football-blacksheep\mobile)
npx expo start --dev-client
```
สร้าง `mobile/.env` (ไม่ขึ้น git) ก่อนสั่งหน้าต่าง 2:
```
APP_ENV=development
API_BASE_URL=http://<IP ใน LAN ของเครื่อง dev>:3000      # หรือ https://<tunnel> — ห้าม localhost บนเครื่องจริง
GOOGLE_WEB_CLIENT_ID=<ถ้ามี>
GOOGLE_IOS_CLIENT_ID=<ถ้ามี>
```
- `API_BASE_URL` ในแอป dev client มาจาก manifest ที่ Metro ประเมินจาก `mobile/.env` ตามหลักของ dev client → **เปลี่ยน IP/tunnel ได้โดยไม่ต้อง build ใหม่** (ยังไม่เคยลองจริง — ถ้าแอปยังชี้ `REPLACE-ME` ให้ใส่ค่าใน `eas.json` `development.env` แล้ว build ใหม่) · **ปลั๊กอิน/ฟอนต์/splash/ไอคอน/bundle id ฝังตอน build เท่านั้น** แก้แล้วต้อง build ใหม่
- เครื่องพัฒนากับมือถืออยู่ Wi-Fi เดียวกัน · Windows Firewall ต้องอนุญาต TCP **3000** (server) และ **8081** (Metro) บนเครือข่าย Private · server ฟังทุกอินเทอร์เฟซ (`server/src/index.js:46` `server.listen(env.port, …)` ไม่ระบุ host)
- ทดสอบก่อนเปิดแอป: เปิด `http://<IP>:3000/api/health` ในเบราว์เซอร์มือถือ ต้องได้ 200 · ถ้า http ไปยัง IP ใน LAN ไม่ผ่านบนเครื่อง (ยังไม่ได้ยืนยันกับ build นี้) ให้ใช้ tunnel แบบ `https://`
- **ถ้าเปิด tunnel ออกอินเทอร์เน็ต หน้า `/admin` เปิดไปด้วย** — `ADMIN_KEY` ต้องเป็นค่าสุ่มยาว (plan [2026-12-04 Q-22]) · **build `preview` ห้ามชี้ server ที่มีบัญชีจริง**
- ฐานข้อมูล dev ต้องตรงกับไฟล์ migration ก่อนบูต (ด่านบูต MR-12 ไม่ยอมบูตถ้าล้ำหน้า/ตามหลัง) · ดูแผนด้วย `npm run db:migrate -- --dry-run` (อ่านอย่างเดียว) ก่อน · ห้ามลบแถว `schema_migrations` เอง · ห้าม `db:init`
- `.env` ของ server วันนี้ **ไม่มี** `RELEASE_MODE` · `GAME_MODE_WHOAMI` · `MATCH_MODE` (ตรวจเฉพาะชื่อคีย์) → ผลคือ `beta` / `auto` (ปิด) / `blacksheep` ตรงที่ POC ต้องการ แต่ให้ตั้ง `RELEASE_MODE=beta` ชัดเจน (§7.1) · เมื่อ server บูต ต้องเห็นบรรทัด `RELEASE_MODE=beta` และ `GAME_MODE_WHOAMI=auto (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)` ใน log

### 11.4 ผลตรวจเครื่องมือ (อ่านอย่างเดียว · 2026-12-12 · รันทีละคำสั่งที่ `mobile/` ไม่ทิ้ง process ค้าง)

- **`npx expo config --type public` — ผ่าน** · `sdkVersion 58.0.0` · `orientation: 'default'` · `userInterfaceStyle: 'automatic'` · ปลั๊กอินครบ: `expo-router` `expo-status-bar` `expo-apple-authentication` · `expo-sensors` (`motionPermission` ภาษาไทย) · `expo-screen-orientation` (`initialOrientation: PORTRAIT`) · `expo-font` (5 ไฟล์) · `expo-splash-screen` (สว่าง `#FFFFFF` + `splash-icon.png` · มืด `#06090F` + `splash-icon-dark.png`) · ไฟล์ภาพ/ฟอนต์ที่ config อ้างอยู่ครบบนดิสก์ · คำเตือนที่ `app.config.ts` พิมพ์ 3 ข้อ (คาดไว้): `API_BASE_URL` เป็นค่าตัวอย่าง · bundle id/package เป็นค่าตัวอย่าง · Google client ID ยังไม่ตั้ง
- **`npx expo-doctor` — 19/20 ผ่าน · 1 ไม่ผ่าน: "packages match versions required by installed Expo SDK"**

  | package | ที่ SDK ต้องการ | ที่ติดตั้ง |
  |---|---|---|
  | `expo-router` | ~58.1.0 | 58.0.34 (minor) |
  | `react-native-screens` | ~4.31.0 | 4.30.1 (minor) |
  | `expo` | ~58.1.3 | 58.1.1 |
  | `expo-dev-client` | ~58.0.23 | 58.0.22 |
  | `expo-secure-store` | ~58.0.4 | 58.0.3 |
  | `expo-status-bar` | ~58.0.6 | 58.0.5 |
  | `react-native` | 0.88.2 | 0.88.1 |

  - **ทั้ง 7 ตัวเป็นของเดิม ไม่ใช่ 6 โมดูลใหม่** (`expo-font` `expo-splash-screen` `react-native-svg` `expo-sensors` `expo-screen-orientation` `expo-keep-awake` ตรงเวอร์ชันที่ SDK ต้องการทั้งหมด) · MA-12/MA-17 รับรองเฉพาะ 6 ตัวนั้น → **ไม่ได้แก้อะไร ไม่ได้รัน `expo install --fix`**
  - ผลต่อ build: `react-native` / `expo` / `expo-dev-client` เป็นโค้ด native — ถ้าจะปรับเป็นเวอร์ชันที่ SDK ต้องการ **ควรทำก่อน build ครั้งแรก** (หลัง build แล้วปรับ = build ใหม่) · เป็นการตัดสินใจเรื่อง dependency ของผู้ใช้/`system-analyst` (MA-12) · ถ้าไม่ปรับ build ก็ยังดำเนินได้ (ความต่างเป็นระดับ patch/minor) แต่ผล T-2603 ผูกกับเวอร์ชันที่ติดตั้งอยู่
  - ตรวจเพิ่มเติมของรอบถัดไป: `npx expo install --check` (อ่านอย่างเดียว) ให้รายการเดียวกัน

### 11.5 Rollback / ปิดงาน

- ลบแอป FUTDiva (dev) ออกจากมือถือ · ปิดหน้าต่าง `npm start` และ `expo start` (Ctrl+C) · ปิด tunnel ถ้าเปิด · ลบ build ที่ไม่ใช้ได้ที่หน้า build ของ expo.dev
- ไม่มี migration ไม่มีข้อมูลบน production ในขั้นนี้ → ไม่มีอะไรต้องกู้ · dev DB ที่ใช้ทดสอบ: บัญชี/เกมที่สร้างระหว่างตรวจอยู่ในฐานเครื่องนี้ (ข้อมูลทดสอบ — ดู review #33)
- **ก่อนปล่อยให้คนนอกใช้ build ใด ๆ**: `devops` ต้องเอา `review.md` `## Unverified Behaviour` (รวมข้อ 73 · 77 · 78) ใส่ต่อหน้าผู้ใช้และขอการรับทราบ — T-2603 (§12) คือการเก็บหลักฐานให้ข้อเหล่านั้น

---

## 12. T-2603 — รายการตรวจบนมือถือ (Heads Up · หน้าตาใหม่ · กรอบ beta)

> ตรวจ**ส่วนที่ไม่เคยรันบนเครื่อง** ตาม `review.md` Unverified **#73 · #77 · #78** · ที่เหลือของ T-2603 (guest/Google/Apple · สร้าง-เข้าห้องสองเครื่อง · แกะดำ/ทายคำครบ · ไม่เห็นการ์ด "ฉันคือใคร" · หน้า `/admin` · เส้นที่ปิดได้ตอบ 404 · ไม่มีเหรียญ/ร้าน/ตารางคะแนน) อยู่ในแถว T-2603 ของ `plan.md` — ไม่ซ้ำที่นี่
> **เป็นงานของ `qa-engineer` + ผู้ใช้ถือเครื่อง** · agent จดผลแทนไม่ได้ถ้าไม่ได้ลองจริง · ข้อที่ไม่ผ่านให้จด: รุ่นมือถือ · เวอร์ชัน OS · แนวจอ · ขั้นที่ทำ · สิ่งที่เห็น

**เตรียมก่อนเริ่ม** (ทำครั้งเดียว)
- Server รันอยู่และใน log เห็น `RELEASE_MODE=beta` กับ `GAME_MODE_WHOAMI=auto (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)` · มือถือเปิดแอปแล้วเข้าถึง server ได้ (§11.3)
- เปิด **หมุนจออัตโนมัติ** (Android: แผงด่วน · iPhone: ปิด Portrait Orientation Lock ใน Control Center) — ไม่เปิด = ข้อ 8 ตรวจไม่ได้
- ใช้บัญชี **ใหม่ที่ยังไม่เคยได้กรอบ beta** อย่างน้อย 2 บัญชี (guest ใหม่ = ลบแอป/ล้างข้อมูลแล้วเข้าใหม่) — ข้อ 11 ใช้บัญชีที่ยังไม่เคยได้กรอบเท่านั้น
- ตั้งหมดเวลาปิดจอของเครื่องเป็นสั้นสุด (15–30 วินาที) สำหรับข้อ 9

### 12.1 ลำดับตรวจ

| ✓ | # | ตรวจเรื่อง | ทำอย่างไร | ผ่านเมื่อ |
|---|---|---|---|---|
| ☐ | 1 | **ไอคอนและ splash** (#78 จ) | ลบแอปแล้วดูไอคอนบนหน้าจอหลัก → ปิดแอปให้สนิท (ปัดทิ้ง) → เปิดใหม่ ทั้งตอนเครื่องโหมดสว่างและโหมดมืด · Android: ดูไอคอนในรูปทรงวงกลม/สี่เหลี่ยมมน และถ้าเครื่องเป็น Android 13+ ลองเปิด "ไอคอนธีม" | ไอคอนเป็นโลโก้ C **ไม่ถูกตัดขอบ** (adaptive) · ไอคอนธีมของ Android เป็นสีเดียวอ่านออกเป็นรูปเดียวกัน · splash: โลโก้ C กลางจอ **พื้นขาวเมื่อเครื่องสว่าง · พื้นเข้มเมื่อเครื่องมืด** · ไม่มีจอขาว/ดำกะพริบคั่น · ค้างไม่เกินราว 6 วินาทีแล้วเข้าจอโหลดของแอป → จอ login · (โลโก้ที่เห็นเป็นร่าง T-2806 — ไม่ต้องตัดสินว่าสวยหรือไม่ ตรวจแค่ว่าแสดงถูก) · หมายเหตุ: ใน dev client ต้องเข้าผ่านหน้าเลือก server ของ dev client ก่อน splash ของแอปจึงจะขึ้น |
| ☐ | 2 | **ฟอนต์** (#78 ฉ) | ดูหัวข้อ ตัวเลข ปุ่ม และข้อความอ่านบนจอ login · โฮม · ห้องรอ · Heads Up · โปรไฟล์ | หัวข้อ/ตัวเลข/ปุ่มเป็น Chakra Petch (ทรงเหลี่ยมหนา) · เนื้อความเป็น Bai Jamjuree · **ไม่ใช่ฟอนต์ระบบ** (ต่างจาก Roboto/San Francisco ให้เห็นชัด) · ไม่มีกล่อง "▯" แทนตัวอักษร |
| ☐ | 3 | **สระ/วรรณยุกต์ไทยไม่ถูกตัด** (#78 ฉ) | ดูข้อความที่มีสระบน/วรรณยุกต์ซ้อนกัน เช่น "ผู้เล่น" "ปุ่ม" "นั้น" "ก็" "ชื่อ" บนปุ่ม · การ์ดชื่อนักเตะ · หัวข้อ · ชื่อผู้เล่นในห้อง · แล้วลองตั้ง **ขนาดตัวอักษรของระบบเป็นใหญ่สุด** แล้วดูอีกรอบ | เห็นสระ/วรรณยุกต์ครบ **ไม่ถูกตัดหัวหรือท้ายบรรทัด** ทั้งขนาดปกติและใหญ่สุด · ไม่มีข้อความทับกันจนอ่านไม่ได้ · ปุ่มหลักยังกดได้ครบ |
| ☐ | 4 | **ทรงเอียง 10°** (#78 ช) | ดูปุ่มและแผ่นพื้นหลังที่ทำทรงเอียง ทั้งธีมสว่างและมืด · ลองกดที่ขอบซ้าย/ขวาสุดของปุ่ม | ขอบคม **ไม่เป็นฟันเลื่อย** · พื้นหลังเอียงแต่ **ตัวหนังสือตั้งตรง** · กดตรงที่เห็นว่าเป็นปุ่ม = ติด · พื้นที่กดไม่เล็กกว่าที่เห็น (ไม่ต้องจิ้มหลายครั้ง) |
| ☐ | 5 | **ธีมสองแบบ + ตามเครื่อง** (#78 ซ) | โปรไฟล์ → ตัวเลือกธีม ลอง "ตามเครื่อง" · "สว่าง" · "มืด" · แล้วเลือก "ตามเครื่อง" ค้างไว้ และ**สลับโหมดมืด/สว่างของมือถือขณะเปิดแอปอยู่** (ไม่ต้องปิดแอป) · เลือก "มืด" แล้วสลับโหมดมือถือ · ปิดแอปเปิดใหม่ | "ตามเครื่อง": สีทั้งแอปเปลี่ยนตามมือถือทันที · เลือก "สว่าง/มืด" ตรง ๆ: **ไม่ตามเครื่อง** · ปิดแล้วเปิดใหม่ ยังจำที่เลือก · ทุกจอหลักอ่านออกทั้งสองธีม (ไม่มีตัวขาวบนพื้นขาว) · พื้นหลัง native (ช่องว่างหลัง/ใต้จอ แถบระบบ) ไม่แฟลชสีผิดตอนเปลี่ยนจอ |
| ☐ | 6 | **ปุ่ม Google / Apple** (#78 ฌ) | จอ login ทั้งสองธีม · ลองกดแต่ละปุ่ม | Google: ปุ่มตามคู่มือแบรนด์ (ตัว G สี · ข้อความ "เข้าสู่ระบบด้วย Google") กดแล้วเด้งหน้าเลือกบัญชี Google แล้วกลับเข้าแอป (สมาชิกใหม่ไปหน้าตั้งชื่อ) · **ถ้า build นี้ไม่มี Google ID: ปุ่มกดไม่ได้ + มีข้อความ "ยังไม่ได้ตั้งค่า Google Sign-In ในแอปรุ่นนี้" = ผ่านสำหรับ build นั้น** (จดไว้ว่าไม่ได้ลองล็อกอินจริง) · Apple (**iOS เท่านั้น**): ปุ่มขาว/ดำสลับตามธีมให้ตัดกับพื้น · **Android ไม่เห็นปุ่ม Apple** · "เล่นแบบ guest" เข้าได้ |
| ☐ | 7 | **ปุ่มที่ปิดเมื่อออฟไลน์** (#78) | เข้าโฮมแล้ว **ปิด Wi-Fi/ข้อมูลมือถือ** (หรือหยุด `npm start`) รอสักครู่ แล้วลองกด "สร้างห้อง…" · "สุ่มหาผู้เล่น" · ใส่รหัสห้อง → เข้าห้อง · แล้วเปิดเน็ต/server กลับ | ขึ้นแถบ "กำลังเชื่อมต่อเซิร์ฟเวอร์…" · ปุ่มสร้างห้อง/สุ่มหา/เข้าห้อง **กดไม่ได้** (จาง ไม่ตอบ ไม่ค้างหมุน ไม่เด้ง error ซ้อน) · เปิดกลับ → แถบหายเองและปุ่มกลับมากดได้ **โดยไม่ต้องปิดแอป** · ปุ่ม "เลือกหมวดและเวลา" (Heads Up) ยังกดได้ แต่ถ้าโหลดหมวดไม่ได้ต้องมี "ลองใหม่" |
| ☐ | 8 | **ล็อกแนวตั้ง · ปลดแนวนอนเฉพาะ Heads Up · ล็อกกลับ** (#78 ข) | (ก) ที่โฮม ห้องรอ โปรไฟล์ ลองหมุนเครื่องเป็นแนวนอน (ข) Heads Up → เลือกหมวด/เวลา (ยังแนวตั้ง) → กด "เริ่มเลย" → ดูตอนนับ 3 และตอนเล่น หมุนเครื่องซ้าย แล้วขวา (ค) เล่นจนหมดเวลา (ง) เริ่มรอบใหม่แล้ว "ออกจากเกม" กลางรอบ | (ก) **จอไม่หมุน** (ล็อกแนวตั้ง) · (ข) จอ**หมุนเป็นแนวนอนตอนนับ 3** และตามการหมุนซ้าย/ขวาได้โดยไม่กระตุกจนเสียเกม · (ค)(ง) จอสรุป/หน้าแรก **กลับเป็นแนวตั้งเอง** และหมุนเครื่องแล้วไม่หมุนตามอีก · ถ้ามีแท็บเล็ต ลองด้วย (ยังไม่เคยดู) |
| ☐ | 9 | **ขอสิทธิ์ motion (iOS)** (#78 ก) | iPhone ที่ติดตั้งใหม่ ครั้งแรกที่กด "เริ่มเลย" · ทำสองรอบ: (ก) กด **อนุญาต** (ข) ลบแอปติดตั้งใหม่ แล้วกด **ไม่อนุญาต** | กล่องขอสิทธิ์ขึ้นพร้อมข้อความ "ใช้ตรวจการก้มและเงยเครื่องในเกมทายนักเตะบนหัว" · (ก) การเอียงใช้ได้ · (ข) **ปุ่ม "✓ ถูก" / "↷ ข้าม" ยังเล่นได้ ไม่ค้าง ไม่ crash** · Android ไม่มีกล่องนี้ (ข้ามได้) |
| ☐ | 10 | **การเอียง — ความรู้สึก ทั้งสองทิศแนวนอน** (#73 · #78 ก) | ตั้งเครื่องตรงก่อน (เห็นข้อความ "ตั้งเครื่องให้ตรง") → นับ 3 → ถือแนวนอนแปะหน้าผากให้จอหันออก · **ก้มลง** = ถูก · **เงยขึ้น** = ข้าม · ทำซ้ำหลายใบ · ทำทั้งหมุนเครื่องไปซ้ายและไปขวา · ทำทั้ง iPhone และ Android ถ้ามีทั้งสอง · ลองกดปุ่ม ✓ ถูก พร้อมก้ม ในใบเดียวกัน | ก้มลงลึกราว 35° = **ถูก** (แฟลชเขียว การ์ดเปลี่ยน) · เงยราว 35° = **ข้าม** (ไม่หักแต้ม) · **ทิศไม่กลับกัน** ทั้งสองแนวนอนและทั้งสองระบบ · ถือนิ่ง/ขยับเล็กน้อย **ไม่นับเอง** · ต้องกลับตั้งตรงก่อนใบถัดไปจึงนับ (ไม่นับรัวติดกัน) · ก้มเร็วภายใน ~0.65 วินาทีหลังตั้งตรง ไม่นับและไม่เลื่อนการ์ด · **แตะกับเอียงในใบเดียว = นับครั้งเดียว** · **จดความรู้สึก**: ไวเกินไป/ช้าเกินไป/ต้องก้มลึกเกินไปไหม (ค่าเกณฑ์ ±0.6 กลับตรง 0.3 เรเดียน — ถ้าไม่สบายมือ ส่งกลับ `frontend-engineer` ให้ปรับ ไม่ใช่ความผิดของ build) |
| ☐ | 11 | **กันจอดับ** (#78 ค) | ตั้งเวลาปิดจอสั้นสุด · เริ่มรอบ 90 วินาที · ถือเอียงอย่างเดียว **ไม่แตะจอ** จนครบ · แล้วจบรอบ/ออก วางเครื่องไว้นิ่ง ๆ | จอ**ไม่ดับ**ตลอดนับ 3 และเล่น · หลังจบ/ออก วางทิ้งไว้ จอ**ดับตามเวลาปกติ** (ไม่ค้างสว่างตลอดไป) |
| ☐ | 12 | **พักเมื่อสลับแอป** (#78 ง) | ระหว่างเล่น (เหลือเวลาพอ) ทำทีละแบบ: ดึงแถบแจ้งเตือน/Control Center · กดปุ่มโฮมไปแอปอื่น **20 วินาที** แล้วกลับ · ล็อกจอแล้วปลด · ให้มีสายเข้า (ถ้าทำได้) · แล้วกด "เล่นต่อ" | เวลา**หยุด** ตอนอยู่นอกแอป · กลับมาเจอจอ "พักเกมอยู่" แสดง เหลือ N · ถูก · ข้าม · **เวลาเหลือต่างจากก่อนออกไม่เกิน ~1 วินาที** (ถ้าลดลงตามเวลาที่ไปอยู่นอกแอป = จดไว้: OS ส่ง event ช้า) · ระหว่างพักก้ม/เงย **ไม่นับ** · "เล่นต่อ" แล้วนาฬิกาเดินต่อ ต้องตั้งเครื่องตรงก่อนเอียงจึงนับ |
| ☐ | 13 | **กล่องออกจากเกม** (#78 ฎ) | ระหว่างเล่นกดออก (ปุ่มกลับ/ออก) → ดูกล่อง → "ยกเลิก" → เล่นต่อ · อีกรอบกดออก → ดูเวลา → **Android: กดปุ่มย้อนกลับของเครื่องตอนกล่องเปิด** → อีกรอบกด "ออกจากเกม" | กล่อง "ออกจากเกมนี้?" + "ออกก่อนหมดเวลา เกมนี้จะไม่นับว่าเล่นจบ" · **เวลาหยุดระหว่างกล่องเปิด** · หลังกล่องด้านหลังเป็น "พักเกมอยู่" **ชื่อการ์ดถูกซ่อน กล่องทึบพอ ไม่ดูแปลก** · ยกเลิก = เล่นต่อ (ต้องตั้งเครื่องตรงก่อนนับ) · ปุ่มย้อนกลับ Android ตอนกล่องเปิด = **ปิดกล่อง ไม่เปิดซ้อน** · "ออกจากเกม" = กลับหน้าแรก **ไม่มีจอสรุป ไม่ได้กรอบจากรอบนั้น** (ถ้า log ของ server แสดงคำขอ จะต้องไม่มี `POST /api/headsup/finish` ของรอบนี้) |
| ☐ | 14 | **Heads Up ทั้งเส้นกับ server จริง** (#73) | guest ใหม่ → Heads Up → เห็นหมวดครบทุกหมวดเป็นช่องใหญ่ 2 คอลัมน์ (รูปหรือเสื้อบอล · ไม่มีราคา) · หมวดที่ต้องซื้อมืดลงพร้อมป้าย "ล็อก" แตะแล้วขึ้น "ต้องซื้อก่อนเล่น · ยังไม่เปิดขาย" และหมวดที่เลือกไว้ไม่เปลี่ยน · เลือกได้ครั้งละ 1 หมวด → เลือก 30 วินาที → เล่นจนหมดเวลา · อีกรอบเลือก 60 และ 90 · ถ้ามี tunnel ลองบนข้อมูลมือถือ (4G/5G) ด้วย ไม่ใช่แค่ Wi-Fi | จบรอบแล้วเห็นจอสรุป ถูก/ข้าม ตรงกับที่เล่น · **ไม่ขึ้น "ไม่นับเป็นเกมที่เล่นจบ"** ในรอบที่เล่นจนหมดเวลาปกติ (ถ้าขึ้น = จดทันที: สงสัยนาฬิกาคลาด/เครือข่ายช้า — เกณฑ์ − 3 วินาที) · เลือก 30/60/90 แล้วเวลาตรงที่เลือก · ถ้า server ตอบ 500 แอปลองซ้ำเอง (ไม่ต้องทดสอบจงใจ) |
| ☐ | 15 | **แถบกรอบ beta ครั้งแรกครั้งเดียว — Heads Up** (#73 · #77) | บัญชีที่ยังไม่เคยได้กรอบ: เล่น Heads Up จบรอบ → ดูจอสรุป → เปิดโปรไฟล์ → กลับมาเล่นอีกรอบ | รอบแรก: ขึ้น "ได้กรอบ Beta Tester" ครั้งเดียว · โปรไฟล์มีกรอบ Beta Tester · รอบสอง: ขึ้น **"คุณมีกรอบ Beta Tester แล้ว"** ไม่ใช่แถบ "ได้กรอบ" ซ้ำ · guest: กรอบถูกใส่ให้ **เปลี่ยน/ถอดไม่ได้** · ตัดเน็ตตอนจบรอบ: จอสรุปยังแสดงผลเกม + มีข้อความ "บันทึกกรอบไม่สำเร็จ ลองใหม่" และปุ่มลองอีกครั้ง → เปิดเน็ตแล้วกดลองได้กรอบ |
| ☐ | 16 | **แถบกรอบ beta — เกมในห้อง และกรณี socket หลุด** (#77 ก · ค) | **ปกติ**: 2 เครื่อง บัญชีใหม่ที่ไม่เคยได้กรอบ เล่นแกะดำ (หรือทายคำ) ให้จบเกมแรก · **socket หลุด**: อีกคู่บัญชีใหม่ — ระหว่างเกมใกล้จบ **ปิดเน็ตเครื่องที่ทดสอบ** รอจนเกมจบ แล้วเปิดเน็ตกลับ แล้วเปิดโปรไฟล์ | ปกติ: แถบเล็ก "ได้กรอบ Beta Tester" ขึ้นบนจอผล **ไม่ว่ามาก่อนหรือหลังจอผล** · เกมที่สองไม่ขึ้นอีก · ไม่ค้างข้ามเกม/ข้ามห้อง · **socket หลุด**: แอป**ไม่ crash** · **พฤติกรรมที่ยอมรับตามสัญญา: อาจไม่เห็นแถบเลย** (server ส่งครั้งเดียว ไม่ส่งซ้ำ — ไม่ใช่บั๊ก) แต่ **ต้องมีกรอบ Beta Tester ในโปรไฟล์** และไม่มีแถบค้าง/ซ้ำตอนต่อเน็ตกลับ · **จดว่าเห็นแถบหรือไม่** ให้ผู้ใช้/SA ตัดสินว่ารับได้ |
| ☐ | 17 | **Confetti + ลดการเคลื่อนไหว** (#78 ฎ · review #94) | เล่นแกะดำให้ถึงจอผล (มีกระดาษโปรย) · เปิด "ลดการเคลื่อนไหว" ของเครื่อง (iOS: Settings → Accessibility → Motion → Reduce Motion · Android: Settings → Accessibility → "ลบแอนิเมชัน") แล้วเล่นให้ถึงจอผลอีกรอบ · ดูจอโหลด/จอรอคิวด้วย | ปกติ: เห็นกระดาษโปรย · เปิดลดการเคลื่อนไหว: **ไม่โปรย** และ**ไม่มีชิ้นกระพริบ**ตอนเข้าจอ (ตัวตรวจค่าเริ่มเป็น "ปิด" จนระบบตอบ จึงต้องดูตอนเข้าจอครั้งแรก) · จอโหลด/รอคิวไม่ขยับเกินจำเป็น |
| ☐ | 18 | **ทุกจอเทียบร่างที่อนุมัติ** (#78 ญ) | เปิดทุกจอของ T-2804 / T-2106 ทั้งสองธีมเทียบ `uxui/` ที่อนุมัติ · มือถือจอเล็ก (~360×740) · เปิดคีย์บอร์ดตอนพิมพ์ชื่อ/รหัสห้อง · เปิด TalkBack/VoiceOver ดูจอ Heads Up | ปุ่มหลักอยู่ในจอโดยไม่ต้องเลื่อน · คีย์บอร์ดไม่บังช่องพิมพ์ · screen reader อ่านเวลาและแจ้ง ถูก/ข้าม · หน้าตาตรงร่าง (ถ้าไม่ตรง จดจอ+ธีม ให้ `qa-engineer` เทียบ) |

### 12.2 บันทึกผล (ผู้ตรวจกรอก — ห้าม agent กรอกแทนถ้าไม่ได้ลองจริง)

| วันที่ลอง (ผู้ใช้ระบุ) | เครื่อง/OS | build (commit · android/ios) | ข้อที่ไม่ผ่าน (# + สิ่งที่เห็น) | ข้อที่ตรวจไม่ได้ (เหตุผล) |
|---|---|---|---|---|
| | | | | |

- ผลที่ได้ส่งต่อ `qa-engineer` เพื่อย้ายข้อ **73 · 77 · 78** ออกจาก `Unverified Behaviour` เฉพาะส่วนที่ผ่านจริง · ส่วนที่ตรวจไม่ได้ (เช่น ไม่มี iPhone → ข้อ 6 Apple · 9) **คงอยู่ในรายการ** — ห้ามปิดด้วยการสันนิษฐาน
- ข้อ 16 (socket หลุดไม่เห็นแถบ) ถ้าผู้ใช้ไม่รับ → `system-analyst` ตัดสินว่าจะให้ server ส่งซ้ำหรือไม่ (สัญญาปัจจุบันไม่ส่งซ้ำ)

---

## 13. T-2302 (ช่วง POC) — Render แผนฟรี

> **สถานะ (อัปเดต 2026-12-22): ผู้ใช้ deploy แล้ว** (ผลตามที่ผู้ใช้รายงาน — ดู §14.7) · ข้อความ "ยังไม่ได้ deploy" ในส่วนที่เหลือของ §13 คือสถานะตอนเขียน ณ ตอนเตรียม · ไม่มีบัญชี/ล็อกอิน/การกดใด ๆ บน Render หรือ GitHub โดย agent · เขียนโดย `devops` · วันที่ 2026-12-22 ตามที่ผู้ใช้ระบุในคำสั่ง
> ส่วนนี้เพิ่มต่อท้าย ไม่แก้ §1–§12 · สำหรับช่วง POC ส่วนนี้ใช้แทนการเลือกโฮสต์ของ §5–§6 (ตัวเลือก A = Render) · เช็กลิสต์ §7 ยังใช้ตอนเปิด open beta / production จริง

### 13.1 การตัดสินของผู้ใช้ (2026-12-22)

- ใช้ **Render แผนฟรี** เพื่อดูหน้า dashboard แอดมิน `/admin` บนเว็บจริง และลองเล่นช่วง POC · ผู้ใช้สมัคร Render แล้ว · repo อยู่ที่ `github.com/kwaunchai-j/football-blacksheep` (branch `main`)
- จะอัปเกรดเป็นแผนเสียเงินเมื่อเปิด open beta (ดู 13.3 — ต้องอัปเกรดฐานข้อมูล **ก่อนครบ 30 วัน**)

### 13.2 สิ่งที่เตรียมไว้ และผลลองบูตจริง

**ไฟล์**: `C:\football-blacksheep\render.yaml` (ที่ root ของ repo · ผู้ใช้ต้อง commit + push เองก่อน Blueprint จะมองเห็น) — web service `futdiva-server` + Postgres `futdiva-db` · ทั้งสอง `plan: free` · `region: singapore` · Postgres `postgresMajorVersion: "17"` · `autoDeployTrigger: "off"` (กด Manual Deploy เอง — ไม่ deploy ทุกครั้งที่ push) · `healthCheckPath: /api/health`

| รายการ | ค่า | ที่มา |
|---|---|---|
| build | `npm ci --omit=dev --workspace=server` | ลองจริง: ติดตั้ง 145 แพ็กเกจ · 10 วินาที · `node_modules` 14 MB · ไม่มี expo / react-native / eslint / typescript |
| start | `node server/scripts/db-migrate.js && ([ "$SEED_ON_BOOT" != "true" ] \|\| node server/scripts/db-seed.js) && exec node server/src/index.js` | แผนฟรีไม่มี `preDeployCommand` (เอกสาร blueprint-spec: ใช้ได้เฉพาะแผนเสียเงิน) จึงต่อ migration ไว้หน้า start |
| Node | `NODE_VERSION=22.14.0` | ตรงกับ Node ที่ใช้พัฒนา/ทดสอบ (repo ไม่มี `.nvmrc` / `engines`) · ค่าตั้งต้นของ Render ตอนนี้คือ 24.24.0 |
| health | `GET /api/health` → `{"status":"ok",...}` | `server/src/api/routes/index.js` |
| PORT | ไม่ตั้ง — Render กำหนดให้ | `env.js` อ่าน `PORT` |
| SSL ของ pg | ไม่ต้องแก้โค้ด | เอกสาร Render: internal URL "รองรับ TLS แบบเลือกได้" — `pg` ต่อแบบไม่เข้ารหัสผ่านเครือข่ายภายในได้ · `connectionString` ใน Blueprint เป็น internal URL |

**ค่า env ในไฟล์** (ชื่อ — ไม่มีความลับในไฟล์): `NODE_VERSION` · `NODE_ENV=production` · `RELEASE_MODE=beta` · `DATABASE_URL` (fromDatabase) · `ADMIN_KEY` · `JWT_SECRET` · `APPLE_NONCE_SECRET` (สามตัวนี้ `generateValue: true` — Render สุ่มให้) · `GOOGLE_CLIENT_IDS` (`sync: false` — ผู้ใช้กรอก) · `APPLE_BUNDLE_ID=com.futdiva.app` (ค่าจริงจาก `mobile/app.config.ts` · ไม่ใช่ความลับ) · `AD_MOCK_REWARDED=false` · `ADS_REWARDED_ENABLED=false` · `TRUST_PROXY=2` (แก้จาก `1` เมื่อ 2026-12-27 — วัดจากของจริง §13.9) · `WEB_APP_DIR=mobile/dist` (เพิ่ม 2026-12-27 สำหรับ v0.3.0 — §15) · `SEED_ON_BOOT=false`
ที่ production บังคับแล้ว server ไม่บูตถ้าขาด (อ่านจาก `server/src/config/env.js` `FATAL_IN_PRODUCTION`): `APPLE_NONCE_SECRET` · `DATABASE_URL` · `JWT_SECRET` · `ADMIN_KEY` · `AD_MOCK_REWARDED` ปิด · `GOOGLE_CLIENT_IDS` · `APPLE_BUNDLE_ID` — ครบทุกตัวในไฟล์ · ตัวที่เหลือมีค่าตั้งต้นในโค้ด

**ผลลองบูตจากฐานว่าง (2026-12-22 · เครื่องของ dev · Windows · PostgreSQL 17 ที่ 127.0.0.1:54330 ฐานชั่วคราว `fbs_render_try` · ใช้สำเนาไฟล์ที่ track ใน git ของ repo ใส่โฟลเดอร์ชั่วคราวแล้วรัน build + start จาก `render.yaml` จริง · `NODE_ENV=production` · ค่าลับสุ่มรูปแบบเดียวกับ `generateValue`)**

| ขั้น | ผล |
|---|---|
| รอบ 1 (ฐานว่าง) | `สถานะฐาน: fresh` → รัน 0001–0005 ครบ **โดยไม่ต้องมีธง** (runner: ฐานว่างรันไฟล์ irreversible ได้ ไม่ dump — ไม่ข้ามด่านใด ไม่แก้ runner) · 364 ms · server ขึ้น · `GET /admin` **200** · `/admin/admin.js` 200 · `GET /api/health` **200** · `GET /api/entities` + `x-admin-key` ถูก = 200 (ว่าง) · key ผิด = 401 |
| รอบ 2 (รันซ้ำ) | `สถานะฐาน: tracked` · `ไม่มีไฟล์ค้าง — ไม่ได้ทำอะไร` · server ขึ้น · admin/health 200 |
| รอบ 3 (`SEED_ON_BOOT=true`) | migration ไม่ทำซ้ำ · `Seeded initial entities and pairs.` + `Seeded heads-up categories.` → entities 163 · headsup_categories 10 · server ขึ้น |
| เส้นล้ม (`DATABASE_URL` ชี้พอร์ตที่ไม่มีใคร) | `db-migrate` exit 1 → **ไม่ start server** (ไม่มี listener) |
| เก็บกวาด | DROP `fbs_render_try` แล้ว · หยุด server ที่เปิดเอง · หยุด cluster 54330 · ไม่แตะฐาน dev 5432 / `fbs_migtest_*` / `fbs_frames` |
| `npm run lint` | ผ่าน |
| `node .claude/scripts/static-analysis-gate.js` | lint/typecheck/build/test/dependency_scan ผ่าน · `security_scan` FAIL **เดิม** ที่ `mobile/design/futdiva/vendor/futdiva-ant.js` (ไม่ใช่ของงานนี้ · ไม่ได้แก้ gate) |

### 13.3 ข้อจำกัดของแผนฟรี (อ่านจาก [render.com/docs/free](https://render.com/docs/free) วันที่ 2026-12-22)

| ข้อจำกัด | ผลกับเรา |
|---|---|
| web service **หลับหลังไม่มี traffic 15 นาที** (นับทั้ง HTTP และ WebSocket) · ตื่นเมื่อมีคำขอใหม่ ใช้ราว 1 นาที · ผู้เปิดเบราว์เซอร์เห็นหน้า loading ของ Render | เปิด `/admin` ครั้งแรกหลังเงียบจะช้า · **ห้องเกมอยู่ในหน่วยความจำ — หลับ/รีสตาร์ต/deploy แล้วห้องและเกมที่กำลังเล่นหายหมด** · Render "อาจรีสตาร์ตเมื่อไรก็ได้" |
| ระบบไฟล์ชั่วคราว (ไม่มี persistent disk) | อะไรที่เขียนลงดิสก์ของ service หายทุก deploy/หลับ — ข้อมูลที่ต้องอยู่ต้องอยู่ในฐานเท่านั้น |
| 750 ชั่วโมง free ต่อ workspace ต่อเดือน (service ที่หลับไม่นับ) | ถ้าใช้หมด service ถูกระงับถึงต้นเดือนถัดไป |
| ไม่มี shell / SSH / one-off job · ส่ง SMTP (พอร์ต 25/465/587) ไม่ได้ | รัน `db:seed` / `db:migrate` มือบนเครื่อง Render ไม่ได้ → ใช้ start command + `SEED_ON_BOOT` (13.6) |
| **Postgres ฟรีหมดอายุ 30 วันหลังสร้าง** · เหลือเวลาผ่อนผัน 14 วันให้อัปเกรด หลังจากนั้น **Render ลบฐานพร้อมข้อมูลทั้งหมด** · Render ส่งอีเมลเตือน | **ต้องอัปเกรดฐานเป็นแผนเสียเงินก่อนครบ 30 วัน** (ถ้าจะเก็บข้อมูล) · จดวันที่สร้างไว้ |
| Postgres ฟรี: 1 GB คงที่ · **ไม่มีระบบสำรองทุกแบบ** · ไม่มี connection pooling · อาจถูก maintenance/รีสตาร์ตเมื่อไรก็ได้ · **มีได้ 1 ฐานต่อ workspace** | ถ้าบัญชีมี free Postgres อยู่แล้ว Blueprint จะสร้างตัวที่สองไม่ได้ |
| region ของ service และฐานข้อมูล **ย้ายไม่ได้หลังสร้าง** · internal URL ใช้ได้เฉพาะ region เดียวกัน | ตั้ง Singapore ทั้งคู่ใน Blueprint แล้ว — ตรวจตอนกด Apply |
| `postgresMajorVersion` ตั้งทีหลังไม่ได้ (ค่าตั้งต้นของ Render = 18) | ตั้ง "17" ตรง dev แล้ว |

อ้างอิงที่เปิดอ่านวันนี้: [free](https://render.com/docs/free) · [blueprint-spec](https://render.com/docs/blueprint-spec) · [postgresql-creating-connecting](https://render.com/docs/postgresql-creating-connecting) · [node-version](https://render.com/docs/node-version)

### 13.4 ขั้นตอนที่ผู้ใช้กดเอง (ทีละข้อ · agent ทำแทนไม่ได้และไม่ได้ทำ)

1. ที่เครื่องคุณ: commit `render.yaml` แล้ว push ขึ้น `main` (agent ไม่รัน git) — Blueprint อ่านไฟล์จาก GitHub ไม่ใช่จากเครื่อง
2. เข้า Render Dashboard → **New** → **Blueprint**
3. เชื่อม GitHub (ถ้ายังไม่เคย — ให้สิทธิ์ Render อ่าน repo) → เลือก `kwaunchai-j/football-blacksheep` → branch `main`
4. ตั้งชื่อ Blueprint ได้ตามใจ แล้วดูรายการทรัพยากรที่ Render แสดงก่อนกดต่อ: ต้องมี **web service `futdiva-server`** และ **database `futdiva-db`** · **ตรวจว่า Plan เป็น Free ทั้งสองตัว และ Region เป็น Singapore** — ถ้าไม่ใช่ **หยุด อย่ากด Apply** (region ย้ายทีหลังไม่ได้)
5. กรอกค่าที่ Render ขอ (ค่า `sync: false`): **`GOOGLE_CLIENT_IDS`** เท่านั้น — OAuth client ID ของแอป (คั่นจุลภาค ไม่ใช่ความลับ) · server ใน production ต้องการอย่างน้อย 1 ค่า (ว่างแล้วไม่บูต) · ถ้ายังไม่มีของจริง จะใส่ค่าชั่วคราวเพื่อให้บูตก็ได้ แต่ **ล็อกอิน Google จะใช้ไม่ได้จนกว่าจะแก้เป็นค่าจริง** (guest ใช้ได้) — เป็นการตัดสินของคุณ · ไม่ได้ตรวจว่า Render ยอมให้เว้นว่างช่องนี้หรือไม่
6. กด **Apply / Deploy Blueprint** แล้วรอ — ฐานข้อมูลสร้างก่อน แล้ว service build + start (start รัน migration ก่อน · เวลา build บน Render ไม่ได้ตรวจ) · ดู **Logs** ของ `futdiva-server`: ต้องเห็น `สถานะฐาน: fresh` → `เสร็จ: รัน 5 ไฟล์` → `NODE_ENV=production` → `กำลังทำงาน` · ถ้า deploy ล้ม ดูบรรทัดสุดท้ายใน Logs แล้วส่งให้ทีม (อย่าแปะค่า env)
7. ถ้าต้องการคลังคำ/หมวด Heads Up ตั้งต้น: ดู 13.6 ก่อน (ตัดสินเอง) แล้วค่อยเปลี่ยน `SEED_ON_BOOT`

### 13.5 หาค่า `ADMIN_KEY` ที่ Render สร้างให้ (ไม่ต้องส่งในแชต)

Dashboard → `futdiva-server` → **Environment** → แถว `ADMIN_KEY` → กดไอคอนแสดงค่า → คัดลอก → วางลงช่องกรอกคีย์ในหน้า `/admin` เอง · หน้านี้เก็บคีย์ใน `sessionStorage` ของเบราว์เซอร์ (ปิดแท็บ = หาย) · **ห้ามส่งค่านี้ในแชต/อีเมล/แปะใน repo** · ค่านี้คือรหัสผ่านผู้ดูแลของข้อมูลทั้งหมด — เปลี่ยนได้ที่หน้า Environment เดียวกัน (แก้แล้ว service รีสตาร์ต)

### 13.6 คลังคำ/เนื้อหาเกม — ข้อเสนอ (ผู้ใช้ตัดสิน — agent ไม่ได้ใส่ข้อมูล)

- ฐานใหม่หลัง migration **ว่างเปล่า** (`entities` 0 รายการ) → เกมแกะดำ/ใครคือใคร/Heads Up ไม่มีเนื้อหาให้เล่นจนกว่าจะมีข้อมูล
- มี seed ที่ปลอดภัยสำหรับฐานใหม่: `server/scripts/db-seed.js` — ข้ามถ้า `entities` มีข้อมูลแล้ว · ส่วนหมวด Heads Up ใช้ `ON CONFLICT DO NOTHING` · ลองจริงแล้ว: 163 entities + 10 หมวด · **หมายเหตุจากหัวไฟล์ seed: เนื้อหาเป็น "ข้อมูลร่างโดย DEV" ให้แอดมินตรวจ/แก้** (ราคา 50 เหรียญ/หมวดผู้ใช้เคาะแล้ว 2026-11-24)
- แผนฟรีไม่มี shell จึงรัน `db:seed` บน Render ไม่ได้ → ตั้ง `SEED_ON_BOOT` เป็น `true` ในหน้า Environment ของ `futdiva-server` แล้ว Manual Deploy (หรือเปลี่ยนค่าในไฟล์ + push) — ค่าตั้งต้นใน Blueprint คือ `false` (ไม่ใส่อะไรเอง)
- **ข้อเสนอ**: เปิด `true` ครั้งเดียวเพื่อให้ POC เล่นได้ แล้วตรวจที่ `/admin` ว่าหน้าตาข้อมูลรับได้ไหม · **หลัง boot สำเร็จให้ตั้งกลับเป็น `false`** — เพราะ seed จะเติมนักเตะที่ `name_en` ยังไม่มีทุกครั้งที่ deploy ถ้าแอดมินลบนักเตะตั้งต้นทิ้ง มันจะกลับมาตอน deploy ถัดไป
- ทางเลือกอื่น: ไม่ seed แล้วเพิ่มเนื้อหาเองที่ `/admin` (เนื้อหาของคุณเองทั้งหมด)

### 13.7 URL เข้า dashboard

`https://futdiva-server.onrender.com/admin` — ถ้าชื่อ `futdiva-server` ถูกคนอื่นใช้แล้ว Render จะเติมส่วนต่อท้ายให้ · **URL จริงดูที่ด้านบนของหน้า service** · เปิดครั้งแรกหลังเงียบ 15 นาทีรอราว 1 นาที · แอปมือถือที่จะลองกับ server นี้ต้องชี้มาที่ URL เดียวกัน (**ไม่ได้ตรวจ** ว่าแอปตั้ง URL ของ server จากที่ไหน)

### 13.8 วิธีถอย / ลบ

- **ถอยโค้ด** (**รายละเอียดที่ตรวจกับเอกสาร Render และโค้ด runner แล้วอยู่ที่ §14.3–§14.4**): Dashboard → `futdiva-server` → **Events/Deploys** → Rollback เป็น deploy ก่อนหน้า (ถ้าไม่มีปุ่ม ให้ Manual Deploy commit เก่า) · **ฐานไม่ถอยตาม** (กติกา UQ-20 §9) — migration ที่รันแล้วอยู่ต่อ · ช่วง POC ฐานทิ้งได้: ลบฐานแล้วสร้างใหม่ได้ (ฟรี 1 ฐานต่อ workspace จึงต้องลบตัวเก่าก่อน)
- **ลบทั้งหมด**: ลบ web service `futdiva-server` และ database `futdiva-db` ที่หน้า **Settings** ของแต่ละตัว (ข้อมูลหายถาวร · แผนฟรีไม่มี backup) · ผลของการลบ Blueprint ต่อทรัพยากรที่สร้างไปแล้ว **ไม่ได้ตรวจ** — ลบรายตัวเพื่อความแน่ใจ
- **ปิดชั่วคราว**: Suspend service ที่หน้า Settings (คาดว่าฐานยังนับอายุ 30 วัน — ไม่ได้ตรวจ)
- **หมุนกุญแจ**: เปลี่ยน `ADMIN_KEY` ที่หน้า Environment · เปลี่ยน `JWT_SECRET` = เตะผู้เล่นทุกคนออก · เปลี่ยน `APPLE_NONCE_SECRET` ดู §7.5
- **ต่อฐานจากเครื่องตัวเอง** (เช่น `pg_dump` ก่อนอัปเกรด): Blueprint ตั้ง `ipAllowList: []` = รับเฉพาะภายใน → เพิ่ม IP ของคุณที่หน้า Info ของฐานก่อน แล้วใช้ external URL ที่มี `sslmode=require`

### 13.9 ความเสี่ยงที่เหลือ / ที่ตรวจไม่ได้

- **ไม่เคยรัน Blueprint บน Render จริง** — ตรวจชื่อ field กับ blueprint-spec แล้ว และ YAML อ่านผ่าน แต่ Render อาจปฏิเสธตอน Apply (เช่น `ipAllowList: []` กับแผนฟรี · `NODE_VERSION` 22.14.0 มีให้ใช้ไหม) — ถ้าล้ม ส่งข้อความ error มา
- ลองบูตบน **Windows** ไม่ใช่ Linux ของ Render: start command ใช้ไวยากรณ์ POSIX (`[ ]` · `( )` · `exec`) ที่ Git Bash รับได้ · **ไม่ได้ตรวจว่า `exec` ทำให้ SIGTERM ถึง node และปิดอย่างเรียบร้อย** (บน Windows หยุดด้วย kill แรง)
- **`TRUST_PROXY` บน Render = `2`** (วัดจากของจริง 2026-12-27 — ค่า `1` เดิมผิด ผู้เล่นทุกเครือข่ายใช้โควตาร่วมกัน · รายละเอียดใน §14) · Render ไม่ได้ระบุจำนวนชั้นไว้ในเอกสารที่พบ ถ้าย้ายแผนหรือผู้ให้บริการต้องวัดใหม่
- **`npm audit --omit=dev` พบช่องโหว่ใน lockfile ปัจจุบัน 9 รายการ** (ไม่ได้แก้ — งานโค้ด/lockfile ไม่ใช่ของ devops): `proxy-addr` ระดับ **critical** (IP spoofing เมื่อใช้ trust proxy — เกี่ยวกับข้อก่อนหน้าโดยตรง) · `body-parser` / `engine.io` (socket.io) / `ws` ระดับ high (DoS) · `qs` / `ip-address` / `uuid` moderate · รายงานให้ backend-engineer พิจารณา `npm audit fix` ก่อนเปิดให้คนนอกใช้
- build ที่ Render ใช้ commit ที่ push เท่านั้น — สิ่งที่ยังไม่ commit ใน repo ไม่ขึ้น (ตอนลองใช้เฉพาะไฟล์ที่ track ใน git)
- ฐานฟรีไม่มี backup: ข้อมูลที่แอดมินใส่ใน POC หายได้ทุกเมื่อ (maintenance/หมดอายุ) — ไม่ควรใส่ข้อมูลที่ทำใหม่ไม่ได้
- migration ครั้งถัดไปที่ติดป้าย `-- migrate:irreversible` บนฐานที่มีข้อมูลแล้ว: runner ปฏิเสธ (exit 3) ต้องมี `--allow-irreversible` + `--confirm-production` + `pg_dump` · start command ของ Blueprint **ไม่ใส่ธงเหล่านี้โดยเจตนา** → deploy นั้นล้ม (ตัวเก่ายังรับงาน) · ต้องมีคนรันเอง ซึ่งแผนฟรีไม่มี shell → ต้องต่อจากเครื่องตัวเองด้วย external URL
- ข้อ `Unverified Behaviour` ของ `review.md` ยังต้องเอามาแจ้งผู้ใช้ก่อน deploy จริงตามสัญญา devops — **ยังไม่ได้ทำในรอบนี้** (ไม่ได้ deploy)

### 13.10 Environments · Deploy History (ส่วน POC Render)

**Environments** (อัปเดต 2026-12-22: ผู้ใช้ Apply Blueprint แล้ว — ผลตามที่ผู้ใช้รายงาน · ข้อความเดิมด้านล่างคือตอนเตรียม): ชื่อที่จะเกิด/เกิดแล้ว: web `futdiva-server` · database `futdiva-db` (Singapore · Free)
**Deploy History**: ข้อความเดิม "ยังไม่เคย deploy" ถูกแทนที่แล้ว — ผู้ใช้ deploy ครั้งแรกวันที่ 2026-12-22 (ดูแถวใหม่ใน §9 และ §14.7) · การตรวจ `/api/health` และ `/admin` บน URL จริงโดย `devops` **ยังไม่ได้ทำ**

| วันที่ | ขั้น | สถานะ | หลักฐาน |
|---|---|---|---|
| 2026-12-22 | **เตรียม** `render.yaml` + ลองบูตจากฐานว่างบนเครื่อง | **เตรียมแล้ว · ยังไม่ได้ deploy** · ไม่ได้ล็อกอิน/สร้างอะไรบน Render หรือ GitHub | ผลลองใน 13.2 |

---

## 14. การปล่อยเป็นเวอร์ชันและการถอยกลับ (rollback)

> เขียนโดย `devops` · วันที่ 2026-12-22 ตามที่ผู้ใช้ระบุ · เหตุ: ผู้ใช้สั่งว่า "ต่อจากนี้จะอัปเดตเป็นแต่ละ version เผื่อพังจะได้ rollback กลับได้"
> **สถานะ: เป็นเอกสาร/ข้อเสนอ — ยังไม่ได้สร้าง git tag ใด ๆ · ยังไม่ได้ลองกด Rollback บน Render จริง** · agent ไม่ได้ล็อกอิน Render/GitHub ไม่ได้ deploy ไม่ได้แก้โค้ด
> ส่วนนี้เพิ่มต่อท้าย ไม่แก้ §1–§13 (ยกเว้นแถว/บรรทัดชี้มาที่นี่ใน §9 และ §13)

### 14.0 อ่านข้อนี้ข้อเดียวก็พอ ถ้าไม่มีเวลา

1. **โค้ดถอยกลับได้ แต่ฐานข้อมูลไม่ถอยตาม** — migration เดินหน้าอย่างเดียว ไม่มีคำสั่งถอย
2. ถ้าเวอร์ชันที่ปล่อย **ไม่มี migration ใหม่** → ถอยกลับได้ง่าย (ปุ่ม Rollback หรือ Deploy commit เก่า) ฐานเหมือนเดิมอยู่แล้ว
3. ถ้าเวอร์ชันที่ปล่อย **มี migration ใหม่** → ถอยกลับไปเวอร์ชันก่อนหน้า **จะล้ม** (ตรวจจากโค้ด runner จริง §14.4: โค้ดเก่าเจอ migration ที่ไม่มีไฟล์ แล้วปฏิเสธไม่ start) — ตัวที่ live อยู่ไม่ล้มตาม แต่ถอยไม่ได้ ต้องไปข้างหน้า (แก้แล้วปล่อยเวอร์ชันใหม่) หรือกู้ฐานจากไฟล์สำรอง
4. **แผนฟรีไม่มี backup อัตโนมัติ** → ก่อนปล่อยเวอร์ชันที่มี migration ต้อง `pg_dump` เองเสมอ (§14.5) ไม่มีไฟล์สำรอง = ไม่ปล่อย
5. ชื่อเวอร์ชัน (`v0.1.0` ...) เป็น **ข้อเสนอ** คุณเปลี่ยนได้ (§14.1)

### 14.1 ชื่อเวอร์ชัน (ข้อเสนอ — ผู้ใช้เปลี่ยนได้)

**รูปแบบ**: git tag `vMAJOR.MINOR.PATCH` ติดบน commit ที่ deploy ขึ้น Render (เช่น `v0.1.0`) · ช่วง POC ใช้เลขนำหน้าเป็น `0` (`v0.x.y`) แปลว่า "ยังทดลอง"

| เปลี่ยนเลขไหน | เมื่อไร | ตัวอย่าง |
|---|---|---|
| **PATCH** (`v0.1.0` → `v0.1.1`) | แก้บั๊ก/ปรับข้อความ **ไม่มี migration ใหม่ และไม่เปลี่ยนสัญญา API ที่แอปใช้** | แก้ข้อความ error · แก้คำนวณผิด |
| **MINOR** (`v0.1.1` → `v0.2.0`) | ฟีเจอร์ใหม่ **หรือมีไฟล์ migration ใหม่ (ไม่ว่าเล็กแค่ไหน)** | เพิ่มกรอบใหม่ (เพิ่ม migration) · เพิ่ม endpoint |
| **MAJOR** (`v0.x` → `v1.0.0`) | ตอนเปิดใช้จริงครั้งแรก (open beta / production) หรือเปลี่ยนอะไรที่ **แอปรุ่นเก่าใช้ต่อไม่ได้** | ย้ายขึ้น production · ลบ endpoint เก่า |

เหตุผลที่ผูก "มี migration" ไว้กับ MINOR: เลข MINOR ขึ้น = สัญญาณว่า **ถอยกลับข้ามเวอร์ชันนี้ไม่ได้ง่าย** (§14.4) ต้องสำรองฐานก่อน

**กติกาเสริม**: tag ที่ push ขึ้น GitHub แล้ว **ห้ามย้าย/ลบ** — ถ้า deploy เวอร์ชันนั้นล้ม ให้บันทึกว่า "ล้ม" ใน §14.7 แล้วขึ้นเลขถัดไป (เช่น `v0.2.1`) · Render ใช้ **commit SHA** ในการเลือกว่าจะ deploy อะไร (เอกสาร Render ไม่ได้บอกว่ารับชื่อ tag) — tag คือชื่อที่คนอ่านง่ายของ SHA นั้น จึงต้องจดคู่กันใน §14.7

**tag แรก (ผู้ใช้รันเอง ที่ `C:\football-blacksheep` — agent ไม่รัน git)** — ติดบน commit ที่ deploy อยู่ตอนนี้ (`1fd96ae` = `1fd96aef51ce69eedfbbbb2369e185f5357870a5`):

```powershell
git tag -a v0.1.0 1fd96ae -m "POC: server บน Render free-plan (deploy ครั้งแรก 2026-12-22)"
git push origin v0.1.0
git rev-list -n 1 v0.1.0
```

บรรทัดสุดท้ายต้องพิมพ์ `1fd96aef51ce69eedfbbbb2369e185f5357870a5` — ถ้าไม่ตรง หยุดแล้วแจ้งทีม (ยังไม่ push ก็ลบ tag ได้ด้วย `git tag -d v0.1.0`)

**เวอร์ชันแอปมือถือเป็นคนละเลขกับ server — ต้องแยกกัน**
- แอป: `version: '1.0.0'` ที่ `mobile/app.config.ts:164` (เลขที่ผู้ใช้เห็นในสโตร์) · เลข build ของสโตร์ EAS จัดการให้ (`mobile/eas.json`: `appVersionSource: "remote"`) · **ตอนนี้ไม่มี server เลขไหนผูกกับเลขนี้** และไม่ควรผูก
- เหตุผล: (1) server ปล่อยได้ทันทีเมื่อกด deploy แต่แอปต้องผ่านรีวิวสโตร์ และผู้ใช้ **อัปเดตไม่พร้อมกัน** (2) แอปรุ่นเดียวต้องคุยกับ server หลายรุ่นได้ และ server รุ่นเดียวต้องคุยกับแอปหลายรุ่นได้ (3) ถ้าใช้เลขเดียวกัน ทุกครั้งที่แก้ server เล็ก ๆ จะดูเหมือนต้องส่งแอปใหม่
- ถ้าวันหนึ่งต้องบอกว่า "server รุ่นนี้ใช้กับแอปรุ่นไหนได้" ให้จดเป็นตารางความเข้ากันได้ (server `v0.x.y` ↔ แอป `≥ a.b.c`) ใน §14.7 ไม่ใช่รวมเป็นเลขเดียว · ตอนนี้ยังไม่มีแอปที่ปล่อยจริง จึงยังไม่มีอะไรให้จด

### 14.2 ขั้นตอนปล่อยเวอร์ชันใหม่ของ server (ผู้ใช้ทำเอง ทีละข้อ)

> ทำตอนไม่มีคนเล่น: deploy/รีสตาร์ตทำให้ **ห้องเกมที่อยู่ในหน่วยความจำหายหมด** (§13.3)

1. **ตรวจว่าผ่าน**: QA ผ่านแล้วและเทสต์/lint ผ่าน (ตามรอบงานปกติ) · ก่อน deploy ครั้งแรกที่ `devops` เป็นคนดูแล ต้องเอารายการ `## Unverified Behaviour` ของ `review.md` มาแจ้งคุณและขอการรับทราบ (**ยังไม่ได้ทำ** ในรอบ `v0.1.0` — ค้างไว้ตาม §13.9)
2. **commit แล้ว push ขึ้น `main`** (คุณรัน git เอง)
3. **เช็กว่ามี migration ใหม่ไหม** — เทียบกับ tag ล่าสุดที่ปล่อยไปแล้ว (ตัวอย่างหลัง `v0.1.0` มีแล้ว):
   ```powershell
   git diff --name-only v0.1.0 HEAD -- server/src/db/migrations
   ```
   ไม่มีบรรทัดออกมา = ไม่มี migration ใหม่ → ข้ามข้อ 4 (เลขเพิ่มแค่ PATCH) · มีไฟล์ `.sql` ใหม่ → ทำข้อ 4 และเพิ่มเลข MINOR
4. **ถ้ามี migration ใหม่ — สำรองฐานก่อน** ตาม §14.5 (เปิดให้ IP ของคุณ → `pg_dump` → ตรวจไฟล์ → ปิด IP) · **ไม่มีไฟล์สำรองที่ตรวจแล้ว = หยุด ไม่ deploy**
5. **ตั้ง tag แล้ว push** (ตัวอย่าง): `git tag -a v0.2.0 -m "สรุปสั้น ๆ ว่ามีอะไรใหม่"` แล้ว `git push origin v0.2.0` · จด SHA เต็ม: `git rev-list -n 1 v0.2.0`
6. **Render** → `futdiva-server` → **Manual Deploy** → **Deploy a specific commit** → เลือก commit จากรายการ หรือวาง SHA จากข้อ 5 → **Deploy Commit** (เอกสาร Render: วิธีนี้ปิด auto-deploy ให้ — เราปิดอยู่แล้ว)
7. **ดู Logs** ของ service: ต้องไม่มีบรรทัด error และไม่ขึ้นข้อความ `ปฏิเสธทั้งชุด` · ต้องเห็นการรัน migration (ฐานที่มีข้อมูลแล้วจะขึ้น `สถานะฐาน: tracked` และไฟล์ค้างที่รัน หรือ `ไม่มีไฟล์ค้าง`) แล้วขึ้น `NODE_ENV=production` และ `กำลังทำงาน` · แล้วเปิด `https://<URL ของ service>/api/health` ต้องได้ `{"status":"ok",...,"commit":"<7 ตัวแรกของ commit ที่เลือก deploy>"}` (เวอร์ชันหลัง `v0.1.0`) และ `/admin` เปิดได้ (เปิดครั้งแรกหลังเงียบ 15 นาทีรอราว 1 นาที)
8. **บันทึกแถวใน §14.7** (เวอร์ชัน · commit · วันที่ที่คุณบอก · ผล · มี migration/ไฟล์สำรองหรือไม่) — บอก `devops` ให้เขียนก็ได้
9. **ถ้าล้ม** → §14.3 (ถอย) และ §14.4 (ทำไมบางครั้งถอยไม่ได้)

> **เช็กว่ากำลังรันเวอร์ชันไหน** (แก้ 2026-12-22 · มีผลตั้งแต่เวอร์ชันถัดจาก `v0.1.0`): `GET /api/health` ส่ง `commit` = 7 ตัวแรกของ commit ที่ deploy อยู่ (มาจาก `RENDER_GIT_COMMIT` ที่ Render ใส่ให้เอง · รันบนเครื่อง = `null`) → เทียบกับคอลัมน์ commit ในตาราง §14.7 · `v0.1.0` (`1fd96ae`) ยังไม่มีฟิลด์นี้ — ดูจากหน้า **Deploys** ของ Render · ไม่ส่งชื่อ tag (Render ไม่รู้ tag) · โค้ด `server/src/api/routes/index.js` + `server/src/config/env.js#parseGitCommit` · เทสต์ `tests/security-headers.test.js` [health] · ยังไม่ผ่าน QA

### 14.3 ถอยกลับ (rollback) บน Render — ข้อเท็จจริงที่ยืนยันแล้ว (อ่านเอกสาร Render ด้วย curl วันที่ 2026-12-22)

แหล่ง: [render.com/docs/rollbacks](https://render.com/docs/rollbacks) · [render.com/docs/free](https://render.com/docs/free) · [render.com/docs/deploys](https://render.com/docs/deploys) · [render.com/docs/infrastructure-as-code](https://render.com/docs/infrastructure-as-code) · [render.com/docs/blueprint-spec](https://render.com/docs/blueprint-spec) · [render.com/docs/postgresql-backups](https://render.com/docs/postgresql-backups) · [render.com/docs/postgresql-creating-connecting](https://render.com/docs/postgresql-creating-connecting) · [render.com/docs/environment-variables](https://render.com/docs/environment-variables)

| คำถาม | คำตอบ (ตามเอกสาร) | สถานะ |
|---|---|---|
| มีปุ่ม Rollback ไหม | มี — หน้า **Deploys** ของ service มีปุ่ม **Rollback** ข้าง deploy ที่เคยสำเร็จและถูกแทนไปแล้ว → กด → ยืนยัน **Rollback to this deploy** (ถ้าปุ่มจางหรือไม่มี = deploy นั้นไม่ผ่านเงื่อนไข หรือสิทธิ์ใน workspace ไม่พอ) | ยืนยันจากเอกสาร · **ยังไม่ได้กดจริง** |
| ใช้กับแผนฟรีได้ไหม | ได้ — หน้า free ระบุ "Rollbacks" ในรายการฟีเจอร์ที่ web service แผนฟรีรองรับ | ยืนยันจากเอกสาร |
| rollback ทำอะไร | เป็น deploy พิเศษที่ **ใช้ build เดิม ไม่ build ใหม่** (เร็วกว่า) · ใช้ค่าของ deploy เป้าหมายสำหรับ: build, **start command**, health check path, **environment variables** · ไม่ย้อน "ค่าที่บันทึกไว้ใน service" — deploy ปกติครั้งถัดไปจะกลับไปใช้ค่าที่บันทึกปัจจุบัน | ยืนยันจากเอกสาร |
| เก็บย้อนได้กี่ deploy | จำกัดตามแผน **workspace**: Hobby เก็บ build ล่าสุด 5 + ตัวที่ live · Pro 15 · Scale 30 · **และ build ของ free web service หมดอายุ 7 วันหลังสร้าง** (ยกเว้นตัวที่ live อยู่) → ปุ่ม Rollback ย้อนได้เฉพาะ deploy ภายใน 7 วันและไม่เกินจำนวนที่เก็บ | ยืนยันจากเอกสาร · **แผน workspace ของคุณคืออะไร — ไม่ทราบ** |
| rollback แล้วล้ม | deploy ล่าสุดที่สำเร็จยัง live อยู่ (เหมือน deploy ล้มทั่วไป) · rollback ซ้อนได้ ("rollback ของ rollback") | ยืนยันจากเอกสาร |
| auto-deploy หลัง rollback | rollback **ปิด auto-deploy** ของ service (เราปิดอยู่แล้วตาม `autoDeployTrigger: "off"`) | ยืนยันจากเอกสาร |
| ทางสำรองเมื่อ rollback ไม่ได้ (เกิน 7 วัน / ปุ่มจาง) | **Manual Deploy → Deploy a specific commit** วาง SHA ของ tag เก่า → build ใหม่จากโค้ดนั้น (ไม่จำกัด 7 วัน · ยังใช้ได้ตราบที่ commit อยู่บน GitHub — จึงห้ามลบ tag/commit) | ยืนยันจากเอกสาร (เป็น deploy ปกติ จึงใช้ค่าที่บันทึกปัจจุบัน — เป็นการอนุมานจากเอกสาร ไม่ได้ลอง) |

**ข้อควรระวังที่เอกสารบอกและผลต่อเรา**
- **env vars ถูกย้อนตาม deploy เป้าหมาย**: ถ้าคุณ **หมุน `ADMIN_KEY` / `JWT_SECRET` / `APPLE_NONCE_SECRET` หลังจาก deploy ที่จะถอยไป** ปุ่ม Rollback จะ **นำค่าเก่ากลับมา** (รวมกุญแจที่คุณตั้งใจเลิกใช้) — หลังหมุนกุญแจ ให้ถอยด้วย "Deploy a specific commit" แทน (ใช้ค่าปัจจุบัน) หรือหมุนซ้ำหลัง rollback
- **start command ก็ย้อนตาม** — ถ้าเวอร์ชันเก่าเคยใช้ start command คนละแบบ rollback จะใช้ของเก่า

**Blueprint (`render.yaml`) ชนกับการแก้ในหน้าเว็บ** (เอกสาร infrastructure-as-code): Blueprint ค่าตั้งต้น **Auto Sync = เปิด** — เมื่อ push ที่แก้ Blueprint ขึ้น branch ที่เชื่อมไว้ Render อัปเดตทรัพยากรตามไฟล์ · **ค่าที่ไฟล์ระบุ จะทับค่าที่คุณแก้ในหน้าเว็บ** (เช่น `ipAllowList: []` ของฐาน, `SEED_ON_BOOT: "false"`) · ผลที่ตามมา: (ก) IP ที่คุณเปิดชั่วคราวให้ฐานอาจถูกปิดกลับเอง · (ข) ถ้าคุณเปลี่ยน `SEED_ON_BOOT` เป็น `true` ที่หน้า Environment แล้วภายหลังมีการ sync Blueprint ค่าจะกลับเป็น `false` · ถ้าไม่อยากให้ sync เอง ตั้ง **Auto Sync = No** ที่หน้า Settings ของ Blueprint แล้วกด Manual sync เอง · **ยังไม่ยืนยัน**: push ที่ไม่ได้แตะ `render.yaml` (เช่น แค่ push tag/โค้ด) จะทำให้ sync หรือไม่ — เอกสารพูดถึง "push Blueprint changes" เท่านั้น

### 14.4 สิ่งสำคัญที่สุด: โค้ดถอยได้ แต่ฐานข้อมูลไม่ถอยตาม

**ข้อเท็จจริงจากโค้ด** (อ่าน `server/src/db/migrate.js` · `server/scripts/db-migrate.js` · `server/src/index.js` จริง และ **รัน `buildPlan` ตัวจริงจำลองกรณีนี้** — ไม่ได้ต่อฐานใด ๆ)

1. **migration เดินหน้าอย่างเดียว**: runner มีแค่โหมดรัน / `--status` / `--dry-run` / `--baseline` — ไม่มีโหมดถอย · แต่ละไฟล์รันครั้งเดียวต่อฐาน บันทึก `id` + checksum ลงตาราง `schema_migrations` · ไฟล์ที่บันทึกแล้วห้ามแก้ (checksum จับ) · แต่ละไฟล์รันในทรานแซกชันเดียว: ไฟล์ที่ล้มจะ ROLLBACK ทั้งไฟล์ แต่ไฟล์ก่อนหน้าที่สำเร็จแล้วอยู่ต่อ
2. **โค้ดเก่าเจอฐานที่รัน migration ใหม่ไปแล้ว = ปฏิเสธ ไม่ start**:
   - `server/src/db/migrate.js:391-394` — ทุกแถวใน `schema_migrations` ต้องมีไฟล์ในโฟลเดอร์ `migrations/` ของโค้ดนั้น ถ้าไม่มีจะเป็นปัญหา `unknown_applied`: `schema_migrations มี id "…" แต่ไม่มีไฟล์ …sql ในโฟลเดอร์ migrations`
   - `server/src/db/migrate.js:641-643` — มีปัญหาข้อเดียว = `ปฏิเสธทั้งชุด — ไม่รันอะไรเลย` → exit code **2** (`EXIT.REFUSED`)
   - start command ของ Blueprint คือ `node server/scripts/db-migrate.js && …` → exit 2 → `&&` หยุด → **server ไม่ start**
   - ชั้นที่สอง (ไม่ต้องพึ่ง start command): `server/src/index.js:16-32` — ด่านตอนบูตเรียก `getStatus()` ตัวเดียวกัน (`migrate.js:781-796`) บน production มีปัญหา = `process.exit(1)` ไม่เริ่ม server
   - **ไม่มีธง/env ที่ข้ามด่านนี้** (ตั้งใจ: MR-12 "โค้ดที่ต้องการ schema ใหม่ไม่ขึ้นบนฐานที่ยังไม่ migrate" และด้านกลับกัน) · เปลี่ยน start command ที่หน้า Settings ก็ไม่ช่วย เพราะชั้นที่สองยังบล็อก
   - ผลทดลอง (รัน `buildPlan` จริงด้วยไฟล์ 0001–0005 + แถว `0006_future_table` ที่ไม่มีไฟล์): ได้ปัญหา `unknown_applied` ข้อเดียว และไม่มีไฟล์ค้าง
3. **สิ่งที่เกิดจริงเมื่อ "ถอยข้าม migration"**

| สถานการณ์ | ผล |
|---|---|
| เวอร์ชันที่ปล่อย **ไม่มี** migration ใหม่ แล้ว Rollback / Deploy commit เก่า | **ได้** — ฐานเหมือนเดิม โค้ดเก่าเจอฐานที่ตรงกับไฟล์ครบ |
| เวอร์ชันที่ปล่อย **มี** migration ใหม่ แล้ว Rollback / Deploy commit เก่า | **ล้ม** (exit 2 ข้างบน) · deploy นั้นล้ม · **ตัวที่ live อยู่ยังรับงานต่อ** (เอกสาร Render: deploy ล้ม = ตัวล่าสุดที่สำเร็จยัง live) · **ข้อมูลไม่เสียหาย** — แต่ย้อนโค้ดไม่ได้ |
| deploy ใหม่ **migrate ผ่านแล้ว แต่ start ล้ม** (เช่น โค้ดใหม่พัง) | ตัวเก่ายังรันอยู่ แต่ฐานเป็นของใหม่แล้ว → ตัวเก่าใช้ต่อได้เฉพาะถ้า migration นั้น "เพิ่มอย่างเดียว" · ⚠ **อนุมาน ยังไม่ยืนยัน**: แผนฟรี หลับหลัง 15 นาทีไม่มีคนเรียก และ "อาจรีสตาร์ตเมื่อไรก็ได้" (§13.3) — ถ้าตัวเก่าถูกปลุก/รีสตาร์ต มันจะรัน start command ใหม่ เจอฐานที่ใหม่กว่า → **บูตไม่ขึ้น** → ต้องรีบแก้ไปข้างหน้า (ปล่อยเวอร์ชันที่แก้แล้ว) ไม่ควรปล่อยไว้ |

4. **ทางออกเมื่อปล่อยเวอร์ชันที่มี migration แล้วต้องการ "ถอย"** (เรียงตามที่แนะนำ):
   1. **ไปข้างหน้า (roll forward)** — แก้ปัญหาในโค้ด แล้วปล่อยเวอร์ชันถัดไป (ถ้าต้องเปลี่ยนฐานกลับ ทำด้วย migration ไฟล์ใหม่ เช่น ย้อน 0005 ด้วยไฟล์ที่ตั้ง `is_active = true`) — ตรงกับกติกา UQ-20/MR-12 ใน §9 · **เป็นทางหลัก**
   2. **กู้ฐานจากไฟล์สำรอง แล้ว deploy โค้ดเก่า** (§14.5) — ข้อมูลที่เกิดหลังเวลาที่สำรอง **หายทั้งหมด** (ผู้ใช้ใหม่ เหรียญ ฯลฯ) · ตาราง `schema_migrations` จะย้อนกลับพร้อมกัน ทำให้โค้ดเก่าเห็นฐานที่ตรงกับตัวเอง · ใช้เมื่อ roll forward ไม่ทันและยอมเสียข้อมูลช่วงนั้น (ช่วง POC ยอมได้)
   3. **ห้าม**: ลบแถว `schema_migrations` ด้วยมือให้ runner "ลืม" migration — ฐานจะยังมีตาราง/คอลัมน์ใหม่อยู่ แต่ runner และโค้ดเก่าไม่รู้เรื่อง (กติกา §7.2/§9)
5. **กติกาที่ควรทำตั้งแต่ตอนเขียน migration** (`system-analyst` / `backend-engineer` — บันทึกไว้ที่นี่เพื่อให้ผู้ใช้ถามได้ ไม่ได้แก้อะไรในโค้ด):
   - **เพิ่มก่อน ลบทีหลัง (expand → contract)**: เวอร์ชันที่ปล่อยทำ migration แบบ **เพิ่มอย่างเดียว** (ตาราง/คอลัมน์ใหม่ที่ยอมให้ว่าง หรือมีค่าตั้งต้น · แถวข้อมูลใหม่) · ส่วนที่ลบ/เปลี่ยนชื่อ/เข้มข้นขึ้น ทำในเวอร์ชันถัด ๆ ไปหลังมั่นใจแล้วว่าไม่ถอย — migration ที่ผ่านมา (0003 0004 0005) เป็นแบบนี้อยู่แล้ว · **ประโยชน์จริงของกติกานี้ ณ ตอนนี้** คือ เมื่อ deploy ล้มหลัง migrate ผ่าน ตัวเก่าที่ยังรันอยู่ยังใช้ฐานใหม่ได้ (แถวที่ 3 ของตารางข้างบน) — **ไม่ได้ทำให้โค้ดเก่า start กับฐานใหม่ได้** เพราะ runner ตรวจจากไฟล์ ไม่ใช่จากว่า migration เพิ่มอย่างเดียวหรือไม่
   - **ทุก deploy ที่มี migration = MINOR + สำรองฐานก่อน** (§14.1, §14.2)
   - migration ที่ติดป้าย `-- migrate:irreversible` (ลบข้อมูลจริง) บนฐานที่มีข้อมูลแล้ว: runner ปฏิเสธ (exit 3) เพราะ start command ของ Blueprint ไม่ใส่ธงโดยเจตนา → deploy ล้ม · ต้องรันเองจากเครื่องคุณด้วย External URL + `--allow-irreversible <id> --confirm-production` + `pg_dump` (§13.9) · **แก้ 2026-12-27: `0006_store_compliance` ติดป้ายนี้แล้ว** (ล้างชื่อผู้เล่นใน `game_rounds`) — ขั้นตอนเต็ม + ลำดับ + ทางถอยอยู่ใน **§15** (ไฟล์ก่อนหน้านี้ 0001–0005 ไม่มีป้าย)
   - **ถ้าอยากให้ "ถอยข้าม migration ได้จริง" ต้องแก้โค้ด runner** (เช่น ให้โค้ดเก่ายอมรับ migration ที่ไม่รู้จักโดยตั้งธงชัดเจน) — **ไม่ได้ทำ** เพราะเป็นการผ่อนด่าน MR-12 ที่ `system-analyst` ออกแบบไว้ และไม่ใช่งาน devops · รายงานให้ผู้ใช้ตัดสินแล้ว ถ้าต้องการให้ส่งต่อ `system-analyst` → `backend-engineer`
6. **ก่อนเปิด open beta**: แผนเสียเงินของ Render Postgres มีระบบกู้คืน/backup ของมันเอง (แผนฟรี "ไม่มีระบบกู้คืน" ตามเอกสาร) — รายละเอียดช่วงเวลาที่กู้ได้ดู [postgresql-backups](https://render.com/docs/postgresql-backups) · ไม่ได้ตรวจราคา/ช่วงเวลาของแต่ละแผนในรอบนี้

> **v0.4.0 (ใครคือใครบนเว็บ · ไม่มี migration)**: ค่า `GAME_MODE_WHOAMI=web` รู้จักเฉพาะโค้ดตั้งแต่ v0.4.0 — v0.3.1 ลงไปเจอค่านี้แล้ว**ไม่บูต** · ขึ้น: deploy commit ใหม่ให้เขียวก่อน แล้วค่อยตั้งค่านี้ที่หน้า Environment · ถอย: ลบค่านี้ออกก่อน แล้วค่อย deploy commit เก่า · อยากปิดเกมนี้อย่างเดียว: เปลี่ยนเป็น `off` ไม่ต้องถอยโค้ด

### 14.5 สำรองฐานด้วย `pg_dump` ก่อนปล่อยเวอร์ชันที่มี migration (แผนฟรีไม่มี backup)

**ตรวจเครื่องคุณแล้ว (2026-12-22)**: มี PostgreSQL 17.4 ที่ `C:\Program Files\PostgreSQL\17\bin\` — `pg_dump.exe` · `pg_restore.exe` · `psql.exe` (รัน `--version` ของสองตัวแรกได้) · ฐานบน Render เป็น PG 17 ตรงเวอร์ชัน ใช้ได้

**ก. เปิดให้เครื่องคุณต่อฐานชั่วคราว** (Blueprint ตั้ง `ipAllowList: []` = ปิดการต่อจากภายนอกทั้งหมด)
1. หา IP สาธารณะของเครื่องคุณเอง (เว็บ "what is my IP" ก็ได้ — agent ไม่ได้ส่ง IP ของคุณไปที่ใด)
2. Render → **`futdiva-db`** → หน้า **Info** → ส่วน **Networking** → เพิ่มบล็อก IP รูปแบบ CIDR (เช่น `203.0.113.4/32` = เครื่องเดียว) → บันทึก
3. คัดลอก **External Database URL** จากหน้า Info เดียวกัน (มีรหัสผ่านอยู่ในนั้น — **ห้ามส่งในแชต/แปะในไฟล์/ถ่ายหน้าจอ**)
   - เอกสาร Render: การต่อจากภายนอกเข้ารหัสเสมอ และ Render ปฏิเสธ `sslmode=disable` — ไม่ต้องเติมอะไรเอง

**ข. สำรอง** — เปิด PowerShell **หน้าต่างใหม่** (ตัวแปรหายเมื่อปิดหน้าต่าง) แล้วรันทีละบรรทัด:

```powershell
$pg = "C:\Program Files\PostgreSQL\17\bin"
$out = "C:\football-blacksheep\backups\futdiva_before_v0.2.0.dump"
New-Item -ItemType Directory -Force "C:\football-blacksheep\backups" | Out-Null
$env:RENDER_DB_URL = Read-Host "วาง External Database URL แล้วกด Enter"
& "$pg\pg_dump.exe" --dbname=$env:RENDER_DB_URL -n public --no-owner --no-privileges --format=custom --file=$out
```

- แก้ชื่อไฟล์ให้ตรงเวอร์ชันที่กำลังจะปล่อย (ตัวอย่างใช้ `v0.2.0`) · ไม่มีค่าลับในคำสั่ง — URL อยู่ในตัวแปรของหน้าต่างนั้นเท่านั้น (ไม่อยู่ใน history ของ PowerShell เพราะรับผ่าน `Read-Host`) · โฟลเดอร์ `backups/` อยู่ใน `.gitignore` แล้ว (`.gitignore:31`) — **ห้าม commit ไฟล์สำรอง** เพราะมีข้อมูลผู้ใช้
- ใช้ `--file=` ไม่ใช้ `>` เพราะ `>` ใน Windows PowerShell 5.1 เขียนไฟล์เป็น UTF-16 ทำให้ไฟล์เสีย
- `-n public --no-owner` ตามตัวอย่างในเอกสาร Render · ตาราง `schema_migrations` อยู่ใน `public` จึงถูกสำรองด้วย

**ค. ตรวจว่าไฟล์ใช้ได้ (ข้ามไม่ได้)**

```powershell
Get-Item $out | Select-Object Name, Length
& "$pg\pg_restore.exe" --list $out | Select-String "schema_migrations|TABLE public users|TABLE public entities"
```

ต้องได้ขนาดไฟล์มากกว่า 0 (ไม่ใช่หลายไบต์) และเห็นบรรทัดของ `schema_migrations` · `users` · `entities` · ไม่เห็น/error = **สำรองไม่ผ่าน ห้าม deploy** · แนะนำเก็บไฟล์สำเนาอีกที่หนึ่ง (เครื่องนี้เสีย = ไฟล์หาย)

**ง. ปิด IP กลับทันทีหลังเสร็จ**
- Render → `futdiva-db` → Info → Networking → **ลบบล็อก IP ที่เพิ่ม** (ให้เหลือว่าง = ภายในอย่างเดียว) · เคลียร์ตัวแปร: `Remove-Item Env:RENDER_DB_URL` หรือปิดหน้าต่าง PowerShell
- ถ้าลืม: การ sync Blueprint ครั้งถัดไปอาจปิดให้ (§14.3) — แต่ **อย่าพึ่งสิ่งนี้** ลบเองทุกครั้ง · ฐานที่เปิด IP ไว้ยังต้องมีรหัสผ่านถึงจะต่อได้ แต่ไม่ควรเปิดทิ้ง

**จ. คืนข้อมูล (restore) — ใช้เมื่อ §14.4 ข้อ 4.2 เท่านั้น** (ทำลายข้อมูลปัจจุบันทั้งหมดในฐาน)
1. หยุดการเขียนก่อน: Render → `futdiva-server` → Settings → **Suspend** (กันผู้ใช้เขียนระหว่างกู้)
2. เปิด IP ให้เครื่องคุณ (ข้อ ก.) แล้วในหน้าต่าง PowerShell ใหม่:
   ```powershell
   $pg = "C:\Program Files\PostgreSQL\17\bin"
   $in = "C:\football-blacksheep\backups\futdiva_before_v0.2.0.dump"
   $env:RENDER_DB_URL = Read-Host "วาง External Database URL แล้วกด Enter"
   & "$pg\pg_restore.exe" --dbname=$env:RENDER_DB_URL --verbose --clean --if-exists --no-owner --no-privileges $in
   ```
   (`--clean --if-exists` ลบของเดิมก่อนสร้างใหม่ — รูปแบบเดียวกับตัวอย่าง restore ในเอกสาร Render · เอกสารเตือนให้ restore ลงฐานว่างเป็นหลัก)
   - **แก้ 2026-12-27 (ซ้อมแล้วกับฐานชั่วคราว):** ถ้าฐานปัจจุบันผ่าน migration `0006` แล้ว (มีตาราง `user_blocks`/`account_deletion_requests` อ้างอิง `users`) คำสั่งข้างบน **ล้ม** (`cannot drop … because other objects depend on it`) → ต้อง `DROP SCHEMA IF EXISTS public CASCADE` ก่อนแล้ว `pg_restore` โดยไม่ใส่ `--clean` — ดู §15.6 · ซ้อมวนรอบ dump→restore บนเครื่องแล้ว (แก้ข้อค้างใน §14.8) แต่ยังไม่ได้ลองกับ Render จริง
3. ตรวจ: `& "$pg\psql.exe" --dbname=$env:RENDER_DB_URL -c "SELECT id FROM schema_migrations ORDER BY id"` ต้องเห็นรายการ migration เท่ากับตอนสำรอง
4. ปิด IP (ข้อ ง.) → **Resume** service → Manual Deploy → Deploy a specific commit = commit ของ tag เก่า → ตรวจ Logs/health (§14.2 ข้อ 7) → บันทึก §14.7
- **ไม่ได้ลองขั้นตอน restore นี้กับ Render จริง** (วนรอบ dump→restore ลองบนฐานชั่วคราวในเครื่องแล้ว 2026-12-27 — §15.9) · ฐานฟรี **ถูกลบเมื่อครบ 30 วัน+14 วันผ่อนผัน** (§13.3) — ถ้าสร้างวันที่ 2026-12-22 ครบ 30 วันประมาณ **2027-01-21** (คำนวณจากวันที่ผู้ใช้บอก — ดูวันที่สร้างจริงที่หน้า Info ของฐาน)

### 14.6 ถอยแอปมือถือ (สั้น ๆ)

- แอปที่ปล่อยลงสโตร์ไปแล้ว **ถอยแบบ server ไม่ได้** — ผู้ใช้ถือแอปรุ่นนั้นไว้ในเครื่อง ต้องให้เขาอัปเดตเอง · ทางแก้คือปล่อยรุ่นใหม่ (แก้แล้ว) หรือหยุดการทยอยปล่อย (staged rollout) ที่สโตร์
- **ผลต่อ server**: server เวอร์ชันใหม่ต้อง **รองรับแอปรุ่นเก่าที่ยังอยู่ในมือคน** (อย่าเปลี่ยน/ลบ endpoint หรือรูปแบบข้อมูลที่แอปรุ่นเก่าใช้ในรุ่น MINOR/PATCH — ถ้าจำเป็นต้องลบ เป็นงาน MAJOR และต้องมีทางบังคับอัปเดตแอปก่อน) · **ไม่ได้ตรวจ** ว่าตอนนี้แอปและ server มีกลไกบังคับอัปเดต (min version) หรือไม่
- ตอนนี้ยังไม่มีแอปที่ปล่อยจริง (T-2602 / T-2712 / T-2711 ค้าง) จึงยังไม่มีอะไรต้องถอย · **EAS Update** (ส่งโค้ด JS ใหม่ให้แอปโดยไม่ผ่านสโตร์) ยังไม่ได้ใช้ — บันทึกเป็นเรื่องต่อไป ตัดสินใจทีหลังเมื่อมีแอปรุ่นจริง

### 14.7 Deploy History ของ server (ตามเวอร์ชัน)

> วันที่ทุกค่ามาจากผู้ใช้ · เติมแถวใหม่ต่อท้ายทุกครั้งที่ปล่อย · ห้ามย้าย/ลบแถวเก่า · "ผล" ที่ `devops` ไม่ได้ตรวจเองต้องเขียนว่า "ผู้ใช้รายงาน"

| เวอร์ชัน | commit | วันที่ | ที่ไหน | มี migration ใหม่ | ไฟล์สำรองก่อน deploy | ผล | git tag |
|---|---|---|---|---|---|---|---|
| `v0.1.0` (ข้อเสนอ) | `1fd96ae` (`1fd96aef51ce69eedfbbbb2369e185f5357870a5`) | 2026-12-22 | Render free · Singapore · `futdiva-server` + `futdiva-db` | 0001–0005 ทั้งหมด (ฐานว่าง — ไม่ต้องสำรอง) | ไม่มี (ฐานใหม่) | ผู้ใช้รายงาน: เปิด `/admin` ได้ · seed คลังคำแล้ว · **`devops` ไม่ได้ตรวจเอง** · ค้างตรวจ: ตั้ง `SEED_ON_BOOT` กลับเป็น `false` แล้วหรือยัง (§13.6) | **ยังไม่ได้สร้าง** — รอผู้ใช้รันคำสั่งใน §14.1 |
| `v0.2.1` | `6e60d5e` (`6e60d5e3e9a44f55057ab638141909f2d987b7e6`) | 2026-12-27 | Render free · Singapore · `futdiva-server` | ไม่มี | ไม่ต้องใช้ (ไม่มี migration) | **สำเร็จ** — ผู้ใช้สั่งใน chat ให้ session ประสานงานตั้ง `SEED_ON_BOOT=false` และกด Deploy latest commit · ตรวจเอง: `/api/health` ตอบ `commit: 6e60d5e` · Logs ไม่มี error และ "ไม่มีไฟล์ค้าง" · ไฟล์ `/admin` ตรงกับ tag · WebSocket ต่อได้และปฏิเสธคนไม่มี token · ปลอม `X-Forwarded-For` แล้วไม่ได้โควตาใหม่ · **ยังไม่ยืนยัน**: คนละเครือข่ายได้โควตาแยกกันไหม (`TRUST_PROXY`) · มือถือจริง · login Google/Apple จริง · `v0.2.0` ไม่เคย deploy (ข้ามจาก `v0.1.0`) | สร้างและ push แล้ว |
| `v0.2.1` (เปลี่ยนค่าตั้ง) | `5bf9b53` | 2026-12-27 | Render free · Singapore · `futdiva-server` | ไม่มี | ไม่ต้องใช้ (ไม่มี migration) | **สำเร็จ** — ผู้ใช้อนุมัติใน chat · โค้ด server เท่ากับ `6e60d5e` (ต่างเฉพาะ `deploy.md` กับ `mobile/eas.json`) · เปลี่ยน `TRUST_PROXY` จาก `1` เป็น `2` · ค่า 1: คำขอจากเน็ตมือถือของผู้ใช้ลดโควตาของเครื่องนี้ · ค่า 2: รีเฟรชจากเน็ตมือถือแล้วโควตาของเครื่องนี้ไม่ลด และปลอม header ที่อยู่ 6 แบบไม่ได้โควตาใหม่ · **502 ตอนตื่น**: เห็นหนึ่งครั้ง ตอบก่อนโปรเซสแอปเริ่ม และ log แอปไม่มี error (น่าจะมาจากการปลุกของแผนฟรี) | ไม่มี tag ใหม่ |
| `v0.3.0` (รุ่นเว็บ + F-18) | `854c1cd` (`854c1cd0897ad59bb1e0a08935dacaf3e31a13fe`) | 2026-12-28 | Render free · Singapore · `futdiva-server` | `0006_store_compliance` (ถอยกลับไม่ได้) — ผู้ใช้พิมพ์ YES เองในสคริปต์ | `backups\futdiva_before_v0.3.0-20261228-180727.dump` + `.sql` (กู้ลงฐานชั่วคราวแล้ว เนื้อหาตรงกันทุกตาราง) · สำรองของ runner `backups\0006_store_compliance-2026-12-28T11-12-35-650Z.sql` | **สำเร็จ** — ผู้ใช้สั่ง "เริ่มเลย" ใน chat · Suspend → สำรอง → migrate → ปิด IP → ตั้ง `WEB_APP_DIR` กับ `PRIVACY_DEVELOPER_NAME` → Resume → Deploy a specific commit · ก่อน migrate ฐานมี 4 บัญชี และ `game_rounds` 0 แถว จึงไม่มีชื่อถูกล้าง · ตรวจเอง: `/api/health` ตอบ `854c1cd` · `/` `/lobby` `/admin` 200 และไฟล์เว็บตรงกับ commit · `/web-config.json` = `googleSignIn:false` · Logs ของรุ่นใหม่ไม่มี error · เล่นแกะดำบนเว็บจริงกับบอตจบรอบ โหลดหน้าใหม่กลางเกมกลับเข้าได้ · `/privacy` กับ `/account/delete` ตอบ 503 ตามคาด (ผู้ใช้เลือกขึ้นโดยยังไม่ใส่อีเมล) · **ยังไม่ยืนยัน**: มือถือจริง · Safari · ทายคำถามและบนหัวจบเกมบนเว็บจริง | สร้างและ push แล้ว |
| `v0.3.1` | `1bed717` (`1bed7173a17e424f2493b4114a79de0c330fbeaa`) | 2026-12-28 | Render free · Singapore · `futdiva-server` | ไม่มี | ไม่ต้องใช้ (ไม่มี migration) | **สำเร็จ** — ผู้ใช้สั่ง "ขึ้นเลย" ใน chat · แก้แถบ "ลำดับตา" หายหลังโหลดหน้าใหม่ (server ส่ง `turnOrder` ใน `rejoined` ช่วงใบ้และช่วงโหวต) · ก่อนปล่อย: server 86/86 รอบ · แอป 1174/1174 · lint/typecheck ผ่าน · ยังไม่ผ่านรอบ QA แยก · ตรวจเอง: `/api/health` ตอบ `1bed717` · ไฟล์เว็บตรงกับ commit · โหลดหน้าใหม่กลางเกมบนเว็บจริงแล้วลำดับตาเท่าเดิม · ถอยกลับ `v0.3.0` (`854c1cd`) ได้โดยไม่แตะฐาน | **ยังไม่ได้สร้าง** — รอผู้ใช้รัน |
| `v0.4.0` | `ba27cd4` (`ba27cd42829e8779eda1eee7cf2d1e38b8eb580d`) | 2026-12-31 | Render free · Singapore · `futdiva-server` | ไม่มี | ไม่ต้องใช้ (ไม่มี migration) | **สำเร็จ** — ผู้ใช้สั่ง "push แล้ว ขึ้นเลย" ใน chat · เกมใครคือใครแบบเล่นในวง เปิดเฉพาะเว็บ · deploy โค้ดก่อน แล้วตั้ง `GAME_MODE_WHOAMI=web` (Save and deploy) ตามลำดับใน §14.4 · ก่อนปล่อย: server 87 รอบผ่านครบ (2 รอบของ `admin-content-data` แก้เทสต์แล้วรันซ้ำผ่าน) · แอป 1153/1153 · lint/typecheck ผ่าน · ยังไม่ผ่านรอบ QA แยก · ตรวจเองบนเว็บจริงกับบอต 2 ตัว: เริ่ม · โหลดหน้าใหม่ · ดูชื่อตัวเอง · สุ่มรอบใหม่ · จบเกม ผ่าน · คำขอแบบแอปรุ่นเก่าถูกปฏิเสธ "โหมดนี้ยังไม่เปิด" · ก่อน deploy เว็บตอบ 429 พร้อมหน้าตรวจของ Cloudflare ให้เครื่องที่ใช้ตรวจ หลัง deploy ไม่เจออีก (ยังไม่รู้สาเหตุ) | สร้างแล้ว |
| `v0.5.0` | `07ca1c9` (`07ca1c9619564c440e00ab4a05dfbc2d8f91f053`) | 2026-12-31 | Render free · Singapore · `futdiva-server` | ไม่มี | ไม่ต้องใช้ (ไม่มี migration) | **สำเร็จ** — ผู้ใช้สั่ง "รันแล้ว ขึ้นเลย" ใน chat · ปุ่มดินสอแก้ชื่อที่โปรไฟล์ (guest ด้วย ตอนร้านปิด) · แก้ช่องพิมพ์คำใบ้ที่มองไม่เห็นตัวหนังสือบนเว็บ · ก่อนปล่อย: server 87 รอบ · แอป 1162/1162 · lint/typecheck ผ่าน · ยังไม่ผ่านรอบ QA แยก · ตรวจเองบนเว็บจริง: บอตเปลี่ยนชื่อ 2 ครั้งผ่าน API แล้วโหลดใหม่ยังอยู่ · หน้าโปรไฟล์เปิดช่องแก้และปฏิเสธชื่อสงวน (ไม่ได้บันทึกชื่อผ่านหน้าจอบนเว็บจริง — ลองบนเครื่องแล้ว) · พิมพ์คำใบ้เห็นตัวหนังสือ | ยังไม่ได้สร้าง — รอผู้ใช้รัน |

**ตารางความเข้ากันได้ server ↔ แอป**: ยังไม่มี (ยังไม่มีแอปที่ปล่อยจริง)

### 14.8 ความเสี่ยงที่เหลือ / ที่ยังไม่ยืนยัน

- **ไม่ได้กด Rollback หรือ Deploy a specific commit บน Render จริง** — ทุกอย่างใน §14.3 มาจากเอกสาร Render ที่อ่านวันนี้ · เอกสารอาจเปลี่ยน
- **แผน workspace ของคุณไม่ทราบ** → จำนวน build ที่ย้อนได้ (5/15/30) ยังไม่ยืนยัน · จริง ๆ ย้อนด้วยปุ่มได้ไม่เกิน 7 วันอยู่แล้ว (free web service)
- **ถอยข้าม migration ไม่ได้ด้วยโค้ดปัจจุบัน** (§14.4) — เป็นผลของด่าน MR-12 ที่ตั้งใจไว้ ไม่ใช่ข้อบกพร่อง แต่ต้องรู้ก่อนปล่อยเวอร์ชันแรกที่มี migration · ไม่ได้แก้
- **ตัวเก่าที่ live หลัง migrate ผ่านแต่ start ล้ม** อาจบูตไม่ขึ้นเมื่อถูกปลุก/รีสตาร์ต (อนุมาน ยังไม่ยืนยัน) · ถ้าเจอ ให้รีบ roll forward
- **ไฟล์สำรองมีข้อมูลผู้ใช้จริง** และอยู่ในเครื่องคุณเครื่องเดียว — เก็บให้ปลอดภัย (ไม่ใส่ git ไม่ส่งแชต)
- **กระบวนการสำรอง/คืนข้อมูลยังไม่เคยลองกับ Render จริง** — ลองวนรอบ dump → restore บนฐานชั่วคราวในเครื่องแล้ว 2026-12-27 (§15.9)
- **Blueprint Auto Sync เปิดอยู่** (ค่าตั้งต้น): การ push ที่แก้ `render.yaml` ทับค่าที่แก้ในหน้าเว็บได้ (เช่น `SEED_ON_BOOT`, `ipAllowList`) และ **อาจ redeploy** service (เอกสาร: "Render automatically redeploys any affected services … you can also disable this") ทั้งที่ตั้ง `autoDeployTrigger: "off"` — ไม่ได้ตรวจว่าสองค่านี้ทำงานร่วมกันอย่างไร · แนะนำตั้ง Auto Sync = No ที่ Settings ของ Blueprint ถ้าอยากควบคุมเอง · **แก้ 2026-12-27: สำหรับ v0.3.0 เป็นขั้นบังคับก่อน push** (§15.3 ก.2 · §15.8) เพราะ `render.yaml` ที่ยังไม่ commit มีการแก้อยู่แล้ว
- **`/api/health` ไม่บอกเวอร์ชัน** → ตรวจเวอร์ชันที่รันอยู่ได้จากหน้า Deploys ของ Render เท่านั้น (§14.2)
- ข้อค้างเดิมจาก §13.9 ยังอยู่ครบ (`TRUST_PROXY` ปิดแล้ว 2026-12-27 · `npm audit` 9 รายการรวม `proxy-addr` critical · `Unverified Behaviour` ยังไม่ได้แจ้งก่อน deploy)

## 15. ปล่อย v0.3.0 (F-18 ลบบัญชี/บล็อก/นโยบาย · รุ่นเว็บ · GR-6) — ปล่อยแล้ว 2026-12-28 (ผลอยู่ §14.7)

> เขียนโดย `devops` · วันที่ 2026-12-27 ตามที่ผู้ใช้ระบุ (ผ่าน session ประสานงาน) · **เตรียมเอกสารอย่างเดียว: ไม่ได้ deploy · ไม่ได้ migrate ฐานจริง · ไม่ได้แตะ Render** · agent ไม่รัน git · ซ้อมคำสั่งกับ PostgreSQL 17.4 ชั่วคราวบนเครื่อง (พอร์ต 54331, SSL เปิด ใบรับรองเซ็นเอง) ไม่แตะฐาน dev (5432) · ทุกคำสั่งที่ผู้ใช้รันเป็น PowerShell
> **โค้ด v0.3.0 (รวม `0006_store_compliance.sql`, `webApp.js`, `publicPages.js`) ยังไม่ได้ commit** ในเครื่องนี้ — ต้อง commit ก่อนถึงจะ deploy ได้ (Render ใช้เฉพาะที่ push)

### 15.0ก สิ่งที่เจอตอนปล่อยจริง 2026-12-28 (แก้ข้อความด้านล่างที่ไม่ตรง)

- **`pg_restore` ตรง ๆ จากไฟล์สำรองใช้ไม่ได้กับ PG ก่อน 17.12**: Render รัน PG 17.12 ซึ่งใส่ `ALTER COLUMN … SET (pg_attver=…)` ในไฟล์ (การแก้ CVE-2026-6460) เครื่องผู้ใช้เป็น 17.4 → `unrecognized parameter "pg_attver"` · ทางแก้: แปลงเป็น SQL ด้วย `pg_restore --file=…` ตัดเฉพาะบรรทัดนั้น แล้วกู้ด้วย `psql -f` ลง schema ที่ `DROP SCHEMA public CASCADE` แล้ว · กระทบ §14.5 ข้อ จ, §15.3 ข.5 และ §15.6 ข้อ 3
- **ไฟล์ที่ใช้กู้คืนจริง** = `backups\futdiva_before_v0.3.0-20261228-180727.sql` (ตัดแล้ว ซ้อมกู้แล้วบน PG 17.4 · ยังไม่ได้ลองกู้ทับฐานบน Render) → ใน §15.6 ข้อ 3 ใช้ `psql --dbname=$env:RENDER_DB_URL -v ON_ERROR_STOP=1 -f <ไฟล์ .sql>` แทน `pg_restore`
- §15.3 ข.3–ข.9 รวมเป็นสคริปต์ `backups\release-v0.3.0.ps1` (ไม่อยู่ใน git) · รับ URL แบบไม่แสดงบนจอ · หยุดเองเมื่อผลไม่ตรง · ต้องพิมพ์ YES ก่อน migrate
- `?sslmode=require` ต่อ Render จาก Node ได้เลย ไม่ต้องใช้ `uselibpqcompat`
- **ลบ IP ใน Networking ต้องพิมพ์ `block all internet traffic to PostgreSQL` ยืนยัน** กด Save เฉย ๆ ยังไม่บันทึก → โหลดหน้าใหม่แล้วต้องเห็น "All internet traffic is blocked"
- ตอน Suspend ไม่มีปุ่ม Manual Deploy ต้อง Resume ก่อน · รุ่นเก่าถูกด่าน migration ปฏิเสธจริง (ฐานมี 0006) แล้วค่อย deploy commit ใหม่ · Render บันทึก env ขณะ Suspend ได้โดยไม่ deploy

### 15.0 อ่านข้อนี้ข้อเดียวก็พอ

1. **เลข `v0.3.0`** = MINOR ตาม §14.1 (มี migration ใหม่) · `package.json` ของ root/server **ไม่เปลี่ยน** จาก `v0.2.1` → `buildCommand` เดิมใช้ได้ (ไม่ต้องแก้ build ของ server)
2. **`0006` ย้อนไม่ได้** (ล้างชื่อผู้เล่นใน `game_rounds` ถาวร) และ **server ใหม่กับฐานเก่า / server เก่ากับฐานใหม่ ไม่บูตทั้งสองทาง** (MR-12) → ต้องทำตามลำดับ **หยุดตัวเก่า → สำรอง → migrate เอง → deploy ตัวใหม่** (§15.3) · Render รัน 0006 เองไม่ได้ (start command ไม่มีธง) deploy ที่ข้ามขั้น migrate จะล้ม exit 3 และตัวเก่ายังรับงานต่อ
3. **ใน PowerShell อย่าใช้ `npm run … -- --flag`** — PowerShell กลืน `--` ทำให้ npm กินธงไปเอง · ลองแล้ว: `npm run reports:purge-context -- --dry-run` เรียกสคริปต์ **โดยไม่มี `--dry-run`** (หมายถึงรันจริง = ล้างข้อความรายงานจริงถ้าต่อฐานได้) · `npm run db:migrate -- --allow-irreversible …` ธงหาย → ใช้ **`node server\scripts\…` ตรง ๆ** ตามที่เขียนในข้างล่างเสมอ
4. สิ่งที่ผู้ใช้ต้องตัดสินใจ/ให้มาก่อน: §15.1
5. ถ้าพัง: คืนไฟล์สำรอง (§15.6) — **โค้ดเก่าไม่ถอยข้าม 0006 ได้** · ไฟล์สำรองมีชื่อผู้เล่นจริง

### 15.1 ผู้ใช้ต้องตัดสินใจ / ให้ค่า ก่อนวันปล่อย

| # | เรื่อง | ตัวเลือก (★ = คำแนะนำของ `devops`) |
|---|---|---|
| 1 | **ชื่อผู้พัฒนา + อีเมลติดต่อ** (`PRIVACY_DEVELOPER_NAME`, `PRIVACY_CONTACT_EMAIL`) | ค่าจริงจากผู้ใช้เท่านั้น (agent ไม่เดา) · **ไม่มี = deploy ผ่านและเกมเล่นได้ แต่ `/privacy` กับ `/account/delete` ตอบ 503** (ลองบูตจริงแล้ว) → ส่งสโตร์ไม่ได้ |
| 2 | **build เว็บ** (§15.4) | ★ **C** build ที่เครื่องผู้ใช้แล้ว commit `mobile/dist` · A build บน Render (ไม่แนะนำ: สคริปต์ build รันข้างความลับ production) · B Static Site แยก (ไม่แนะนำ: เว็บต้อง same-origin) |
| 3 | **ไฟล์สำรอง** (มีชื่อผู้เล่นจริง) | ★ เก็บในเครื่องผู้ใช้อย่างเดียว ไม่ commit/ไม่ส่งแชต · ลบเมื่อ v0.3.0 นิ่งแล้ว (เสนอ 7 วัน — ผู้ใช้กำหนดเอง) เพราะเป้าหมายของ 0006 คือไม่เหลือชื่อ |
| 4 | **เวลาปล่อย** | ช่วงไม่มีคนเล่น (ห้องในหน่วยความจำหายหมด) · ใช้เวลาราว 20–30 นาทีถ้าไม่ติดปัญหา (ประมาณ — ไม่ได้จับเวลากับ Render จริง) |
| 5 | **ตั้ง Auto Sync = No** ที่ Blueprint (§15.3 ข้อ 2) | ★ ตั้ง — ไม่งั้น push ที่แก้ `render.yaml` (มีอยู่แล้ว: `TRUST_PROXY` 1→2) อาจ redeploy ก่อนถึงเวลา |
| 6 | **Google บนเว็บ** (§15.5) | เปิด/ยังไม่เปิด `WEB_GOOGLE_SIGNIN` — เปิดได้หลังเพิ่ม origin ที่ Google Cloud แล้วเท่านั้น |
| 7 | **ฐานฟรีหมดอายุ ~2027-01-21** (§14.5) | ตัดสินใจย้ายแผน/สร้างใหม่ก่อนวันนั้น — เกี่ยวกับ v0.3.0 เพราะไฟล์สำรองคือสำรองเดียวที่มี |

### 15.2 ตัวแปร env ทั้งหมดที่เพิ่มใน v0.3.0 (ชื่อเท่านั้น — ค่าลับไม่อยู่ในไฟล์/แชต)

**ไม่มีตัวไหนบังคับใน production** (`FATAL_IN_PRODUCTION` ชุดเดิมเท่าเดิม → deploy ไม่ล้มเพราะขาด env) · ตั้งที่ Render → `futdiva-server` → Environment (ตัวที่ `render.yaml` ไม่ประกาศ Blueprint จะไม่ลบ/ทับ)

| ตัวแปร | ต้องมีก่อน deploy? | หมายเหตุ |
|---|---|---|
| `PRIVACY_DEVELOPER_NAME`, `PRIVACY_CONTACT_EMAIL` | ไม่ (แต่ขาด = `/privacy`+`/account/delete` 503) | ค่าจากผู้ใช้ · ไม่ใช่ความลับ |
| `WEB_APP_DIR` | ไม่ | ค่า `mobile/dist` (อยู่ใน `render.yaml` แล้ว) · ไม่ตั้ง/ไม่มี `index.html` = server ทำงานเหมือนเดิม ไม่เปิดเว็บ |
| `WEB_GOOGLE_SIGNIN` | ไม่ | **ไม่ประกาศใน `render.yaml` โดยเจตนา** (ประกาศ = Blueprint ทับค่าที่ตั้งในหน้าเว็บทุกครั้งที่ sync) · ตั้ง `true` ที่หน้า Environment เมื่อพร้อม (§15.5) |
| `GOOGLE_WEB_CLIENT_ID` | ไม่ | ปุ่ม Google บนหน้า `/account/delete` · ต้องอยู่ใน `GOOGLE_CLIENT_IDS` ด้วย · ไม่ตั้ง = หน้านั้นบอกให้ลบจากในแอปหรืออีเมลหาผู้พัฒนา |
| `APPLE_SERVICES_ID`, `APPLE_WEB_REDIRECT_URI`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, **`APPLE_PRIVATE_KEY`** (ความลับ — ไฟล์ .p8) | ไม่ | ใช้ลบบัญชี Apple · ยังไม่มีบัญชี Apple Developer ก็ปล่อยว่าง · ค่า `.p8` ใส่หน้า Environment เท่านั้น (บรรทัดเดียว ใช้ `\n`) |
| `PUBLIC_URL` | ไม่ | ใช้ตั้งค่า redirect ของ Apple และ SSV ของโฆษณา — ยังไม่ใช้ใน POC |
| `SOCKET_MAX_CONNECTIONS_PER_IP` (150) · `GUEST_CREATE_LIMIT_PER_HOUR` (100) · `REPORT_LIMIT_PER_REPORTER` (3) · `REPORT_CONTEXT_RETENTION_DAYS` (90) | ไม่ | มีค่าตั้งต้น ไม่ต้องตั้ง · **`SOCKET_MAX_CONNECTIONS_PER_IP` ขึ้นกับ `TRUST_PROXY=2` ที่ถูกต้อง** (นับต่อ IP — ถ้านับผิดชั้น ทุกคนใช้โควตาร่วม) |
| `RELEASE_MODE` (`beta`) · `GAME_MODE_WHOAMI` (`auto`) | ไม่ | ไม่เปลี่ยน |

### 15.3 ลำดับขั้นตอน (ผู้ใช้ทำเอง ทีละข้อ)

**ก. ก่อนวันปล่อย — ไม่กระทบตัวที่เปิดอยู่**
1. ตัดสินใจตาม §15.1 · เอาอีเมล/ชื่อผู้พัฒนามาให้พร้อม
2. Render → Blueprint ของโปรเจกต์ → Settings → **Auto Sync = No** (ทำ **ก่อน** push ทุกครั้ง)
3. build เว็บ (ตัวเลือก C — §15.4): ตรวจ/แก้โค้ดให้เสร็จก่อน แล้ว
   ```powershell
   npm run export:web -w mobile
   ```
4. คุณ commit + push ขึ้น `main` (agent ไม่รัน git) — รวม `mobile/dist` ด้วย: `git add -f -A mobile/dist` (`-f` เพราะ `.gitignore` ข้อ 36 ละเว้น `mobile/dist/` · ไม่ต้องแก้ `.gitignore`) · ถ้า Auto Sync ปิดและ `autoDeployTrigger: "off"` การ push ไม่ทำให้เกิด deploy
5. ตรวจว่าไม่มีไฟล์ migration นอกจาก 0006: `git diff --name-only v0.2.1 HEAD -- server/src/db/migrations` ต้องได้ `0006_store_compliance.sql` ไฟล์เดียว

**ข. วันปล่อย — หยุด → สำรอง → migrate** (เปิด PowerShell หน้าต่างใหม่หน้าต่างเดียวตลอด — ตัวแปรอยู่เฉพาะหน้าต่างนี้)
1. **หยุดตัวเก่า**: Render → `futdiva-server` → Settings → **Suspend** (กันตัวเก่าเขียนชื่อผู้เล่นลง `game_rounds` ระหว่าง/หลัง 0006 — review #149) · แผนฟรีที่หลับอยู่ **ไม่ใช่การหยุด** (มีคนเข้าก็ตื่นแล้วเขียนต่อ)
2. เปิด IP เครื่องคุณที่ `futdiva-db` → Info → Networking และคัดลอก External Database URL (§14.5 ข้อ ก — **ห้ามวาง URL/รหัสในแชตหรือไฟล์**)
3. ตั้งตัวแปร (รหัสอยู่แค่ในหน้าต่างนี้ — `Read-Host` ไม่เก็บใน history):
   ```powershell
   $env:RENDER_DB_URL = Read-Host "วาง External Database URL แล้วกด Enter"
   ```
4. **สำรองด้วย `pg_dump`** (รูปแบบ custom — ตรงกับ §14.5 ข้อ ข):
   ```powershell
   $pg = "C:\Program Files\PostgreSQL\17\bin"
   ```
   ```powershell
   $out = "C:\football-blacksheep\backups\futdiva_before_v0.3.0.dump"
   ```
   ```powershell
   & "$pg\pg_dump.exe" --dbname=$env:RENDER_DB_URL -n public --no-owner --no-privileges --format=custom --file=$out
   ```
5. **ตรวจว่าไฟล์คืนค่าได้จริง** (ข้ามไม่ได้ — ไฟล์ที่ list ได้ ≠ ไฟล์ที่กู้ได้): กู้ลงฐานชั่วคราวในเครื่องคุณแล้วนับแถวเทียบกับฐานจริง (ซ้อมแล้ว: นับตรงกัน)
   ```powershell
   & "$pg\createdb.exe" -U postgres futdiva_restore_check
   ```
   ```powershell
   & "$pg\pg_restore.exe" --dbname=postgresql://postgres@localhost:5432/futdiva_restore_check --clean --if-exists --no-owner --no-privileges $out
   ```
   ```powershell
   $q = "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM game_rounds) AS rounds, (SELECT count(*) FROM player_reports) AS reports, (SELECT count(*) FROM schema_migrations) AS migrations"
   ```
   ```powershell
   & "$pg\psql.exe" --dbname=$env:RENDER_DB_URL -tA -c $q
   ```
   ```powershell
   & "$pg\psql.exe" --dbname=postgresql://postgres@localhost:5432/futdiva_restore_check -tA -c $q
   ```
   ```powershell
   & "$pg\dropdb.exe" -U postgres futdiva_restore_check
   ```
   สองบรรทัดนับต้องเท่ากัน (`migrations` = 5) · ถ้า `pg_restore` พิมพ์ `schema "public" already exists` และ exit 1 แปลว่าลืม `--clean --if-exists` · ถ้าไม่เท่า/ error = **หยุด ไม่ migrate** (ชื่อผู้ใช้/รหัสผ่านของ PG ในเครื่องแก้ตามจริง — ถามรหัสเมื่อต้องใช้)
6. **ดูก่อนว่ารุ่นใหม่จะล้างข้อความรายงานกี่แถว** (รุ่นใหม่ล้างเองตอนบูต — ย้อนไม่ได้ และไม่มีการ dump ก่อน) · ตั้ง URL สำหรับสคริปต์ Node (ต้องมี `sslmode` — ลองแบบเข้มก่อน):
   ```powershell
   $env:DATABASE_URL = $env:RENDER_DB_URL + "?sslmode=require"
   ```
   ```powershell
   node server\scripts\reports-purge-context.js --dry-run
   ```
   ต้องได้บรรทัด `[dry-run] … จะล้างข้อความ N แถว (ไม่ลบแถว) · ยังไม่ได้เขียนอะไร` (ซ้อมแล้ว: ไม่มีธง = ไม่มีบรรทัด `[dry-run]` ห้ามรัน) · **แจ้ง N ให้ผู้ใช้ตัดสินใจ** (ถ้ายังไม่อยากล้าง: ตั้ง `REPORT_CONTEXT_RETENTION_DAYS` เป็นเลขใหญ่ขึ้นก่อน deploy — ตั้งผิดรูป = ไม่ล้างอะไร) · ถ้าได้ error ใบรับรอง (`self-signed`, `unable to verify`) ให้เปลี่ยนเป็น `"?sslmode=require&uselibpqcompat=true"` (ยังเข้ารหัส แต่ไม่ตรวจใบรับรองฝั่ง Node) แล้วรันซ้ำ — **ยังไม่ได้ลองกับ Render จริง** (ลองแล้วกับใบรับรองเซ็นเอง: แบบเข้มล้มตามคาด, แบบ `uselibpqcompat` ผ่าน)
7. **ซ้อม migrate** (ไม่เขียนอะไร): 
   ```powershell
   node server\scripts\db-migrate.js --dry-run
   ```
   ต้อง **ปฏิเสธ exit 3** ระบุ `--allow-irreversible 0006_store_compliance` + `--confirm-production` (นี่คือด่านทำงานถูก) · แล้ว
   ```powershell
   node server\scripts\db-migrate.js --dry-run --allow-irreversible 0006_store_compliance --confirm-production
   ```
   ต้องจบด้วย `[dry-run] จะรัน 1 ไฟล์ … ไม่ได้เขียนอะไรลงฐาน` โดยค้างแค่ `0006_store_compliance` (ถ้ามีไฟล์อื่นค้างด้วย หยุด)
8. **migrate จริง**:
   ```powershell
   node server\scripts\db-migrate.js --allow-irreversible 0006_store_compliance --confirm-production
   ```
   runner ทำ `pg_dump` ของมันเองก่อน (ไฟล์ SQL ที่ `backups\0006_store_compliance-<เวลา>.sql` · ตรวจขนาด/หัวไฟล์ให้) แล้วรัน 0006 ในทรานแซกชันเดียว · ล้ม = ฐานไม่เปลี่ยน
9. **ตรวจ** — ต้องได้ `0` และเห็น `0006_store_compliance`:
    ```powershell
    & "$pg\psql.exe" --dbname=$env:RENDER_DB_URL -tA -c "SELECT count(*) FROM game_rounds WHERE blacksheep_nickname IS NOT NULL OR eliminated_nickname IS NOT NULL"
    ```
    ```powershell
    & "$pg\psql.exe" --dbname=$env:RENDER_DB_URL -tA -c "SELECT id FROM schema_migrations ORDER BY id DESC LIMIT 2"
    ```
    ถ้านับได้มากกว่า 0 (ตัวเก่าเขียนก่อนถูกหยุด): รันซ้ำเฉพาะคำสั่งล้าง (เป็นคำสั่งเดียวกับที่ 0006 ทำ): `UPDATE game_rounds SET blacksheep_nickname = NULL, eliminated_nickname = NULL` ผ่าน `psql -c` แล้วนับใหม่
10. **เก็บกวาด**: ลบบล็อก IP ที่ `futdiva-db` (Info → Networking) · `Remove-Item Env:RENDER_DB_URL, Env:DATABASE_URL` · จัดการไฟล์ใน `backups\` ตามที่ตัดสินใจ (§15.1 ข้อ 3)

**ค. deploy ตัวใหม่**
1. ตั้ง env ที่ Render → `futdiva-server` → Environment: `PRIVACY_DEVELOPER_NAME` · `PRIVACY_CONTACT_EMAIL` · `WEB_APP_DIR=mobile/dist` (ตรงกับ `render.yaml`) · (ถ้าพร้อมแล้ว §15.5: `WEB_GOOGLE_SIGNIN=true`) · ถ้า Render ให้เลือก "บันทึกอย่างเดียว" เลือกอันนั้น — ถ้าบันทึกแล้ว deploy เลยก็ไม่เป็นไร เพราะฐานผ่าน 0006 แล้ว (ตัวใหม่บูตได้)
2. tag + push (§14.2 ข้อ 5): `git tag -a v0.3.0 -m "…"` → `git push origin v0.3.0` → `git rev-list -n 1 v0.3.0` จด SHA
3. Render → Manual Deploy → **Deploy a specific commit** → SHA ข้อ 2 → Deploy · ถ้าปุ่มใช้ไม่ได้เพราะ service ยัง Suspend อยู่ ให้ **Resume** ก่อน (Resume จะเริ่ม deploy เก่าซึ่ง **ไม่บูต** หลัง 0006 — ปกติ ไม่มีผล) แล้วค่อยกด deploy ข้อนี้ · **พฤติกรรม Suspend/Resume/Manual Deploy บนบริการที่ Suspend ไม่ได้ลองและหาเอกสารไม่พบ** — ถ้าสั่งไม่ได้ ให้บอก `devops` พร้อมข้อความที่เห็น
4. **ตรวจหลัง deploy** (§15.7) → บันทึกแถวใหม่ใน §14.7

### 15.4 build รุ่นเว็บ (`mobile/dist`) — เทียบทางเลือก

ข้อเท็จจริงที่ลองจริง (Windows, Node 22.14.0, สำเนาสะอาดจากไฟล์ที่ track ใน git 666 ไฟล์): `npm ci --ignore-scripts` 1,575 แพ็กเกจ **160 วินาที** · `npm run export:web -w mobile` **79 วินาที** · ผล **3.0 MB, 106 ไฟล์** · ไม่ต้องมีโฟลเดอร์ `mobile/design/` (ละเว้นใน git) ไม่ต้องรัน install script · **build สองรอบจากโค้ดเดียวกันได้ไฟล์เหมือนกันทุกไบต์** (เทียบแฮชแล้ว) · `mobile/dist` ที่ค้างอยู่ในเครื่องตอนนี้ **ชื่อไฟล์ไม่ตรงกับ build สะอาด** (เก่าหรือสร้างจากโค้ดคนละช่วง) → build ใหม่ก่อน commit เสมอ

| | วิธี | ข้อดี | ข้อเสีย |
|---|---|---|---|
| ★ **C** | build ที่เครื่องผู้ใช้ → `git add -f -A mobile/dist` → commit/push → Render เสิร์ฟจาก repo | ไม่มี package ของ build รันข้างความลับ production · Render ไม่ต้อง build เพิ่ม (ไม่กิน pipeline minutes) · ผูก tag เดียวกัน ถอยได้พร้อมกัน · build ซ้ำได้ผลเดิม | ต้องจำ build ก่อนปล่อยทุกครั้งที่แก้ `mobile/` (ลืม = เว็บเก่า) · repo โตราว 3 MB ต่อรุ่นที่ไฟล์เปลี่ยน · commit ไฟล์ที่สร้างอัตโนมัติ |
| A | ต่อ build บน service เดิม: `buildCommand` เป็น `npm ci --ignore-scripts && npm run export:web -w mobile` | เว็บตรงกับโค้ดเสมอ | **ตัวแปรลับ production (`JWT_SECRET`, `ADMIN_KEY`, `DATABASE_URL`, `APPLE_NONCE_SECRET`) มองเห็นได้ใน build** ข้างแพ็กเกจกว่า 1,500 ตัว (Metro/Babel รันโค้ดของแพ็กเกจ) — `--ignore-scripts` กันเฉพาะ install script ไม่กัน build · ใช้เวลา ~4–5 นาทีต่อ deploy ในโควตา 500 pipeline-minutes/เดือน (ตัวเลขเครื่องผม ไม่ใช่ Render) · ต้องเลิก `--omit=dev` ที่ลดขนาดไว้ |
| B | Static Site แยกบน Render | แยกความลับสนิท · ฟรี | เว็บเรียก API/socket ที่ origin เดียวกันโดยออกแบบ · rewrite ไป URL ภายนอกทำได้ตามเอกสาร แต่ **ไม่พบข้อความรองรับ WebSocket** → ไม่ลอง ไม่แนะนำ · ต้องแก้โค้ดให้ชี้ origin ข้าม (งานโค้ด) |
| D | GitHub Actions build แล้วดาวน์โหลดมา commit | runner ไม่มีความลับ production | ตั้งค่าเพิ่ม · ยังไม่ได้ลอง · ได้ไฟล์ที่ต้อง commit อยู่ดี (ไม่ต่างจาก C มาก) |

**คำแนะนำ = C**: ความเสี่ยงหลักที่ security กังวลหายไป และรุ่นเว็บใน POC เปลี่ยนไม่บ่อย · เงื่อนไข: ใส่ขั้น `npm run export:web -w mobile` ในรายการก่อน push (§15.3 ก.3) และถ้าอยากไม่ลืม ให้ `qa-engineer` เทียบ `mobile/dist` กับ build ใหม่ในรอบตรวจรุ่น (ยังไม่มีสคริปต์ตรวจ)

ตัวแปร build ของเว็บ: มาจากโปรไฟล์ `preview` ใน `mobile/eas.json` (`APP_ENV`, `API_BASE_URL`, `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID` — เป็น ID สาธารณะ ไม่มีความลับ) · **`API_BASE_URL` ไม่มีผลบนเว็บ** (เว็บเรียก origin ที่เปิดหน้าอยู่) · ไม่ต้องตั้งอะไรเพิ่มบนเครื่องผู้ใช้ · **ไม่ได้ลองเปิดเว็บที่ build นี้บนเบราว์เซอร์จริง** — ลองแค่ server ที่ผมบูตเสิร์ฟ `/` ได้ 200 และ path ที่ไม่มีไฟล์คืน `index.html` (SPA) · ข้อควรรู้: server ตั้ง CSP ให้หน้าเว็บเอง (script จาก origin ตัวเองเท่านั้น)

### 15.5 Google บนเว็บ (`WEB_GOOGLE_SIGNIN`) — ทำหลังเว็บขึ้นแล้ว ไม่บังคับ

1. Google Cloud Console → APIs & Services → Credentials → OAuth client ชนิด **Web application** (ตัวเดียวกับ `GOOGLE_WEB_CLIENT_ID`) → **Authorized JavaScript origins** → เพิ่ม `https://<โดเมนของ futdiva-server>` (scheme + host เท่านั้น ไม่มี path/เครื่องหมาย `/` ท้าย) — ตามเอกสาร Google Identity Services · ไม่ต้องเพิ่ม redirect URI (ใช้ callback ฝั่ง JavaScript) · Google อาจใช้เวลาสักพักก่อนมีผล (ไม่ได้ตรวจจำนวนนาที)
2. ที่ Render → Environment ตั้ง `WEB_GOOGLE_SIGNIN=true` → deploy/รีสตาร์ต
3. ตรวจ: `https://<โดเมน>/web-config.json` ต้องได้ `{"googleSignIn":true}` (ปิดอยู่ = `false`) → เปิดหน้าเว็บ เห็นปุ่ม Google ของ Google เอง และกดแล้วเข้าได้
4. ไม่มี Apple บนเว็บ (ตามที่ออกแบบ) · ไม่ตั้ง/ยังไม่เพิ่ม origin = ไม่มีปุ่ม (เว็บใช้แบบ guest ได้)
5. ข้อควรรู้: ตั้ง `WEB_GOOGLE_SIGNIN=true` ผ่อน CSP ให้ `accounts.google.com` เท่านั้น — เปิดเมื่อจะใช้จริง

### 15.6 ถ้าพัง — ทางถอยจริง (หลังข้าม 0006 แล้ว)

| อาการ | ทำอะไร |
|---|---|
| deploy ใหม่ล้ม **ก่อน** migrate (ลำดับผิด) | ตัวเก่ายังรับงานอยู่ (ถ้าไม่ได้ Suspend) · ทำตามข้อ ข–ค ต่อ · ระหว่างนี้ตัวเก่าเขียนชื่อต่อ → ตรวจ/ล้างตามข้อ ข.9 |
| migrate **ล้มกลางทาง** | ฐานไม่เปลี่ยน (ไฟล์เดียวในทรานแซกชันเดียว) · ตัวเก่ายัง Resume ได้ · อ่านข้อความ error ส่งให้ทีม |
| deploy ใหม่ล้ม **หลัง** migrate | **ถอยโค้ดไม่ได้** (โค้ดเก่าเจอ 0006 ที่ไม่มีไฟล์ → ไม่บูต · ซ้อมแล้ว: `schema_migrations มี id "0006_store_compliance" แต่ไม่มีไฟล์ …`) → ทางเลือก **(1) ไปข้างหน้า**: แก้แล้ว deploy `v0.3.1` (ปกติเร็วสุด ไม่เสียข้อมูล) · **(2) คืนไฟล์สำรอง** ด้านล่าง |
| ปล่อยแล้วพบว่าข้อมูลผิด | (2) เท่านั้น — ข้อมูลหลังเวลาสำรอง **หายหมด** และชื่อผู้เล่นใน `game_rounds` **กลับมา** (ต้อง migrate 0006 ซ้ำเมื่อ roll forward) |

**คืนไฟล์สำรอง** (ทำลายข้อมูลปัจจุบัน — ซ้อมแล้วบนฐานชั่วคราว: `schema_migrations` กลับเป็น 0001–0005, โค้ดเก่าเห็นฐานตรงกับตัวเอง, ตาราง `user_blocks`/`account_deletion_requests` และคอลัมน์ `deletion_*` หายไป): **`pg_restore --clean --if-exists` เฉย ๆ ใช้ไม่ได้หลัง 0006** (ลบ `users` ไม่ได้เพราะตารางใหม่อ้างอิงอยู่) ต้องล้าง schema ก่อน:
1. Suspend service · เปิด IP ให้เครื่อง · ตั้ง `$env:RENDER_DB_URL` (เหมือน §15.3 ข ข้อ 1–3)
2. ล้าง: `& "$pg\psql.exe" --dbname=$env:RENDER_DB_URL -v ON_ERROR_STOP=1 -c "DROP SCHEMA IF EXISTS public CASCADE"` — **ไม่ได้ลองกับ Render** (ฐานบน Render เป็นของผู้ใช้ `futdiva` ซึ่งน่าจะเป็นเจ้าของ schema แต่ยังไม่ยืนยัน · ถ้าล้ม ให้หยุดแล้วบอกทีม ห้ามลบทีละตารางเอง)
3. คืน: `& "$pg\pg_restore.exe" --dbname=$env:RENDER_DB_URL --no-owner --no-privileges $out` (ไม่ใส่ `--clean` เพราะ schema ว่างแล้ว) → ตรวจ `SELECT id FROM schema_migrations ORDER BY id` ต้องจบที่ `0005_…`
4. ปิด IP → Resume/Deploy commit ของ **`v0.2.1`** (`5bf9b53`) → ตรวจ §14.2 ข้อ 7 · ไฟล์ `.sql` ที่ runner ทำเอง (`backups\0006_…sql`) เป็นสำรองที่สองในรูปแบบ SQL ธรรมดา (กู้ด้วย `psql -f` ลงฐานว่าง — ไม่ได้ซ้อม)

### 15.7 รายการตรวจหลัง deploy (ผู้ใช้ติ๊ก · ซ้อมบนเครื่องแล้วทุกข้อที่มีเครื่องหมาย ◆)

| ☐ | ตรวจ | ต้องเห็น |
|---|---|---|
| ☐ | **Logs** ของ service | ◆ `สถานะฐาน: tracked` · `ไม่มีไฟล์ค้าง` (ไม่มี error/`ปฏิเสธทั้งชุด`) · `NODE_ENV=production` · `RELEASE_MODE=beta` · `เกมแกะดำฟุตบอล กำลังทำงาน` · ถ้ายังไม่ตั้ง PRIVACY_*: `WARN /privacy: ยังไม่ได้ตั้ง …` · `report_text_purged <N>` (N ตรงกับ dry-run ข้อ ข.6 — ล้างตอนบูต) |
| ☐ | `GET /api/health` | ◆ `{"status":"ok",…,"commit":"<7 ตัวแรกของ SHA ที่ deploy>"}` |
| ☐ | `/admin` | ◆ 200 (หน้าแอดมิน · ใช้ `ADMIN_KEY` เข้า) |
| ☐ | `/privacy` และ `/account/delete` | ◆ 200 เมื่อตั้งทั้งสองค่าแล้ว (503 = ยังไม่ตั้ง) · อ่านข้อความแล้วชื่อ/อีเมลถูก |
| ☐ | เว็บ `/` | ◆ 200 ได้หน้าแอป · `/web-config.json` ◆ `{"googleSignIn":false}` (หรือ `true` ถ้าเปิดตาม §15.5) · path อื่น เช่น `/lobby` ได้หน้าแอปเดิม · **เปิดเว็บบนเบราว์เซอร์จริงแล้วเล่น guest ได้** (ยังไม่ได้ลองจริง) |
| ☐ | WebSocket / เล่นจริงจากมือถือ | เข้าห้องได้ · ผู้ไม่มี token ถูกปฏิเสธ (เหมือน v0.2.1) |
| ☐ | **`TRUST_PROXY=2` ไม่เปลี่ยน** | รีเฟรชจากเน็ตมือถือแล้วโควตาของเครื่องอื่นไม่ลด (วิธีเดียวกับที่ใช้ยืนยันวันที่ 2026-12-27) — สำคัญขึ้นเพราะ `SOCKET_MAX_CONNECTIONS_PER_IP` นับตาม IP |
| ☐ | ฐาน | ◆ `game_rounds` ไม่มีชื่อ (นับ = 0) · `schema_migrations` มี 0001–0006 |
| ☐ | หลังเสร็จ | ลบบล็อก IP ของ `futdiva-db` แล้ว · บันทึกแถวใน §14.7 · ลบไฟล์สำรองตามที่กำหนด |

### 15.8 ลำดับสลับกันเกิดอะไร + push มีผลอะไร (ตรวจจากโค้ด runner/ด่านบูต)

- **deploy ตัวใหม่ก่อน migrate** → `db-migrate` ใน start command ล้ม exit 3 ("ต้องมี `--allow-irreversible …`") → deploy ล้ม ตัวเก่ายังรับงาน (ไม่เสียหาย) แต่ **ตัวเก่ายังเขียนชื่อผู้เล่นลง `game_rounds` ต่อ** (ข้อดีของข้อ ข.1 คือตัดปัญหานี้)
- **migrate ก่อนหยุดตัวเก่า** → ตัวเก่าที่ **วิ่งอยู่แล้ว** ไม่ตายทันที (ด่านตรวจตอนบูต) แต่เขียนชื่อต่อ (#149) และ **เมื่อถูกปลุก/รีสตาร์ต (แผนฟรีหลับทุก 15 นาที) จะไม่บูต** (exit 1) → เว็บ/แอปล่มจนกว่าจะ deploy ตัวใหม่ → **ห้ามทิ้งช่องว่างนี้**
- **push `main`**: `autoDeployTrigger: "off"` → การ push โค้ดอย่างเดียวไม่ deploy (อนุมานจากเอกสาร Render — ไม่ได้ลองจริง) · **แต่ push ที่แก้ `render.yaml` ทำให้ Blueprint sync** ("Each push … that modifies your Blueprint file triggers a deploy of any added or modified resources" — เอกสาร Render ตรวจ 2026-12-27) · push นี้ **จะแก้ `render.yaml` แน่นอน** (`TRUST_PROXY` `"1"`→`"2"` ที่ยังไม่ commit + `WEB_APP_DIR` ใหม่) → ถ้า Auto Sync เปิดอยู่ อาจ deploy ตัวใหม่ทันที ซึ่งจะล้มที่ migrate (exit 3) เพราะ 0006 ยังไม่รัน — **ไม่พัง แต่สับสน** · จึงให้ตั้ง **Auto Sync = No ก่อน push** (§15.3 ก.2) · ไม่ทราบว่า Render ตัดสิน "modified" เทียบกับ yaml เดิมหรือกับค่าที่ตั้งสดในหน้าเว็บ (ผู้ใช้ตั้ง `TRUST_PROXY=2` ในหน้าเว็บไปแล้ว)
- หลัง v0.3.0 นิ่ง จะเปิด Auto Sync กลับหรือไม่ = ผู้ใช้ (ถ้าเปิด การ push `render.yaml` ครั้งถัดไปอาจ deploy เอง — §14.8)

### 15.9 ซ้อมอะไรไปแล้ว / ยังไม่ได้ซ้อม

| ซ้อมกับฐานชั่วคราว (PG 17.4 · SSL เปิด · ฐานสร้างด้วย 0001–0005 + ข้อมูลจำลอง: 2 ผู้ใช้ · 2 รอบเกมมีชื่อ · 3 รายงานอายุ 120/91/3 วัน) | ผล |
|---|---|
| `reports-purge-context.js --dry-run` | บอก 2 แถว (เก่ากว่า 90 วัน) · ไม่เขียน · `sslmode=require` อย่างเดียวล้มกับใบรับรองเซ็นเอง, `&uselibpqcompat=true` ผ่าน |
| `db-migrate.js` ไม่ใส่ธง / ใส่ธงเดียว | ปฏิเสธ exit 3 ทั้งคู่ ไม่เขียน |
| `--dry-run` ครบสองธง | `จะรัน 1 ไฟล์` ไม่เขียน (ตาราง `schema_migrations` ยัง 5) |
| รันจริงครบสองธง | exit 0 · runner dump ให้เอง (54 KB) · ชื่อใน `game_rounds` = 0 · ตารางอื่นนับเท่าเดิม · รันซ้ำ = `ไม่มีไฟล์ค้าง` |
| `pg_dump` custom → `pg_restore --list` → กู้ลงฐานอื่น | นับแถวตรงกับต้นทาง · ต้องมี `--clean --if-exists` |
| คืนไฟล์สำรองทับฐานหลัง 0006 | `--clean` เฉย ๆ **ล้ม**; `DROP SCHEMA public CASCADE` + `pg_restore` ผ่าน → `schema_migrations` กลับเป็น 5 · โค้ดเก่าตรวจฐานแล้วไม่มีปัญหา · หลัง 0006 โค้ดเก่าถูกปฏิเสธ (ตามข้อ 15.6) |
| บูต server จริง `NODE_ENV=production` กับฐานหลัง 0006 + `mobile/dist` ที่ build สะอาด | ดูตารางข้อ 15.7 ที่มี ◆ · ล้างข้อความรายงาน 2 แถวตอนบูต |
| build เว็บจากสำเนาสะอาด | §15.4 |
| **ไม่ได้ซ้อม** | Render จริง (Suspend/Resume/Manual Deploy บนบริการที่ Suspend · SSL ของ External URL · สิทธิ์ `DROP SCHEMA` · เวลาจริง) · เปิดเว็บบนเบราว์เซอร์/มือถือจริง · Google Sign-In บนเว็บ · Blueprint Auto Sync ว่า deploy ตอน push หรือไม่ · build ด้วย GitHub Actions (D) · `pg_dump` ขนาดฐานจริง |
