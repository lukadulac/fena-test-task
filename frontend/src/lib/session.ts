import { useSyncExternalStore } from "react";

const STORAGE_KEY = "fena.customerEmail";

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function getCustomerEmail(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

export function setCustomerEmail(email: string) {
  localStorage.setItem(STORAGE_KEY, email);
  notify();
}

export function clearCustomerEmail() {
  localStorage.removeItem(STORAGE_KEY);
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCustomerEmail(): string | null {
  return useSyncExternalStore(subscribe, getCustomerEmail);
}
