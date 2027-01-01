const SpeechRecognitionCtor =
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

export function createVoiceController({
  voiceRoot,
  statusEl,
  clockEl,
  transcriptEl,
  onTranscriptChange,
}) {
  let recognition = null;
  let timerId = null;
  let heard = '';

  function stopListening() {
    clearInterval(timerId);
    timerId = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.abort();
      recognition = null;
    }
    voiceRoot?.classList.remove('listening');
  }

  function reset(status = 'Touche le micro') {
    stopListening();
    heard = '';
    if (statusEl) statusEl.textContent = status;
    if (clockEl) clockEl.textContent = '00:00';
    if (transcriptEl) {
      transcriptEl.innerHTML = 'Parle naturellement, Astria <b>écoute et répond</b>';
    }
    onTranscriptChange?.('');
  }

  function toggleListen() {
    if (recognition) {
      recognition.stop();
      return;
    }
    if (!SpeechRecognitionCtor) {
      if (statusEl) {
        statusEl.textContent = 'Reconnaissance vocale non prise en charge par ce navigateur';
      }
      return;
    }

    reset('Écoute en cours…');
    recognition = new SpeechRecognitionCtor();
    recognition.lang = 'fr-FR';
    recognition.interimResults = true;
    recognition.continuous = true;

    recognition.onresult = (event) => {
      heard = Array.from(event.results)
        .map((r) => r[0]?.transcript || '')
        .join('');
      if (transcriptEl) transcriptEl.textContent = heard;
      onTranscriptChange?.(heard);
    };

    recognition.onerror = (event) => {
      stopListening();
      if (statusEl) {
        statusEl.textContent =
          event.error === 'not-allowed'
            ? 'Micro refusé'
            : `Erreur micro : ${event.error}`;
      }
    };

    recognition.onend = () => {
      stopListening();
      if (statusEl) {
        statusEl.textContent = heard ? 'Valide pour envoyer' : 'Rien entendu';
      }
    };

    recognition.start();
    voiceRoot?.classList.add('listening');

    const startedAt = Date.now();
    timerId = setInterval(() => {
      const totalSec = Math.floor((Date.now() - startedAt) / 1000);
      const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const secs = String(totalSec % 60).padStart(2, '0');
      if (clockEl) clockEl.textContent = `${mins}:${secs}`;
    }, 500);
  }

  return {
    stopListening,
    reset,
    toggleListen,
    getTranscript: () => heard,
  };
}
