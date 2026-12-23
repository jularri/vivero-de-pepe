// Número de WhatsApp que recibe los encargos: prefijo del país y número,
// solo cifras.
const WHATSAPP_NUMBER = "34650636195";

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
// Plantas que se ven antes de pulsar "Ver todas"
const CARDS_SHOWN = 6;
const OTHER = "__otra__";
const $ = (id) => document.getElementById(id);

const form = $("order-form");
const rows = $("rows");
const done = $("done");
const tags = document.querySelectorAll(".tag");

// Catálogo: se lee de plantas.json, que se edita desde admin.html
let catalog = { tipos: [], plantas: [] };
let currentType = "";
let showAll = false;

const whatsappUrl = (message) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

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

function addToOrder(name) {
  // Si el encargo ya estaba preparado, se vuelve a abrir para poder cambiarlo
  done.hidden = true;
  form.hidden = false;
  const items = readRows();
  const same = items.find((r) => !r.isOther && r.plant === name);
  if (same) {
    same.qtyInput.value = Math.min(999, (validQty(same.qty) ? same.qty : 0) + 1);
  } else {
    const empty = items.find((r) => !r.select.value);
    if (!empty && items.length >= MAX_ROWS) return false;
    (empty ? empty.row : addRow()).querySelector(".plant").value = name;
  }
  clearErrors();
  updateTags();
  return true;
}

function renderFilters() {
  const types = catalog.tipos.filter((type) => catalog.plantas.some((p) => p.tipo === type));
  $("filters").replaceChildren(...["", ...types].map((type) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = type || "Todas";
    button.setAttribute("aria-pressed", String(type === currentType));
    button.addEventListener("click", () => {
      currentType = type;
      $("filters").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      renderCards();
    });
    return button;
  }));
}

function renderCards() {
  const plants = catalog.plantas.filter((p) => !currentType || p.tipo === currentType);
  const visible = currentType || showAll ? plants : plants.slice(0, CARDS_SHOWN);
  $("cards").replaceChildren(...visible.map((p) => {
    const card = $("card-template").content.cloneNode(true);
    const img = card.querySelector("img");
    if (p.foto) { img.src = p.foto; img.alt = p.nombre; } else { img.remove(); }
    card.querySelector("h3").textContent = p.nombre;
    card.querySelector(".place-tag").textContent = p.tipo === p.ubicacion ? `Planta de ${p.tipo.toLowerCase()}` : `${p.tipo}, para ${p.ubicacion.toLowerCase()}`;
    card.querySelector(".plant-text").textContent = p.descripcion;
    const ask = card.querySelector(".ask");
    ask.href = whatsappUrl(`Hola, me interesa esta planta: ${p.nombre}. ¿Qué tamaños y precios tenéis?`);
    ask.setAttribute("aria-label", `Preguntar por WhatsApp el precio de ${p.nombre}`);
    const add = card.querySelector(".add-plant");
    add.addEventListener("click", () => {
      add.textContent = addToOrder(p.nombre) ? "Añadida" : "Encargo completo";
      setTimeout(() => { add.textContent = "Añadir al encargo"; }, 1600);
    });
    return card;
  }));
  $("show-all").hidden = visible.length === plants.length;
  $("show-all").textContent = `Ver las ${plants.length} plantas`;
}

function renderCredits() {
  const items = catalog.plantas.filter((p) => p.credito && /^https:\/\//.test(p.credito.url || "")).map((p) => {
    const li = document.createElement("li");
    const link = document.createElement("a");
    link.href = p.credito.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = p.credito.autor;
    li.append(`${p.nombre}: `, link, `, ${p.credito.licencia} (recortada)`);
    return li;
  });
  $("credits-list").replaceChildren(...items);
  $("credits").hidden = !items.length;
}

async function loadCatalog() {
  try {
    const response = await fetch("plantas.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(response.status);
    catalog = await response.json();
    renderFilters();
    renderCards();
    renderCredits();
  } catch {
    $("catalog-error").hidden = false;
  }
  addRow();
  updateTags();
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
  const total = plants.reduce((sum, r) => sum + (validQty(r.qty) ? r.qty : 0), 0);
  $("order-count").textContent = total ? `${total} ${total === 1 ? "planta" : "plantas"} en tu encargo` : "";
  updateOrderBar();
}

// La barra inferior se esconde cuando el encargo ya está a la vista
let orderVisible = false;
function updateOrderBar() {
  $("order-bar").hidden = orderVisible || !$("order-count").textContent;
}
new IntersectionObserver(([entry]) => {
  orderVisible = entry.isIntersecting;
  updateOrderBar();
}).observe($("encargo"));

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

$("show-all").addEventListener("click", () => {
  const next = CARDS_SHOWN;
  showAll = true;
  renderCards();
  $("cards").children[next].querySelector("button").focus({ preventScroll: true });
});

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
showNextMarket();
setInterval(showNextMarket, 60000);
showContact();
$("pickup").addEventListener("change", () => {
  $("date-error").hidden = true;
  ["date", "market-date"].forEach((id) => $(id).removeAttribute("aria-invalid"));
  updateDates();
});
updateDates();
loadCatalog();
