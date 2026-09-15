(() => {
  "use strict";

  // ---------- Estado ----------
  const estado = {
    rodando: false,
    pausado: false,
    inicioMs: 0,
    acumuladoMs: 0,
    distanciaKm: 0,
    ultimaPos: null,
    watchId: null,
    rafId: null,
  };

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);

  const elTempo = $("tempo");
  const elDistancia = $("distancia");
  const elVelocidade = $("velocidade");
  const elStatus = $("status");
  const elLista = $("lista-historico");

  const btnIniciar = document.querySelector(".btn-start");
  const btnPausar = document.querySelector(".btn-stop-go");
  const btnFinalizar = document.querySelector(".btn-finally");
  const btnLimpar = document.querySelector(".btn-clear-history");

  // ---------- Utilidades puras ----------
  const R_TERRA_KM = 6371;
  const toRad = (d) => (d * Math.PI) / 180;

  function haversineKm(a, b) {
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 2 * R_TERRA_KM * Math.asin(Math.sqrt(h));
  }

  function segmentoValido(km) {
    return km > 0.002 && km < 0.2;
  }

  function formatarTempo(ms) {
    const t = Math.max(0, Math.floor(ms));
    const h = String(Math.floor(t / 3_600_000)).padStart(2, "0");
    const m = String(Math.floor((t % 3_600_000) / 60_000)).padStart(2, "0");
    const s = String(Math.floor((t % 60_000) / 1000)).padStart(2, "0");
    const cs = String(Math.floor((t % 1000) / 10)).padStart(2, "0");
    return `${h}:${m}:${s}.${cs}`;
  }

  function formatarDistancia(km) {
    if (km < 1) {
      const metros = Math.round(km * 1000);
      return `${metros} m`;
    }
    return `${km.toFixed(2).replace(".", ",")} km`;
  }

  // ---------- Tempo ----------
  function decorridoMs() {
    return estado.rodando
      ? estado.acumuladoMs + (performance.now() - estado.inicioMs)
      : estado.acumuladoMs;
  }

  // ---------- Render ----------
  function render() {
    const ms = decorridoMs();
    const horas = ms / 3_600_000;
    const km = estado.distanciaKm;
    const vel = horas > 0 && km > 0 ? km / horas : 0;

    elTempo.textContent = formatarTempo(ms);
    elDistancia.textContent = formatarDistancia(km);
    elVelocidade.textContent = vel.toFixed(1).replace(".", ",");

    if (estado.rodando && !estado.pausado) {
      estado.rafId = requestAnimationFrame(render);
    }
  }

  // ---------- Status temporário no display ----------
  let statusTimeout = null;

  function setStatus(txt) {
    elStatus.textContent = txt;
    clearTimeout(statusTimeout);
    statusTimeout = setTimeout(() => {
      elStatus.textContent = "";
    }, 3000);
  }

  // ---------- GPS ----------
  function iniciarGps() {
    if (!("geolocation" in navigator)) {
      setStatus("GPS não suportado neste dispositivo.");
      return;
    }
    setStatus("Aguardando sinal de GPS…");

    estado.ultimaPos = null;
    estado.distanciaKm = 0;

    estado.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.accuracy > 30) return;

        const atual = { lat: pos.coords.latitude, lon: pos.coords.longitude };

        if (estado.ultimaPos) {
          const d = haversineKm(estado.ultimaPos, atual);
          if (segmentoValido(d)) estado.distanciaKm += d;
        }
        estado.ultimaPos = atual;
      },
      (err) => {
        if (err.code === 1) setStatus("Permissão de localização negada.");
        else setStatus("Sinal de GPS instável…");
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10_000 },
    );
  }

  function pararGps() {
    if (estado.watchId != null) {
      navigator.geolocation.clearWatch(estado.watchId);
      estado.watchId = null;
    }
  }

  // ---------- Controles ----------
  function iniciar() {
    if (estado.rodando) return;

    estado.rodando = true;
    estado.pausado = false;
    estado.inicioMs = performance.now();
    estado.acumuladoMs = 0;
    estado.distanciaKm = 0;

    iniciarGps();

    btnIniciar.disabled = true;
    btnPausar.disabled = false;
    btnFinalizar.disabled = false;

    render();
  }

  function togglePausa() {
    if (!estado.rodando) return;

    if (estado.pausado) {
      // Retomar
      estado.inicioMs = performance.now();
      estado.pausado = false;
      btnPausar.innerHTML = 'Pausar <i class="fa-solid fa-pause"></i> Retornar';
      render();
    } else {
      // Pausar
      estado.acumuladoMs += performance.now() - estado.inicioMs;
      estado.pausado = true;
      cancelAnimationFrame(estado.rafId);
      btnPausar.innerHTML = 'Retornar <i class="fa-solid fa-play"></i> Pausar';
    }
  }

  function finalizar() {
    if (!estado.rodando) return;

    // congela tempo
    if (!estado.pausado) {
      estado.acumuladoMs += performance.now() - estado.inicioMs;
    }
    estado.rodando = false;
    estado.pausado = false;

    cancelAnimationFrame(estado.rafId);
    pararGps();

    const ms = estado.acumuladoMs;
    const km = estado.distanciaKm;

    // TODO: salvar no histórico (próximo passo)
    const corrida = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      distanciaKm: estado.distanciaKm,
      duracaoMs: estado.acumuladoMs,
    };

    if (corrida.distanciaKm > 0.01) {
      adicionarCorrida(corrida);
    }

    setStatus(
      `Finalizada · ${corrida.distanciaKm.toFixed(3)} km em ${formatarTempo(corrida.duracaoMs)}`,
    );

    setStatus(`Finalizada · ${km.toFixed(3)} km em ${formatarTempo(ms)}`);

    btnIniciar.disabled = false;
    btnPausar.disabled = true;
    btnFinalizar.disabled = true;
    btnPausar.innerHTML = 'Pausar <i class="fa-solid fa-pause"></i> Retornar';
  }

  // ---------- Eventos ----------
  btnIniciar.addEventListener("click", iniciar);
  btnPausar.addEventListener("click", togglePausa);
  btnFinalizar.addEventListener("click", finalizar);

  if (btnLimpar) {
    btnLimpar.addEventListener("click", () => {
      // TODO: limpar histórico
      console.log("Limpar histórico (a implementar)");
    });
  }

  // Estado inicial
  btnPausar.disabled = true;
  btnFinalizar.disabled = true;

  // ==========================================================
  // HISTÓRICO
  // ==========================================================
  const CHAVE_STORAGE = "cronos.corridas.v1";

  // ---------- Persistência ----------
  function carregarCorridas() {
    try {
      const raw = localStorage.getItem(CHAVE_STORAGE);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      console.warn("Falha ao carregar histórico:", err);
      return [];
    }
  }

  function salvarCorridas(lista) {
    try {
      localStorage.setItem(CHAVE_STORAGE, JSON.stringify(lista));
    } catch (err) {
      console.warn("Falha ao salvar histórico:", err);
    }
  }

  // ---------- Formatação de data ----------
  const DIAS = [
    "Domingo",
    "Segunda",
    "Terça",
    "Quarta",
    "Quinta",
    "Sexta",
    "Sábado",
  ];

  function formatarData(ts) {
    const d = new Date(ts);
    const dia = String(d.getDate()).padStart(2, "0");
    const mes = String(d.getMonth() + 1).padStart(2, "0");
    return `${dia}/${mes}`;
  }

  function formatarHora(ts) {
    const d = new Date(ts);
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }

  function diaSemana(ts) {
    return DIAS[new Date(ts).getDay()];
  }

  // ---------- Criar um card ----------
  function criarCard(corrida) {
    const card = document.createElement("div");
    card.className =
      "flex justify-around border rounded-md border-gray-800 bg-gray-800 " +
      "shadow shadow-white/25 p-4 italic";
    card.dataset.id = corrida.id;

    card.innerHTML = `
      <div>
        <h3>Distância Percorrida</h3>
        <p class="font-bold">
          ${corrida.distanciaKm.toFixed(3)} km
          <i class="fa-solid fa-person-running"></i>
        </p>
      </div>
      <div class="flex items-center gap-4">
        <h3>
          <i class="fa-solid fa-calendar-check"></i>
          Data - hora e dia
        </h3>
        <p class="font-extralight">${formatarData(corrida.timestamp)}</p>
        <p class="font-extralight">
          ${formatarHora(corrida.timestamp)}
          · ${formatarTempo(corrida.duracaoMs)}
        </p>
        <p class="font-bold">${diaSemana(corrida.timestamp)}</p>
        <button
          class="btn-delete flex text-wh border py-2 px-2 rounded-md bg-red-400
                 hover:bg-red-300 cursor-pointer duration-200 ease-in-out"
        >
          Apagar <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    `;

    card
      .querySelector(".btn-delete")
      .addEventListener("click", () => apagarCorrida(corrida.id));

    return card;
  }

  // ---------- Renderizar tudo ----------
  function renderizarHistorico() {
    const lista = carregarCorridas();
    elLista.innerHTML = "";

    if (lista.length === 0) {
      elLista.innerHTML =
        '<p class="text-center text-gray-500 italic py-4">' +
        "Nenhuma corrida registrada ainda.</p>";
      return;
    }

    // mais recentes primeiro
    lista
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .forEach((corrida) => elLista.appendChild(criarCard(corrida)));
  }

  // ---------- Ações ----------
  function adicionarCorrida(corrida) {
    const lista = carregarCorridas();
    lista.push(corrida);
    salvarCorridas(lista);
    renderizarHistorico();
  }

  function apagarCorrida(id) {
    const lista = carregarCorridas().filter((c) => c.id !== id);
    salvarCorridas(lista);
    renderizarHistorico();
  }

  function limparHistorico() {
    if (!confirm("Apagar todas as corridas do histórico?")) return;
    salvarCorridas([]);
    renderizarHistorico();
  }

  // ---------- Eventos ----------
  if (btnLimpar) {
    btnLimpar.addEventListener("click", limparHistorico);
  }

  // Render inicial ao carregar a página
  renderizarHistorico();
})();
