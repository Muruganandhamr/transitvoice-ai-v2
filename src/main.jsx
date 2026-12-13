import React from 'react';
import { createRoot } from 'react-dom/client';
// Fonts are bundled (no CDN), so the app works offline and inside Docker with no network.
import '@fontsource/atkinson-hyperlegible/400.css'; // designed for low-vision readers
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/700.css';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
