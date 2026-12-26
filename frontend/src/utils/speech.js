// speaks text out loud in the user's language using Web Speech API
// The Web Speech API expects language codes, not names.
const LANGUAGE_CODES = {
  english: "en-IN",
  hindi: "hi-IN",
  bengali: "bn-IN",
  tamil: "ta-IN",
  telugu: "te-IN",
  marathi: "mr-IN",
};

export function isSpeechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

// onEnd fires when speech finishes, is stopped, or fails
export function speak(text, language = "english", onEnd = () => {}) {
  if (!isSpeechSupported()) return onEnd();
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = LANGUAGE_CODES[language] || "en-IN";
  utterance.rate = 0.9;
  utterance.pitch = 1;
  utterance.volume = 1;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;

  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (isSpeechSupported()) window.speechSynthesis.cancel();
}
