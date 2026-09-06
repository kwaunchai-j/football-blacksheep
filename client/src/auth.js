const GOOGLE_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

async function api(path, options) {
  const res = await fetch(`/api/auth${path}`, {
    credentials: 'same-origin',
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}

export const fetchAuthConfig = () => api('/config');
export const fetchMe = () => api('/me');
export const logout = () => api('/logout', { method: 'POST' });
export const loginWithGoogle = (credential) =>
  api('/google', { method: 'POST', body: JSON.stringify({ credential }) });

let scriptPromise = null;

// โหลดสคริปต์ Google Identity Services ครั้งเดียว (ปุ่ม Sign in with Google)
function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GOOGLE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('โหลดปุ่ม Google Sign-In ไม่สำเร็จ'));
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

// วาดปุ่ม Google ลงใน container ที่ให้มา — onCredential ได้ ID token ดิบไปยิงต่อที่ loginWithGoogle
export async function renderGoogleButton(container, clientId, onCredential) {
  if (!container || !clientId) return;
  await loadGoogleScript();
  container.innerHTML = '';
  window.google.accounts.id.initialize({
    client_id: clientId,
    callback: (response) => onCredential(response.credential),
  });
  window.google.accounts.id.renderButton(container, {
    theme: 'filled_black',
    size: 'large',
    shape: 'pill',
    text: 'signin_with',
    width: 280,
  });
}
