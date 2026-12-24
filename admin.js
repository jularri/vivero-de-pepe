// Panel para editar plantas.json y las fotos.
// La función de functions/api comprueba el usuario y la contraseña y guarda los
// cambios en GitHub. Todo lo que depende de eso está en "store".

const REPO = "jularri/vivero-de-pepe";
const BRANCH = "main";
const DATA_FILE = "plantas.json";
const PHOTO_SIZE = 1000;

// Mercados que se muestran en la lista (dos semanas)
const DAYS_SHOWN = 14;

const store = {
  dataSha: "",

  async request(path, options = {}) {
    let response;
    try {
      response = await fetch(`/api/${path}`, { ...options, cache: "no-store" });
    } catch {
      throw new Error("No hay conexión. Revisa internet y vuelve a intentarlo.");
    }
    if (response.ok) return response.json();
    const error = new Error({
      401: "La sesión ha caducado. Entra de nuevo en otra pestaña y vuelve aquí a publicar: no perderás los cambios.",
      403: "La clave de GitHub no tiene permiso para cambiar la web. Necesita «Contents: Read and write».",
      404: "El panel no encuentra sus datos. Solo funciona en la web alojada en Cloudflare, con una clave de GitHub que tenga acceso a ella.",
      409: "La web ha cambiado mientras publicabas. Vuelve a intentarlo.",
      422: "La web ha cambiado mientras publicabas. Vuelve a intentarlo.",
      502: "La clave de GitHub ha caducado. Hay que poner una nueva en Cloudflare.",
      503: "Falta configurar el acceso en Cloudflare.",
    }[response.status] || `La web ha respondido con un error (${response.status}). Inténtalo más tarde.`);
    error.status = response.status;
    throw error;
  },

  login(user, password, remember) {
    return this.request("login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user, password, remember }),
    });
  },

  logout() {
    return this.request("logout", { method: "POST" });
  },

  api(path, options) {
    return this.request(`github${path}`, options);
  },

  post(path, body, method = "POST") {
    return this.api(path, { method, body: JSON.stringify(body) });
  },

  async load() {
    const file = await this.api(`/contents/${DATA_FILE}?ref=${BRANCH}`);
    this.dataSha = file.sha;
    const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  },

  // Sube datos y fotos en un único cambio: o se publica todo o nada
  async publish(data, newPhotos, removedPhotos) {
    const ref = await this.api(`/git/ref/heads/${BRANCH}`);
    const head = ref.object.sha;
    const commit = await this.api(`/git/commits/${head}`);
    const current = await this.api(`/git/trees/${commit.tree.sha}?recursive=1`);
    const paths = new Map(current.tree.map((f) => [f.path, f.sha]));
    if (paths.get(DATA_FILE) !== this.dataSha) {
      throw new Error("Las plantas se han cambiado desde otro sitio. Descarta para cargar la última versión.");
    }

    const tree = [];
    for (const [path, base64] of newPhotos) {
      const blob = await this.post("/git/blobs", { content: base64, encoding: "base64" });
      tree.push({ path, mode: "100644", type: "blob", sha: blob.sha });
    }
    removedPhotos.filter((path) => paths.has(path)).forEach((path) => {
      tree.push({ path, mode: "100644", type: "blob", sha: null });
    });
    tree.push({ path: DATA_FILE, mode: "100644", type: "blob", content: JSON.stringify(data, null, 2) + "\n" });

    const newTree = await this.post("/git/trees", { base_tree: commit.tree.sha, tree });
    const newCommit = await this.post("/git/commits", {
      message: "Actualizar plantas desde el panel", tree: newTree.sha, parents: [head],
    });
    await this.post(`/git/refs/heads/${BRANCH}`, { sha: newCommit.sha }, "PATCH");
    this.dataSha = (await this.api(`/contents/${DATA_FILE}?ref=${newCommit.sha}`)).sha;
  },
};

let data = { tipos: [], plantas: [], ausencias: [] };
let photos = new Map(); // ruta -> { base64, url } de fotos sin publicar
let originalPhotos = [];
let dirty = false;
let busy = false;
let editing = null;
let pendingPhoto = null;

const usedPhotos = () => data.plantas.map((p) => p.foto).filter(Boolean);
const photoUrl = (path) => (photos.has(path) ? photos.get(path).url : path);
const sameText = (a, b) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

function button(text, className, label, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.textContent = text;
  b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  return b;
}

function changed() {
  dirty = true;
  $("publish-bar").hidden = false;
  $("publish").hidden = $("discard").hidden = false;
  $("status").textContent = "Tienes cambios sin publicar.";
  render();
}

function renderMarkets() {
  const today = new Date();
  const dates = new Set(data.ausencias.filter((d) => d >= toISO(today)));
  for (let i = 0; i < DAYS_SHOWN; i++) {
    const date = addDays(today, i);
    if (MARKETS[date.getDay()]) dates.add(toISO(date));
  }
  $("absence-date").min = toISO(today);
  $("markets").replaceChildren(...[...dates].sort().map((iso) => {
    const date = new Date(`${iso}T00:00`);
    const off = data.ausencias.includes(iso);
    let text = date.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    text = text[0].toUpperCase() + text.slice(1);
    if (iso === toISO(today)) text = `Hoy, ${text.toLowerCase()}`;
    if (iso === toISO(addDays(today, 1))) text = `Mañana, ${text.toLowerCase()}`;
    const li = document.createElement("li");
    li.classList.toggle("off", off);
    const name = document.createElement("span");
    name.textContent = `${text}: ${off ? "no vas a " : ""}${MARKETS[date.getDay()]}`;
    li.append(name, button(off ? "Sí voy" : "No voy", off ? "link" : "link danger",
      `${off ? "Sí voy" : "No voy"} a ${MARKETS[date.getDay()]}, ${text}`, () => {
        data.ausencias = off ? data.ausencias.filter((d) => d !== iso) : [...data.ausencias, iso].sort();
        changed();
      }));
    return li;
  }));
}

function render() {
  renderMarkets();
  $("types").replaceChildren(...data.tipos.map((type) => {
    const li = document.createElement("li");
    const count = data.plantas.filter((p) => p.tipo === type).length;
    const name = document.createElement("span");
    name.textContent = `${type} (${count})`;
    li.append(name, button("Cambiar nombre", "link", `Cambiar el nombre de ${type}`, () => renameType(type)));
    if (!count) li.append(button("Eliminar", "link danger", `Eliminar el tipo ${type}`, () => {
      data.tipos = data.tipos.filter((t) => t !== type);
      changed();
    }));
    return li;
  }));

  $("list").replaceChildren(...data.tipos.flatMap((type) => {
    const plants = data.plantas.filter((p) => p.tipo === type);
    if (!plants.length) return [];
    const title = document.createElement("h2");
    title.className = "small";
    title.textContent = type;
    return [title, ...plants.map(renderPlant)];
  }));
}

function renderPlant(plant) {
  const item = document.createElement("div");
  item.className = "item";
  let image = document.createElement("span");
  image.className = "no-photo";
  if (plant.foto) {
    image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    // Una foto recién publicada tarda un poco en estar en la web
    image.onerror = () => { image.onerror = null; image.src = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${plant.foto}`; };
    image.src = photoUrl(plant.foto);
  }
  const text = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = plant.nombre;
  const place = document.createElement("small");
  place.textContent = plant.ubicacion;
  text.append(name, place);
  item.append(image, text,
    button("Editar", "link", `Editar ${plant.nombre}`, () => openEditor(plant)),
    button("Eliminar", "link danger", `Eliminar ${plant.nombre}`, () => {
      if (!confirm(`¿Eliminar «${plant.nombre}» del catálogo?`)) return;
      data.plantas = data.plantas.filter((p) => p !== plant);
      changed();
    }));
  return item;
}

function renameType(type) {
  const name = (prompt("Nuevo nombre del tipo:", type) || "").trim().slice(0, 30);
  if (!name || name === type) return;
  if (data.tipos.some((t) => t !== type && sameText(t, name))) { alert("Ya hay un tipo con ese nombre."); return; }
  data.tipos = data.tipos.map((t) => (t === type ? name : t));
  data.plantas.forEach((p) => { if (p.tipo === type) p.tipo = name; });
  changed();
}

$("type-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("new-type").value.trim();
  if (!name) return;
  if (data.tipos.some((t) => sameText(t, name))) { alert("Ya hay un tipo con ese nombre."); return; }
  data.tipos.push(name);
  $("new-type").value = "";
  changed();
});

$("absence-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const iso = $("absence-date").value;
  if (!iso || iso < toISO(new Date())) return;
  if (!MARKETS[new Date(`${iso}T00:00`).getDay()]) { alert("Ese día es domingo y no hay mercado."); return; }
  if (!data.ausencias.includes(iso)) data.ausencias = [...data.ausencias, iso].sort();
  $("absence-date").value = "";
  changed();
});

/* Ficha de planta */
function showPreview(url) {
  $("photo-preview").hidden = !url;
  if (url) $("photo-preview").src = url; else $("photo-preview").removeAttribute("src");
}

function openEditor(plant) {
  if (!data.tipos.length) { alert("Añade primero un tipo de planta."); return; }
  editing = plant;
  pendingPhoto = null;
  $("plant-form").reset();
  $("plant-error").hidden = true;
  $("editor-title").textContent = plant ? `Editar ${plant.nombre}` : "Añadir planta";
  $("f-type").replaceChildren(...data.tipos.map((t) => new Option(t, t)));
  if (plant) {
    $("f-name").value = plant.nombre;
    $("f-type").value = plant.tipo;
    $("f-place").value = plant.ubicacion;
    $("f-text").value = plant.descripcion;
  } else {
    $("f-place").value = "Exterior";
  }
  showPreview(plant && plant.foto ? photoUrl(plant.foto) : "");
  $("editor").showModal();
}

// Reduce la foto y la pasa a JPG; de paso elimina datos como la ubicación
async function readPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.82);
  return { url, base64: url.split(",")[1] };
}

function plantError(message) {
  $("plant-error").textContent = message;
  $("plant-error").hidden = !message;
}

let photoJob = Promise.resolve();
$("photo").addEventListener("change", () => {
  const file = $("photo").files[0];
  if (!file) return;
  plantError("");
  photoJob = readPhoto(file).then((photo) => {
    pendingPhoto = photo;
    showPreview(photo.url);
  }).catch(() => {
    $("photo").value = "";
    plantError("No se puede leer esa foto. Prueba con una en JPG o PNG.");
  });
});

$("plant-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await photoJob;
  const nombre = $("f-name").value.trim();
  const descripcion = $("f-text").value.trim();
  if (!nombre) { plantError("Escribe el nombre de la planta."); $("f-name").focus(); return; }
  if (data.plantas.some((p) => p !== editing && sameText(p.nombre, nombre))) { plantError("Ya hay una planta con ese nombre."); return; }
  if (!descripcion) { plantError("Escribe una descripción corta."); $("f-text").focus(); return; }

  const plant = editing || { id: "" };
  if (!editing) {
    const slug = nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "planta";
    plant.id = data.plantas.some((p) => p.id === slug) ? `${slug}-${Date.now()}` : slug;
    data.plantas.push(plant);
  }
  Object.assign(plant, { nombre, tipo: $("f-type").value, ubicacion: $("f-place").value, descripcion });
  if (pendingPhoto) {
    plant.foto = `fotos/${plant.id}-${Date.now()}.jpg`;
    photos.set(plant.foto, pendingPhoto);
    delete plant.credito; // el autor era el de la foto anterior
  }
  $("editor").close();
  changed();
});

$("cancel").addEventListener("click", () => $("editor").close());
$("new-plant").addEventListener("click", () => openEditor(null));

/* Publicar */
$("publish").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  $("panel").inert = true;
  $("publish").disabled = $("discard").disabled = true;
  $("status").textContent = "Publicando…";
  try {
    data.ausencias = data.ausencias.filter((d) => d >= toISO(new Date())); // las pasadas ya no sirven
    const used = usedPhotos();
    const added = [...photos].filter(([path]) => used.includes(path)).map(([path, photo]) => [path, photo.base64]);
    const removed = originalPhotos.filter((path) => path.startsWith("fotos/") && !used.includes(path));
    await store.publish(data, added, removed);
    originalPhotos = used;
    dirty = false;
    $("publish").hidden = $("discard").hidden = true;
    $("status").textContent = "Publicado. La web se actualizará en unos minutos.";
  } catch (error) {
    $("status").textContent = error.message;
  }
  busy = false;
  $("panel").inert = false;
  $("publish").disabled = $("discard").disabled = false;
});

async function start() {
  data = await store.load();
  data.ausencias = data.ausencias || [];
  photos = new Map();
  originalPhotos = usedPhotos();
  dirty = false;
  $("publish-bar").hidden = true;
  $("login").hidden = true;
  $("panel").hidden = $("logout").hidden = false;
  render();
}

$("discard").addEventListener("click", async () => {
  if (!confirm("¿Descartar los cambios sin publicar?")) return;
  try { await start(); } catch (error) { $("status").textContent = error.message; }
});

window.addEventListener("beforeunload", (event) => { if (dirty) event.preventDefault(); });

/* Entrada */
function loginError(message) {
  $("login-error").textContent = message;
  $("login-error").hidden = !message;
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("login-button").disabled = true;
  loginError("");
  try {
    await store.login($("user").value.trim(), $("password").value, $("remember").checked);
    await start();
    $("password").value = "";
  } catch (error) {
    loginError(error.status === 401 ? "El usuario o la contraseña no son correctos." : error.message);
  }
  $("login-button").disabled = false;
});

$("logout").addEventListener("click", async () => {
  if (dirty && !confirm("Tienes cambios sin publicar. ¿Salir de todos modos?")) return;
  try {
    await store.logout();
  } catch (error) {
    alert(`No se ha podido cerrar la sesión. ${error.message}`);
    return;
  }
  dirty = false;
  location.reload();
});

// Si la sesión sigue abierta se entra directamente
start().catch((error) => { if (error.status !== 401) loginError(error.message); });
