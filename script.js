// Número de WhatsApp que recibe los encargos: prefijo del país y número,
// solo cifras. Ejemplo para España: "34600000000"
const WHATSAPP_NUMBER = "";

// Teléfono que se muestra en la página. Por defecto, el mismo de WhatsApp;
// si es otro, escríbelo igual: "34967000000"
const PHONE_NUMBER = WHATSAPP_NUMBER;

const MAX_ROWS = 30;

// Días de margen entre que se hace el encargo y se recoge
const LEAD_DAYS = 7;
// Hora a la que termina el mercado (13 = 13:00)
const MARKET_CLOSES = 13;
// Cuántas fechas de mercado se ofrecen en la lista
const MARKET_DATES = 12;
const $ = (id) => document.getElementById(id);

const form = $("order-form");
const rows = $("rows");
const done = $("done");
const tags = document.querySelectorAll(".tag");

function addRow() {
  rows.append($("row-template").content.cloneNode(true));
  $("add-row").hidden = rows.children.length >= MAX_ROWS;
  return rows.lastElementChild;
}

function readRows() {
  return [...rows.children].map((row) => {
    const plantInput = row.querySelector(".plant");
    const qtyInput = row.querySelector(".qty");
    return { plantInput, qtyInput, plant: plantInput.value.trim(), qty: Number(qtyInput.value) };
  });
}

const validQty = (n) => Number.isInteger(n) && n >= 1 && n <= 999;

function updateTags() {
  const plants = readRows().filter((r) => r.plant);
  tags.forEach((tag, i) => {
    const item = plants[i];
    if (!item) { tag.textContent = ""; return; }
    const qty = validQty(item.qty) ? ` ×${item.qty}` : "";
    const room = 12 - qty.length;
    const name = item.plant.length > room ? item.plant.slice(0, room - 1).trimEnd() + "…" : item.plant;
    tag.textContent = name + qty;
  });
}

function setError(id, message, inputs) {
  $(id).textContent = message;
  $(id).hidden = !message;
  inputs.forEach((input) => {
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", id);
  });
}

function clearErrors() {
  form.querySelectorAll(".error").forEach((el) => { el.hidden = true; });
  form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
}

function toISO(d) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

function firstDate() {
  const d = new Date();
  d.setDate(d.getDate() + LEAD_DAYS);
  return d;
}

const isMarket = () => /^[1-6]$/.test($("pickup").value);
const dateField = () => (isMarket() ? $("market-date") : $("date"));

// En un mercado solo se ofrecen sus días; en el resto de casos, el calendario
function updateDates() {
  const market = isMarket();
  const select = $("market-date");
  $("date").min = toISO(firstDate());
  $("date").hidden = market;
  select.hidden = !market;
  $("date-label").htmlFor = dateField().id;
  if (!market) return;

  const d = firstDate();
  d.setDate(d.getDate() + ((Number($("pickup").value) - d.getDay() + 7) % 7));
  const format = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" });
  select.replaceChildren(new Option("Elige un día", ""));
  for (let i = 0; i < MARKET_DATES; i++) {
    const text = format.format(d);
    select.add(new Option(text[0].toUpperCase() + text.slice(1), toISO(d)));
    d.setDate(d.getDate() + 7);
  }
}
function validate(items) {
  clearErrors();
  const filled = items.filter((r) => r.plant);
  const badQty = filled.filter((r) => !validQty(r.qty));

  if (!filled.length) {
    setError("plants-error", "Escribe al menos una planta.", [items[0].plantInput]);
  } else if (badQty.length) {
    setError("plants-error", "La cantidad debe ser un número entero entre 1 y 999.", badQty.map((r) => r.qtyInput));
  }
  if (!$("name").value.trim()) {
    setError("name-error", "Escribe tu nombre para saber de quién es el encargo.", [$("name")]);
  }
  const date = dateField();
  if (date.validity.badInput || (date.value && date.value < toISO(firstDate()))) {
    const first = firstDate().toLocaleDateString("es-ES", { day: "numeric", month: "long" });
    setError("date-error", `Necesitamos al menos una semana. Elige una fecha a partir del ${first}.`, [date]);
  }
  const firstInvalid = form.querySelector("[aria-invalid]");
  if (firstInvalid) firstInvalid.focus();
  return !firstInvalid;
}

function buildMessage(items) {
  const date = dateField().value;
  const notes = $("notes").value.trim();
  const lines = [
    `Hola, soy ${$("name").value.trim()}. Quiero hacer este encargo:`,
    "",
    ...items.filter((r) => r.plant).map((r) => `• ${r.qty} × ${r.plant}`),
  ];
  const pickup = $("pickup");
  if (pickup.value || date || notes) lines.push("");
  if (pickup.value) lines.push(`Recogida: ${pickup.selectedOptions[0].textContent}`);
  if (date) lines.push(`Para el día: ${date.split("-").reverse().join("/")}`);
  if (notes) lines.push(`Comentarios: ${notes}`);
  return lines.join("\n");
}

$("add-row").addEventListener("click", () => addRow().querySelector(".plant").focus());

rows.addEventListener("click", (event) => {
  const button = event.target.closest(".remove");
  if (!button) return;
  button.closest(".row").remove();
  $("add-row").hidden = false;
  updateTags();
  rows.lastElementChild.querySelector(".plant").focus();
});

rows.addEventListener("input", updateTags);

// Al corregir un campo, su error desaparece
form.addEventListener("input", (event) => {
  if (!event.target.hasAttribute("aria-invalid")) return;
  const id = event.target.getAttribute("aria-describedby");
  $(id).hidden = true;
  form.querySelectorAll(`[aria-invalid][aria-describedby="${id}"]`).forEach((el) => el.removeAttribute("aria-invalid"));
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const items = readRows();
  if (!validate(items)) return;

  const message = buildMessage(items);
  const link = $("done-link");
  $("done-message").textContent = message;
  link.hidden = !WHATSAPP_NUMBER;

  if (WHATSAPP_NUMBER) {
    link.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
    window.open(link.href, "_blank", "noopener");
    $("done-title").textContent = "Falta un paso: envíalo en WhatsApp";
    $("done-text").textContent = "Hemos preparado este mensaje. Pulsa enviar en WhatsApp para que nos llegue. Si no se ha abierto, usa el botón de abajo.";
  } else {
    $("done-title").textContent = "Tu encargo no se ha enviado";
    $("done-text").textContent = "El vivero todavía no ha activado la recepción de encargos. Este es el mensaje que se enviaría:";
  }

  form.hidden = true;
  done.hidden = false;
  done.focus();
});

$("edit").addEventListener("click", () => {
  done.hidden = true;
  form.hidden = false;
  rows.querySelector(".plant").focus();
});

// Destaca el mercado de hoy; cuando ya ha cerrado, el siguiente
function showNextMarket() {
  const now = new Date();
  let wait = now.getHours() >= MARKET_CLOSES ? 1 : 0;
  if ((now.getDay() + wait) % 7 === 0) wait += 1; // el domingo no hay mercado
  const next = (now.getDay() + wait) % 7;

  document.querySelectorAll(".stall").forEach((stall) => {
    const day = stall.querySelector(".day");
    day.dataset.name = day.dataset.name || day.textContent;
    const isNext = Number(stall.dataset.day) === next;
    stall.classList.toggle("is-today", isNext);
    day.textContent = day.dataset.name + (isNext ? [", hoy", ", mañana"][wait] || "" : "");
    if (!isNext) return;
    const name = day.dataset.name.toLowerCase();
    const town = stall.dataset.town;
    $("today").textContent = [
      `Hoy, ${name}, estamos en ${town}.`,
      `Mañana, ${name}, estaremos en ${town}.`,
    ][wait] || `El ${name} estaremos en ${town}.`;
  });
}
function showPhone() {
  if (!PHONE_NUMBER) return;
  const national = PHONE_NUMBER.replace(/^34(?=\d{9}$)/, "");
  $("phone-link").href = `tel:+${PHONE_NUMBER}`;
  $("phone-link").textContent = national.length === 9 ? national.replace(/(\d{3})(?=\d)/g, "$1 ") : `+${PHONE_NUMBER}`;
  $("phone").hidden = false;
}

showNextMarket();
setInterval(showNextMarket, 60000);
showPhone();
$("pickup").addEventListener("change", () => {
  $("date-error").hidden = true;
  ["date", "market-date"].forEach((id) => $(id).removeAttribute("aria-invalid"));
  updateDates();
});
updateDates();
addRow();
updateTags();
