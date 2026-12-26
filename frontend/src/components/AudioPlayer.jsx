import { useState, useEffect } from "react";
import { speak, stopSpeaking, isSpeechSupported } from "../utils/speech";
import { t } from "../utils/translations";

export default function AudioPlayer({ text, language }) {
  const [playing, setPlaying] = useState(false);

  // stop talking when the user leaves the page / checks another claim
  useEffect(() => () => stopSpeaking(), []);

  if (!isSpeechSupported()) return null;

  function handlePlay() {
    if (playing) {
      stopSpeaking();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    speak(text, language, () => setPlaying(false));
  }

  return (
    <button
      onClick={handlePlay}
      className="flex items-center gap-2 min-h-11 px-5 py-2 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-600 font-medium text-sm transition-all"
    >
      {playing ? (
        <>
          <span className="w-4 h-4 flex items-center justify-center">⏹</span>
          {t(language, "stop")}
        </>
      ) : (
        <>
          <span className="w-4 h-4 flex items-center justify-center">🔊</span>
          {t(language, "listen")}
        </>
      )}
    </button>
  );
}