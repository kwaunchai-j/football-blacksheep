import { Share } from 'react-native';

export type ShareOutcome = 'shared' | 'copied' | 'failed';

// แชร์ข้อความ (รหัสห้อง) ด้วยแผ่นแชร์ของระบบ — เว็บดู share.web.ts
export async function shareText(message: string): Promise<ShareOutcome> {
  try {
    await Share.share({ message });
    return 'shared';
  } catch {
    return 'failed';
  }
}
