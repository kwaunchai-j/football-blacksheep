import { io } from 'socket.io-client';

export const socket = io();

export function getOrCreatePid() {
  let pid = localStorage.getItem('fbs_pid');
  if (!pid) {
    pid = window.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem('fbs_pid', pid);
  }
  return pid;
}

export function saveSession(code, nickname) {
  localStorage.setItem('fbs_room', JSON.stringify({ code, nickname }));
}

export function loadSession() {
  const saved = localStorage.getItem('fbs_room');
  if (!saved) return null;
  try {
    const { code, nickname } = JSON.parse(saved);
    if (!code || !nickname) return null;
    return { code, nickname };
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem('fbs_room');
}
