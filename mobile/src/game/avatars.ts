import type { AvatarInfo } from '../api/auth';

/** รูปของกรอบจากแคตตาล็อก (ไม่มี = วาดตามสูตรของ code) — ใช้กับอวาตาร์ในจอเกม */
export function frameAssetFor(urls: ReadonlyMap<string, string | null>, avatar?: AvatarInfo | { frameCode?: string | null } | null): string | null {
  const code = avatar?.frameCode ?? null;
  return code ? (urls.get(code) ?? null) : null;
}
