const SVG_NS = "http://www.w3.org/2000/svg";

const state = {
  tema: null,
  modo: "explorar", // "explorar" | "quiz"
  mostrarPt: true,
  quizAtual: null,
  acertos: 0,
  tentativas: 0,
  audioAtual: null,
};

const els = {
  titulo: document.getElementById("tema-titulo"),
  scene: document.getElementById("scene-wrapper"),
  vocabList: document.getElementById("vocab-list"),
  statusBar: document.getElementById("status-bar"),
  quizBar: document.getElementById("quiz-bar"),
  quizPrompt: document.getElementById("quiz-prompt"),
  quizScore: document.getElementById("quiz-score"),
  btnExplorar: document.getElementById("btn-modo-explorar"),
  btnQuiz: document.getElementById("btn-modo-quiz"),
  btnRepetir: document.getElementById("btn-repetir-audio"),
  togglePt: document.getElementById("toggle-pt"),
};

function obterTemaId() {
  const params = new URLSearchParams(window.location.search);
  return params.get("t") || "al-restaurant";
}

function falar(item) {
  if (state.audioAtual) {
    state.audioAtual.pause();
    state.audioAtual.currentTime = 0;
  }

  // Tenta tocar o arquivo MP3; se ainda não existir, usa Web Speech API (ca-ES)
  const audio = new Audio(item.audio);
  state.audioAtual = audio;

  audio.play().catch(() => {
    falarComSintese(item.ca);
  });
}

function falarComSintese(texto) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(texto);
  utter.lang = "ca-ES";
  utter.rate = 0.92;
  window.speechSynthesis.speak(utter);
}

function atualizarStatus(texto, classe = "") {
  els.statusBar.textContent = texto;
  els.statusBar.className = "status-bar" + (classe ? ` ${classe}` : "");
}

function criarHotspot(item) {
  let shape;
  if (item.shape === "circle") {
    shape = document.createElementNS(SVG_NS, "circle");
    shape.setAttribute("cx", item.coords.cx);
    shape.setAttribute("cy", item.coords.cy);
    shape.setAttribute("r", item.coords.r);
  } else if (item.shape === "polygon") {
    shape = document.createElementNS(SVG_NS, "polygon");
    shape.setAttribute("points", item.coords.points);
  } else {
    shape = document.createElementNS(SVG_NS, "rect");
    shape.setAttribute("x", item.coords.x);
    shape.setAttribute("y", item.coords.y);
    shape.setAttribute("width", item.coords.width);
    shape.setAttribute("height", item.coords.height);
    shape.setAttribute("rx", 8);
  }

  shape.classList.add("hotspot", `tipo-${item.tipo}`);
  shape.dataset.id = item.id;
  shape.setAttribute("role", "button");
  shape.setAttribute("aria-label", item.ca);

  shape.addEventListener("mouseenter", () => {
    if (state.modo !== "explorar") return;
    mostrarItem(item, false);
  });

  shape.addEventListener("click", () => {
    if (state.modo === "explorar") {
      mostrarItem(item, true);
    } else {
      verificarRespostaQuiz(item, shape);
    }
  });

  return shape;
}

function mostrarItem(item, tocarAudio = true) {
  const traducao = state.mostrarPt ? ` — ${item.pt}` : "";
  atualizarStatus(`${item.ca}${traducao}`, `is-${item.tipo}`);
  if (tocarAudio) falar(item);
}

function renderizarCena(tema) {
  const [, , vbW, vbH] = tema.viewBox.split(" ").map(Number);

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", tema.viewBox);

  const img = document.createElementNS(SVG_NS, "image");
  img.setAttribute("href", tema.imagem);
  img.setAttribute("width", vbW);
  img.setAttribute("height", vbH);
  svg.appendChild(img);

  tema.itens.forEach(item => {
    svg.appendChild(criarHotspot(item));
  });

  els.scene.innerHTML = "";
  els.scene.appendChild(svg);
}

function renderizarLista(tema) {
  els.vocabList.innerHTML = "";

  tema.itens.forEach(item => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `vocab-item tipo-${item.tipo}`;
    btn.innerHTML = `
      <span class="ca">${item.ca}</span>
      <span class="pt">${item.pt}</span>
    `;

    btn.addEventListener("click", () => {
      if (state.modo === "quiz") return;
      destacarHotspot(item.id);
      mostrarItem(item, true);
    });

    li.appendChild(btn);
    els.vocabList.appendChild(li);
  });
}

function destacarHotspot(id) {
  document.querySelectorAll(".hotspot").forEach(el => {
    el.classList.toggle("is-active", el.dataset.id === id);
  });
  setTimeout(() => {
    document.querySelectorAll(".hotspot.is-active").forEach(el => {
      el.classList.remove("is-active");
    });
  }, 900);
}

function definirModo(novoModo) {
  state.modo = novoModo;
  els.btnExplorar.classList.toggle("active", novoModo === "explorar");
  els.btnQuiz.classList.toggle("active", novoModo === "quiz");

  if (novoModo === "explorar") {
    els.quizBar.classList.add("hidden");
    atualizarStatus("Passa el ratolí o toca un objecte per escoltar-lo.");
  } else {
    state.acertos = 0;
    state.tentativas = 0;
    els.quizBar.classList.remove("hidden");
    proximaPerguntaQuiz();
  }
}

function proximaPerguntaQuiz() {
  const itens = state.tema.itens;
  const aleatorio = itens[Math.floor(Math.random() * itens.length)];
  state.quizAtual = aleatorio;

  els.quizPrompt.textContent = "Escolta i toca l'objecte correcte";
  els.quizScore.textContent = `${state.acertos} / ${state.tentativas}`;
  atualizarStatus("On és...?");
  falar(aleatorio);
}

function verificarRespostaQuiz(itemClicado, shapeEl) {
  if (!state.quizAtual) return;
  state.tentativas += 1;

  if (itemClicado.id === state.quizAtual.id) {
    state.acertos += 1;
    shapeEl.classList.add("quiz-correct");
    atualizarStatus(`Molt bé! ${itemClicado.ca}`, "is-ok");
    setTimeout(() => {
      shapeEl.classList.remove("quiz-correct");
      proximaPerguntaQuiz();
    }, 1000);
  } else {
    shapeEl.classList.add("quiz-wrong");
    atualizarStatus(`No, això és ${itemClicado.ca}. Torna-ho a provar!`, "is-err");
    setTimeout(() => {
      shapeEl.classList.remove("quiz-wrong");
    }, 700);
  }

  els.quizScore.textContent = `${state.acertos} / ${state.tentativas}`;
}

async function iniciar() {
  const temaId = obterTemaId();
  try {
    const res = await fetch(`data/temas/${encodeURIComponent(temaId)}.json`);
    if (!res.ok) throw new Error("Tema no trobat");
    state.tema = await res.json();

    document.title = `${state.tema.titulo} — Català Visual`;
    els.titulo.textContent = state.tema.titulo;

    renderizarCena(state.tema);
    renderizarLista(state.tema);
  } catch (err) {
    atualizarStatus("Error carregant el tema. Obre el projecte amb un servidor local.", "is-err");
    console.error(err);
  }

  els.btnExplorar.addEventListener("click", () => definirModo("explorar"));
  els.btnQuiz.addEventListener("click", () => definirModo("quiz"));
  els.btnRepetir.addEventListener("click", () => {
    if (state.quizAtual) falar(state.quizAtual);
  });
  els.togglePt.addEventListener("change", (e) => {
    state.mostrarPt = e.target.checked;
    document.body.classList.toggle("hide-pt", !state.mostrarPt);
  });
}

iniciar();
