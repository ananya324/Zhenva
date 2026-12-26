import { useState } from "react";
import { MessageSquare, Image, Video } from "lucide-react";
import TextInput from "./TextInput";
import ImageInput from "./ImageInput";
import VideoInput from "./VideoInput";
import { t } from "../utils/translations";

const TABS = [
  { id: "text",  labelKey: "tabMessage",    Icon: MessageSquare },
  { id: "image", labelKey: "tabScreenshot", Icon: Image },
  { id: "video", labelKey: "tabVideo",      Icon: Video },
];

export default function InputTabs({ onSubmit, loading, language }) {
  const [activeTab, setActiveTab] = useState("text");

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-orange-100 overflow-hidden">

      {/* Tabs */}
      <div className="flex border-b border-orange-100">
        {TABS.map(({ id, labelKey, Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex-1 min-w-0 min-h-14 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1 py-2 sm:py-4 text-[11px] sm:text-sm leading-tight text-center font-semibold transition-all ${
              activeTab === id
                ? "text-[#FF6B00] border-b-2 border-[#FF6B00] bg-orange-50"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="break-words max-w-full">{t(language, labelKey)}</span>
          </button>
        ))}
      </div>

      {/* Active input */}
      <div className="p-4 sm:p-5">
        {activeTab === "text" && (
          <TextInput onSubmit={(val) => onSubmit("text", val)} loading={loading} language={language} />
        )}
        {activeTab === "image" && (
          <ImageInput onSubmit={(val) => onSubmit("image", val)} loading={loading} language={language} />
        )}
        {activeTab === "video" && (
          <VideoInput onSubmit={(val) => onSubmit("video", val)} loading={loading} language={language} />
        )}
      </div>

    </div>
  );
}