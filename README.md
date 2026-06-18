# Football Manager 2D

เกมจัดการทีมฟุตบอล 2D แบบ Pocket League — MVP สำหรับ vibe coding คนเดียว

## เริ่มเล่น

```bash
cd football-manager
npm install
npm run dev
```

เปิด http://localhost:5173

ทดสอบบนมือถือ (WiFi เดียวกัน):

```bash
npm run dev -- --host
```

## สิ่งที่มีใน MVP

- หน้า Hub: เงิน, แมตช์ถัดไป, squad, ตารางลีก
- แมตช์ 2D 5v5 (วงกลม placeholder)
- ลีก 8 ทีม, ฤดูกาล round-robin
- บันทึกเกมอัตโนมัติ (localStorage)

## โครงสร้าง

```
src/
├── data/       types, สร้างนักเตะ/ทีม, ลีก
├── state/      GameState + save/load
├── game/       Phaser scenes + MatchEngine
├── ui/         Hub HTML
└── main.ts     entry point
```

## Prompt ถัดไป (vibe coding)

- "เพิ่มหน้า Transfer market ใน Hub"
- "ปรับ MatchEngine ให้ GK เซฟลูกได้"
- "เพิ่ม PWA config"
