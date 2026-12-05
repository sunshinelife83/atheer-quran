import { parseSurahList } from "../api/metadata.js";
import { RadioRecovery } from "../audio/radio-recovery.js";
import { SUWAR, adjacentSurahId, formatTime, streamUrl } from "../data/quran.js";
import { getOfflineAudio, listOfflineAudioMeta, saveOfflineAudio } from "../storage/offline-audio.js";
import { findProgressEntry, getLatestProgress, makeTrackKey, writeJson, writeStorage } from "../state/store.js";
import { ICONS } from "../ui/icons.js";
import { syncRangeFill, swapButtonIcon } from "../ui/view-engine.js";
import { refreshHomeDownloads, resumeActionMarkup } from "../views/renderers.js";

export function createPlayerController({ els, state, onRenderTab, onNotifyOffline }) {
  let playbackIntent = 0;
  let isSwitchingTrack = false;
  let lastProgressSaveAt = 0;
  let lastProgressSaveKey = "";

  const radioRecovery = new RadioRecovery(els.audio, (status, attempt) => {
    const messages = {
      connecting: "جارٍ الاتصال بالبث المباشر…",
      live: "يبث الآن مباشرة",
      interrupted: "انقطع الاتصال مؤقتًا؛ ستتم إعادة المحاولة تلقائيًا…",
      retrying: `جارٍ استعادة البث (المحاولة ${attempt})…`,
      paused: "البث متوقف مؤقتًا",
      "interaction-required": "اضغط تشغيل لاستئناف البث"
    };
    const label = els.liveRow.querySelector("span");
    if (label) label.textContent = messages[status] || messages.connecting;
  });

  function showPlaybackError(error, customMessage = "") {
    const message = customMessage || (error?.name === "NotAllowedError"
      ? "يتطلب التشغيل تفاعلًا. اضغط تشغيل للمحاولة مجددًا."
      : "تعذر تشغيل الصوت. تحقق من اتصالك أو جرّب مصدرًا آخر.");
    els.playbackStatus.textContent = message;
    els.playbackStatus.classList.remove("hidden");
  }

  function clearPlaybackError() {
    els.playbackStatus.textContent = "";
    els.playbackStatus.classList.add("hidden");
  }

  function isCurrentSurahPlaying(reciterId, moshafId, surahId) {
    const track = state.currentAudio;
    if (!track || track.isRadio || els.audio.paused) return false;
    if (Number(track.reciterId) !== Number(reciterId) || Number(track.surahId) !== Number(surahId)) return false;
    if (moshafId && track.moshafId) return Number(track.moshafId) === Number(moshafId);
    return true;
  }

  function playbackActionLabel(button, playing) {
    const label = button.getAttribute("aria-label") || "تشغيل";
    return label.replace(/^(?:تشغيل|إيقاف(?: مؤقت)?)/, playing ? "إيقاف مؤقت" : "تشغيل");
  }

  function syncHomeResumeControls() {
    const latest = getLatestProgress(state.progress);
    const playing = !!latest && isCurrentSurahPlaying(latest.reciterId, latest.moshafId, latest.surahId);
    document.querySelectorAll(".cta-button[data-resume-latest]").forEach((button) => {
      button.classList.toggle("is-playing", playing);
      button.setAttribute("aria-label", playing ? "إيقاف مؤقت" : "استكمال الاستماع");
      if (latest) button.innerHTML = resumeActionMarkup(latest, playing);
    });
  }

  function isContainerPlaying(container, track, paused) {
    const isMiniItem = container.matches(".mini-item");
    const radioBtn = isMiniItem ? (container.matches("[data-play-radio]") ? container : null) : container.querySelector("[data-play-radio]");
    const surahBtn = isMiniItem ? null : container.querySelector("[data-play-surah]");
    const dlBtn = isMiniItem ? (container.matches("[data-play-download]") ? container : null) : container.querySelector("[data-play-download]");
    const resumeBtn = isMiniItem ? (container.matches("[data-resume-latest]") ? container : null) : null;
    const historyBtn = isMiniItem ? null : container.querySelector("[data-history-play]");

    let playing = false;
    if (radioBtn && track?.isRadio) {
      const radio = state.radiosById.get(Number(radioBtn.dataset.playRadio));
      playing = !!radio && radio.url === track.url && !paused;
    } else if (surahBtn && track && !track.isRadio) {
      playing = state.activeTrackKey === makeTrackKey(surahBtn.dataset.reciter, surahBtn.dataset.moshaf, surahBtn.dataset.playSurah) && !paused;
    } else if (dlBtn && track?.downloadedId) {
      playing = track.downloadedId === dlBtn.dataset.playDownload && !paused;
    } else if (historyBtn && track && !track.isRadio) {
      const item = state.progress[historyBtn.dataset.historyPlay];
      playing = !!item && isCurrentSurahPlaying(item.reciterId, item.moshafId, item.surahId);
    } else if (resumeBtn) {
      const latest = getLatestProgress(state.progress);
      playing = !!latest && isCurrentSurahPlaying(latest.reciterId, latest.moshafId, latest.surahId);
    }

    return { playing, isMiniItem, radioBtn, btn: radioBtn || surahBtn || dlBtn || historyBtn || resumeBtn };
  }

  function syncPlayingCards() {
    const track = state.currentAudio;
    const paused = els.audio.paused;
    // Skip expensive full-grid DOM walks when nothing is playing or highlighted.
    if (!track && !els.view.querySelector(".card.playing, .mini-item.playing, .play-button.active")) {
      return;
    }
    document.querySelectorAll(".card, .mini-item[data-play-radio], .mini-item[data-play-download], .mini-item[data-resume-latest]").forEach((container) => {
      const { playing, isMiniItem, radioBtn, btn } = isContainerPlaying(container, track, paused);
      container.classList.toggle("playing", playing);
      const liveBadge = container.querySelector(".live-badge");
      if (liveBadge && radioBtn) {
        liveBadge.innerHTML = `<i class="live-dot" aria-hidden="true"></i>${playing ? "قيد التشغيل" : "بث مباشر"}`;
      }
      if (!btn) return;
      const iconTarget = isMiniItem ? btn.querySelector(".mini-item-icon") : btn;
      if (iconTarget) swapButtonIcon(iconTarget, playing ? ICONS.pause : ICONS.play);
      if (!isMiniItem) {
        btn.classList.toggle("active", playing);
        btn.title = playing ? "إيقاف مؤقت" : "تشغيل";
        btn.setAttribute("aria-label", playbackActionLabel(btn, playing));
      }
    });
    syncHomeResumeControls();
  }

  function updatePlayer() {
    const track = state.currentAudio;
    const isPlayerVisible = Boolean(track) && !state.playerMinimized;
    document.body.classList.toggle("has-player", isPlayerVisible);
    els.player.classList.toggle("player-hidden", !isPlayerVisible);
    els.unhidePlayer.classList.toggle("fab-hidden", !track || !state.playerMinimized);
    els.player.classList.toggle("expanded", state.playerExpanded);
    els.player.classList.toggle("is-playing", !!track && !els.audio.paused);
    if (els.playerTools) {
      els.playerTools.inert = !state.playerExpanded;
      els.playerTools.setAttribute("aria-hidden", String(!state.playerExpanded));
    }
    els.repeat.classList.toggle("active", state.repeatOne);
    els.expand.classList.toggle("active", state.playerExpanded);
    els.expand.innerHTML = state.playerExpanded ? ICONS.chevronDown : ICONS.chevronUp;
    els.expand.setAttribute("aria-expanded", String(state.playerExpanded));
    syncPlayingCards();
    if (!track) {
      if (els.fabTrackLabel) els.fabTrackLabel.textContent = "المشغل";
      return;
    }
    els.title.textContent = track.title;
    if (els.fabTrackLabel) els.fabTrackLabel.textContent = track.title;
    els.subtitle.textContent = track.isRadio ? "بث مباشر" : `${track.subtitle}${track.riwayahName ? ` - ${track.riwayahName}` : ""}`;
    els.trackIcon.innerHTML = track.isRadio ? ICONS.broadcast : ICONS.music;
    els.seekRow.classList.toggle("hidden", track.isRadio);
    els.liveRow.classList.toggle("hidden", !track.isRadio);
    els.eqBars.classList.toggle("hidden", els.audio.paused);
    els.speed.disabled = track.isRadio;
    els.prev.disabled = track.isRadio;
    els.next.disabled = track.isRadio;
    swapButtonIcon(els.playPause, els.audio.paused ? ICONS.play : ICONS.pause);
  }

  function writeProgressRecord() {
    const track = state.currentAudio;
    if (!track || track.isRadio || !track.reciterId || !track.surahId) return;
    const rawDuration = els.audio.duration;
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : 0;
    const rawCurrent = els.audio.currentTime;
    const timestamp = Number.isFinite(rawCurrent) && rawCurrent >= 0 ? Math.round(rawCurrent) : 0;
    const key = makeTrackKey(track.reciterId, track.moshafId, track.surahId);
    lastProgressSaveKey = key;
    lastProgressSaveAt = Date.now();
    state.progress[key] = {
      surahId: track.surahId,
      surahName: track.title,
      reciterId: track.reciterId,
      reciterName: track.subtitle,
      moshafId: track.moshafId || 0,
      moshafName: track.moshafName || "",
      riwayahName: track.riwayahName || "",
      serverUrl: track.serverUrl || "",
      timestamp,
      duration,
      updatedAt: new Date().toISOString()
    };
    writeJson("atheer_local_progress", state.progress);
  }

  function saveProgressThrottled() {
    const track = state.currentAudio;
    if (!track || track.isRadio || !track.reciterId || !track.surahId) return;
    const key = makeTrackKey(track.reciterId, track.moshafId, track.surahId);
    if (key === lastProgressSaveKey && Date.now() - lastProgressSaveAt < 5000) return;
    writeProgressRecord();
  }

  function setSleepTimer(minutes) {
    clearTimeout(state.sleepTimerId);
    state.sleepTimerId = null;
    if (!minutes) return;
    state.sleepTimerId = setTimeout(() => {
      state.sleepTimerId = null;
      radioRecovery.pause();
      els.audio.pause();
      els.sleep.value = "0";
      updatePlayer();
    }, minutes * 60 * 1000);
  }

  function currentLibraryReciter(reciterId, moshafId) {
    const group = state.groupedRewayat[state.selectedRewayahKey];
    return group?.reciters.find((reciter) => reciter.reciterId === Number(reciterId) && reciter.moshaf.id === Number(moshafId));
  }

  function findReciter(reciterId, riwayahName = "", moshafId = 0) {
    const groups = Object.values(state.groupedRewayat);
    if (riwayahName) {
      const exactGroup = groups.find((group) => group.riwayahName === riwayahName);
      const exact = exactGroup?.reciters.find((r) => r.reciterId === Number(reciterId) && (!moshafId || r.moshaf.id === Number(moshafId)));
      if (exact) return exact;
    }
    for (const group of groups) {
      const found = group.reciters.find((r) => r.reciterId === Number(reciterId) && (!moshafId || r.moshaf.id === Number(moshafId)));
      if (found) return found;
    }
    return null;
  }

  function playAudio(track, intent = ++playbackIntent) {
    const url = String(track?.url || "");
    if (!url) {
      showPlaybackError(new Error("Missing stream URL"));
      return;
    }
    if (!navigator.onLine && !url.startsWith("blob:")) {
      radioRecovery.stop();
      onNotifyOffline("هذا الصوت غير محفوظ على الجهاز؛ اتصل بالإنترنت أو اختر سورة من تنزيلاتي.");
      return;
    }

    // Persist the outgoing track before replacing audio src fires a pause event.
    writeProgressRecord();
    isSwitchingTrack = true;

    if (state.activeBlobUrl && state.activeBlobUrl !== url) {
      URL.revokeObjectURL(state.activeBlobUrl);
      state.activeBlobUrl = "";
    }
    radioRecovery.stop();
    clearPlaybackError();

    state.currentAudio = track;
    state.activeTrackKey = track.isRadio ? "" : makeTrackKey(track.reciterId, track.moshafId, track.surahId);
    state.activeDownloadId = track.downloadedId || "";

    if (!track.isRadio) {
      const saved = findProgressEntry(state.progress, track.reciterId, track.moshafId, track.surahId);
      if (saved && saved.timestamp > 5 && saved.timestamp < (saved.duration || 0) - 10) {
        els.audio.dataset.resumeTime = String(saved.timestamp);
      } else {
        delete els.audio.dataset.resumeTime;
      }
    } else {
      delete els.audio.dataset.resumeTime;
    }

    els.audio.src = url;
    isSwitchingTrack = false;
    if (track.isRadio) radioRecovery.start(url);
    els.audio.loop = state.repeatOne && !track.isRadio;
    els.audio.playbackRate = Number(els.speed.value);
    els.audio.volume = Number(els.volume.value);
    els.audio.play().then(() => {
      if (intent === playbackIntent) updatePlayer();
    }).catch((error) => {
      if (intent === playbackIntent && error?.name !== "AbortError") showPlaybackError(error);
    });
    updatePlayer();
  }

  function toggleCurrentSurah(reciterId, moshafId, surahId) {
    const track = state.currentAudio;
    if (!track || track.isRadio) return false;
    if (Number(track.reciterId) !== Number(reciterId) || Number(track.surahId) !== Number(surahId)) return false;
    if (moshafId && track.moshafId && Number(track.moshafId) !== Number(moshafId)) return false;

    if (els.audio.paused) {
      const intent = playbackIntent;
      els.audio.play()
        .then(() => { if (intent === playbackIntent) clearPlaybackError(); })
        .catch((error) => { if (intent === playbackIntent) showPlaybackError(error); });
    } else {
      els.audio.pause();
    }
    updatePlayer();
    return true;
  }

  function startDownloadedAudio(downloadRecord, intent) {
    if (state.activeBlobUrl) URL.revokeObjectURL(state.activeBlobUrl);
    state.activeBlobUrl = URL.createObjectURL(downloadRecord.audioBlob);
    const dlReciter = findReciter(downloadRecord.reciterId, downloadRecord.riwayahName, downloadRecord.moshafId);
    const surahList = dlReciter ? parseSurahList(dlReciter.moshaf.surah_list) : null;
    playAudio({
      url: state.activeBlobUrl,
      title: downloadRecord.surahName,
      subtitle: downloadRecord.reciterName,
      isRadio: false,
      surahId: downloadRecord.surahId,
      reciterId: downloadRecord.reciterId,
      moshafId: downloadRecord.moshafId || dlReciter?.moshaf.id || 0,
      riwayahName: downloadRecord.riwayahName,
      serverUrl: downloadRecord.serverUrl,
      downloadedId: downloadRecord.id,
      surahList
    }, intent);
  }

  async function playDownloaded(downloadId, intent = ++playbackIntent) {
    try {
      const record = await getOfflineAudio(downloadId);
      if (intent !== playbackIntent) return;
      if (!record?.audioBlob) {
        showPlaybackError(new Error("Missing offline blob"), "تعذر قراءة الملف المحفوظ من الجهاز.");
        return;
      }
      if (toggleCurrentSurah(record.reciterId, record.moshafId, record.surahId)) return;
      startDownloadedAudio(record, intent);
    } catch (error) {
      if (intent !== playbackIntent) return;
      console.error("[أثير] Could not read downloaded audio.", error);
      showPlaybackError(error, "تعذر قراءة الملف المحفوظ. تحقق من مساحة التخزين ثم أعد المحاولة.");
    }
  }

  async function playAdjacent(direction) {
    const track = state.currentAudio;
    if (!track || track.isRadio || !track.surahId || !track.serverUrl) return;
    const nextId = adjacentSurahId(track.surahList, track.surahId, direction);
    if (!nextId) return;
    const intent = ++playbackIntent;
    const downloaded = state.downloaded.find((item) =>
      Number(item.reciterId) === Number(track.reciterId)
      && Number(item.surahId) === Number(nextId)
      && (!track.riwayahName || item.riwayahName === track.riwayahName)
    );
    if (downloaded) {
      await playDownloaded(downloaded.id, intent);
      return;
    }
    const url = streamUrl(track.serverUrl, nextId);
    if (!url) return;
    playAudio({
      ...track,
      url,
      title: `سورة ${SUWAR[nextId - 1]?.name || ""}`,
      surahId: nextId,
      downloadedId: ""
    }, intent);
  }

  function playRadio(id) {
    if (onNotifyOffline("لا يمكن تشغيل البث المباشر دون اتصال بالإنترنت؛ جرّب السور المحفوظة في تنزيلاتي.")) return;
    const radio = state.radiosById.get(Number(id));
    if (!radio || !radio.url) return;
    const intent = ++playbackIntent;
    if (state.currentAudio?.isRadio && state.currentAudio.url === radio.url) {
      if (!els.audio.paused || (radioRecovery.enabled && !radioRecovery.userPaused)) {
        radioRecovery.pause();
        els.audio.pause();
        updatePlayer();
        return;
      }
    }
    playAudio({ url: radio.url, title: radio.name, subtitle: "بث مباشر", isRadio: true }, intent);
  }

  function playSurah(surahId, reciterId, moshafId) {
    if (toggleCurrentSurah(reciterId, moshafId, surahId)) return;
    const reciter = currentLibraryReciter(reciterId, moshafId);
    const surah = SUWAR.find((item) => item.id === Number(surahId));
    const group = state.groupedRewayat[state.selectedRewayahKey];
    if (!reciter || !surah || !group) return;
    const intent = ++playbackIntent;
    const id = `${group.riwayahName}_${reciter.reciterId}_${surah.id}`;
    const surahList = parseSurahList(reciter.moshaf.surah_list);
    const downloaded = state.downloaded.find((item) => item.id === id);
    if (downloaded) {
      playDownloaded(id, intent);
      return;
    }
    const url = streamUrl(reciter.moshaf.server, surah.id);
    if (!url) {
      showPlaybackError(new Error("Invalid server URL"));
      return;
    }
    playAudio({
      url,
      title: `سورة ${surah.name}`,
      subtitle: reciter.reciterName,
      isRadio: false,
      surahId: surah.id,
      reciterId: reciter.reciterId,
      moshafId: reciter.moshaf.id,
      moshafName: reciter.moshaf.name,
      riwayahName: group.riwayahName,
      serverUrl: reciter.moshaf.server,
      surahList
    }, intent);
  }

  function playTrackRecord(item) {
    if (!item) return;
    if (toggleCurrentSurah(item.reciterId, item.moshafId, item.surahId)) return;
    const intent = ++playbackIntent;
    const downloaded = state.downloaded.find((d) =>
      Number(d.reciterId) === Number(item.reciterId)
      && Number(d.surahId) === Number(item.surahId)
      && (!item.riwayahName || d.riwayahName === item.riwayahName)
    );
    if (downloaded) {
      playDownloaded(downloaded.id, intent);
      return;
    }
    const url = streamUrl(item.serverUrl, item.surahId);
    if (!url) return;
    const reciter = findReciter(item.reciterId, item.riwayahName, item.moshafId);
    const surahList = reciter ? parseSurahList(reciter.moshaf.surah_list) : item.surahList || null;
    playAudio({
      ...item,
      url,
      title: item.surahName,
      subtitle: item.reciterName,
      isRadio: false,
      surahList
    }, intent);
  }

  function resumeLatest() {
    playTrackRecord(getLatestProgress(state.progress));
  }

  async function refreshDownloads() {
    try {
      state.downloaded = await listOfflineAudioMeta();
      state.downloadStatus = "ready";
    } catch (error) {
      state.downloadStatus = "error";
      throw error;
    }
  }

  async function downloadSurah(surahId, reciterId, moshafId) {
    if (onNotifyOffline("تنزيل السور يحتاج إلى اتصال بالإنترنت.")) return;
    const reciter = currentLibraryReciter(reciterId, moshafId);
    const surah = SUWAR.find((item) => item.id === Number(surahId));
    const group = state.groupedRewayat[state.selectedRewayahKey];
    if (!reciter || !surah || !group) return;
    const id = `${group.riwayahName}_${reciter.reciterId}_${surah.id}`;
    if (state.downloaded.some((item) => item.id === id) || state.downloadingIds.has(id)) return;
    const targetUrl = streamUrl(reciter.moshaf.server, surah.id);
    if (!targetUrl) return;

    state.downloadingIds.add(id);
    const triggerBtn = els.view.querySelector(`[data-download-surah="${surah.id}"][data-reciter="${reciter.reciterId}"][data-moshaf="${reciter.moshaf.id}"]`);
    if (triggerBtn) {
      triggerBtn.classList.add("is-loading");
      triggerBtn.disabled = true;
      triggerBtn.title = "جارٍ التنزيل";
      triggerBtn.setAttribute("aria-busy", "true");
      triggerBtn.setAttribute("aria-label", `جارٍ تنزيل سورة ${surah.name} بصوت الشيخ ${reciter.reciterName}`);
    }
    try {
      const response = await fetch(targetUrl);
      if (!response.ok) throw new Error("download failed");
      const blob = await response.blob();
      await saveOfflineAudio({
        id,
        riwayahName: group.riwayahName,
        reciterId: reciter.reciterId,
        reciterName: reciter.reciterName,
        moshafId: reciter.moshaf.id,
        surahId: surah.id,
        surahName: `سورة ${surah.name}`,
        serverUrl: reciter.moshaf.server,
        downloadedAt: new Date().toISOString(),
        fileSize: `${(blob.size / 1024 / 1024).toFixed(1)} ميجابايت`,
        audioBlob: blob
      });
      await refreshDownloads();
      state.downloadSuccessId = id;
    } catch (error) {
      console.error("[أثير] Could not download the selected surah.", error);
      showPlaybackError(error, "تعذر إتمام التنزيل. يمكنك الاستماع مباشرة عند توفر الاتصال.");
    } finally {
      state.downloadingIds.delete(id);
      if (state.activeTab === "library" || state.activeTab === "downloads") onRenderTab();
      else if (state.activeTab === "home") refreshHomeDownloads(els.view, state);
      if (state.downloadSuccessId === id) {
        setTimeout(() => { state.downloadSuccessId = ""; }, 260);
      }
    }
  }

  function exitPlayer() {
    playbackIntent++;
    isSwitchingTrack = true;
    radioRecovery.stop();
    setSleepTimer(0);
    els.sleep.value = "0";
    els.audio.pause();
    els.audio.removeAttribute("src");
    els.audio.load();
    delete els.audio.dataset.resumeTime;
    isSwitchingTrack = false;
    if (state.activeBlobUrl) URL.revokeObjectURL(state.activeBlobUrl);
    state.activeBlobUrl = "";
    state.currentAudio = null;
    state.activeTrackKey = "";
    state.activeDownloadId = "";
    state.playerMinimized = false;
    state.playerExpanded = false;
    clearPlaybackError();
    els.seek.value = "0";
    els.seek.max = "100";
    syncRangeFill(els.seek);
    els.progress.style.width = "0";
    els.progress.setAttribute("aria-valuenow", "0");
    els.progress.setAttribute("aria-valuemax", "0");
    els.currentTime.textContent = "00:00";
    els.duration.textContent = "00:00";
    updatePlayer();
  }

  function bindEvents() {
    els.exitPlayer?.addEventListener("click", exitPlayer);
    els.hidePlayer?.addEventListener("click", () => {
      state.playerMinimized = true;
      updatePlayer();
    });
    els.unhidePlayer?.addEventListener("click", () => {
      state.playerMinimized = false;
      updatePlayer();
    });
    els.prev.addEventListener("click", () => playAdjacent(-1));
    els.next.addEventListener("click", () => playAdjacent(1));
    els.repeat.addEventListener("click", () => {
      state.repeatOne = !state.repeatOne;
      els.audio.loop = state.repeatOne && Boolean(state.currentAudio) && !state.currentAudio.isRadio;
      updatePlayer();
    });
    els.expand.addEventListener("click", () => {
      state.playerExpanded = !state.playerExpanded;
      updatePlayer();
    });
    els.sleep.addEventListener("change", () => setSleepTimer(Number(els.sleep.value)));
    els.seek.addEventListener("input", () => {
      const targetTime = Number(els.seek.value);
      if (Number.isFinite(targetTime)) els.audio.currentTime = targetTime;
      syncRangeFill(els.seek);
    });
    els.speed.addEventListener("change", () => {
      els.audio.playbackRate = Number(els.speed.value);
      writeStorage("atheer_speed", els.speed.value);
    });
    els.volume.addEventListener("input", () => {
      els.audio.volume = Number(els.volume.value);
      writeStorage("atheer_volume", els.volume.value);
      syncRangeFill(els.volume);
    });
    els.playPause.addEventListener("click", () => {
      if (!state.currentAudio) return;
      const intent = ++playbackIntent;
      if (els.audio.paused) {
        if (state.currentAudio.isRadio) radioRecovery.resume();
        els.audio.play()
          .then(() => { if (intent === playbackIntent) clearPlaybackError(); })
          .catch((error) => { if (intent === playbackIntent) showPlaybackError(error); });
      } else {
        radioRecovery.pause();
        els.audio.pause();
        writeProgressRecord();
      }
      updatePlayer();
    });

    els.audio.addEventListener("play", updatePlayer);
    els.audio.addEventListener("error", () => {
      if (state.currentAudio && !state.currentAudio.isRadio) showPlaybackError(new Error("Audio error"));
    });
    els.audio.addEventListener("pause", () => {
      if (!isSwitchingTrack) writeProgressRecord();
      updatePlayer();
    });
    els.audio.addEventListener("loadedmetadata", () => {
      els.audio.playbackRate = Number(els.speed.value) || 1;
      const rawDuration = els.audio.duration;
      const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
      els.seek.max = String(duration || 100);
      els.duration.textContent = formatTime(duration);
      syncRangeFill(els.seek);
      if (els.audio.dataset.resumeTime) {
        const resumeAt = Number(els.audio.dataset.resumeTime);
        if (Number.isFinite(resumeAt) && (!duration || resumeAt < duration)) {
          els.audio.currentTime = resumeAt;
        }
        delete els.audio.dataset.resumeTime;
      }
    });
    els.audio.addEventListener("timeupdate", () => {
      const rawDuration = els.audio.duration;
      const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
      const rawCurrent = els.audio.currentTime;
      const current = Number.isFinite(rawCurrent) && rawCurrent >= 0 ? rawCurrent : 0;
      els.seek.max = String(duration || 100);
      els.seek.value = String(duration ? Math.min(current, duration) : current);
      syncRangeFill(els.seek);
      els.currentTime.textContent = formatTime(current);
      els.duration.textContent = formatTime(duration);
      els.progress.style.width = duration ? `${Math.min(100, (current / duration) * 100)}%` : "0";
      els.progress.setAttribute("aria-valuemax", String(Math.round(duration)));
      els.progress.setAttribute("aria-valuenow", String(Math.round(current)));
      saveProgressThrottled();
    });
    els.audio.addEventListener("ended", () => {
      writeProgressRecord();
      const track = state.currentAudio;
      if (state.repeatOne || !track || track.isRadio || !state.autoNext) {
        updatePlayer();
        return;
      }
      if (track.serverUrl) playAdjacent(1);
      else updatePlayer();
    });
  }

  bindEvents();
  if (els.playerTools) {
    els.playerTools.inert = !state.playerExpanded;
    els.playerTools.setAttribute("aria-hidden", String(!state.playerExpanded));
  }

  return {
    currentLibraryReciter,
    downloadSurah,
    playAudio,
    playDownloaded,
    playRadio,
    playSurah,
    playTrackRecord,
    refreshDownloads,
    resumeLatest,
    showPlaybackError,
    syncHomeResumeControls,
    syncPlayingCards,
    updatePlayer
  };
}
