import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import thTH from 'antd/locale/th_TH';
import 'antd/dist/reset.css';
import './index.css';
import App from './App.jsx';
import { GameProvider } from './GameContext.jsx';
import { antdTheme } from './theme.js';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ConfigProvider theme={antdTheme} locale={thTH}>
      <GameProvider>
        <App />
      </GameProvider>
    </ConfigProvider>
  </StrictMode>
);
