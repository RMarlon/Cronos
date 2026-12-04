(() => {
  "use strict";

  // ---------- Ajustes do GPS ----------
  const PRECISAO_MAX_M = 30; // ignora posições com precisão pior que isso (metros)
  const MOVIMENTO_MIN_M = 2; // movimento mínimo para contar, em metros
  const FATOR_PRECISAO = 3; // só conta o trecho se for maior que 3x a imprecisão do GPS
  const LIMITE_MAX_M = 25; // teto para o limite acima, para não demorar demais a atualizar
  const VELOCIDADE_MAX_MS = 12; // acima disso (~43 km/h) é considerado salto do GPS

  // ---------- Estado ----------
  const estado = {
    rodando: false,
    pausado: false,
    inicioMs: 0, // horário real (Date.now) em que o trecho atual começou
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

  function formatarTempo(ms) {
    const t = Math.max(0, Math.floor(ms));
    const h = String(Math.floor(t / 3_600_000)).padStart(2, "0");
    const m = String(Math.floor((t % 3_600_000) / 60_000)).padStart(2, "0");
    const s = String(Math.floor((t % 60_000) / 1000)).padStart(2, "0");
    const cs = String(Math.floor((t % 1000) / 10)).padStart(2, "0");
    return `${h}:${m}:${s}.${cs}`;
  }

  // Até 999 m mostra em metros ("350 m"); de 1000 m em diante mostra em km ("1,25 km").
  function formatarDistancia(km) {
    const metros = Math.round(km * 1000);
    if (metros < 1000) {
      return `${metros} m`;
    }
    return `${km.toFixed(2).replace(".", ",")} km`;
  }

  // ---------- Tempo ----------
  // Usa Date.now() (horário real): continua correto mesmo se o celular
  // suspender a página enquanto a tela está bloqueada.
  function decorridoMs() {
    return estado.rodando && !estado.pausado
      ? estado.acumuladoMs + (Date.now() - estado.inicioMs)
      : estado.acumuladoMs;
  }

  // ---------- Render ----------
  function atualizarDisplay() {
    const ms = decorridoMs();
    const horas = ms / 3_600_000;
    const km = estado.distanciaKm;
    const vel = horas > 0 && km > 0 ? km / horas : 0;

    elTempo.textContent = formatarTempo(ms);
    elDistancia.textContent = formatarDistancia(km);
    elVelocidade.textContent = vel.toFixed(1).replace(".", ",");
  }

  function render() {
    cancelAnimationFrame(estado.rafId); // evita dois "loops" ao mesmo tempo
    atualizarDisplay();

    if (estado.rodando && !estado.pausado) {
      estado.rafId = requestAnimationFrame(render);
    }
  }

  // ---------- Status temporário no display ----------
  let statusTimeout = null;

  function setStatus(txt, duracaoMs = 3000) {
    elStatus.textContent = txt;
    clearTimeout(statusTimeout);
    statusTimeout = setTimeout(() => {
      elStatus.textContent = "";
    }, duracaoMs);
  }

  // ---------- Manter a tela acesa (Wake Lock) ----------
  let wakeLock = null;

  async function pedirWakeLock() {
    if (wakeLock) return true;
    if (!("wakeLock" in navigator)) return false;

    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
      });
      return true;
    } catch (err) {
      console.warn("Não foi possível manter a tela acesa:", err);
      return false;
    }
  }

  async function liberarWakeLock() {
    if (!wakeLock) return;
    try {
      await wakeLock.release();
    } catch (err) {
      console.warn("Falha ao liberar a tela:", err);
    }
    wakeLock = null;
  }

  // ---------- GPS ----------
  function processarPosicao(pos) {
    // durante a pausa, ignora o GPS (distância só conta com a corrida rodando)
    if (estado.pausado) return;

    const { latitude, longitude, accuracy } = pos.coords;
    if (accuracy > PRECISAO_MAX_M) return;

    const atual = { lat: latitude, lon: longitude, t: pos.timestamp };

    // primeira posição (ou primeira depois de retomar): só define a referência
    if (!estado.ultimaPos) {
      estado.ultimaPos = atual;
      return;
    }

    const metros = haversineKm(estado.ultimaPos, atual) * 1000;
    const segundos = (atual.t - estado.ultimaPos.t) / 1000;
    if (segundos <= 0) return;

    // Movimento pequeno perto da imprecisão do GPS (oscilação com o celular
    // parado): não conta e mantém a referência, assim os passos pequenos vão
    // se acumulando até passarem do limite.
    const limite = Math.min(
      LIMITE_MAX_M,
      Math.max(MOVIMENTO_MIN_M, accuracy * FATOR_PRECISAO),
    );
    if (metros < limite) return;

    // Velocidade impossível (salto do GPS): descarta o trecho e recomeça dali.
    if (metros / segundos > VELOCIDADE_MAX_MS) {
      estado.ultimaPos = atual;
      return;
    }

    // Trecho válido. Se a página ficou suspensa (tela bloqueada), este trecho
    // é uma linha reta entre o último ponto antes e o primeiro depois.
    estado.distanciaKm += metros / 1000;
    estado.ultimaPos = atual;
  }

  // ---------- Fonte da localização ----------
  // No app (Capacitor), usa o plugin nativo, que continua rastreando com a
  // tela bloqueada. No navegador, usa o GPS do próprio navegador.
  const Cap = window.Capacitor;
  const ehApp =
    !!Cap && typeof Cap.isNativePlatform === "function" && Cap.isNativePlatform();
  const GpsNativo = ehApp && Cap.Plugins ? Cap.Plugins.BackgroundGeolocation : null;
  let gpsNativoAtivo = false;

  // --- navegador ---
  function tratarErroGps(err) {
    if (err.code === 1) setStatus("Permissão de localização negada.");
    else setStatus("Sinal de GPS instável…");
  }

  // --- app ---
  function tratarErroNativo(erro) {
    if (erro.code === "NOT_AUTHORIZED") {
      setStatus("Permissão de localização negada.", 6000);
      if (
        confirm(
          "O Cronos precisa da sua localização. Abrir as configurações do celular?",
        )
      ) {
        GpsNativo.openSettings();
      }
    } else {
      setStatus("Sinal de GPS instável…");
    }
  }

  function comecarWatchNativo() {
    if (gpsNativoAtivo) return;
    gpsNativoAtivo = true;

    GpsNativo.start(
      {
        backgroundTitle: "Cronos",
        backgroundMessage: "Registrando sua corrida",
        requestPermissions: true,
        stale: false,
        distanceFilter: 0,
      },
      (location, erro) => {
        if (erro) {
          tratarErroNativo(erro);
          return;
        }
        if (!location) return;

        // converte para o formato que o processarPosicao já entende
        processarPosicao({
          coords: {
            latitude: location.latitude,
            longitude: location.longitude,
            accuracy: location.accuracy,
          },
          timestamp: location.time || Date.now(),
        });
      },
    ).catch((err) => {
      gpsNativoAtivo = false;
      console.warn("Falha ao iniciar a localização nativa:", err);
      setStatus("Não foi possível iniciar o GPS do app.", 6000);
    });
  }

  // --- os dois ---
  function comecarWatch() {
    if (GpsNativo) {
      comecarWatchNativo();
      return;
    }
    if (!("geolocation" in navigator)) return;

    estado.watchId = navigator.geolocation.watchPosition(
      processarPosicao,
      tratarErroGps,
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10_000 },
    );
  }

  function iniciarGps() {
    if (ehApp && !GpsNativo) {
      setStatus(
        "Plugin de localização não encontrado. Rode 'npx cap sync' e instale o app de novo.",
        8000,
      );
      return;
    }
    if (!GpsNativo && !("geolocation" in navigator)) {
      setStatus("GPS não suportado neste dispositivo.");
      return;
    }
    setStatus("Aguardando sinal de GPS…");

    estado.ultimaPos = null;
    estado.distanciaKm = 0;

    comecarWatch();
  }

  function pararGps() {
    if (GpsNativo) {
      if (gpsNativoAtivo) {
        gpsNativoAtivo = false;
        GpsNativo.stop().catch((err) =>
          console.warn("Falha ao parar a localização nativa:", err),
        );
      }
      return;
    }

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
    estado.inicioMs = Date.now();
    estado.acumuladoMs = 0;
    estado.distanciaKm = 0;

    iniciarGps();

    // No navegador, mantém a tela acesa. No app, o serviço nativo continua
    // rastreando mesmo com a tela bloqueada.
    if (!ehApp) {
      pedirWakeLock().then((ok) => {
        if (!ok) {
          setStatus(
            "Não foi possível manter a tela acesa. Não bloqueie o celular durante a corrida.",
            6000,
          );
        }
      });
    }

    btnIniciar.disabled = true;
    btnPausar.disabled = false;
    btnFinalizar.disabled = false;

    render();
  }

  function togglePausa() {
    if (!estado.rodando) return;

    if (estado.pausado) {
      // Retomar
      estado.inicioMs = Date.now();
      estado.pausado = false;
      estado.ultimaPos = null; // recomeça a referência: não liga o ponto da pausa ao novo
      btnPausar.innerHTML = 'Pausar <i class="fa-solid fa-pause"></i> Retornar';
      render();
    } else {
      // Pausar
      estado.acumuladoMs += Date.now() - estado.inicioMs;
      estado.pausado = true;
      cancelAnimationFrame(estado.rafId);
      atualizarDisplay(); // congela o valor exato
      btnPausar.innerHTML = 'Retornar <i class="fa-solid fa-play"></i> Pausar';
    }
  }

  function finalizar() {
    if (!estado.rodando) return;

    // congela tempo
    if (!estado.pausado) {
      estado.acumuladoMs += Date.now() - estado.inicioMs;
    }
    estado.rodando = false;
    estado.pausado = false;

    cancelAnimationFrame(estado.rafId);
    pararGps();
    liberarWakeLock();
    atualizarDisplay();

    const corrida = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      distanciaKm: estado.distanciaKm,
      duracaoMs: estado.acumuladoMs,
    };

    if (corrida.distanciaKm > 0.01) {
      adicionarCorrida(corrida);
      setStatus(
        `Finalizada · ${formatarDistancia(corrida.distanciaKm)} em ${formatarTempo(corrida.duracaoMs)}`,
      );
    } else {
      setStatus("Corrida muito curta: não foi salva no histórico.");
    }

    btnIniciar.disabled = false;
    btnPausar.disabled = true;
    btnFinalizar.disabled = true;
    btnPausar.innerHTML = 'Pausar <i class="fa-solid fa-pause"></i> Retornar';
  }

  // ---------- Quando a página volta a ficar visível ----------
  // No navegador: ao bloquear a tela ou trocar de app, o "tela acesa" é
  // liberado e o GPS pode ser suspenso, então refazemos os dois ao voltar.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !estado.rodando) return;

    if (!ehApp) pedirWakeLock();

    if (!estado.pausado) {
      // no navegador o GPS pode ter sido suspenso: reinicia a escuta;
      // no app o serviço nativo continua rodando, então não mexe nele
      if (!ehApp) {
        pararGps();
        comecarWatch();
      }
      render(); // atualiza o cronômetro na hora
    }
  });

  // ---------- Eventos ----------
  btnIniciar.addEventListener("click", iniciar);
  btnPausar.addEventListener("click", togglePausa);
  btnFinalizar.addEventListener("click", finalizar);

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
    card.className = "corrida-card";
    card.dataset.id = corrida.id;

    card.innerHTML = `
      <div>
        <h3>Distância Percorrida</h3>
        <p class="negrito">
          ${formatarDistancia(corrida.distanciaKm)}
          <i class="fa-solid fa-person-running"></i>
        </p>
      </div>
      <div class="corrida-card__info">
        <h3>
          <i class="fa-solid fa-calendar-check"></i>
          Data - hora e dia
        </h3>
        <p class="leve">${formatarData(corrida.timestamp)}</p>
        <p class="leve">
          ${formatarHora(corrida.timestamp)}
          · ${formatarTempo(corrida.duracaoMs)}
        </p>
        <p class="negrito">${diaSemana(corrida.timestamp)}</p>
        <button class="btn btn-delete" aria-label="Apagar esta corrida">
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
        '<p class="historico-vazio">Nenhuma corrida registrada ainda.</p>';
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