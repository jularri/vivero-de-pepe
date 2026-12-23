let catalog = { tipos: [], plantas: [] };
let currentType = "";

function addToCart(name) {
  const cart = readCart();
  const same = cart.find((i) => !i.otra && i.planta === name);
  if (same) {
    same.cantidad = Math.min(999, (validQty(same.cantidad) ? same.cantidad : 0) + 1);
  } else {
    if (cart.length >= MAX_ROWS) return false;
    cart.push({ planta: name, cantidad: 1, otra: false });
  }
  saveCart(cart);
  updateOrderBar();
  return true;
}

function updateOrderBar() {
  const total = readCart().reduce((sum, i) => sum + (validQty(i.cantidad) ? i.cantidad : 0), 0);
  $("order-count").textContent = total ? `${total} ${total === 1 ? "planta" : "plantas"} en tu encargo` : "";
  $("order-bar").hidden = !total;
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
  $("cards").replaceChildren(...plants.map((p) => {
    const card = $("card-template").content.cloneNode(true);
    const img = card.querySelector("img");
    if (p.foto) { img.src = p.foto; img.alt = p.nombre; } else { img.remove(); }
    card.querySelector("h2").textContent = p.nombre;
    card.querySelector(".place-tag").textContent = p.tipo === p.ubicacion ? `Planta de ${p.tipo.toLowerCase()}` : `${p.tipo}, para ${p.ubicacion.toLowerCase()}`;
    card.querySelector(".plant-text").textContent = p.descripcion;
    const ask = card.querySelector(".ask");
    ask.href = whatsappUrl(`Hola, me interesa esta planta: ${p.nombre}. ¿Qué tamaños y precios tenéis?`);
    ask.setAttribute("aria-label", `Preguntar por WhatsApp el precio de ${p.nombre}`);
    const add = card.querySelector(".add-plant");
    add.addEventListener("click", () => {
      add.textContent = addToCart(p.nombre) ? "Añadida" : "Encargo completo";
      setTimeout(() => { add.textContent = "Añadir al encargo"; }, 1600);
    });
    return card;
  }));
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

fetchCatalog().then((data) => {
  catalog = data;
  renderFilters();
  renderCards();
  renderCredits();
}).catch(() => { $("catalog-error").hidden = false; });

// También al volver atrás desde el encargo
window.addEventListener("pageshow", updateOrderBar);
