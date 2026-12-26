import { useState } from "react";
import { t } from "../utils/translations";

const SUPPORTED = ["youtube.com", "youtu.be", "youtube-nocookie.com", "instagram.com", "facebook.com", "fb.watch", "fb.com"];

// exact host match, same rule as the backend
function isSupportedUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return SUPPORTED.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export default function VideoInput({ onSubmit, loading, language }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  function validate(value) {
    if (!isSupportedUrl(value.trim())) {
      setError(t(language, "videoError"));
      return false;
    }
    setError("");
    return true;
  }

  function handleSubmit() {
    if (!url.trim()) return;
    if (validate(url.trim())) {
      onSubmit(url.trim());
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 items-center bg-orange-50 border-2 border-orange-100 focus-within:border-[#FF6B00] rounded-2xl px-4 py-3 transition-all">
        <span className="text-lg">🔗</span>
        <input
          type="url"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (error) validate(e.target.value);
          }}
          placeholder={t(language, "videoPlaceholder")}
          className="min-w-0 flex-1 text-sm text-gray-700 placeholder-gray-300 focus:outline-none bg-transparent"
        />
        {url && (
          <button
            onClick={() => { setUrl(""); setError(""); }}
            className="shrink-0 w-8 h-8 text-gray-300 hover:text-gray-500 text-sm"
          >
            ✕
          </button>
        )}
      </div>

      {error && (
        <p className="text-red-500 text-xs">{error}</p>
      )}

      {/* Supported platforms */}
      <div className="flex gap-2 flex-wrap">
        {["YouTube", "Instagram Reels", "Facebook"].map((p) => (
          <span
            key={p}
            className="text-xs px-3 py-1 bg-orange-50 text-[#FF6B00] border border-orange-200 rounded-full font-medium"
          >
            {p}
          </span>
        ))}
      </div>

      <p className="text-xs text-gray-300">
        {t(language, "videoWarning")}
      </p>

      <div className="flex sm:justify-end">
        <button
          onClick={handleSubmit}
          disabled={!url.trim() || loading}
          className="w-full sm:w-auto min-h-11 px-6 py-2.5 bg-[#FF6B00] hover:bg-[#E05A00] disabled:bg-gray-200 disabled:cursor-not-allowed text-white text-sm font-bold rounded-2xl transition-all shadow-sm shadow-orange-200"
        >
          {loading ? t(language, "processing") : t(language, "checkNow")}
        </button>
      </div>
    </div>
  );
}