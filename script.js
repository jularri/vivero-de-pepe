// Días de margen entre que se hace el encargo y se recoge
const LEAD_DAYS = 7;
// Hora a la que termina el mercado (13 = 13:00)
const MARKET_CLOSES = 13;
// Cuántas fechas de mercado se ofrecen en la lista
const MARKET_DATES = 12;
// Valor de la opción para proponer una planta que no está
const OTHER = "__otra__";

const form = $("order-form");
const rows = $("rows");
const done = $("done");
const tags = document.querySelectorAll(".tag");

let catalog = { tipos: [], plantas: [] };
const isAbsent = (date) => (catalog.ausencias || []).includes(toISO(date));

function fillPlantSelect(select) {
  select.add(new Option("Elige una planta", ""));
  catalog.tipos.forEach((type) => {
    const plants = catalog.plantas.filter((p) => p.tipo === type);
    if (!plants.length) return;
    const group = document.createElement("optgroup");
    group.label = type;
    plants.forEach((p) => group.append(new Option(p.nombre, p.nombre)));
    select.append(group);
  });
  select.add(new Option("Otra que no está en la lista", OTHER));
}

function addRow() {
  rows.append($("row-template").content.cloneNode(true));
  const row = rows.lastElementChild;
  fillPlantSelect(row.querySelector(".plant"));
  $("add-row").hidden = rows.children.length >= MAX_ROWS;
  return row;
}

function readRows() {
  return [...rows.children].map((row) => {
    const select = row.querySelector(".plant");
    const other = row.querySelector(".plant-other");
    const qtyInput = row.querySelector(".qty");
    const isOther = select.value === OTHER;
    const plantInput = isOther ? other : select;
    return { row, select, plantInput, qtyInput, isOther, plant: plantInput.value.trim(), qty: Number(qtyInput.value) };
  });
}

// Crea las filas a partir de lo elegido, aquí o en la página de plantas
function fillRows() {
  rows.replaceChildren();
  readCart().slice(0, MAX_ROWS).forEach((item) => {
    const row = addRow();
    const select = row.querySelector(".plant");
    select.value = item.otra ? OTHER : item.planta;
    // Si la planta ya no está en el catálogo, se conserva como propuesta
    if (item.otra || select.value !== item.planta) {
      select.value = OTHER;
      const other = row.querySelector(".plant-other");
      other.hidden = false;
      other.value = item.planta;
    }
    row.querySelector(".qty").value = item.cantidad;
  });
  if (!rows.children.length) addRow();
  updateTags();
}

async function loadCatalog() {
  // Sin catálogo se puede encargar igual, escribiendo el nombre
  try { catalog = await fetchCatalog(); } catch { /* solo queda "Otra" */ }
  fillRows();
  updateDates();
  showNextMarket();
  // El formulario crece al rellenarse: se recoloca si se venía directo a él
  if (location.hash === "#encargo") $("encargo").scrollIntoView({ behavior: "instant" });
}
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
  saveCart(plants.map((r) => ({ planta: r.plant, cantidad: r.qty, otra: r.isOther })));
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

  const chosen = select.value;
  let d = firstDate();
  d = addDays(d, (Number($("pickup").value) - d.getDay() + 7) % 7);
  const format = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" });
  select.replaceChildren(new Option("Elige un día", ""));
  for (let i = 0; i < MARKET_DATES; i++, d = addDays(d, 7)) {
    if (isAbsent(d)) continue;
    const text = format.format(d);
    select.add(new Option(text[0].toUpperCase() + text.slice(1), toISO(d)));
  }
  select.value = chosen;
  if (select.selectedIndex < 0) select.value = "";
}
function validate(items) {
  clearErrors();
  const filled = items.filter((r) => r.plant);
  const badQty = filled.filter((r) => !validQty(r.qty));

  if (!filled.length) {
    setError("plants-error", items[0].isOther ? "Escribe el nombre de la planta que buscas." : "Elige al menos una planta.", [items[0].plantInput]);
  } else if (items.some((r) => r.isOther && !r.plant)) {
    setError("plants-error", "Escribe el nombre de la planta que buscas.", items.filter((r) => r.isOther && !r.plant).map((r) => r.plantInput));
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
    ...items.filter((r) => r.plant).map((r) => `• ${r.qty} × ${r.plant}${r.isOther ? " (no está en la lista)" : ""}`),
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

rows.addEventListener("change", (event) => {
  if (!event.target.matches(".plant")) return;
  const other = event.target.parentElement.querySelector(".plant-other");
  other.hidden = event.target.value !== OTHER;
  if (!other.hidden) other.focus();
  updateTags();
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
  link.href = whatsappUrl(message);
  window.open(link.href, "_blank", "noopener");
  $("done-title").textContent = "Falta un paso: envíalo en WhatsApp";
  $("done-text").textContent = "Hemos preparado este mensaje. Pulsa enviar en WhatsApp para que nos llegue. Si no se ha abierto, usa el botón de abajo.";
  form.hidden = true;
  done.hidden = false;
  done.focus();
});

$("edit").addEventListener("click", () => {
  done.hidden = true;
  form.hidden = false;
  rows.querySelector(".plant").focus();
});

// Destaca el mercado de hoy o, si ya ha cerrado, el siguiente. Los días
// marcados en el panel como "No vamos" se avisan y se saltan.
function showNextMarket() {
  const now = new Date();
  const first = now.getHours() >= MARKET_CLOSES ? 1 : 0;
  const dayName = (date) => date.toLocaleDateString("es-ES", { weekday: "long" });
  const when = (offset, date) => [`Hoy, ${dayName(date)},`, `Mañana, ${dayName(date)},`][offset]
    || (offset < 7 ? `El ${dayName(date)}` : `El ${date.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}`);

  let next = null;
  let skipped = null;
  for (let offset = first; offset < 60 && !next; offset++) {
    const date = addDays(now, offset);
    const market = { offset, date, town: MARKETS[date.getDay()] };
    if (!market.town) continue;
    if (!isAbsent(date)) next = market;
    else if (!skipped) skipped = market;
  }

  const text = [];
  if (skipped) text.push(`${when(skipped.offset, skipped.date)} no vamos a ${skipped.town}.`);
  if (next) text.push(`${when(next.offset, next.date)} ${next.offset ? "estaremos" : "estamos"} en ${next.town}.`);
  else text.push("Pregúntanos por WhatsApp cuándo volvemos a los mercados.");
  $("today").textContent = text.join(" ");

  document.querySelectorAll(".stall").forEach((stall) => {
    const day = stall.querySelector(".day");
    day.dataset.name = day.dataset.name || day.textContent;
    const weekday = Number(stall.dataset.day);
    const offset = first + ((weekday - addDays(now, first).getDay() + 7) % 7);
    const date = addDays(now, offset);
    const absent = isAbsent(date);
    const isNext = Boolean(next) && next.offset === offset;
    stall.classList.toggle("is-today", isNext);
    stall.classList.toggle("is-off", absent);
    const label = absent
      ? `, ${["hoy", "mañana"][offset] || `el ${date.getDate()}`} no vamos`
      : (isNext && [", hoy", ", mañana"][offset]) || "";
    day.textContent = day.dataset.name + label;
  });
}
showNextMarket();
setInterval(showNextMarket, 60000);
$("pickup").addEventListener("change", () => {
  $("date-error").hidden = true;
  ["date", "market-date"].forEach((id) => $(id).removeAttribute("aria-invalid"));
  updateDates();
});
updateDates();
loadCatalog();
// Al volver atrás desde la página de plantas
window.addEventListener("pageshow", (event) => { if (event.persisted) fillRows(); });
