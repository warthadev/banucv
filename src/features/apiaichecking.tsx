// src/features/apiaichecking.tsx
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { Variants } from "framer-motion";
import { heroVariants } from "@animations/home";
import { AlertCircle, Loader2, Copy, Check, Terminal } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getAuth } from "@lib/firebase";
import { AI_AGENT_API_BASE } from "@lib/api";

const listContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.03, delayChildren: 0.05 }
  }
};

const listItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: { 
    opacity: 1, y: 0,
    transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] }
  }
};

interface ModelInfo {
  id?: string;
  name?: string;
  description?: string;
  supported_generation_methods?: string[];
}

const AICheck: React.FC = () => {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const navigate = useNavigate();
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [query, setQuery] = useState("");

  const currentModels = models.filter((model) => {
    const q = query.trim().toLowerCase();
    return !q || `${model.name} ${model.description || ""}`.toLowerCase().includes(q);
  });

  const fetchModels = async () => {
    setStatus("loading");
    setErrorMessage("");
    setCopied(false);
    setIsFetching(true);

    try {
      const firebaseAuth = await getAuth();
      const user = firebaseAuth.currentUser;
      if (!user) throw new Error("Sign in to check this account's provider catalog.");
      const idToken = await user.getIdToken(true);
      const response = await fetch(`${AI_AGENT_API_BASE}/agent/models`, { headers: { Authorization: `Bearer ${idToken}` }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.detail || data?.error?.message || `Error ${response.status}`);
      const entries = (data.data || data.models || []) as ModelInfo[];
      setModels(entries.map((model) => ({ ...model, name: model.name || model.id || "Unknown model" })));

      setStatus("idle");
    } catch (err: unknown) {
      const message = typeof err === "object" && err !== null && "message" in err && typeof err.message === "string"
        ? err.message
        : String(err);
      setErrorMessage(message);
      setStatus("error");
    } finally {
      setIsFetching(false);
    }
  };

  const handleCopy = () => {
    const textToCopy = currentModels.map(m => {
      const name = m.name?.replace('models/', '') || '';
      const methods = m.supported_generation_methods?.join(', ') || 'No methods';
      return `${name} [${methods}]`;
    }).join('\n');

    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="aic-page">
      <main className="aic-main">
        <motion.div
          variants={heroVariants}
          initial="initial"
          animate="animate"
          className="aic-hero-wrapper"
        >
          <h1 className="aic-title">OpenRouter Free Model Check</h1>
          <p className="aic-subtitle">Check the live free-model catalog available to this signed-in account&apos;s OpenRouter API key.</p>

          <div className="aic-controls">
            <div className="aic-actions">
              <motion.button 
                onClick={fetchModels} 
                disabled={status === "loading" || isFetching} 
                className={`aic-fetch-btn ${status === "loading" || isFetching ? "loading" : ""}`}
                whileTap={{ scale: 0.98 }}
              >
                {models.length > 0 && (
            <>
              <label className="aic-search">
                <span>Search models</span>
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by model name" />
              </label>
              <p className="aic-count">Showing {currentModels.length} of {models.length} models</p>
            </>
          )}

          {models.length === 0 && status !== "error" && (
            <div className="aic-empty">
              <strong>No models loaded yet</strong>
              <p>Fetch the catalog to see every free model available to this account, then search and copy the list.</p>
            </div>
          )}

          <AnimatePresence mode="wait">
                  {status === "loading" || isFetching ? (
                    <motion.div
                      key="loading"
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -20, opacity: 0 }}
                      className="aic-fetch-content"
                    >
                      <Loader2 className="animate-spin" size={16} />
                      <motion.span
                        animate={{ opacity: [0.5, 1, 0.5] }}
                        transition={{ repeat: Infinity, duration: 1.5 }}
                      >
                        Connecting...
                      </motion.span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="idle"
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -20, opacity: 0 }}
                      className="aic-fetch-content"
                    >
                      <span>Fetch Models</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.button>
              <button type="button" className="aic-close-btn" onClick={() => navigate("/dashboard")}>Close</button>

              {currentModels.length > 0 && (
                <motion.button 
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handleCopy} 
                  className={`aic-copy-btn ${copied ? "copied" : ""}`}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  <span>{copied ? "Done" : "Copy"}</span>
                </motion.button>
              )}
            </div>
          </div>

          {models.length > 0 && (
            <>
              <label className="aic-search">
                <span>Search models</span>
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by model name" />
              </label>
              <p className="aic-count">Showing {currentModels.length} of {models.length} models</p>
            </>
          )}

          {models.length === 0 && status !== "error" && (
            <div className="aic-empty">
              <strong>No models loaded yet</strong>
              <p>Fetch the catalog to see every free model available to this account, then search and copy the list.</p>
            </div>
          )}

          <AnimatePresence mode="wait">
            {status === "error" && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }} 
                animate={{ opacity: 1, y: 0 }} 
                exit={{ opacity: 0, scale: 0.95 }} 
                className="aic-card aic-error-card"
              >
                <div className="aic-card-head">
                  <AlertCircle color="#ff4d4d" size={20} />
                  <h3 className="aic-card-title" style={{ color: '#ff4d4d' }}>Failed</h3>
                </div>
                <p className="aic-card-text">{errorMessage}</p>
              </motion.div>
            )}

            {currentModels.length > 0 && (
              <motion.div 
                key="account-catalog"
                variants={listContainerVariants}
                initial="hidden"
                animate="visible"
                className="aic-grid"
              >
                {currentModels.map((model) => (
                  <motion.div key={model.name} variants={listItemVariants} className="aic-card">
                    <div className="aic-card-head">
                      <h3 className="aic-card-title">{model.name?.replace('models/', '') || ''}</h3>
                    </div>
                    <p className="aic-card-text aic-model-desc">{model.description}</p>
                    
                    <div className="aic-methods">
                      {model.supported_generation_methods?.map((method: string) => (
                        <span key={method} className="aic-method-chip">
                          <Terminal size={14} />
                          {method}
                        </span>
                      ))}
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </main>
    </div>
  );
};

export default AICheck;
