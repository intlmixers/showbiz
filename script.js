const albumContainer = document.getElementById("album-container2");
const stickerBar = document.getElementById("sticker-bar");
const resetBtn = document.getElementById("reset-btn");
const saveBtn = document.getElementById("save-btn");
const bgImg = document.getElementById("background");

const HANDLES = ".resize-handle, .rotate-handle, .delete-handle";

let originalStickers = [];
if (stickerBar) {
  originalStickers = [...stickerBar.querySelectorAll("img")].map(
    (img) => img.src
  );
  // Guardamos el lugar original de cada sticker en la barra
  stickerBar.querySelectorAll("img").forEach((img, i) => {
    img.dataset.index = i;
  });
}

let selectedSticker = null;
let zCounter = 10; // el sticker seleccionado pasa al frente

// El CSS usa la proporción del álbum (ancho/alto) para ajustar su tamaño
// a cualquier pantalla
if (bgImg) {
  const setRatio = () => {
    if (bgImg.naturalWidth) {
      document.documentElement.style.setProperty(
        "--album-ratio",
        bgImg.naturalWidth / bgImg.naturalHeight
      );
    }
  };
  if (bgImg.complete) setRatio();
  else bgImg.addEventListener("load", setRatio);
}

// ---------- Utilidades ----------

// Sigue un dedo/mouse mientras está apretado (funciona en PC y celular)
function trackPointer(e, onMove, onEnd) {
  const pid = e.pointerId;
  const move = (ev) => {
    if (ev.pointerId === pid) onMove(ev);
  };
  const up = (ev) => {
    if (ev.pointerId !== pid) return;
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", up);
    document.removeEventListener("pointercancel", up);
    if (onEnd) onEnd(ev);
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", up);
  document.addEventListener("pointercancel", up);
}

function selectSticker(wrapper) {
  if (selectedSticker && selectedSticker !== wrapper) {
    selectedSticker.classList.remove("selected");
  }
  selectedSticker = wrapper;
  wrapper.classList.add("selected");
  wrapper.style.zIndex = ++zCounter; // al frente de los demás
}

function deselectSticker() {
  if (selectedSticker) {
    selectedSticker.classList.remove("selected");
    selectedSticker = null;
  }
}

// Tamaños de los stickers según el tamaño del álbum (se adapta al celular)
function stickerSizes() {
  const w = albumContainer.getBoundingClientRect().width;
  return {
    def: Math.max(60, Math.min(150, w * 0.17)),
    min: 40,
    max: Math.max(120, Math.min(300, w * 0.5)),
  };
}

// ¿El punto (x, y) de la pantalla cae sobre una parte visible (no transparente)
// del sticker? Tiene en cuenta el tamaño y la rotación actuales.
function isOpaqueAt(wrapper, img, rotation, clientX, clientY) {
  if (!img.naturalWidth || !img.offsetWidth) return true;
  try {
    if (!img._hitCtx) {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      img._hitCtx = ctx;
    }
    const r = wrapper.getBoundingClientRect();
    const dx = clientX - (r.left + r.width / 2);
    const dy = clientY - (r.top + r.height / 2);
    const a = (-rotation * Math.PI) / 180;
    const x = dx * Math.cos(a) - dy * Math.sin(a);
    const y = dx * Math.sin(a) + dy * Math.cos(a);
    const w = img.offsetWidth;
    const h = img.offsetHeight;
    const u = Math.floor(((x + w / 2) / w) * img.naturalWidth);
    const v = Math.floor(((y + h / 2) / h) * img.naturalHeight);
    if (u < 0 || v < 0 || u >= img.naturalWidth || v >= img.naturalHeight) {
      return false;
    }
    return img._hitCtx.getImageData(u, v, 1, 1).data[3] > 20;
  } catch (err) {
    return true; // si el navegador no deja leer la imagen, la tratamos como sólida
  }
}

// Devuelve el sticker de más arriba que tenga una parte visible bajo el dedo/cursor
function pickSticker(x, y) {
  const seen = new Set();
  for (const el of document.elementsFromPoint(x, y)) {
    const w = el.closest(".sticker-wrapper");
    if (!w || seen.has(w)) continue;
    seen.add(w);
    if (w._isOpaqueAt && w._isOpaqueAt(x, y)) return w;
  }
  return null;
}

// Tocar afuera de los stickers los deselecciona
document.addEventListener("pointerdown", (e) => {
  if (!selectedSticker) return;
  if (e.target.closest(HANDLES)) return;
  if (e.target.closest(".sticker-wrapper") && pickSticker(e.clientX, e.clientY)) {
    return;
  }
  deselectSticker();
});

// ---------- Stickers colocados en el lienzo ----------

function createStickerWrapper(src, x, y, index) {
  const wrapper = document.createElement("div");
  wrapper.classList.add("sticker-wrapper");
  if (index !== undefined) wrapper.dataset.index = index;
  wrapper.style.zIndex = ++zCounter;
  wrapper.style.left = x + "px";
  wrapper.style.top = y + "px";

  const img = document.createElement("img");
  img.classList.add("sticker");
  img.draggable = false; // evita el arrastre nativo del navegador
  wrapper.appendChild(img);

  const resizeHandle = document.createElement("div");
  resizeHandle.classList.add("resize-handle");

  const rotateHandle = document.createElement("div");
  rotateHandle.classList.add("rotate-handle");
  rotateHandle.innerHTML = "&#10227;";

  const deleteHandle = document.createElement("div");
  deleteHandle.classList.add("delete-handle");
  deleteHandle.innerHTML = "&#10006;";

  wrapper.append(resizeHandle, rotateHandle, deleteHandle);
  albumContainer.appendChild(wrapper);

  const sizes = stickerSizes();
  let ratio = 1;
  let currentWidth = sizes.def;
  let rotation = 0;
  const minWidth = sizes.min;
  const maxWidth = sizes.max;
  wrapper._isOpaqueAt = (px, py) => isOpaqueAt(wrapper, img, rotation, px, py);

  // Esperar a que cargue la imagen para conocer sus medidas
  img.onload = () => {
    ratio = img.naturalHeight / img.naturalWidth;
    currentWidth = Math.min(sizes.def, img.naturalWidth);
    img.style.width = currentWidth + "px";
    img.style.height = currentWidth * ratio + "px";
  };
  img.src = src;

  // Seleccionar y mover. Sólo cuenta la parte visible del sticker: si tocas
  // una zona transparente, el toque pasa al sticker que está debajo.
  wrapper.addEventListener("pointerdown", (e) => {
    if (e.target.closest(HANDLES)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    const target = pickSticker(e.clientX, e.clientY);
    if (target !== wrapper) {
      if (target) {
        e.stopPropagation();
        target.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            clientX: e.clientX,
            clientY: e.clientY,
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            isPrimary: true,
            button: 0,
          })
        );
      }
      return; // sin sticker debajo: el toque deselecciona (ver más arriba)
    }

    e.preventDefault();
    selectSticker(wrapper);

    const rect = albumContainer.getBoundingClientRect();
    const shiftX = e.clientX - rect.left - wrapper.offsetLeft;
    const shiftY = e.clientY - rect.top - wrapper.offsetTop;

    trackPointer(e, (ev) => {
      wrapper.style.left = ev.clientX - rect.left - shiftX + "px";
      wrapper.style.top = ev.clientY - rect.top - shiftY + "px";
    });
  });

  // Redimensionar
  resizeHandle.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = currentWidth;

    trackPointer(e, (ev) => {
      currentWidth = Math.max(
        minWidth,
        Math.min(maxWidth, startWidth + (ev.clientX - startX))
      );
      img.style.width = currentWidth + "px";
      img.style.height = currentWidth * ratio + "px";
    });
  });

  // Rotar
  rotateHandle.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    const r = wrapper.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx);
    const startRotation = rotation;

    trackPointer(e, (ev) => {
      const angle = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      rotation = startRotation + (angle - startAngle) * (180 / Math.PI);
      wrapper.style.transform = `rotate(${rotation}deg)`;
    });
  });

  // Borrar (vuelve a la barra)
  deleteHandle.addEventListener("click", (e) => {
    e.stopPropagation();
    removeSticker(wrapper);
    selectedSticker = null;
  });
}

// ---------- Stickers de la barra ----------

function stickerEventsCreator(sticker) {
  sticker.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();

    const src = sticker.src;
    const index = sticker.dataset.index;
    const w = sticker.width;
    const h = sticker.height;
    // En el celular el sticker se muestra un poco arriba del dedo para verlo
    const lift = e.pointerType === "touch" ? 50 : 0;

    const attached = document.createElement("img");
    attached.src = src;
    Object.assign(attached.style, {
      position: "fixed",
      pointerEvents: "none",
      width: w + "px",
      height: h + "px",
      zIndex: "99999",
    });
    document.body.appendChild(attached);

    const place = (ev) => {
      attached.style.left = ev.clientX - w / 2 + "px";
      attached.style.top = ev.clientY - lift - h / 2 + "px";
    };
    place(e);

    trackPointer(e, place, (ev) => {
      attached.remove();
      if (ev.type === "pointercancel") return;

      const cx = ev.clientX;
      const cy = ev.clientY - lift;
      const rect = albumContainer.getBoundingClientRect();
      if (
        cx >= rect.left &&
        cx <= rect.right &&
        cy >= rect.top &&
        cy <= rect.bottom
      ) {
        createStickerWrapper(
          src,
          cx - rect.left - w / 2,
          cy - rect.top - h / 2,
          index
        );
        sticker.remove();
      }
    });
  });
}

// Inserta el sticker en la barra respetando su orden original
function insertInBar(img) {
  const idx = Number(img.dataset.index);
  if (!Number.isNaN(idx)) {
    const next = [...stickerBar.querySelectorAll("img")].find(
      (el) => Number(el.dataset.index) > idx
    );
    if (next) {
      stickerBar.insertBefore(img, next);
      return;
    }
  }
  stickerBar.appendChild(img);
}

// El sticker "vuela" de vuelta a su lugar en la barra
function removeSticker(wrapper) {
  const wrapperImg = wrapper.querySelector("img");
  const src = wrapperImg.src;

  // Posición y tamaño actuales (el centro no cambia con la rotación)
  const r = wrapper.getBoundingClientRect();
  const startW = wrapperImg.offsetWidth;
  const startH = wrapperImg.offsetHeight;
  const startLeft = r.left + r.width / 2 - startW / 2;
  const startTop = r.top + r.height / 2 - startH / 2;
  const startTransform = wrapper.style.transform || "rotate(0deg)";

  // Lo devolvemos a la barra, invisible hasta que termine el vuelo
  const barImg = document.createElement("img");
  barImg.src = src;
  if (wrapper.dataset.index !== undefined) {
    barImg.dataset.index = wrapper.dataset.index;
  }
  barImg.style.visibility = "hidden";
  insertInBar(barImg);
  stickerEventsCreator(barImg);

  wrapper.remove();

  function fly() {
    const t = barImg.getBoundingClientRect();
    const clone = document.createElement("img");
    clone.src = src;
    Object.assign(clone.style, {
      position: "fixed",
      left: startLeft + "px",
      top: startTop + "px",
      width: startW + "px",
      height: startH + "px",
      transform: startTransform,
      pointerEvents: "none",
      zIndex: "99999",
    });
    document.body.appendChild(clone);

    const anim = clone.animate(
      [
        {
          left: startLeft + "px",
          top: startTop + "px",
          width: startW + "px",
          height: startH + "px",
          transform: startTransform,
        },
        {
          left: t.left + "px",
          top: t.top + "px",
          width: t.width + "px",
          height: t.height + "px",
          transform: "rotate(0deg)",
        },
      ],
      { duration: 550, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
    );
    const done = () => {
      clone.remove();
      barImg.style.visibility = "";
    };
    anim.onfinish = done;
    anim.oncancel = done;
  }

  if (barImg.complete && barImg.naturalWidth) fly();
  else barImg.onload = fly;
}

if (stickerBar) {
  stickerBar.querySelectorAll("img").forEach((sticker) => {
    stickerEventsCreator(sticker);
  });
}

// ---------- Botones ----------

// Reset
if (resetBtn) {
  resetBtn.addEventListener("click", () => {
    const placedStickers = albumContainer.querySelectorAll(".sticker-wrapper");
    placedStickers.forEach((s) => s.remove());
    selectedSticker = null;

    stickerBar.innerHTML = "";
    originalStickers.forEach((src, i) => {
      const img = document.createElement("img");
      img.src = src;
      img.dataset.index = i;
      stickerBar.appendChild(img);
      stickerEventsCreator(img);
    });
  });
}

document.addEventListener("DOMContentLoaded", function () {
  if (typeof M !== "undefined") {
    var elems = document.querySelectorAll(".modal");
    M.Modal.init(elems);
  }
});

// Save
if (saveBtn) {
  saveBtn.addEventListener("click", () => {
    // Quitar los controles de la imagen final
    deselectSticker();

    // La imagen se guarda con la resolución del álbum original (no la del
    // tamaño en pantalla), así en el celular también sale en buena calidad.
    // Se limita para no pasarse de lo que los celulares pueden procesar.
    const box = albumContainer.getBoundingClientRect();
    const targetW = Math.min((bgImg && bgImg.naturalWidth) || 2400, 4000);
    let scale = Math.max(2, targetW / box.width);
    const MAX_PIXELS = 14000000; // límite seguro para iPhone / Android
    const pixels = box.width * scale * box.height * scale;
    if (pixels > MAX_PIXELS) scale *= Math.sqrt(MAX_PIXELS / pixels);

    html2canvas(document.querySelector("#album-container2"), {
      backgroundColor: null, // fondo transparente en PNG
      useCORS: true,
      scale: scale,
    })
      .then((canvas) => {
        canvas.toBlob((blob) => {
          if (!blob) {
            alert("No se pudo generar la imagen.");
            return;
          }
          const link = document.createElement("a");
          link.download = "mi-album.png";
          link.href = URL.createObjectURL(blob);
          link.click();
          URL.revokeObjectURL(link.href);
        }, "image/png");
        // Para JPG: reemplaza "image/png" por "image/jpeg", 0.95 y
        // usa backgroundColor: "#ffffff" arriba (JPG no admite transparencia).
      })
      .catch(() => {
        alert(
          "No se pudo guardar. Si abriste el archivo haciendo doble click, " +
            "ábrelo con un servidor local (por ejemplo Live Server de VS Code)."
        );
      });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const images = document.querySelectorAll(".selectable");

  images.forEach((img) => {
    img.addEventListener("click", () => {
      const bgImage = img.dataset.bg;
      // Redirige a la nueva página con parámetro
      window.location.href = `canvas.html?bg=${encodeURIComponent(bgImage)}`;
    });
  });
});
