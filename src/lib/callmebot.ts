import { BRAND } from "@/config/brand";
// Avisos internos por WhatsApp vía CallMeBot.
// Llamar dentro de after() (next/server) para no bloquear al usuario y
// garantizar que el envío termine en Vercel.

/** "2027-03-20" → "sábado, 20 de marzo de 2027" (sin desfase de zona horaria). */
export function formatEventDate(value: string | null): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return value;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat("es-CO", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(date);
}

/** Enlace wa.me al WhatsApp del cliente (celular colombiano con o sin 57). */
export function clientWaLink(whatsapp: string): string | null {
  const digits = whatsapp.replace(/\D/g, "");
  if (/^3\d{9}$/.test(digits)) return `https://wa.me/57${digits}`;
  if (/^57 ?3\d{9}$/.test(digits)) return `https://wa.me/${digits}`;
  return digits.length >= 10 ? `https://wa.me/${digits}` : null;
}

export function buildLeadMessage(params: {
  name: string;
  whatsapp: string;
  email: string | null;
  subject: string | null;
  event_date: string | null;
  guest_count: string | null;
  message: string;
  isResend?: boolean;
}): string {
  const link = clientWaLink(params.whatsapp);
  return [
    `*${BRAND.name} te informa:*`,
    params.isResend ? "📩 *Reenvío de contacto*" : "📩 *Nuevo contacto*",
    `👤 Nombre: ${params.name}`,
    `📱 WhatsApp: ${params.whatsapp}`,
    ...(link ? [`💬 Escribirle: ${link}`] : []),
    `📧 Email: ${params.email || "No proporcionó"}`,
    `🎉 Tipo de evento: ${params.subject || "No especificado"}`,
    `📅 Fecha estimada: ${formatEventDate(params.event_date) || "No especificada"}`,
    `👥 Invitados: ${params.guest_count || "No especificado"}`,
    `📝 Mensaje: ${params.message}`,
  ].join("\n");
}

async function callMeBot(phone: string, apiKey: string, message: string, label: string): Promise<void> {
  const url = new URL("https://api.callmebot.com/whatsapp.php");
  url.searchParams.set("phone", phone);
  url.searchParams.set("text", message);
  url.searchParams.set("apikey", apiKey);
  // No se registra la URL: lleva el texto del mensaje (datos del cliente).
  const who = `${label} ${phone.slice(0, 4)}***${phone.slice(-3)}`;
  try {
    const res = await fetch(url.toString());
    // CallMeBot responde 200 incluso con la API key inválida: el resultado va en el texto.
    const body = (await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (res.ok && /queued|sent/i.test(body)) {
      console.log(`[callmebot] ${who} → enviado`);
    } else {
      console.log(`[callmebot] ${who} → NO enviado (HTTP ${res.status}): ${body.slice(0, 160)}`);
    }
  } catch (err) {
    console.log(`[callmebot] ${who} → fallo de red:`, err instanceof Error ? err.message : err);
  }
}

// Envía al número central (usa central si está configurada, de lo contrario al de prueba).
export async function sendWhatsAppNotification(message: string): Promise<void> {
  const hasCentral =
    process.env.CALLMEBOT_PHONE_CENTRAL && process.env.CALLMEBOT_API_KEY_CENTRAL;

  const phone = hasCentral
    ? process.env.CALLMEBOT_PHONE_CENTRAL!
    : process.env.CALLMEBOT_PHONE;
  const apiKey = hasCentral
    ? process.env.CALLMEBOT_API_KEY_CENTRAL!
    : process.env.CALLMEBOT_API_KEY;

  console.log("[callmebot] env:", {
    CALLMEBOT_PHONE_CENTRAL: process.env.CALLMEBOT_PHONE_CENTRAL ? "configurada" : "NO configurada",
    CALLMEBOT_API_KEY_CENTRAL: process.env.CALLMEBOT_API_KEY_CENTRAL ? "configurada" : "NO configurada",
    usandoCentral: !!hasCentral,
    phone: phone ? `${phone.slice(0, 4)}***${phone.slice(-3)}` : "MISSING",
    apiKey: apiKey ? `${apiKey.slice(0, 4)}***` : "MISSING",
  });

  if (!phone || !apiKey) {
    console.log("[callmebot] abortando — faltan credenciales");
    return;
  }

  await callMeBot(phone, apiKey, message, "central");

}

// Envía directamente al número personal de un asesor (requiere su API key registrada en CallMeBot).
export async function sendWhatsAppToPhone(
  phone: string,
  apiKey: string,
  message: string
): Promise<void> {
  await callMeBot(phone, apiKey, message, `asesor-${phone.slice(-4)}`);
}
