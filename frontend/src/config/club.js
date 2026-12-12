// Datos de contacto del club en un solo lugar. El número de WhatsApp se
// define con VITE_WHATSAPP_NUMBER (formato internacional sin "+", por ejemplo
// 5493435123456) en Vercel. Antes estaba escrito a mano en cuatro pantallas
// con un número de relleno (5493435000000).
export const WHATSAPP_NUMBER = (
  import.meta.env.VITE_WHATSAPP_NUMBER || ""
).replace(/\D/g, "");

export const hasWhatsApp = WHATSAPP_NUMBER.length >= 10;

export function whatsappLink(message) {
  if (!hasWhatsApp) return null;
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${WHATSAPP_NUMBER}${text}`;
}

export function openWhatsApp(message) {
  const url = whatsappLink(message);
  if (url) {
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
  }
  return false;
}
