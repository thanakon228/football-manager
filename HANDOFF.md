# Handoff — Football Manager 2D

## เป้าหมาย (Goal)

สร้างเกม Football Manager 2D แบบ Pocket League เล่นบนเว็บ/มือถือ — คนเดียว + vibe coding  
Stack: **TypeScript + Vite + Phaser 4**

## ที่อยู่โปรเจกต์

```
/home/pixelbot/football-manager
```

GitHub: https://github.com/thanakon228/football-manager

เปิดใน Cursor:
```bash
cursor /home/pixelbot/football-manager
```
หรือเปิดโฟลเดอร์ `football-manager` บน Desktop (symlink)

## รันโปรเจกต์

```bash
cd /home/pixelbot/football-manager
npm install          # ครั้งแรก
npm run dev          # http://localhost:5173
npm run dev -- --host   # ทดสอบมือถือใน WiFi เดียวกัน
npm run build        # production build
```

## ความคืบหน้าปัจจุบัน (v0.3)

### ทำเสร็จแล้ว
- [x] Hub — เงิน, แมตช์ถัดไป, ตารางลีก, lineup preview
- [x] แมตช์ 2D 5v5 (Phaser 4) — สนาม, นักเตะวงกลม, ลูก, x1/x2/x4/Skip
- [x] ลีก 8 ทีม round-robin + save localStorage
- [x] Match overlay เต็มจอ (class `match-mode`) + ปุ่ม ← Hub
- [x] **หน้า Squad** — เลือก lineup 5 คน (1 GK + 4 outfield), Save
- [x] **Playstyle 8 แบบ** — มีผลต่อ AI ในแมตช์ (ไม่วิ่งเข้าหาบอลเหมือนกันหมด)
- [x] แสดง playstyle บนสนาม (ป้าย + สีขอบวง)
- [x] **Transfer market** — ซื้อ/ขายนักเตะ AI, filter position, squad สูงสุด 20 คน

### ยังไม่ทำ
- [ ] Training รายสัปดาห์
- [ ] Season summary / ฤดูกาลใหม่
- [ ] PWA / Deploy
- [ ] Online (Supabase)

## โครงสร้างไฟล์สำคัญ

```
src/
├── main.ts                 # entry, routing hub/squad/match
├── data/
│   ├── types.ts            # Player, Team, Playstyle, ...
│   ├── generator.ts        # สร้างทีม/นักเตะ
│   ├── playstyles.ts       # พฤติกรรม AI แต่ละ playstyle
│   ├── transfers.ts        # transfer pool, ราคาขาย
│   └── league.ts           # fixture, ตารางคะแนน
├── state/GameState.ts      # save/load, setLineup, migrate save
├── game/
│   ├── Game.ts             # Phaser init (pendingMatchConfig!)
│   ├── match/MatchEngine.ts
│   └── scenes/MatchScene.ts
└── ui/
    ├── Hub.ts
    ├── Squad.ts
    └── Transfers.ts
```

## Playstyles

| Style | โดยย่อ |
|-------|--------|
| Speedster | เร็ว, ริมเส้น, ยิงไกล |
| Playmaker | ส่งบ่อย, ไม่ไล่บอลมั่ว |
| Target Man | ค้ำหน้า, รอบอล |
| Poacher | ฝังตัวในกรอบ, ยิง |
| Ball Winner | ไล่บอล/แย่งเก่ง |
| Anchor | ยืนลึก, รักษาแนว |
| Fullback | ริมหลัง |
| Shot Stopper | GK |

## สิ่งที่ได้ผล (What Worked)

- **Vite + Phaser 4** — `npm run dev` บน Linux ง่าย
- **`pendingMatchConfig`** ต้อง set ก่อน `new Phaser.Game()` (registry ช้าเกิน)
- **อย่าใช้ `[hidden]` กับ `#hub { display:flex }`** — CSS ทับ hidden → canvas อยู่นอกจอ  
  ใช้ class `#app.match-mode` + `display:none !important` แทน
- **Match overlay `position:fixed`** — แมตช์เต็มจอบนมือถือ

## สิ่งที่ไม่ได้ผล (What Didn't Work)

- `activeGame.registry.set('matchConfig')` หลังสร้าง Game — MatchScene boot ก่อน config พร้อม
- `hubEl.hidden = true` อย่างเดียว — Hub ยังกินพื้นที่ ~1000px, ผู้เล่นเห็นหน้าว่าง

## ขั้นตอนถัดไป (Next Steps)

1. **Training** — เลือก stat ฝึกรายสัปดาห์ +1
2. **Season summary** — จบ 14 นัด → สรุป + รางวัล + season ใหม่
3. **Pre-match screen** — เลือก mentality ก่อนแมตช์
4. **PWA** — vite-plugin-pwa
5. **Deploy** — Cloudflare Pages

## Prompt แนะนำสำหรับ session ถัดไป

```
อ่าน HANDOFF.md แล้วทำ Training ตาม Phase 2
```

```
อ่าน src/game/match/MatchEngine.ts แล้วเพิ่ม GK เซฟลูก
```

## Save game

- Key: `football-manager-save-v1` (localStorage)
- Reset: ปุ่ม "Reset Save" ใน Hub
- Save เก่าไม่มี playstyle → migrate อัตโนมัติใน `GameState.migrateSave()`

## อัปเดตล่าสุด

2026-06-18 — อัปโหลด GitHub (v0.3) · โปรเจกต์ปิด session แล้ว — งานถัดไป: Training
