import { useEffect, useRef, useState } from 'react';
import { fetchAdConfig } from '../wallet';

// โฆษณาแบนเนอร์ AdSense — ท่อรายได้จากโฆษณาทางเดียวที่เปิดใช้ (design.md §3.7 DA-1…DA-6)
//
// ไม่แจกเหรียญ ไม่มีตั๋ว ไม่มีโควตา (DA-1) จึงไม่มีอะไรให้ server ตรวจ · แสดงกับทุกคนรวม guest (DA-2)
// ห้ามเอา ad unit ตรงนี้ไปผูกกับรางวัลใด ๆ — ผิดนโยบาย incentivized traffic ของ Google (DA-5)
//
// ค่าคอนฟิกมาจาก GET /api/ads/config → display: { client, slotLobby, slotResult } (DA-4)
// ถ้า client หรือ slot ว่าง คอมโพเนนต์นี้ไม่วาดอะไรเลย (ไม่เหลือกล่องเปล่าให้เห็น) — สภาพตอน dev ที่ยังไม่มีบัญชี AdSense
//
// สคริปต์ adsbygoogle.js โหลดครั้งเดียวต่อหน้าเว็บ แล้ว push({}) ต่อ <ins> หนึ่งครั้งพอดี — push ซ้ำบน <ins>
// เดิมทำให้ AdSense โยน "All 'ins' elements ... already have ads in them" ใน console จึงจำไว้ต่อ element ด้วย ref

const SCRIPT_ID = 'adsbygoogle-js';
let configPromise = null;

// โหลดค่าตั้งต้นครั้งเดียวต่อหน้าเว็บ — ทุกแบนเนอร์ใช้ร่วมกัน ไม่ยิง /api/ads/config ซ้ำทุกครั้งที่เปลี่ยนหน้าจอ
function loadDisplayConfig() {
  if (!configPromise) {
    configPromise = fetchAdConfig()
      .then((cfg) => cfg?.display || null)
      .catch(() => null);
  }
  return configPromise;
}

function ensureScript(client) {
  if (document.getElementById(SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(script);
}

// slot: 'lobby' | 'result' — ชื่อช่องตรงกับคีย์ ADSENSE_SLOT_LOBBY / ADSENSE_SLOT_RESULT ใน env.js
export default function AdBanner({ slot }) {
  const [display, setDisplay] = useState(null);
  const insRef = useRef(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    loadDisplayConfig().then((cfg) => {
      if (!cancelled) setDisplay(cfg);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const client = display?.client || '';
  const slotId = slot === 'lobby' ? display?.slotLobby : display?.slotResult;

  useEffect(() => {
    if (!client || !slotId || !insRef.current || pushedRef.current) return;
    ensureScript(client);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushedRef.current = true;
    } catch {
      // adsbygoogle.js ยังไม่โหลด/ถูก adblock กัน — ปล่อยผ่าน ไม่ใช่ error ของเกม
    }
  }, [client, slotId]);

  if (!client || !slotId) return null;

  return (
    <div style={{ width: '100%', minHeight: 90, display: 'flex', justifyContent: 'center' }} aria-label="โฆษณา">
      <ins
        ref={insRef}
        className="adsbygoogle"
        style={{ display: 'block', width: '100%' }}
        data-ad-client={client}
        data-ad-slot={slotId}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
