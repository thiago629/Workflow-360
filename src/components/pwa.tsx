"use client";

import { BellOff, BellRing, Download, Loader2, Share, SquarePlus, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { removePushSubscription, savePushSubscription } from "@/features/push/actions";
import { buttonClass } from "@/components/ui/primitives";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Registra el service worker una vez (en la raíz de la app). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      /* sin SW la app sigue funcionando, solo sin modo sin conexión ni push */
    });
  }, []);
  return null;
}

const noop = () => () => {};
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Ofrece instalar la app: botón nativo en Android/escritorio e instrucciones en iPhone/iPad. */
export function InstallPrompt() {
  const standalone = useSyncExternalStore(noop, isStandalone, () => true);
  const ios = useSyncExternalStore(noop, isIos, () => false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (standalone || installed || dismissed || (!deferred && !ios)) return null;

  return (
    <div className="relative flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary-soft/60 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-white">
        <Download className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Instala WORKFLOW 360</p>
        {deferred ? (
          <>
            <p className="text-muted">Ábrela como una app, a pantalla completa, desde tu pantalla de inicio.</p>
            <button
              type="button"
              className={buttonClass("primary", "sm", "mt-2")}
              onClick={async () => {
                await deferred.prompt();
                const choice = await deferred.userChoice;
                if (choice.outcome === "accepted") setInstalled(true);
                setDeferred(null);
              }}
            >
              Instalar
            </button>
          </>
        ) : (
          <p className="text-muted">
            En Safari pulsa <Share className="inline size-4 align-text-bottom" aria-label="Compartir" /> y luego{" "}
            <strong className="text-foreground">
              Añadir a pantalla de inicio <SquarePlus className="inline size-4 align-text-bottom" aria-hidden />
            </strong>
            .
          </p>
        )}
      </div>
      <button type="button" onClick={() => setDismissed(true)} aria-label="Ocultar" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type PushStatus = "loading" | "unsupported" | "ios-needs-install" | "denied" | "off" | "on" | "unconfigured";

/** Activa o desactiva las notificaciones push en ESTE dispositivo. */
export function PushToggle() {
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [status, setStatus] = useState<PushStatus>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: PushStatus;
      if (!vapid) next = "unconfigured";
      else if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
        next = isIos() && !isStandalone() ? "ios-needs-install" : "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else {
        const reg = await navigator.serviceWorker.ready;
        next = (await reg.pushManager.getSubscription()) ? "on" : "off";
      }
      if (!cancelled) setStatus(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [vapid]);

  async function enable() {
    setBusy(true);
    setMessage(undefined);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid!) });
      const res = await savePushSubscription(sub.toJSON(), navigator.userAgent);
      if (!res.ok) await sub.unsubscribe();
      setStatus(res.ok ? "on" : "off");
      setMessage({ ok: res.ok, text: res.message ?? "" });
    } catch {
      setMessage({ ok: false, text: "No se pudieron activar las notificaciones en este navegador." });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage(undefined);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const res = await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
        setMessage({ ok: res.ok, text: res.message ?? "" });
      }
      setStatus("off");
    } finally {
      setBusy(false);
    }
  }

  const info: Record<Exclude<PushStatus, "on" | "off">, string> = {
    loading: "Comprobando…",
    unsupported: "Este navegador no admite notificaciones push. Seguirás viendo los avisos dentro de la app.",
    "ios-needs-install": "En iPhone/iPad primero instala la app (Compartir → Añadir a pantalla de inicio) y ábrela desde el icono.",
    denied: "Has bloqueado las notificaciones para este sitio. Puedes permitirlas en los ajustes del navegador.",
    unconfigured: "Las notificaciones push no están configuradas en este servidor.",
  };

  return (
    <div className="space-y-3">
      {status === "on" || status === "off" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm">
            {status === "on" ? <BellRing className="size-4 text-success" aria-hidden /> : <BellOff className="size-4 text-muted" aria-hidden />}
            {status === "on" ? "Activadas en este dispositivo" : "Desactivadas en este dispositivo"}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={status === "on" ? disable : enable}
            className={buttonClass(status === "on" ? "secondary" : "primary", "sm")}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {status === "on" ? "Desactivar" : "Activar notificaciones"}
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted">{info[status]}</p>
      )}
      {message ? <p className={`text-sm ${message.ok ? "text-success" : "text-danger"}`}>{message.text}</p> : null}
    </div>
  );
}
