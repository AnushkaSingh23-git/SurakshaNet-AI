import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import toast from "react-hot-toast";
import { api, getErrorMessage } from "../lib/api";
import Spinner from "./Spinner";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/bmp"];

const MODES = [
  { id: "text", label: "📝 Message" },
  { id: "url", label: "🌐 URL" },
  { id: "image", label: "📷 Screenshot" },
];

const EXAMPLES = {
  text: "This is CBI officer Sharma. Your Aadhaar is linked to a money laundering case and an arrest warrant has been issued. Stay on video call and transfer money immediately to verify@ybl to avoid jail.",
  url: "http://sbi-kyc-verify-update.xyz/login",
};

function InputPanel({ loading, onStart, onResult, onError }) {
  const [mode, setMode] = useState("text");
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef(null);

  // Free the preview blob when it is replaced or the component unmounts.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const selectFile = (file) => {
    if (!file) return;

    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error("Please choose a PNG, JPG, WEBP or BMP image.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Image size should be less than 5 MB.");
      return;
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearFile = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const canAnalyze =
    !loading &&
    ((mode === "text" && message.trim()) ||
      (mode === "url" && url.trim()) ||
      (mode === "image" && selectedFile));

  const handleAnalyze = async () => {
    if (loading) return;

    if (mode === "text" && !message.trim()) {
      toast.error("Please paste a suspicious message first.");
      return;
    }
    if (mode === "url" && !url.trim()) {
      toast.error("Please enter a website URL first.");
      return;
    }
    if (mode === "image" && !selectedFile) {
      toast.error("Please upload a screenshot first.");
      return;
    }

    onStart(mode);

    try {
      let response;

      if (mode === "image") {
        const formData = new FormData();
        formData.append("file", selectedFile);
        // Axios sets the multipart boundary itself; reading a screenshot can take a while.
        response = await api.post("/analyze-image", formData, { timeout: 150000 });
      } else if (mode === "text") {
        response = await api.post("/analyze", { message: message.trim() }, { timeout: 90000 });
      } else {
        response = await api.post("/analyze-url", { url: url.trim() }, { timeout: 90000 });
      }

      onResult(response.data);
      toast.success("Analysis complete");
    } catch (error) {
      console.error(error);
      toast.error(getErrorMessage(error, "Analysis failed. Please try again."));
      onError();
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") handleAnalyze();
  };

  const inputClass =
    "w-full rounded-2xl border-2 border-gray-200 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-200 p-5 outline-none text-lg transition disabled:bg-gray-50";

  return (
    <motion.div
      initial={{ opacity: 0, x: -30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="bg-white/90 backdrop-blur-xl rounded-3xl shadow-2xl border border-gray-200 p-6 sm:p-8 h-fit lg:sticky lg:top-24"
    >
      <h2 className="text-3xl font-bold text-slate-800">🤖 AI Fraud Detection</h2>

      <p className="text-gray-500 mt-3 mb-8 leading-7">
        Paste a suspicious message, website URL or upload a screenshot. Our AI instantly
        analyzes cyber threats and generates a detailed risk report.
      </p>

      {/* Mode selection with a sliding highlight */}
      <div className="grid grid-cols-3 gap-2 mb-6 bg-gray-100 p-1.5 rounded-2xl" role="tablist">
        {MODES.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={mode === item.id}
            disabled={loading}
            onClick={() => setMode(item.id)}
            className={`relative py-3 rounded-xl font-semibold text-sm sm:text-base transition-colors duration-200 disabled:cursor-not-allowed ${
              mode === item.id ? "text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {mode === item.id && (
              <motion.span
                layoutId="mode-pill"
                className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-500 shadow-lg"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            <span className="relative">{item.label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.2 }}
        >
          {mode === "text" && (
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
              maxLength={10000}
              placeholder="Paste suspicious SMS, WhatsApp or email message..."
              className={`${inputClass} h-52 resize-none`}
            />
          )}

          {mode === "url" && (
            <input
              type="text"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
              disabled={loading}
              placeholder="e.g. http://sbi-kyc-update.xyz/login"
              className={inputClass}
            />
          )}

          {mode === "image" && (
            <>
              {!previewUrl ? (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    selectFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-10 cursor-pointer transition-all duration-200 ${
                    dragging
                      ? "border-blue-600 bg-blue-50 scale-[1.02]"
                      : "border-cyan-400 hover:bg-cyan-50"
                  }`}
                >
                  <motion.div
                    className="text-5xl mb-3"
                    animate={dragging ? { y: -6, scale: 1.1 } : { y: 0, scale: 1 }}
                  >
                    📷
                  </motion.div>
                  <p className="font-semibold">
                    {dragging ? "Drop the screenshot here" : "Click or drag a screenshot here"}
                  </p>
                  <p className="text-sm text-gray-500 mt-2">PNG • JPG • WEBP • up to 5 MB</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_TYPES.join(",")}
                    onChange={(e) => selectFile(e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
              ) : (
                <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
                  <div className="flex justify-between items-center mb-3">
                    <p className="font-semibold text-lg">🖼 Screenshot Preview</p>
                    <button
                      type="button"
                      onClick={clearFile}
                      disabled={loading}
                      className="bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white px-3 py-1 rounded-lg text-sm transition-colors"
                    >
                      ✖ Remove
                    </button>
                  </div>
                  <img
                    src={previewUrl}
                    alt="Screenshot preview"
                    className="w-full max-h-72 object-contain rounded-2xl border border-gray-300 shadow-lg bg-gray-50"
                  />
                  <p className="mt-3 text-sm text-gray-600 truncate">📄 {selectedFile?.name}</p>
                </motion.div>
              )}
            </>
          )}
        </motion.div>
      </AnimatePresence>

      {mode !== "image" && (
        <button
          type="button"
          disabled={loading}
          onClick={() => (mode === "text" ? setMessage(EXAMPLES.text) : setUrl(EXAMPLES.url))}
          className="mt-3 text-sm text-blue-600 hover:text-blue-800 hover:underline disabled:opacity-50"
        >
          ✨ Try an example
        </button>
      )}

      <motion.button
        onClick={handleAnalyze}
        disabled={!canAnalyze}
        whileHover={canAnalyze ? { scale: 1.02 } : undefined}
        whileTap={canAnalyze ? { scale: 0.98 } : undefined}
        className="w-full mt-6 py-4 rounded-2xl text-lg font-bold text-white bg-gradient-to-r from-blue-700 via-cyan-500 to-teal-500 shadow-xl disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {loading ? <Spinner label="Analyzing..." /> : "🔍 Analyze with AI"}
      </motion.button>

      {mode === "text" && (
        <p className="text-xs text-gray-400 text-center mt-2">Tip: press Ctrl/⌘ + Enter to analyze</p>
      )}

      <div className="mt-6 bg-green-50 border border-green-200 rounded-xl p-4">
        <p className="text-green-700 font-semibold text-sm">
          🔒 Your data is only used to analyze this content and is shared with the police only
          if you choose to report it.
        </p>
      </div>
    </motion.div>
  );
}

export default InputPanel;
