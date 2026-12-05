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

**Environments**: ยังไม่มี — ไม่มีอะไรถูกสร้าง · เติมหลังผู้ใช้เลือกโฮสต์ (ชื่อ env: `production` ตาม build profile ของแอป — MA-3)

**ชื่อ environment key ที่ production ต้องกำหนด (ชื่ออย่างเดียว ไม่มีค่า — อ่านจาก `server/src/config/env.js`)**: `NODE_ENV` · `PORT` · `DATABASE_URL` · `ADMIN_KEY` · `PUBLIC_URL` · `TRUST_PROXY` · `JWT_SECRET` · `JWT_TTL_SECONDS` · `GOOGLE_CLIENT_IDS` · `APPLE_BUNDLE_ID` · `APPLE_NONCE_SECRET` (T-1312 — ขึ้นแล้ว) · `ADMOB_REWARDED_AD_UNIT_IDS` (T-1603 — ยังไม่มีในโค้ด) · `ADS_REWARDED_ENABLED` · `AD_REWARD_COOLDOWN_SECONDS` · `AD_REWARD_TICKET_TTL_SECONDS` · `COIN_SIGNUP_BONUS` · `COIN_AD_REWARD` · `COIN_DAILY_FREE_CAP` · `SEASON_LENGTH_DAYS` · `PG_DUMP_PATH` (เฉพาะเครื่องที่รัน migration) · `AD_MOCK_REWARDED` ต้องตั้ง `false` ชัดเจนบน production (เช็กลิสต์ §7.1) · คีย์ AdMob SSV / Apple / Google Play ที่เฟส 16–18 จะเพิ่ม — เติมตอนเฟสนั้นเสร็จ

**Runbook / Rollback**: ยังไม่เขียน — ต้องรอเลือกโฮสต์ (ขั้นตอน deploy, migrate, health check, rollback ผูกกับโฮสต์) · กติกา rollback ที่ผู้ใช้ตัดสินแล้ว (UQ-20 · MR-12): ถอยโค้ด = ต้องถอยฐานด้วย — กู้จาก `pg_dump` ที่ทำก่อน migrate แล้ว deploy รุ่นเก่า หรือ roll forward · ห้ามลบแถว `schema_migrations` ด้วยมือ (ดู §7.2) · เช็กลิสต์ก่อน/หลัง deploy อยู่ที่ §7

**Deploy History**: ไม่มี — ยังไม่เคย deploy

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
