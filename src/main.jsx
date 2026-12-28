import React from 'react';
import { createRoot } from 'react-dom/client';
// Fonts are bundled (no CDN), so the app works offline and inside Docker with no network.
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/700.css'; // Roboto has no Tamil letters: Noto Sans Tamil, its companion, draws those
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/700.css';
import App from './App.jsx';
import { logError } from './lib/log.js';
import { strings } from './lib/i18n.jsx';
import { loadPrefs } from './lib/store.js';
import './styles.css';

// A bug anywhere shows a way out instead of a blank page.
class Safety extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { logError('screen', err); }
  render() {
    if (!this.state.failed) return this.props.children;
    const t = strings(loadPrefs().voice);
    return (
      <main className="app"><section className="home loading" role="alert">
        <h1>{t.crashed}</h1>
        <button className="wide-btn primary" onClick={() => window.location.reload()}>{t.tryAgain}</button>
      </section></main>
    );
  }
}

createRoot(document.getElementById('root')).render(<Safety><App /></Safety>);
