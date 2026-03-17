import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Sparkles, 
  Plus, 
  FileText, 
  Paperclip, 
  Send, 
  RotateCcw, 
  Check, 
  X, 
  MessageSquare,
  ChevronRight,
  Maximize2,
  Minimize2,
  Trash2,
  Type as TypeIcon,
  Globe,
  Focus
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { generateInitialDraft, iterateOnSection, getProactiveFeedback } from './services/gemini';
import { WritingBlock, Suggestion } from './types';
import { translations, Language } from './i18n';

const INITIAL_BLOCKS: WritingBlock[] = [
  { id: '1', content: '', type: 'paragraph' }
];

export default function App() {
  const [lang, setLang] = useState<Language>('zh-TW');
  const t = translations[lang];

  const [blocks, setBlocks] = useState<WritingBlock[]>(INITIAL_BLOCKS);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [files, setFiles] = useState<{ name: string; data: string; mimeType: string }[]>([]);
  const [showDraftModal, setShowDraftModal] = useState(blocks.length === 0 || blocks[0]?.content === '');
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [iterationFeedback, setIterationFeedback] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement>(null);
  const lastProactiveCheck = useRef<number>(0);

  // Proactive feedback loop
  useEffect(() => {
    const fullText = blocks.map(b => b.content).join('\n\n');
    if (fullText.length > 200 && Date.now() - lastProactiveCheck.current > 30000) {
      const timer = setTimeout(async () => {
        lastProactiveCheck.current = Date.now();
        try {
          const feedback = await getProactiveFeedback(fullText, lang);
          if (feedback) {
            // Find which block contains the target text
            const targetBlock = blocks.find(b => b.content.includes(feedback.targetText));
            if (targetBlock) {
              setSuggestions(prev => [
                ...prev,
                {
                  id: Math.random().toString(36).substr(2, 9),
                  targetBlockId: targetBlock.id,
                  originalText: feedback.targetText,
                  suggestedText: targetBlock.content.replace(feedback.targetText, feedback.suggestedRewrite),
                  comment: feedback.suggestion,
                  type: 'proactive'
                }
              ]);
            }
          }
        } catch (e) {
          console.error("Proactive feedback error:", e);
        }
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [blocks, lang]);

  const [tone, setTone] = useState<string>('professional');

  const handleNewDocument = () => {
    setBlocks(INITIAL_BLOCKS);
    setSuggestions([]);
    setFiles([]);
    setPrompt('');
    setDraftError(null);
    setTone('professional');
    setShowDraftModal(true);
  };

  const handleBlockChange = (id: string, content: string) => {
    setBlocks(prev => prev.map(b => b.id === id ? { ...b, content } : b));
  };

  const addBlock = (afterId: string) => {
    const index = blocks.findIndex(b => b.id === afterId);
    const newBlock: WritingBlock = { id: Math.random().toString(36).substr(2, 9), content: '', type: 'paragraph' };
    const newBlocks = [...blocks];
    newBlocks.splice(index + 1, 0, newBlock);
    setBlocks(newBlocks);
  };

  const removeBlock = (id: string) => {
    if (blocks.length > 1) {
      setBlocks(prev => prev.filter(b => b.id !== id));
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList) return;

    Array.from(fileList).forEach((file: File) => {
      const reader = new FileReader();
      reader.onload = (event: ProgressEvent<FileReader>) => {
        const base64 = event.target?.result?.toString().split(',')[1];
        if (base64) {
          let mimeType = file.type;
          if (!mimeType) {
            if (file.name.endsWith('.txt')) mimeType = 'text/plain';
            else if (file.name.endsWith('.md')) mimeType = 'text/markdown';
            else mimeType = 'application/octet-stream';
          }
          setFiles(prev => [...prev, { name: file.name, data: base64, mimeType }]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleGenerateDraft = async () => {
    if (!prompt) return;
    setIsGenerating(true);
    setDraftError(null);
    try {
      const toneText = t.tones[tone as keyof typeof t.tones];
      const fullPrompt = `Tone: ${toneText}\n\n${prompt}`;
      const draft = await generateInitialDraft(fullPrompt, lang, files.map(f => ({ mimeType: f.mimeType, data: f.data })));
      
      let newBlocks = draft.split(/\n+/).filter(p => p.trim()).map(p => ({
        id: Math.random().toString(36).substr(2, 9),
        content: p.trim(),
        type: 'paragraph' as const
      }));

      if (newBlocks.length === 0) {
        newBlocks = [{ id: Math.random().toString(36).substr(2, 9), content: draft || ' ', type: 'paragraph' }];
      }

      setBlocks(newBlocks);
      setShowDraftModal(false);
      setPrompt('');
      setFiles([]);
    } catch (error: any) {
      console.error(error);
      setDraftError(error.message || "An unexpected error occurred while generating the draft.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleIterate = async (blockId: string, customFeedback?: string) => {
    const feedbackToUse = customFeedback || iterationFeedback;
    if (!feedbackToUse) return;
    
    setIsGenerating(true);
    try {
      const block = blocks.find(b => b.id === blockId);
      if (!block) return;

      const fullText = blocks.map(b => b.content).join('\n\n');
      const rewritten = await iterateOnSection(fullText, block.content, feedbackToUse, lang);
      
      setSuggestions(prev => [
        ...prev,
        {
          id: Math.random().toString(36).substr(2, 9),
          targetBlockId: blockId,
          originalText: block.content,
          suggestedText: rewritten,
          comment: lang === 'zh-TW' ? `基於您的回饋：${feedbackToUse}` : `Based on your feedback: ${feedbackToUse}`,
          type: 'requested'
        }
      ]);
      setIterationFeedback('');
      setSelectedBlockId(null);
    } catch (error) {
      console.error(error);
    } finally {
      setIsGenerating(false);
    }
  };

  const applySuggestion = (suggestion: Suggestion) => {
    setBlocks(prev => prev.map(b => 
      b.id === suggestion.targetBlockId 
        ? { ...b, content: suggestion.suggestedText } 
        : b
    ));
    setSuggestions(prev => prev.filter(s => s.id !== suggestion.id));
  };

  const handleContinue = async (blockId: string) => {
    setIsGenerating(true);
    try {
      const blockIndex = blocks.findIndex(b => b.id === blockId);
      if (blockIndex === -1) return;
      
      const fullText = blocks.slice(0, blockIndex + 1).map(b => b.content).join('\n\n');
      const promptText = `You are a bestselling author. Continue the following text naturally. Write the next paragraph or two. DO NOT repeat what is already written. DO NOT use markdown formatting. ${lang === 'zh-TW' ? "You MUST respond entirely in Traditional Chinese (zh-TW)." : "You MUST respond in English."}\n\nText:\n${fullText}`;
      
      const draft = await generateInitialDraft(promptText, lang);
      
      if (draft) {
        const newBlocksArray = draft.split(/\n+/).filter(p => p.trim()).map(p => ({
          id: Math.random().toString(36).substr(2, 9),
          content: p.trim(),
          type: 'paragraph' as const
        }));
        
        const newBlocks = [...blocks];
        newBlocks.splice(blockIndex + 1, 0, ...newBlocksArray);
        setBlocks(newBlocks);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExport = () => {
    const text = blocks.map(b => b.content).join('\n\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumina-draft-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const textareas = document.querySelectorAll('.block-textarea');
    textareas.forEach(el => {
      const textarea = el as HTMLTextAreaElement;
      textarea.style.height = '0px';
      textarea.style.height = `${textarea.scrollHeight}px`;
    });
  }, [blocks]);

  const wordCount = blocks.reduce((acc, b) => acc + b.content.trim().length, 0);

  return (
    <div className="min-h-screen bg-[#FDFCFB] text-[#1A1A1A] font-sans selection:bg-orange-100 flex overflow-hidden">
      {/* Sidebar for Context & History */}
      <motion.aside 
        initial={false}
        animate={{ width: isSidebarOpen ? 320 : 0 }}
        className="bg-white border-r border-stone-200 flex-shrink-0 relative z-20"
      >
        <div className="w-[320px] h-full flex flex-col p-6">
          <div className="flex items-center justify-between mb-8">
            <h2 className="font-serif italic text-xl">{t.appName}</h2>
            <div className="flex gap-2">
              <button 
                onClick={() => setLang(lang === 'en' ? 'zh-TW' : 'en')} 
                className="p-1 hover:bg-stone-100 rounded flex items-center gap-1 text-xs text-stone-500 font-medium"
              >
                <Globe size={14} />
                {lang === 'en' ? 'EN' : '繁'}
              </button>
              <button onClick={() => setIsSidebarOpen(false)} className="p-1 hover:bg-stone-100 rounded">
                <Minimize2 size={16} className="text-stone-400" />
              </button>
            </div>
          </div>

          <div className="space-y-8 overflow-y-auto flex-1">
            <section>
              <h3 className="text-[10px] uppercase tracking-widest font-semibold text-stone-400 mb-4">{t.contextFiles}</h3>
              <div className="space-y-2">
                {files.map((f, i) => (
                  <div key={i} className="flex items-center gap-2 p-2 bg-stone-50 rounded border border-stone-100 text-xs">
                    <Paperclip size={12} className="text-stone-400" />
                    <span className="truncate flex-1">{f.name}</span>
                    <button onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))}>
                      <X size={12} className="text-stone-400 hover:text-red-500" />
                    </button>
                  </div>
                ))}
                <label className="flex items-center justify-center gap-2 p-3 border-2 border-dashed border-stone-200 rounded-lg text-xs text-stone-400 hover:border-stone-300 hover:text-stone-500 cursor-pointer transition-all">
                  <Plus size={14} />
                  {t.attachContext}
                  <input type="file" multiple className="hidden" onChange={handleFileUpload} />
                </label>
              </div>
            </section>

            <section>
              <h3 className="text-[10px] uppercase tracking-widest font-semibold text-stone-400 mb-4">{t.suggestions}</h3>
              <AnimatePresence mode="popLayout">
                {suggestions.map(s => (
                  <motion.div 
                    key={s.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className={`p-4 rounded-xl border mb-3 text-sm ${s.type === 'proactive' ? 'bg-indigo-50 border-indigo-100' : 'bg-orange-50 border-orange-100'}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`mt-1 p-1 rounded ${s.type === 'proactive' ? 'bg-indigo-200 text-indigo-700' : 'bg-orange-200 text-orange-700'}`}>
                        <Sparkles size={12} />
                      </div>
                      <div className="flex-1">
                        <p className="font-medium mb-1">{s.type === 'proactive' ? t.aiSuggestion : t.rewriteReady}</p>
                        <p className="text-stone-600 text-xs leading-relaxed mb-3 italic">"{s.comment}"</p>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => applySuggestion(s)}
                            className="px-3 py-1 bg-white border border-stone-200 rounded-md text-[10px] font-bold uppercase tracking-wider hover:bg-stone-50 transition-colors"
                          >
                            {t.apply}
                          </button>
                          <button 
                            onClick={() => setSuggestions(prev => prev.filter(x => x.id !== s.id))}
                            className="px-3 py-1 text-stone-400 hover:text-stone-600 text-[10px] font-bold uppercase tracking-wider"
                          >
                            {t.dismiss}
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {suggestions.length === 0 && (
                <p className="text-xs text-stone-400 italic">{t.noSuggestions}</p>
              )}
            </section>
          </div>
        </div>
      </motion.aside>

      {/* Main Writing Area */}
      <main className="flex-1 h-full overflow-y-auto relative bg-[#FDFCFB]">
        {!isSidebarOpen && (
          <button 
            onClick={() => setIsSidebarOpen(true)}
            className="fixed left-6 top-6 p-2 bg-white border border-stone-200 rounded-full shadow-sm hover:shadow-md transition-all z-30"
          >
            <ChevronRight size={20} />
          </button>
        )}

        <div className="max-w-3xl mx-auto px-8 py-24 min-h-full">
          <div className="space-y-4">
            {blocks.map((block, index) => (
              <div 
                key={block.id} 
                className={`group relative transition-opacity duration-500 ${focusMode && selectedBlockId !== block.id && selectedBlockId !== null ? 'opacity-30' : 'opacity-100'}`}
                onMouseEnter={() => setSelectedBlockId(block.id)}
                onMouseLeave={() => setSelectedBlockId(null)}
              >
                <div className={`p-4 rounded-xl transition-colors duration-300 ${selectedBlockId === block.id ? 'bg-stone-50/80' : 'bg-transparent'}`}>
                  <textarea
                    value={block.content}
                    onChange={(e) => {
                      handleBlockChange(block.id, e.target.value);
                    }}
                    placeholder={index === 0 ? t.startWriting : ""}
                    className="block-textarea w-full bg-transparent border-none focus:ring-0 resize-none overflow-hidden p-0 text-lg leading-loose transition-all duration-300"
                    style={{ minHeight: '2em' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        addBlock(block.id);
                      }
                      if (e.key === 'Backspace' && block.content === '' && blocks.length > 1) {
                        e.preventDefault();
                        removeBlock(block.id);
                      }
                    }}
                  />
                </div>

                {/* Block Controls */}
                <AnimatePresence>
                  {selectedBlockId === block.id && (
                    <motion.div 
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="absolute left-full ml-2 top-4 flex flex-col gap-2 z-30"
                    >
                      <div className="bg-white border border-stone-200 rounded-xl shadow-xl p-4 w-72">
                        <div className="flex items-center gap-2 mb-3 text-indigo-600">
                          <Sparkles size={14} />
                          <span className="text-[10px] font-bold uppercase tracking-wider">{t.iterateWithAI}</span>
                        </div>
                        
                        {/* Quick Edits */}
                        <div className="flex flex-wrap gap-2 mb-3">
                          <button onClick={() => handleIterate(block.id, t.quickEdits.concise)} className="text-[10px] px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded-full text-stone-600 transition-colors">
                            {t.quickEdits.concise}
                          </button>
                          <button onClick={() => handleIterate(block.id, t.quickEdits.expand)} className="text-[10px] px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded-full text-stone-600 transition-colors">
                            {t.quickEdits.expand}
                          </button>
                          <button onClick={() => handleIterate(block.id, t.quickEdits.showDontTell)} className="text-[10px] px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded-full text-stone-600 transition-colors">
                            {t.quickEdits.showDontTell}
                          </button>
                          <button onClick={() => handleIterate(block.id, t.quickEdits.emotional)} className="text-[10px] px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded-full text-stone-600 transition-colors">
                            {t.quickEdits.emotional}
                          </button>
                          <button onClick={() => handleContinue(block.id)} className="text-[10px] px-2 py-1 bg-indigo-50 hover:bg-indigo-100 rounded-full text-indigo-600 transition-colors font-medium">
                            {t.quickEdits.continue}
                          </button>
                        </div>

                        <div className="relative">
                          <textarea 
                            value={iterationFeedback}
                            onChange={(e) => setIterationFeedback(e.target.value)}
                            placeholder={t.feedbackPlaceholder}
                            className="w-full text-xs p-2 bg-stone-50 border border-stone-100 rounded-lg focus:ring-1 focus:ring-indigo-200 resize-none h-20"
                          />
                          <button 
                            disabled={isGenerating || !iterationFeedback}
                            onClick={() => handleIterate(block.id)}
                            className="absolute bottom-2 right-2 p-1.5 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 disabled:opacity-50 transition-all"
                          >
                            {isGenerating ? <RotateCcw size={14} className="animate-spin" /> : <Send size={14} />}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
          </div>
        </div>

        {/* Floating Action Bar */}
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-2 p-2 bg-white/80 backdrop-blur-md border border-stone-200 rounded-2xl shadow-2xl z-40">
          <button 
            onClick={() => setShowDraftModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-stone-900 text-white rounded-xl text-sm font-medium hover:bg-black transition-all"
          >
            <Sparkles size={16} />
            {t.magicDraft}
          </button>
          <div className="w-px h-6 bg-stone-200 mx-1" />
          <button 
            onClick={() => setFocusMode(!focusMode)}
            className={`p-2 rounded-xl transition-all ${focusMode ? 'bg-indigo-100 text-indigo-600' : 'text-stone-500 hover:bg-stone-100'}`}
            title={t.focusMode}
          >
            <Focus size={18} />
          </button>
          <button 
            onClick={handleNewDocument}
            className="p-2 text-stone-500 hover:bg-stone-100 rounded-xl transition-all"
            title="New Document"
          >
            <Trash2 size={18} />
          </button>
          <button 
            onClick={handleExport}
            className="p-2 text-stone-500 hover:bg-stone-100 rounded-xl transition-all"
            title={t.export}
          >
            <FileText size={18} />
          </button>
          <div className="w-px h-6 bg-stone-200 mx-1" />
          <div className="px-3 py-1 flex flex-col items-center justify-center">
            <span className="text-xs font-mono font-medium text-stone-600">{wordCount}</span>
            <span className="text-[8px] uppercase tracking-widest text-stone-400">{lang === 'zh-TW' ? t.charCount : t.wordCount}</span>
          </div>
        </div>
      </main>

      {/* Initial Draft Modal */}
      <AnimatePresence>
        {showDraftModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-6"
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden"
            >
              <div className="p-8">
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-2 bg-indigo-100 text-indigo-600 rounded-xl">
                    <Sparkles size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-serif italic">{t.startWithMagic}</h2>
                    <p className="text-sm text-stone-500">{t.tellLumina}</p>
                  </div>
                </div>

                <textarea 
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={t.draftPlaceholder}
                  className="w-full h-40 p-4 bg-stone-50 border border-stone-100 rounded-2xl focus:ring-2 focus:ring-indigo-100 resize-none text-lg leading-relaxed mb-4"
                />

                <div className="flex gap-4 mb-4">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-stone-500 mb-1 uppercase tracking-wider">{t.tone}</label>
                    <select 
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                      className="w-full p-2 bg-stone-50 border border-stone-100 rounded-xl focus:ring-2 focus:ring-indigo-100 text-sm"
                    >
                      <option value="professional">{t.tones.professional}</option>
                      <option value="creative">{t.tones.creative}</option>
                      <option value="humorous">{t.tones.humorous}</option>
                      <option value="academic">{t.tones.academic}</option>
                    </select>
                  </div>
                </div>

                {draftError && (
                  <div className="mb-6 p-3 bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl">
                    {draftError}
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <div className="flex gap-2">
                    <label className="p-2 text-stone-400 hover:bg-stone-100 rounded-xl cursor-pointer transition-all">
                      <Paperclip size={20} />
                      <input type="file" multiple className="hidden" onChange={handleFileUpload} />
                    </label>
                    {files.length > 0 && (
                      <span className="text-xs text-stone-500 bg-stone-100 px-3 py-2 rounded-full">
                        {files.length} {t.filesAttached}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-3">
                    <button 
                      onClick={() => setShowDraftModal(false)}
                      className="px-6 py-3 text-stone-500 font-medium hover:bg-stone-50 rounded-2xl transition-all"
                    >
                      {t.skip}
                    </button>
                    <button 
                      disabled={!prompt || isGenerating}
                      onClick={handleGenerateDraft}
                      className="px-8 py-3 bg-indigo-600 text-white font-semibold rounded-2xl shadow-lg shadow-indigo-200 hover:bg-indigo-700 disabled:opacity-50 disabled:shadow-none transition-all flex items-center gap-2"
                    >
                      {isGenerating ? <RotateCcw size={18} className="animate-spin" /> : <Sparkles size={18} />}
                      {t.generateDraft}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Loading Overlay */}
      <AnimatePresence>
        {isGenerating && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50"
          >
            <div className="bg-stone-900 text-white px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3">
              <RotateCcw size={18} className="animate-spin text-indigo-400" />
              <span className="text-sm font-medium">{t.thinking}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
