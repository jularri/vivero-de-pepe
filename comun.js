// Lo que comparten la página principal y la de plantas

// Número de WhatsApp que recibe los encargos: prefijo del país y número,
// solo cifras.
const WHATSAPP_NUMBER = "34650636195";

// Teléfono que se muestra en la página. Por defecto, el mismo de WhatsApp;
// si es otro, escríbelo igual: "34967000000"
const PHONE_NUMBER = WHATSAPP_NUMBER;

// Mercado de cada día de la semana (1 = lunes). Si cambia alguno, cámbialo
// también en index.html, en la lista de puestos y en la de recogida.
const MARKETS = {
  1: "San Clemente", 2: "Madrigueras", 3: "Casas de Benítez",
  4: "Quintanar del Rey", 5: "Sisante", 6: "La Jara",
};

const MAX_ROWS = 30;
const CART_NAME = "vivero-encargo";
const $ = (id) => document.getElementById(id);

const whatsappUrl = (message) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
const toISO = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const validQty = (n) => Number.isInteger(n) && n >= 1 && n <= 999;

// plantas.json se edita desde admin.html: tipos, plantas y los días sin
// mercado ("ausencias", una lista de fechas como "2026-12-24")
async function fetchCatalog() {
  const response = await fetch("plantas.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(response.status);
  return response.json();
}

// Plantas elegidas: [{ planta, cantidad, otra }]. Se recuerdan mientras la
// pestaña está abierta, para pasar de una página a otra sin perderlas.
function readCart() {
  try {
    const cart = JSON.parse(sessionStorage.getItem(CART_NAME));
    return Array.isArray(cart) ? cart.filter((i) => i && typeof i.planta === "string") : [];
  } catch {
    return [];
  }
}

function saveCart(cart) {
  try { sessionStorage.setItem(CART_NAME, JSON.stringify(cart)); } catch { /* navegación sin almacenamiento */ }
}

function showContact() {
  const national = PHONE_NUMBER.replace(/^34(?=\d{9}$)/, "");
  document.querySelectorAll(".phone-link").forEach((link) => {
    link.href = `tel:+${PHONE_NUMBER}`;
    link.textContent = national.length === 9 ? national.replace(/(\d{3})(?=\d)/g, "$1 ") : `+${PHONE_NUMBER}`;
  });
  document.querySelectorAll(".wa-link").forEach((link) => {
    link.href = whatsappUrl("Hola, os escribo desde la web del Vivero de Pepe. Quería preguntaros por ");
  });
}

showContact();
