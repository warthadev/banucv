// src/app/main.tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { store } from "@store/store";
import App from "./app.tsx";
import "@styles/tokens.css";
import "@styles/base.css";
import "@styles/features/loading.css";
import "@styles/features/nav.css";
import "@styles/features/home.css";
import "@styles/features/login.css";
import "@styles/features/dashvisitshow.css";
import "@styles/features/barcode.css";
import "@styles/features/setting.css";
import "@styles/features/playerfloatmusic.css";
import "@styles/features/quick.css";
import "@styles/features/githubeditor.css";
import "@styles/features/downloader.css";
import "@styles/features/collectphoto.css";
import "@styles/features/aiagent.css";
import "@styles/features/cloudview.css";
import "@styles/features/mediavideo.css";
import "@styles/features/apiaichecking.css";
import "@styles/features/dash.css";
import "@styles/components.css";
import "@styles/utilities.css";
import { initializeFirebase } from "@lib/firebase";
import { initActiveBase } from "@lib/api";
import { registerStreamServiceWorkerEarly } from "@lib/telegramdirect";

const rootElement = document.getElementById("root");

if (rootElement) {
  rootElement.classList.add("global-responsive-page");

  registerStreamServiceWorkerEarly();

  const bootstrap = async () => {
    try {
      await initActiveBase();
    } catch (error) {
      console.error("Failed to init active API base:", error);
    }

    try {
      await initializeFirebase();
    } catch (error) {
      console.error("Failed to initialize Firebase:", error);
    }

    createRoot(rootElement).render(
      <StrictMode>
        <Provider store={store}>
          <App />
        </Provider>
      </StrictMode>
    );
  };

  bootstrap();
}
