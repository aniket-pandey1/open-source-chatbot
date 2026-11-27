# OpenKnowledge Chat — Open-Source Knowledge Chatbot

- **Live Demo (GitHub Pages)**: https://aniket-pandey1.github.io/open-source-chatbot/
- **Repository**: https://github.com/aniket-pandey1/open-source-chatbot
- **Deployment Workflow**: https://github.com/aniket-pandey1/open-source-chatbot/actions/workflows/deploy.yml

A zero-backend, privacy-first single-page web application (SPA) that retrieves live information directly from 9 open-knowledge APIs in the browser, ranks passages client-side using BM25 inside a Web Worker, and deploys 100% natively on **GitHub Pages** via **GitHub Actions**.

## Key Capabilities

- **Zero External Infrastructure**: Hosted purely on GitHub Pages with CI/CD via GitHub Actions (`.github/workflows/ci.yml` and `.github/workflows/deploy.yml`).
- **9 Free CORS-Enabled Open-Knowledge Sources**:
  - **Wikipedia** (MediaWiki Action API with `origin=*`)
  - **Wikidata** (Structured entity facts & labels)
  - **Wikivoyage** (Travel guides & destination info)
  - **Wikisource** (Public-domain historical documents & speeches)
  - **OpenAlex** (Scholarly works, citations, and reconstructed abstracts)
  - **Stack Exchange** (Programming & technical Q&A)
  - **Free Dictionary** (Word definitions, phonetics, synonyms)
  - **Open-Meteo** (Geocoding + live weather & 3-day forecasts)
  - **arXiv** (Curated Atom XML snapshot refreshed by GitHub Actions and parsed off the main thread in a Web Worker)
- **Client-Side Intent Routing & Multi-Source Fan-Out**: Dispatches parallel `Promise.allSettled()` requests with configurable `AbortController` timeouts, HTTP 429 rate-limit detection, and graceful fallback.
- **Two-Tier Synthesis**:
  - **Tier 1 — Fast Extractive Mode**: Instant BM25-ranked cited summaries with clickable citations and open-data license attribution.
  - **Tier 2 — In-Browser AI Mode (Optional)**: Lazy-loads quantized models via `@huggingface/transformers` (WebGPU with WASM fallback) inside a Web Worker, grounded strictly on retrieved passages with automatic fallback to Tier 1 on error.
- **Local Persistence & Caching**: Stores conversation threads, settings, and TTL-cached API responses privately in IndexedDB (`idb`).
- **Accessibility & Security**: WCAG 2.1 AA contrast, ARIA live regions, keyboard navigation, and XSS-safe Markdown rendering via `marked` + `DOMPurify`.

## Local Development

```bash
npm install
npm run dev
```

### Verification Commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## 100% GitHub-Native Deployment

Live deployment is hosted at **https://aniket-pandey1.github.io/open-source-chatbot/** via [`.github/workflows/deploy.yml`](https://github.com/aniket-pandey1/open-source-chatbot/blob/main/.github/workflows/deploy.yml) (which runs `typecheck`, unit tests, refreshes the curated arXiv Atom snapshot on pushes to `main` and every Monday via `schedule`, builds `./dist`, and deploys to GitHub Pages).

To deploy a fork or custom repository:

1. Push this repository to GitHub with default branch `main`.
2. In **Repository Settings → Pages → Build and deployment → Source**, select **GitHub Actions**.
3. If your repository name is not `open-source-chatbot`, set `VITE_BASE_PATH` (or update `base` in `vite.config.ts`) and adjust `pathSegmentsToKeep` in `public/404.html` (`1` for project pages `/<repo>/`, `0` for `<username>.github.io` root sites).
4. Push to `main` (or trigger `Build and Deploy to GitHub Pages` manually via **Actions → workflow_dispatch**).
