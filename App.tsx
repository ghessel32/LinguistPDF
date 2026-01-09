import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  FileUp,
  ChevronLeft,
  ChevronRight,
  Languages,
  ZoomIn,
  ZoomOut,
  Loader2,
  AlertCircle,
  X,
  Scan,
  FileText,
} from "lucide-react";
import { Button } from "./components/Button";
import { translateText, translateFromImage } from "./services/geminiService";
import { TranslationState, LANGUAGES } from "./types";
import * as pdfjsLib from "pdfjs-dist";

// PDF.js worker setup - Using jsdelivr CDN which is more reliable
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.530/build/pdf.worker.mjs`;

type AppMode = "upload" | "real-time";

const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(1.5);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState("hi");
  const [showTranslated, setShowTranslated] = useState(false);
  const [translationCache, setTranslationCache] = useState<
    Record<string, string>
  >({});

  const [pageTranslation, setPageTranslation] = useState<TranslationState>({
    isTranslating: false,
    translatedText: null,
    error: null,
    targetLanguage: "hi",
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    if (selectedFile.type !== "application/pdf") {
      setError("Please upload a valid PDF file.");
      return;
    }

    const maxSize = 10 * 1024 * 1024;
    if (selectedFile.size > maxSize) {
      setError(
        `File is too large. Please upload a PDF smaller than 10MB. (Current: ${(
          selectedFile.size /
          (1024 * 1024)
        ).toFixed(1)}MB)`
      );
      return;
    }

    setIsUploading(true);
    setError(null);

    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const typedArray = new Uint8Array(e.target?.result as ArrayBuffer);
        try {
          const loadingTask = pdfjsLib.getDocument(typedArray);
          const pdf = await loadingTask.promise;

          setFile(selectedFile);
          setPdfDoc(pdf);
          setTotalPages(pdf.numPages);
          setMode("real-time");
          setIsUploading(false);
        } catch (pdfErr) {
          console.error("Error parsing PDF:", pdfErr);
          setError("Failed to parse the PDF document.");
          setIsUploading(false);
        }
      };
      reader.readAsArrayBuffer(selectedFile);
    } catch (err) {
      setError("Failed to load PDF. Please try again.");
      setIsUploading(false);
    }
  };

  const renderPage = useCallback(
    async (pageNum: number, scale: number) => {
      if (!pdfDoc || !canvasRef.current || mode !== "real-time") return;

      try {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");
        if (!context) return;

        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: context, viewport }).promise;
      } catch (err) {
        console.error("Error rendering page:", err);
      }
    },
    [pdfDoc, mode]
  );

  useEffect(() => {
    if (pdfDoc && mode === "real-time") {
      renderPage(currentPage, zoom);

      // Check if this page already has a cached translation
      const cacheKey = `${currentPage}-${targetLang}`;
      if (translationCache[cacheKey]) {
        setPageTranslation({
          isTranslating: false,
          translatedText: translationCache[cacheKey],
          error: null,
          targetLanguage: targetLang,
        });
        setShowTranslated(true);
      } else {
        setPageTranslation((prev) => ({
          ...prev,
          translatedText: null,
          error: null,
        }));
        setShowTranslated(false);
      }
    }
  }, [
    pdfDoc,
    currentPage,
    zoom,
    renderPage,
    mode,
    targetLang,
    translationCache,
  ]);

  const handleTranslateSingle = async () => {
    if (!pdfDoc) return;

    // Check cache first
    const cacheKey = `${currentPage}-${targetLang}`;
    if (translationCache[cacheKey]) {
      setPageTranslation({
        isTranslating: false,
        translatedText: translationCache[cacheKey],
        error: null,
        targetLanguage: targetLang,
      });
      setShowTranslated(true);
      return;
    }

    setPageTranslation((prev) => ({
      ...prev,
      isTranslating: true,
      error: null,
    }));
    try {
      const page = await pdfDoc.getPage(currentPage);
      const textContent = await page.getTextContent();
      const strings = textContent.items.map((item: any) => item.str);
      const pageText = strings.join(" ").trim();
      const langName =
        LANGUAGES.find((l) => l.code === targetLang)?.name || targetLang;
      let translated = "";

      if (pageText.length < 5) {
        if (!canvasRef.current) throw new Error("Canvas not available.");
        translated = await translateFromImage(
          canvasRef.current.toDataURL("image/png"),
          langName
        );
      } else {
        translated = await translateText(pageText, langName);
      }

      // Save to cache
      setTranslationCache((prev) => ({ ...prev, [cacheKey]: translated }));

      setPageTranslation({
        isTranslating: false,
        translatedText: translated,
        error: null,
        targetLanguage: targetLang,
      });
      setShowTranslated(true);
    } catch (err: any) {
      setPageTranslation((prev) => ({
        ...prev,
        isTranslating: false,
        error: err.message,
      }));
    }
  };

  const resetApp = () => {
    setFile(null);
    setPdfDoc(null);
    setMode("upload");
    setCurrentPage(1);
    setError(null);
    setShowTranslated(false);
    setTranslationCache({}); // Clear the cache
  };

  const ViewToggle = () => (
    <div className="flex p-1 bg-slate-100 rounded-xl border border-slate-200 w-full shadow-inner">
      <button
        onClick={() => setShowTranslated(false)}
        className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
          !showTranslated
            ? "bg-white text-slate-900 shadow-sm"
            : "text-slate-500"
        }`}
      >
        <FileText size={14} /> Original
      </button>
      <button
        onClick={() => setShowTranslated(true)}
        className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
          showTranslated
            ? "bg-indigo-600 text-white shadow-md"
            : "text-slate-500"
        }`}
      >
        <Languages size={14} /> Translated
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans">
      <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 sticky top-0 z-50">
        <div
          className="flex items-center gap-3 cursor-pointer"
          onClick={resetApp}
        >
          <div className="bg-indigo-600 p-2 rounded-lg text-white shadow-lg shadow-indigo-200">
            <Languages size={20} />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
            LinguistPDF
          </h1>
        </div>

        {pdfDoc && mode !== "upload" && (
          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center bg-slate-100 rounded-lg p-1 border border-slate-200">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setZoom((prev) => Math.max(0.5, prev - 0.25))}
              >
                <ZoomOut size={16} />
              </Button>
              <span className="text-xs font-bold px-2 text-slate-600 w-16 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setZoom((prev) => Math.min(3, prev + 0.25))}
              >
                <ZoomIn size={16} />
              </Button>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={resetApp}
              className="rounded-xl"
            >
              <X size={16} className="mr-2" /> Close Document
            </Button>
          </div>
        )}
      </header>

      <main className="flex-1 flex overflow-hidden">
        {mode === "upload" && (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-xl w-full text-center space-y-12">
              <div className="space-y-4">
                <h2 className="text-4xl font-black text-slate-900 tracking-tighter">
                  AI-Powered PDF Translator
                </h2>
                <p className="text-slate-500 max-w-md mx-auto text-lg">
                  Upload any document and read it in your preferred language
                  with real-time AI translation.
                </p>
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-200 rounded-[2.5rem] p-16 bg-white hover:border-indigo-400 hover:bg-indigo-50/20 transition-all cursor-pointer group shadow-xl shadow-slate-200/50"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept=".pdf"
                  className="hidden"
                />
                <div className="bg-indigo-50 w-24 h-24 rounded-3xl flex items-center justify-center mx-auto mb-8 group-hover:scale-110 transition-transform shadow-inner">
                  {isUploading ? (
                    <Loader2
                      size={48}
                      className="animate-spin text-indigo-600"
                    />
                  ) : (
                    <FileUp size={48} className="text-indigo-600" />
                  )}
                </div>
                <h3 className="text-2xl font-bold text-slate-800 mb-2">
                  {isUploading ? "Analyzing PDF..." : "Drop your PDF here"}
                </h3>
                <p className="text-slate-400 font-medium">
                  Click to browse your files • Up to 10MB
                </p>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 p-4 rounded-2xl flex items-center justify-center gap-3 animate-in fade-in slide-in-from-bottom-4">
                  <AlertCircle size={20} />
                  <span className="text-sm font-bold">{error}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {mode === "real-time" && (
          <>
            <aside className="w-80 bg-white border-r border-slate-200 flex flex-col p-6 overflow-y-auto hidden lg:flex">
              <div className="space-y-8">
                <div>
                  <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">
                    Translation
                  </h2>
                  <div className="space-y-5">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        Target Language
                      </label>
                      <select
                        className="w-full bg-white border border-slate-200 rounded-xl p-3 text-sm font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 transition-all outline-none"
                        value={targetLang}
                        onChange={(e) => setTargetLang(e.target.value)}
                      >
                        {LANGUAGES.map((lang) => (
                          <option
                            key={lang.code}
                            value={lang.code}
                            className="text-slate-900 bg-white"
                          >
                            {lang.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <Button
                      variant="primary"
                      className="w-full rounded-xl py-3 shadow-lg shadow-indigo-100"
                      onClick={handleTranslateSingle}
                      isLoading={pageTranslation.isTranslating}
                    >
                      Translate This Page
                    </Button>

                    {pageTranslation.error && (
                      <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl flex items-center gap-3 mt-4">
                        <AlertCircle size={20} />
                        <span className="text-sm font-bold">
                          {pageTranslation.error}
                        </span>
                      </div>
                    )}

                    {pageTranslation.translatedText && (
                      <div className="space-y-3 pt-4 border-t border-slate-100">
                        <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest">
                          View Mode
                        </label>
                        <ViewToggle />
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-blue-50 p-5 rounded-2xl flex gap-3">
                  <Scan size={20} className="text-blue-600 shrink-0" />
                  <div className="text-xs text-blue-800 space-y-1">
                    <p className="font-bold">Intelligent OCR Active</p>
                    <p>
                      Scanned pages without selectable text are automatically
                      processed using Gemini Vision.
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">
                    Document Details
                  </h2>
                  <div className="text-xs text-slate-500 space-y-2">
                    <p>
                      <span className="font-bold">File:</span> {file?.name}
                    </p>
                    <p>
                      <span className="font-bold">Pages:</span> {totalPages}
                    </p>
                  </div>
                </div>
              </div>
            </aside>

            <div className="flex-1 overflow-auto bg-slate-200/50 p-8 flex flex-col items-center custom-scrollbar">
              <div className="relative mb-32 max-w-full">
                <div
                  className={`transition-all duration-500 transform ${
                    showTranslated
                      ? "opacity-0 scale-95 pointer-events-none"
                      : "opacity-100 scale-100"
                  } pdf-canvas-container bg-white rounded-lg overflow-hidden ring-1 ring-slate-300`}
                >
                  <canvas ref={canvasRef} className="max-w-full h-auto" />
                </div>

                {showTranslated && pageTranslation.translatedText && (
                  <div className="absolute inset-0 bg-white p-16 overflow-y-auto rounded-lg shadow-2xl animate-in fade-in zoom-in duration-300 ring-1 ring-slate-200">
                    <div className="max-w-3xl mx-auto">
                      <div className="flex items-center gap-2 text-indigo-600 font-bold text-sm mb-8 pb-4 border-b border-indigo-100">
                        <Languages size={18} />
                        Translation:{" "}
                        {
                          LANGUAGES.find(
                            (l) => l.code === pageTranslation.targetLanguage
                          )?.name
                        }
                      </div>
                      <div className="text-slate-800 leading-[1.8] space-y-8 text-xl font-medium whitespace-pre-wrap">
                        {pageTranslation.translatedText}
                      </div>
                    </div>
                  </div>
                )}

                {pageTranslation.isTranslating && (
                  <div className="absolute inset-0 bg-white/60 backdrop-blur-md flex flex-col items-center justify-center gap-6 z-10 rounded-lg">
                    <div className="relative">
                      <Loader2
                        size={64}
                        className="animate-spin text-indigo-600"
                      />
                      <Languages
                        size={24}
                        className="absolute inset-0 m-auto text-indigo-600"
                      />
                    </div>
                    <p className="text-indigo-900 font-black tracking-tight text-lg animate-pulse">
                      Linguist AI is thinking...
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-4 w-full max-w-2xl px-4">
              {pageTranslation.translatedText && (
                <div className="lg:hidden w-full max-w-[260px]">
                  <ViewToggle />
                </div>
              )}

              <div className="bg-slate-900/90 backdrop-blur-xl shadow-2xl rounded-[2rem] p-3 flex items-center gap-3 border border-slate-700/50">
                <Button
                  variant="ghost"
                  className="text-white hover:bg-slate-800 rounded-2xl w-12 h-12 p-0"
                  onClick={() =>
                    setCurrentPage((prev) => Math.max(1, prev - 1))
                  }
                  disabled={currentPage <= 1}
                >
                  <ChevronLeft size={24} />
                </Button>

                <div className="px-6 py-2 flex flex-col items-center min-w-[100px]">
                  <span className="text-[10px] text-slate-500 font-black uppercase tracking-[0.2em]">
                    Page
                  </span>
                  <span className="text-base font-black text-white leading-none">
                    {currentPage}{" "}
                    <span className="text-slate-600 font-medium">
                      / {totalPages}
                    </span>
                  </span>
                </div>

                <Button
                  variant="ghost"
                  className="text-white hover:bg-slate-800 rounded-2xl w-12 h-12 p-0"
                  onClick={() =>
                    setCurrentPage((prev) => Math.min(totalPages, prev + 1))
                  }
                  disabled={currentPage >= totalPages}
                >
                  <ChevronRight size={24} />
                </Button>

                <div className="w-px h-10 bg-slate-700/50 mx-2 hidden sm:block" />

                <div className="lg:hidden flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="rounded-2xl px-5 py-3 h-auto font-bold shadow-lg shadow-indigo-500/30"
                    onClick={handleTranslateSingle}
                    isLoading={pageTranslation.isTranslating}
                  >
                    Translate
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default App;
